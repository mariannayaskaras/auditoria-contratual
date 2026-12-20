import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { DatabaseService } from '../../database/database.service';
import { paraBR } from '../../domain/datas';
import { formatarBRL, paraCentavos } from '../../domain/dinheiro';
import { garantirRegional, UsuarioAutenticado } from '../auth/auth.types';

export const MOTIVOS_REJEICAO = {
  FALSO_POSITIVO_REGRA: 'Falso positivo da regra',
  DADO_ORIGEM_INCORRETO: 'Dado incorreto na origem (SAP/medição)',
  EVENTO_JURIDICO_NAO_CONSIDERADO: 'Evento jurídico não considerado (aditivo, termo)',
  TOLERANCIA_ACEITAVEL: 'Diferença dentro de tolerância aceitável',
  JA_REGULARIZADO: 'Já regularizado com o fornecedor',
  OUTRO: 'Outro (descrever)',
} as const;

const versao = z.number().int().positive();
export const DecisaoSchema = z.discriminatedUnion('decisao', [
  z.object({ decisao: z.literal('CONFIRMAR'), versao, comentario: z.string().max(2000).optional() }),
  z
    .object({
      decisao: z.literal('REJEITAR'),
      versao,
      motivo: z.enum(Object.keys(MOTIVOS_REJEICAO) as [keyof typeof MOTIVOS_REJEICAO, ...(keyof typeof MOTIVOS_REJEICAO)[]]),
      comentario: z.string().max(2000).optional(),
    })
    .refine((d) => d.motivo !== 'OUTRO' || (d.comentario?.trim().length ?? 0) >= 10, {
      message: 'Para o motivo "Outro", descreva a justificativa (mínimo 10 caracteres)',
      path: ['comentario'],
    }),
]);

export const FiltroSchema = z.object({
  status: z.enum(['ABERTA', 'CONFIRMADA', 'REJEITADA', 'SUPERADA']).optional(),
  tipo: z.string().max(40).optional(),
  severidade: z.enum(['ALTA', 'MEDIA', 'BAIXA']).optional(),
  contrato: z.string().max(30).optional(),
});

export interface ExcecaoDetalhe {
  id: string;
  cd_contrato: string;
  contrato_id: string;
  cd_regional: string;
  cd_categoria: string;
  tipo: string;
  severidade: string;
  titulo: string;
  status: string;
  versao: number;
  politica: string;
  regra_codigo: string;
  id_boletim: string | null;
  nr_doc_miro: string | null;
  competencia: string | null;
  vl_esperado: string | null;
  vl_cobrado: string | null;
  vl_impacto: string;
  memoria_calculo: { formula: string; passos: { descricao: string; valor: string }[]; conclusao: string };
  clausula: { idAnexo: string; nmArquivo: string; tpDocumento: string; trecho: string } | null;
}

@Injectable()
export class ExceptionsService {
  constructor(private readonly db: DatabaseService) {}

  /** Isolamento por regional aplicado NA QUERY (não só na UI). */
  async listar(usuario: UsuarioAutenticado, filtro: z.infer<typeof FiltroSchema>) {
    const itens = await this.db.query(
      `select e.id, e.tipo, e.severidade, e.titulo, e.status, e.competencia, e.vl_impacto, e.id_boletim, e.nr_doc_miro,
              e.politica, e.regra_codigo, e.criado_em, e.atualizado_em, c.cd_contrato, c.cd_regional, c.cd_categoria
         from auditoria.excecao e join auditoria.contrato c on c.id = e.contrato_id
        where e.cd_regional = any($1)
          and ($2::text is null or e.status = $2) and ($3::text is null or e.tipo = $3)
          and ($4::text is null or e.severidade = $4) and ($5::text is null or c.cd_contrato = $5)
        order by case e.status when 'ABERTA' then 0 else 1 end,
                 case e.severidade when 'ALTA' then 0 when 'MEDIA' then 1 else 2 end, e.vl_impacto desc`,
      [usuario.regionais, filtro.status ?? null, filtro.tipo ?? null, filtro.severidade ?? null, filtro.contrato ?? null],
    );
    const [resumo] = await this.db.query(
      `select count(*) filter (where status = 'ABERTA')::int as abertas,
              count(*) filter (where status = 'CONFIRMADA')::int as confirmadas,
              count(*) filter (where status = 'REJEITADA')::int as rejeitadas,
              coalesce(sum(vl_impacto) filter (where status = 'ABERTA'), 0) as impacto_aberto,
              coalesce(sum(vl_impacto) filter (where status = 'CONFIRMADA'), 0) as impacto_confirmado
         from auditoria.excecao where cd_regional = any($1)`,
      [usuario.regionais],
    );
    return { resumo, itens };
  }

