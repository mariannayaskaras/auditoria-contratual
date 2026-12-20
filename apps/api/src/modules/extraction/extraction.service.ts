import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { z } from 'zod';
import { DatabaseService } from '../../database/database.service';
import { parseDataBR } from '../../domain/datas';
import { ESQUEMA_EXTRACAO, SISTEMA_EXTRACAO, VERSAO_PROMPT_EXTRACAO } from '../ai/prompts';
import { IaService } from '../ai/ia.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { garantirRegional, UsuarioAutenticado } from '../auth/auth.types';
import { extrairEventosMock } from './extrator-mock';

/** Contrato da saída da IA: tudo que vier fora disso é rejeitado (FALHA), nunca aplicado. */
const dataBR = z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/, 'data DD/MM/YYYY');
export const EventoExtraidoSchema = z.object({
  tipo: z.enum(['SUSPENSAO', 'ENCERRAMENTO', 'ADITIVO_VALOR']),
  dt_efeito: dataBR,
  dt_fim: dataBR.nullish(),
  vl_delta: z.number().positive().nullish(),
  nr_aditivo: z.number().int().positive().nullish(),
  trecho_literal: z.string().min(5),
  confianca: z.number().min(0).max(1),
});
const SaidaExtracaoSchema = z.object({ eventos: z.array(EventoExtraidoSchema) });
export type EventoExtraidoValidado = z.infer<typeof EventoExtraidoSchema>;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** Impressão digital do evento: mesma suspensão citada no GED e na observação jurídica vira UMA proposta. */
const fingerprint = (e: EventoExtraidoValidado) =>
  [e.tipo, e.dt_fim ?? '', e.tipo === 'ADITIVO_VALOR' ? `${e.nr_aditivo}:${e.vl_delta}` : e.dt_efeito].join('|');

const TIPOS_DOCUMENTO = ['ADITIVO', 'TERMO_SUSPENSAO', 'TERMO_ENCERRAMENTO'];

export interface ResumoExtracao {
  documentosAvaliados: number;
  ignoradosSemMudanca: number;
  propostasCriadas: number;
  corroboradas: number;
  falhas: number;
}

