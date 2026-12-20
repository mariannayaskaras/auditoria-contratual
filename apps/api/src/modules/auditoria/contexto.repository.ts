import { Injectable } from '@nestjs/common';
import { DatabaseService, Executor } from '../../database/database.service';
import { paraCentavos } from '../../domain/dinheiro';
import { ContextoAuditoria } from '../../domain/regras/regra';
import { registroPadrao } from '../../domain/regras/registro-politicas';
import { Anexo, ContratoBase, EventoContratual, Lancamento, Medicao, PrecoLpu } from '../../domain/tipos';

const registro = registroPadrao();

export interface ContratoRow {
  id: string;
  cd_contrato: string;
  cd_categoria: string;
  cd_regional: string;
  dt_inicio: string;
  dt_fim_original: string;
  vl_teto_inicial: string;
}

/** Carrega o contexto completo de um contrato a partir da camada de domínio. */
@Injectable()
export class ContextoRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Aceita o código do contrato (CT-2025-001) ou o UUID interno. */
  async buscarContrato(cdOuId: string): Promise<ContratoRow | null> {
    return this.db.one<ContratoRow>(
      `select id, cd_contrato, cd_categoria, cd_regional, dt_inicio, dt_fim_original, vl_teto_inicial
         from auditoria.contrato where cd_contrato = $1 or id::text = $1`,
      [cdOuId],
    );
  }

  async carregar(contratoId: string, dataReferencia: string, ex?: Executor): Promise<ContextoAuditoria> {
    const q = async <T>(sql: string): Promise<T[]> =>
      ex ? ((await ex.query(sql, [contratoId])).rows as T[]) : this.db.query(sql, [contratoId]) as Promise<T[]>;

    const [c] = await q<ContratoRow>(
      `select id, cd_contrato, cd_categoria, cd_regional, dt_inicio, dt_fim_original, vl_teto_inicial
         from auditoria.contrato where id = $1`,
    );
    if (!c) throw new Error(`Contrato ${contratoId} não encontrado`);

    const contrato: ContratoBase = {
      id: c.id,
      cdContrato: c.cd_contrato,
      cdCategoria: c.cd_categoria,
      cdRegional: c.cd_regional,
      dtInicio: c.dt_inicio,
      dtFimOriginal: c.dt_fim_original,
      tetoInicialCentavos: paraCentavos(c.vl_teto_inicial),
    };

    const eventos = (await q<Record<string, string | number | boolean | null>>(
      `select * from auditoria.evento_contratual where contrato_id = $1 order by dt_efeito, criado_em`,
    )).map(
      (e): EventoContratual => ({
        id: e.id as string,
        tipo: e.tipo as EventoContratual['tipo'],
        dtEfeito: e.dt_efeito as string,
        dtFim: (e.dt_fim as string) ?? null,
        vlDeltaCentavos: paraCentavos(e.vl_delta as string),
        novaDtFim: (e.nova_dt_fim as string) ?? null,
        nrAditivo: (e.nr_aditivo as number) ?? null,
        descricao: e.descricao as string,
        dataInferida: e.data_inferida as boolean,
        fonteTipo: e.fonte_tipo as EventoContratual['fonteTipo'],
        fonteRef: e.fonte_ref as string,
        clausulaLiteral: (e.clausula_literal as string) ?? null,
      }),
    );

    const precos = (await q<Record<string, string | number | null>>(
      `select * from auditoria.preco_lpu where contrato_id = $1`,
    )).map(
      (p): PrecoLpu => ({
        idSeq: Number(p.id_seq_origem),
        cdItem: p.cd_item_servico as string,
        vlUnitarioCentavos: paraCentavos(p.vl_unitario as string),
        dtInicio: p.dt_inicio_vigencia as string,
        dtFimOrigem: (p.dt_fim_vigencia_origem as string) ?? null,
        dtFimResolvida: (p.dt_fim_vigencia_resolvida as string) ?? null,
        nrAditivo: (p.nr_aditivo as number) ?? null,
      }),
    );

    const medicoes = (await q<Record<string, string | null>>(
      `select * from auditoria.medicao where contrato_id = $1 order by dt_execucao, id_boletim`,
    )).map(
      (m): Medicao => ({
        idBoletim: m.id_boletim as string,
        cdItem: m.cd_item_servico as string,
        dtExecucao: m.dt_execucao as string,
        dtAprovacao: m.dt_aprovacao,
        qtd: Number(m.qtd_medida),
        pctSla: m.pct_sla === null ? null : Number(m.pct_sla),
      }),
    );

    const lancamentos = (await q<Record<string, string | null>>(
      `select * from auditoria.lancamento_financeiro where contrato_id = $1 order by dt_emissao, nr_doc_miro`,
    )).map(
      (l): Lancamento => ({
        id: l.id as string,
        nrDocMiro: l.nr_doc_miro as string,
        idBoletimRef: l.id_boletim_ref,
        tpMovimento: l.tp_movimento as Lancamento['tpMovimento'],
        dtEmissao: l.dt_emissao as string,
        qtd: Number(l.qtd),
        vlUnitarioCentavos: paraCentavos(l.vl_unitario as string),
        vlTotalCentavos: paraCentavos(l.vl_total as string),
      }),
    );

    // Anexos são lidos da ORIGEM (somente leitura) — texto literal dos instrumentos.
    const anexos = (await q<Record<string, string>>(
      `select a.id_anexo, a.tp_documento, a.nm_arquivo, a.dt_upload, coalesce(a.conteudo_extraido_txt,'') conteudo
         from origem.tb_anexos_ged a join auditoria.contrato c on c.cd_contrato = a.cd_contrato
        where c.id = $1 order by a.dt_upload`,
    )).map(
      (a): Anexo => ({
        idAnexo: a.id_anexo,
        tpDocumento: a.tp_documento,
        nmArquivo: a.nm_arquivo,
        dtUpload: a.dt_upload,
        conteudo: a.conteudo,
      }),
    );

    return {
      contrato,
      eventos,
      precos,
      medicoes,
      lancamentos,
      anexos,
      politica: registro.resolver(contrato.cdCategoria),
      dataReferencia,
    };
  }
}
