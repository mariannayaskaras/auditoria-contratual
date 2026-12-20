import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { DataISO, paraBR, parseDataBR } from '../../domain/datas';
import { formatarBRL } from '../../domain/dinheiro';
import { ContextoAuditoria } from '../../domain/regras/regra';
import { calcularSaldo } from '../../domain/saldo';
import { construirLinhaDoTempo, resolverEstado, tetoNaData, versaoNaCompetencia } from '../../domain/vigencia';
import { ContextoRepository } from '../auditoria/contexto.repository';
import { hojeISO } from '../auditoria/auditoria.service';
import { garantirRegional, UsuarioAutenticado } from '../auth/auth.types';

const ROTULO_STATUS: Record<string, string> = {
  VIGENTE: 'vigente',
  SUSPENSO: 'suspenso',
  ENCERRADO: 'encerrado (após a data de corte)',
  EXPIRADO: 'fora da vigência',
  NAO_INICIADO: 'ainda não iniciado',
};

@Injectable()
export class ContractsService {
  constructor(private readonly db: DatabaseService, private readonly repo: ContextoRepository) {}

  async listar(usuario: UsuarioAutenticado) {
    const contratos = await this.db.query<{ id: string; cd_contrato: string }>(
      `select c.id, c.cd_contrato, c.cd_categoria, c.cd_regional, c.dt_inicio, c.dt_fim_original, c.vl_teto_inicial,
              (select count(*)::int from auditoria.excecao e where e.contrato_id = c.id and e.status = 'ABERTA') as alertas_abertos,
              (select count(*)::int from auditoria.extracao_ia x where x.contrato_id = c.id and x.status = 'PENDENTE') as extracoes_pendentes
         from auditoria.contrato c where c.cd_regional = any($1) order by c.cd_contrato`,
      [usuario.regionais],
    );
    const hoje = hojeISO();
    return Promise.all(
      contratos.map(async (c) => {
        const ctx = await this.repo.carregar(c.id, hoje);
        const estado = resolverEstado(ctx.contrato, ctx.eventos, hoje);
        const saldo = calcularSaldo(ctx.lancamentos, (d) => tetoNaData(ctx.contrato, ctx.eventos, d), hoje);
        return {
          ...c,
          politica: ctx.politica.nome,
          status_hoje: estado.status,
          dt_fim_vigente: estado.dtFimVigente,
          teto_atual: saldo.tetoAtualCentavos / 100,
          consumido: saldo.consumidoCentavos / 100,
          saldo: saldo.saldoCentavos / 100,
          pct_consumido: saldo.percentualConsumido,
        };
      }),
    );
  }

  async carregarAutorizado(usuario: UsuarioAutenticado, cdOuId: string, data = hojeISO()) {
    const c = await this.repo.buscarContrato(cdOuId);
    if (!c) throw new NotFoundException('Recurso não encontrado');
    garantirRegional(usuario, c.cd_regional);
    return this.repo.carregar(c.id, data);
  }

  /** Linha do tempo jurídica consolidada + versão vigente na competência informada. */
  async linhaDoTempo(usuario: UsuarioAutenticado, cdOuId: string, competencia?: DataISO) {
    const hoje = hojeISO();
    const ctx = await this.carregarAutorizado(usuario, cdOuId, hoje);
    return this.montarVisao(ctx, competencia ?? hoje);
  }