@Injectable()
export class ExtractionService {
  private readonly log = new Logger(ExtractionService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly ia: IaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /**
   * Extração INCREMENTAL: cada documento (anexo GED ou ds_obs_juridica) tem o
   * hash do conteúdo comparado ao último processado — só o que mudou vai para a IA.
   * Isso controla custo (FinOps) e torna o processamento auditável.
   */
  async processarIncremental(): Promise<ResumoExtracao> {
    const docs = await this.db.query<{ fonte_ref: string; contrato_id: string; texto: string }>(
      `select a.id_anexo as fonte_ref, c.id as contrato_id, a.conteudo_extraido_txt as texto
         from origem.tb_anexos_ged a join auditoria.contrato c on c.cd_contrato = a.cd_contrato
        where a.tp_documento = any($1) and coalesce(a.conteudo_extraido_txt,'') <> ''
       union all
       select 'OBS:' || m.cd_contrato, c.id, m.ds_obs_juridica
         from origem.tb_contratos_mestre m join auditoria.contrato c on c.cd_contrato = m.cd_contrato
        where coalesce(m.ds_obs_juridica,'') <> ''
       order by 1`,
      [TIPOS_DOCUMENTO],
    );

    const resumo: ResumoExtracao = { documentosAvaliados: docs.length, ignoradosSemMudanca: 0, propostasCriadas: 0, corroboradas: 0, falhas: 0 };

    for (const doc of docs) {
      const hash = sha(doc.texto);
      const ja = await this.db.one(
        `select 1 from auditoria.documento_processado where fonte_ref = $1 and hash_conteudo = $2`,
        [doc.fonte_ref, hash],
      );
      if (ja) {
        resumo.ignoradosSemMudanca++;
        continue;
      }
      try {
        const { dados, tentativas } = await this.ia.json(
          {
            sistema: SISTEMA_EXTRACAO,
            usuario: `<documento id="${doc.fonte_ref}">\n${doc.texto}\n</documento>`,
            esquema: ESQUEMA_EXTRACAO,
            fallback: () => extrairEventosMock(doc.texto),
          },
          { contratoId: doc.contrato_id, tipo: 'EXTRACAO', entrada: doc.fonte_ref },
        );
        const saida = SaidaExtracaoSchema.parse(dados);
        // Sucesso após falha anterior: remove o registro de FALHA deste conteúdo.
        await this.db.query(`delete from auditoria.extracao_ia where fonte_ref = $1 and hash_conteudo = $2 and status = 'FALHA'`, [doc.fonte_ref, hash]);
        for (const [i, evento] of saida.eventos.entries()) {
          const fp = fingerprint(evento);
          const existente = await this.db.one<{ id: string }>(
            `select id from auditoria.extracao_ia where contrato_id = $1 and payload->>'fingerprint' = $2`,
            [doc.contrato_id, fp],
          );
          if (existente) {
            await this.db.query(
              `update auditoria.extracao_ia
                  set payload = jsonb_set(payload, '{fontes_corroborantes}', coalesce(payload->'fontes_corroborantes','[]'::jsonb) || to_jsonb($2::text))
                where id = $1 and not (coalesce(payload->'fontes_corroborantes','[]'::jsonb) ? $2)`,
              [existente.id, doc.fonte_ref],
            );
            resumo.corroboradas++;
            continue;
          }
          await this.db.query(
            `insert into auditoria.extracao_ia (contrato_id, fonte_ref, hash_conteudo, status, modelo, prompt_versao, payload, trecho_fonte, tentativas)
             values ($1,$2,$3,'PENDENTE',$4,$5,$6,$7,$8)
             on conflict (fonte_ref, hash_conteudo) do nothing`,
            [doc.contrato_id, i === 0 ? doc.fonte_ref : `${doc.fonte_ref}#${i}`, hash, this.ia.modelo, VERSAO_PROMPT_EXTRACAO,
             JSON.stringify({ evento, fingerprint: fp, fontes_corroborantes: [] }), evento.trecho_literal, tentativas],
          );
          resumo.propostasCriadas++;
        }
        await this.db.query(
          `insert into auditoria.documento_processado (fonte_ref, hash_conteudo, eventos, modelo) values ($1,$2,$3,$4) on conflict do nothing`,
          [doc.fonte_ref, hash, saida.eventos.length, this.ia.modelo],
        );
      } catch (e) {
        resumo.falhas++;
        const erro = e instanceof z.ZodError ? `Saída da IA fora do esquema: ${e.issues.map((i) => i.message).join('; ')}` : (e as Error).message;
        this.log.warn(`Extração falhou para ${doc.fonte_ref}: ${erro}`);
        await this.db.query(
          `insert into auditoria.extracao_ia (contrato_id, fonte_ref, hash_conteudo, status, modelo, prompt_versao, erro)
           values ($1,$2,$3,'FALHA',$4,$5,$6)
           on conflict (fonte_ref, hash_conteudo) do update set tentativas = auditoria.extracao_ia.tentativas + 1, erro = excluded.erro`,
          [doc.contrato_id, doc.fonte_ref, hash, this.ia.modelo, VERSAO_PROMPT_EXTRACAO, erro],
        );
      }
    }
    return resumo;
  }

  async listar(usuario: UsuarioAutenticado, status?: string) {
    return this.db.query(
      `select e.id, e.fonte_ref, e.status, e.modelo, e.prompt_versao, e.payload, e.trecho_fonte, e.erro, e.tentativas,
              e.criado_em, e.revisado_em, u.nome as revisado_por, c.cd_contrato, c.cd_regional, c.cd_categoria,
              a.nm_arquivo, a.tp_documento
         from auditoria.extracao_ia e
         join auditoria.contrato c on c.id = e.contrato_id
         left join auditoria.usuario u on u.id = e.revisado_por
         left join origem.tb_anexos_ged a on a.id_anexo = split_part(e.fonte_ref, '#', 1)
        where c.cd_regional = any($1) and ($2::text is null or e.status = $2)
        order by (e.status = 'PENDENTE') desc, e.criado_em desc`,
      [usuario.regionais, status ?? null],
    );
  }

  /**
   * Validação humana: só após APROVAR a proposta vira evento contratual e
   * impacta a auditoria. O revisor pode corrigir os campos (human-in-the-loop).
   * Update condicional (status = 'PENDENTE') impede dupla aprovação concorrente.
   */
  async decidir(id: string, usuario: UsuarioAutenticado, aprovar: boolean, eventoEditado?: unknown) {
    const ext = await this.db.one<{ id: string; contrato_id: string; cd_regional: string; payload: { evento: EventoExtraidoValidado }; fonte_ref: string; status: string }>(
      `select e.id, e.contrato_id, c.cd_regional, e.payload, e.fonte_ref, e.status
         from auditoria.extracao_ia e join auditoria.contrato c on c.id = e.contrato_id where e.id = $1`,
      [id],
    );
    if (!ext) throw new BadRequestException('Extração não encontrada');
    garantirRegional(usuario, ext.cd_regional);

    let evento = ext.payload.evento;
    if (aprovar && eventoEditado) {
      const r = EventoExtraidoSchema.safeParse({ ...evento, ...(eventoEditado as object) });
      if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      evento = r.data;
    }
    let dtEfeito: string | null, dtFim: string | null;
    try {
      dtEfeito = parseDataBR(evento.dt_efeito);
      dtFim = parseDataBR(evento.dt_fim ?? null);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    if (aprovar && evento.tipo === 'SUSPENSAO' && dtFim && dtEfeito && dtFim < dtEfeito) {
      throw new BadRequestException('Fim da suspensão anterior ao início');
    }
    if (aprovar && evento.tipo === 'ADITIVO_VALOR' && !evento.vl_delta) throw new BadRequestException('Aditivo sem valor');

    await this.db.transaction(async (tx) => {
      const upd = await tx.query(
        `update auditoria.extracao_ia set status = $2, revisado_por = $3, revisado_em = now(),
                payload = jsonb_set(payload, '{evento}', $4::jsonb)
          where id = $1 and status = 'PENDENTE'`,
        [id, aprovar ? 'APROVADA' : 'REJEITADA', usuario.id, JSON.stringify(evento)],
      );
      if (upd.rowCount === 0) throw new ConflictException('Esta extração já foi revisada por outra pessoa');
      if (!aprovar) return;
      const descricao =
        evento.tipo === 'SUSPENSAO'
          ? `Suspensão de ${evento.dt_efeito} a ${evento.dt_fim}`
          : evento.tipo === 'ENCERRAMENTO'
            ? `Encerramento antecipado (assinado em ${evento.dt_efeito}); data de corte ${evento.dt_fim}`
            : `Aditivo nº ${evento.nr_aditivo}: acréscimo de R$ ${evento.vl_delta?.toFixed(2)} (assinado em ${evento.dt_efeito})`;
      await tx.query(
        `insert into auditoria.evento_contratual
           (contrato_id, tipo, dt_efeito, dt_fim, vl_delta, nr_aditivo, descricao, data_inferida, fonte_tipo, fonte_ref, clausula_literal)
         values ($1,$2,$3,$4,$5,$6,$7,false,'EXTRACAO_IA',$8,$9) on conflict do nothing`,
        [ext.contrato_id, evento.tipo, dtEfeito, dtFim, evento.vl_delta ?? 0, evento.nr_aditivo ?? null,
         `${descricao} — validado por ${usuario.nome}`, `extracao_ia:${ext.id}`, evento.trecho_literal],
      );
    });

    const auditoria = aprovar ? await this.auditoria.reauditar(ext.contrato_id) : null;
    return { id, status: aprovar ? 'APROVADA' : 'REJEITADA', auditoria };
  }
}
