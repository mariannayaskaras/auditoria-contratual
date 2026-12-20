import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { PoolClient } from 'pg';
import { DatabaseService } from '../../database/database.service';
import { localizarClausula } from '../../domain/clausulas';
import { parseDataBR } from '../../domain/datas';
import { resolverVigenciasLpu } from '../../domain/lpu';
import { Anexo } from '../../domain/tipos';
import { AuditoriaService, ResumoReauditoria } from '../auditoria/auditoria.service';
import { ExtractionService, ResumoExtracao } from '../extraction/extraction.service';

const sha = (v: unknown) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

const NOMES_REGIONAIS: Record<string, string> = { SUL: 'Regional Sul', SUDESTE: 'Regional Sudeste', NORDESTE: 'Regional Nordeste' };

interface MestreRow {
  cd_contrato: string;
  cd_categoria: string;
  cd_regional: string;
  dt_inicio_orig: string;
  dt_fim_orig: string;
  dt_prorrogacao_fim: string | null;
  vl_teto_inicial: string;
  vl_aditivo_1: string | null;
  vl_aditivo_2: string | null;
  ds_obs_juridica: string | null;
}

export interface RelatorioIngestao {
  contratos: number;
  rejeitados: { cd_contrato: string; motivo: string }[];
  eventosNovos: number;
  precos: number;
  medicoes: number;
  lancamentos: number;
  extracao: ResumoExtracao;
  auditoria: ResumoReauditoria[];
}

/**
 * Consolida as tabelas de ORIGEM (somente leitura) na camada de domínio.
 * Idempotente: pode rodar N vezes (chaves naturais + upsert / do nothing).
 */
@Injectable()
export class IngestionService {
  private readonly log = new Logger(IngestionService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly auditoria: AuditoriaService,
    private readonly extracao: ExtractionService,
  ) {}

  async executar(): Promise<RelatorioIngestao> {
    const rel = await this.db.transaction((tx) => this.consolidar(tx));
    const extracao = await this.extracao.processarIncremental();
    const contratos = await this.db.query<{ id: string }>('select id from auditoria.contrato order by cd_contrato');
    const auditoria: ResumoReauditoria[] = [];
    for (const c of contratos) auditoria.push(await this.auditoria.reauditar(c.id));
    this.log.log(`Ingestão concluída: ${rel.contratos} contratos, ${rel.rejeitados.length} rejeitados`);
    return { ...rel, extracao, auditoria };
  }