  montarVisao(ctx: ContextoAuditoria, competencia: DataISO) {
    const { versoes, faixas, dtFimVigente, dtCorte } = construirLinhaDoTempo(ctx.contrato, ctx.eventos);
    const estado = resolverEstado(ctx.contrato, ctx.eventos, competencia);
    const versao = versaoNaCompetencia(versoes, competencia);
    const saldo = calcularSaldo(ctx.lancamentos, (d) => tetoNaData(ctx.contrato, ctx.eventos, d), ctx.dataReferencia);
    return {
      contrato: {
        id: ctx.contrato.id,
        cd_contrato: ctx.contrato.cdContrato,
        cd_categoria: ctx.contrato.cdCategoria,
        cd_regional: ctx.contrato.cdRegional,
        politica: { codigo: ctx.politica.codigo, nome: ctx.politica.nome, deflator: ctx.politica.descricaoDeflator },
        dt_inicio: ctx.contrato.dtInicio,
        dt_fim_original: ctx.contrato.dtFimOriginal,
        dt_fim_vigente: dtFimVigente,
        dt_corte: dtCorte,
        teto_inicial: ctx.contrato.tetoInicialCentavos / 100,
      },
      competencia,
      estado_na_competencia: { ...estado, tetoCentavos: undefined, teto: estado.tetoCentavos / 100 },
      versao_na_competencia: versao?.versao ?? null,
      versoes: versoes.map((v) => ({
        versao: v.versao,
        tipo: v.evento.tipo,
        descricao: v.evento.descricao,
        inicio: v.inicio,
        fim: v.fim,
        dt_efeito: v.evento.dtEfeito,
        dt_fim_evento: v.evento.dtFim ?? null,
        teto: v.tetoCentavos / 100,
        dt_fim_vigente: v.dtFimVigente,
        fonte_tipo: v.evento.fonteTipo,
        fonte_ref: v.evento.fonteRef,
        data_inferida: v.evento.dataInferida ?? false,
        clausula_literal: v.evento.clausulaLiteral ?? null,
      })),
      faixas,
      saldo: {
        teto_atual: saldo.tetoAtualCentavos / 100,
        consumido: saldo.consumidoCentavos / 100,
        saldo: saldo.saldoCentavos / 100,
        pct_consumido: saldo.percentualConsumido,
        documentos: saldo.documentos.map((d) => ({
          nr_doc_miro: d.nrDocMiro,
          dt_referencia: d.dtReferencia,
          faturado: d.valorFaturadoCentavos / 100,
          estornado: d.valorEstornadoCentavos / 100,
          liquido: d.valorLiquidoCentavos / 100,
          acumulado: d.acumuladoCentavos / 100,
          teto: d.tetoCentavos / 100,
          excedente: d.excedenteCentavos / 100,
        })),
      },
      precos: ctx.precos.map((p) => ({
        id_seq: p.idSeq,
        item: p.cdItem,
        valor: p.vlUnitarioCentavos / 100,
        inicio: p.dtInicio,
        fim_origem: p.dtFimOrigem,
        fim_resolvido: p.dtFimResolvida,
        nr_aditivo: p.nrAditivo,
      })),
    };
  }

  /** Contexto compacto e determinístico que alimenta o Q&A (a IA só redige sobre ele). */
  async contextoPergunta(ctx: ContextoAuditoria) {
    const hoje = ctx.dataReferencia;
    const visao = this.montarVisao(ctx, hoje);
    const alertas = await this.db.query<{ tipo: string; titulo: string; status: string; vl_impacto: string }>(
      `select tipo, titulo, status, vl_impacto from auditoria.excecao where contrato_id = $1 and status in ('ABERTA','CONFIRMADA')
        order by vl_impacto desc limit 15`,
      [ctx.contrato.id],
    );
    return { visao, alertas };
  }