  async detalhe(usuario: UsuarioAutenticado, id: string): Promise<ExcecaoDetalhe & { decisoes: unknown[] }> {
    const e = await this.db.one<ExcecaoDetalhe>(
      `select e.*, c.cd_contrato, c.cd_categoria from auditoria.excecao e
         join auditoria.contrato c on c.id = e.contrato_id where e.id = $1`,
      [id],
    );
    if (!e) throw new NotFoundException('Recurso não encontrado');
    garantirRegional(usuario, e.cd_regional);
    const decisoes = await this.db.query(
      `select d.decisao, d.motivo_codigo, d.comentario, d.criado_em, u.nome as usuario
         from auditoria.decisao d join auditoria.usuario u on u.id = d.usuario_id
        where d.excecao_id = $1 order by d.criado_em desc`,
      [id],
    );
    return { ...e, decisoes };
  }

  /**
   * Decisão humana com LOCK OTIMISTA: o cliente envia a versão que viu.
   * Duas pessoas decidindo ao mesmo tempo → a segunda recebe 409.
   */
  async decidir(usuario: UsuarioAutenticado, id: string, entrada: z.infer<typeof DecisaoSchema>) {
    await this.detalhe(usuario, id); // valida existência + regional
    return this.db.transaction(async (tx) => {
      const novoStatus = entrada.decisao === 'CONFIRMAR' ? 'CONFIRMADA' : 'REJEITADA';
      const upd = await tx.query(
        `update auditoria.excecao set status = $1, versao = versao + 1, atualizado_em = now()
          where id = $2 and status = 'ABERTA' and versao = $3 and cd_regional = any($4)
          returning versao`,
        [novoStatus, id, entrada.versao, usuario.regionais],
      );
      if (upd.rowCount === 0) {
        throw new ConflictException('O alerta foi alterado ou decidido por outra pessoa. Recarregue para ver a versão atual.');
      }
      await tx.query(
        `insert into auditoria.decisao (excecao_id, usuario_id, decisao, motivo_codigo, comentario) values ($1,$2,$3,$4,$5)`,
        [id, usuario.id, entrada.decisao, 'motivo' in entrada ? entrada.motivo : null, entrada.comentario ?? null],
      );
      return { id, status: novoStatus, versao: upd.rows[0].versao };
    });
  }

  /** Feedback estruturado agregado: quais regras geram mais rejeição e por quê (calibração). */
  async resumoFeedback(usuario: UsuarioAutenticado) {
    return this.db.query(
      `select e.regra_codigo, d.motivo_codigo, count(*)::int as total
         from auditoria.decisao d join auditoria.excecao e on e.id = d.excecao_id
        where d.decisao = 'REJEITAR' and e.cd_regional = any($1)
        group by 1, 2 order by 3 desc`,
      [usuario.regionais],
    );
  }

  /** Texto-modelo determinístico: resposta do mock e fallback se a IA falhar. */
  minutaDeterministica(e: ExcecaoDetalhe): string {
    const impacto = formatarBRL(paraCentavos(e.vl_impacto));
    const fatos = e.memoria_calculo.passos.map((p) => `• ${p.descricao}: ${p.valor}`).join('\n');
    const clausula = e.clausula
      ? `Conforme ${e.clausula.nmArquivo}:\n"${e.clausula.trecho}"`
      : 'Conforme as disposições do contrato em referência.';
    return `ASSUNTO: Notificação de divergência contratual — ${e.cd_contrato}

REFERÊNCIA: Contrato ${e.cd_contrato}${e.nr_doc_miro ? ` · Documento(s) SAP ${e.nr_doc_miro}` : ''}${e.id_boletim ? ` · Boletim ${e.id_boletim}` : ''}${e.competencia ? ` · Competência ${paraBR(e.competencia)}` : ''}

Prezados,

Em procedimento de auditoria das medições e faturas do contrato em referência, identificamos a seguinte ocorrência: ${e.titulo}.

FATOS APURADOS
${fatos}

${e.memoria_calculo.conclusao}

FUNDAMENTAÇÃO CONTRATUAL
${clausula}

PROVIDÊNCIA SOLICITADA
Solicitamos manifestação formal no prazo de 5 (cinco) dias úteis, acompanhada da documentação comprobatória, ou a emissão de nota de crédito/estorno no valor de ${impacto}, sob pena de glosa nos próximos faturamentos.

Atenciosamente,
Gestão de Contratos — Auditoria`;
  }
}