  private async consolidar(tx: PoolClient): Promise<Omit<RelatorioIngestao, 'extracao' | 'auditoria'>> {
    const rejeitados: RelatorioIngestao['rejeitados'] = [];
    let eventosNovos = 0;

    const anexosPorContrato = new Map<string, Anexo[]>();
    for (const a of (await tx.query(`select id_anexo, cd_contrato, tp_documento, nm_arquivo, dt_upload, coalesce(conteudo_extraido_txt,'') conteudo from origem.tb_anexos_ged`)).rows) {
      const lista = anexosPorContrato.get(a.cd_contrato) ?? [];
      lista.push({ idAnexo: a.id_anexo, tpDocumento: a.tp_documento, nmArquivo: a.nm_arquivo, dtUpload: a.dt_upload, conteudo: a.conteudo });
      anexosPorContrato.set(a.cd_contrato, lista);
    }

    const mestre = (await tx.query<MestreRow>('select * from origem.tb_contratos_mestre order by cd_contrato')).rows;
    const ids = new Map<string, string>();

    for (const m of mestre) {
      let dtInicio: string | null, dtFim: string | null, dtProrrog: string | null;
      try {
        dtInicio = parseDataBR(m.dt_inicio_orig);
        dtFim = parseDataBR(m.dt_fim_orig);
        dtProrrog = parseDataBR(m.dt_prorrogacao_fim);
        if (!dtInicio || !dtFim) throw new Error('datas de vigência ausentes');
        if (dtFim < dtInicio) throw new Error('dt_fim_orig anterior a dt_inicio_orig');
      } catch (e) {
        rejeitados.push({ cd_contrato: m.cd_contrato, motivo: (e as Error).message });
        continue; // linha inválida não interrompe o lote; fica no relatório
      }

      await tx.query(
        `insert into auditoria.regional (cd_regional, nome) values ($1,$2) on conflict do nothing`,
        [m.cd_regional, NOMES_REGIONAIS[m.cd_regional] ?? m.cd_regional],
      );
      const { rows } = await tx.query<{ id: string }>(
        `insert into auditoria.contrato (cd_contrato, cd_categoria, cd_regional, dt_inicio, dt_fim_original, vl_teto_inicial, hash_origem)
         values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (cd_contrato) do update set cd_categoria = excluded.cd_categoria, cd_regional = excluded.cd_regional,
           dt_inicio = excluded.dt_inicio, dt_fim_original = excluded.dt_fim_original, vl_teto_inicial = excluded.vl_teto_inicial,
           hash_origem = excluded.hash_origem, ingerido_em = now()
         returning id`,
        [m.cd_contrato, m.cd_categoria, m.cd_regional, dtInicio, dtFim, m.vl_teto_inicial, sha(m)],
      );
      const contratoId = rows[0].id;
      ids.set(m.cd_contrato, contratoId);
      const anexos = anexosPorContrato.get(m.cd_contrato) ?? [];
      const clausula = (chaves: string[], tipos: string[]) => localizarClausula(anexos, chaves, tipos)?.trecho ?? null;

      const eventos = [
        {
          tipo: 'ORIGINAL', dt: dtInicio, descricao: `Contrato original: vigência ${m.dt_inicio_orig} a ${m.dt_fim_orig}`,
          ref: 'tb_contratos_mestre:dt_inicio_orig', inferida: false, clausula: clausula(['VIGENCIA', 'VIGORARA'], ['CONTRATO']),
        },
        ...[m.vl_aditivo_1, m.vl_aditivo_2].flatMap((vl, i) =>
          vl && Number(vl) !== 0
            ? [{
                tipo: 'ADITIVO_VALOR', dt: dtInicio, vl, nr: i + 1, inferida: true,
                descricao: `Aditivo nº ${i + 1}: acréscimo de R$ ${vl} (data não informada na origem; pendente de confirmação via GED)`,
                ref: `tb_contratos_mestre:vl_aditivo_${i + 1}`, clausula: null,
              }]
            : [],
        ),
        // A origem SOBRESCREVE dt_prorrogacao_fim. Guardar o valor na chave preserva cada
        // valor observado como um evento distinto: o histórico deixa de se perder.
        ...(dtProrrog && dtProrrog > dtFim
          ? [{
              tipo: 'PRORROGACAO', dt: dtFim, novaDtFim: dtProrrog, inferida: true,
              descricao: `Prorrogação de prazo até ${m.dt_prorrogacao_fim} (sem acréscimo de valor)`,
              ref: `tb_contratos_mestre:dt_prorrogacao_fim:${dtProrrog}`, clausula: clausula(['PRORROGA'], ['TERMO_PRORROGACAO']),
            }]
          : []),
      ];

      for (const ev of eventos) {
        const r = await tx.query(
          `insert into auditoria.evento_contratual
             (contrato_id, tipo, dt_efeito, vl_delta, nova_dt_fim, nr_aditivo, descricao, data_inferida, fonte_tipo, fonte_ref, clausula_literal)
           values ($1,$2,$3,$4,$5,$6,$7,$8,'ORIGEM_MESTRE',$9,$10) on conflict do nothing`,
          [contratoId, ev.tipo, ev.dt, 'vl' in ev ? ev.vl : 0, 'novaDtFim' in ev ? ev.novaDtFim : null,
           'nr' in ev ? ev.nr : null, ev.descricao, ev.inferida, ev.ref, ev.clausula],
        );
        eventosNovos += r.rowCount ?? 0;
      }
    }

    // LPU: resolve dt_fim NULL por item e registra reajustes como eventos da linha do tempo.
    const lpu = (await tx.query('select * from origem.tb_itens_lpu_origem order by cd_contrato, id_seq')).rows;
    let precos = 0;
    for (const [cd, contratoId] of ids) {
      const doContrato = lpu.filter((p) => p.cd_contrato === cd);
      const resolvidos = resolverVigenciasLpu(
        doContrato.map((p) => ({
          idSeq: Number(p.id_seq), cdItem: p.cd_item_servico, vlUnitarioCentavos: 0,
          dtInicio: p.dt_inicio_vigencia, dtFimOrigem: p.dt_fim_vigencia, nrAditivo: p.nr_aditivo_origem,
        })),
      );
      const anexos = anexosPorContrato.get(cd) ?? [];
      for (const r of resolvidos) {
        const p = doContrato.find((x) => Number(x.id_seq) === r.idSeq)!;
        await tx.query(
          `insert into auditoria.preco_lpu (id_seq_origem, contrato_id, cd_item_servico, vl_unitario, dt_inicio_vigencia, dt_fim_vigencia_origem, dt_fim_vigencia_resolvida, nr_aditivo)
           values ($1,$2,$3,$4,$5,$6,$7,$8)
           on conflict (id_seq_origem) do update set vl_unitario = excluded.vl_unitario, dt_inicio_vigencia = excluded.dt_inicio_vigencia,
             dt_fim_vigencia_origem = excluded.dt_fim_vigencia_origem, dt_fim_vigencia_resolvida = excluded.dt_fim_vigencia_resolvida`,
          [r.idSeq, contratoId, r.cdItem, p.vl_unitario, r.dtInicio, r.dtFimOrigem, r.dtFimResolvida, r.nrAditivo],
        );
        precos++;
        if (r.nrAditivo != null) {
          const ev = await tx.query(
            `insert into auditoria.evento_contratual (contrato_id, tipo, dt_efeito, nr_aditivo, descricao, fonte_tipo, fonte_ref, clausula_literal)
             values ($1,'REAJUSTE_LPU',$2,$3,$4,'ORIGEM_LPU',$5,$6) on conflict do nothing`,
            [contratoId, r.dtInicio, r.nrAditivo, `Reajuste de LPU (aditivo ${r.nrAditivo}): ${r.cdItem} passa a R$ ${p.vl_unitario}`,
             `tb_itens_lpu_origem:${r.idSeq}`, localizarClausula(anexos, ['REAJUSTE'], ['ADITIVO'])?.trecho ?? null],
          );
          eventosNovos += ev.rowCount ?? 0;
        }
      }
    }

    const med = await tx.query(
      `insert into auditoria.medicao (id_boletim, contrato_id, cd_item_servico, dt_execucao, dt_aprovacao, qtd_medida, pct_sla)
       select m.id_boletim, c.id, m.cd_item_servico, m.dt_execucao_servico, m.dt_aprovacao_campo, m.qtd_medida, m.pct_sla_atingido
         from origem.tb_medicoes_campo m join auditoria.contrato c on c.cd_contrato = m.cd_contrato
       on conflict (id_boletim) do update set dt_aprovacao = excluded.dt_aprovacao, qtd_medida = excluded.qtd_medida, pct_sla = excluded.pct_sla`,
    );

    // SAP não tem PK: a chave é o hash da linha + ordinal entre linhas idênticas.
    // ESTORNO chega positivo e é normalizado para NEGATIVO.
    const lanc = await tx.query(
      `insert into auditoria.lancamento_financeiro
         (chave_origem, nr_doc_miro, contrato_id, id_boletim_ref, tp_movimento, dt_emissao, qtd, vl_unitario, vl_total)
       select encode(sha256(convert_to(concat_ws('|', f.nr_doc_miro, f.cd_contrato, f.id_boletim_ref, f.tp_movimento, f.dt_emissao_nf,
                f.qtd_faturada, f.vl_unitario_cobrado, f.vl_total_movimento, f.ordinal), 'UTF8')), 'hex'),
              f.nr_doc_miro, c.id, f.id_boletim_ref, f.tp_movimento, f.dt_emissao_nf,
              case when f.tp_movimento = 'ESTORNO' then -abs(f.qtd_faturada) else f.qtd_faturada end,
              f.vl_unitario_cobrado,
              case when f.tp_movimento = 'ESTORNO' then -abs(f.vl_total_movimento) else f.vl_total_movimento end
         from (select s.*, row_number() over (partition by s.nr_doc_miro, s.cd_contrato, s.id_boletim_ref, s.tp_movimento, s.dt_emissao_nf,
                        s.qtd_faturada, s.vl_unitario_cobrado, s.vl_total_movimento) as ordinal
                 from origem.tb_faturas_sap s) f
         join auditoria.contrato c on c.cd_contrato = f.cd_contrato
       on conflict (chave_origem) do nothing`,
    );

    return {
      contratos: ids.size,
      rejeitados,
      eventosNovos,
      precos,
      medicoes: med.rowCount ?? 0,
      lancamentos: lanc.rowCount ?? 0,
    };
  }
}