  /** Resposta determinística: usada pelo mock e como fallback do Q&A. */
  respostaDeterministica(ctx: ContextoAuditoria, contexto: Awaited<ReturnType<ContractsService['contextoPergunta']>>, pergunta: string): string {
    const { visao, alertas } = contexto;
    const p = pergunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const c = visao.contrato;
    const brl = (v: number) => formatarBRL(Math.round(v * 100));
    const partes: string[] = [];

    const dataPergunta = /(\d{2}\/\d{2}\/\d{4})/.exec(pergunta)?.[1];
    if (dataPergunta) {
      try {
        const iso = parseDataBR(dataPergunta)!;
        const est = resolverEstado(ctx.contrato, ctx.eventos, iso);
        partes.push(
          `Em ${dataPergunta} o contrato ${c.cd_contrato} estava ${ROTULO_STATUS[est.status]} (versão contratual ${est.versao}). ${est.motivo} Teto vigente nessa data: ${formatarBRL(est.tetoCentavos)}.`,
        );
      } catch {
        partes.push(`Não consegui interpretar a data ${dataPergunta}.`);
      }
    }
    if (/saldo|teto|consum|valor global|gasto/.test(p)) {
      partes.push(
        `Saldo: teto atual ${brl(visao.saldo.teto_atual)} (inicial ${brl(c.teto_inicial)} + aditivos), consumido líquido ${brl(visao.saldo.consumido)} (${visao.saldo.pct_consumido}%), saldo ${brl(visao.saldo.saldo)}.${visao.saldo.saldo < 0 ? ' Atenção: faturamento acima do teto.' : ''}`,
      );
    }
    if (/vigen|prazo|prorrog|venc|termin/.test(p) && !dataPergunta) {
      partes.push(
        `Vigência: início ${paraBR(c.dt_inicio)}, fim original ${paraBR(c.dt_fim_original)}, fim vigente ${paraBR(c.dt_fim_vigente)}${c.dt_corte ? `; encerramento antecipado com data de corte ${paraBR(c.dt_corte)}` : ''}. Hoje o contrato está ${ROTULO_STATUS[visao.estado_na_competencia.status]}.`,
      );
    }
    if (/suspen/.test(p)) {
      const s = visao.versoes.filter((v) => v.tipo === 'SUSPENSAO');
      partes.push(s.length ? `Suspensões registradas: ${s.map((v) => `${paraBR(v.dt_efeito)} a ${paraBR(v.dt_fim_evento)}`).join('; ')}.` : 'Não há suspensões validadas para este contrato.');
    }
    if (/encerr|corte|rescis/.test(p)) {
      partes.push(c.dt_corte ? `Encerramento antecipado com data de corte ${paraBR(c.dt_corte)}. Serviços executados até essa data podem ser faturados depois (faturamento residual); os posteriores não são remuneráveis.` : 'Não há termo de encerramento validado.');
    }
    if (/preco|lpu|reajust|unitari|hora/.test(p)) {
      partes.push(
        `Histórico de preços (LPU): ${visao.precos.map((x) => `${x.item} ${brl(x.valor)} de ${paraBR(x.inicio)} a ${x.fim_resolvido ? paraBR(x.fim_resolvido) : 'em aberto'}`).join('; ')}. O preço aplicável é o vigente na data de execução do serviço.`,
      );
    }
    if (/alert|excec|irregular|glosa|diverg|problema|risco/.test(p) || partes.length === 0) {
      partes.push(
        alertas.length
          ? `Alertas em aberto/confirmados: ${alertas.map((a) => `${a.titulo} (${formatarBRL(Math.round(Number(a.vl_impacto) * 100))}, ${a.status.toLowerCase()})`).join('; ')}.`
          : 'Não há alertas em aberto para este contrato.',
      );
    }
    if (partes.length === 1 && !/alert|excec|irregular|glosa|diverg|problema|risco|saldo|teto|vigen|prazo|suspen|encerr|preco|lpu|reajust/.test(p) && !dataPergunta) {
      partes.unshift(`Resumo do contrato ${c.cd_contrato} (${c.politica.nome}, regional ${c.cd_regional}): vigente de ${paraBR(c.dt_inicio)} a ${paraBR(c.dt_fim_vigente)}, saldo ${brl(visao.saldo.saldo)}.`);
    }
    partes.push('Fonte: motor determinístico de auditoria (valores não calculados pela IA).');
    return partes.join('\n\n');
  }
}
