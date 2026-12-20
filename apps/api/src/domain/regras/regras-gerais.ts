import { localizarClausula } from '../clausulas';
import { paraBR } from '../datas';
import { aplicarDeflator, formatarBp, formatarBRL, multiplicar } from '../dinheiro';
import { precoVigente } from '../lpu';
import { calcularSaldo } from '../saldo';
import { resolverEstado, tetoNaData } from '../vigencia';
import { faturamentoPorBoletim, fmtQtd } from './auxiliares';
import { ContextoAuditoria, ExcecaoProposta, Regra } from './regra';

/**
 * R01 — Vigência na competência.
 * Resolve o estado do contrato na DATA DE EXECUÇÃO do serviço (não na emissão
 * da nota). Faturamento residual após encerramento é permitido quando a
 * execução ocorreu até a data de corte.
 */
export const regraVigenciaNaCompetencia: Regra = {
  codigo: 'R01_VIGENCIA',
  descricao: 'Serviço executado fora da vigência, durante suspensão ou após a data de corte',
  avaliar(ctx: ContextoAuditoria): ExcecaoProposta[] {
    const out: ExcecaoProposta[] = [];
    for (const fb of faturamentoPorBoletim(ctx.medicoes, ctx.lancamentos)) {
      const { medicao } = fb;
      const estado = resolverEstado(ctx.contrato, ctx.eventos, medicao.dtExecucao);
      if (estado.status === 'VIGENTE') continue;

      const preco = precoVigente(ctx.precos, medicao.cdItem, medicao.dtExecucao).preco;
      const valorMedido = preco ? multiplicar(medicao.qtd, preco.vlUnitarioCentavos) : 0;
      const impacto = fb.valorLiquidoCentavos > 0 ? fb.valorLiquidoCentavos : valorMedido;

      const mapa = {
        NAO_INICIADO: { tipo: 'EXECUCAO_FORA_VIGENCIA', chaves: ['VIGENCIA', 'VIGORARA'], tipos: ['CONTRATO'] },
        EXPIRADO: { tipo: 'EXECUCAO_FORA_VIGENCIA', chaves: ['VIGENCIA', 'VIGORARA', 'PRORROGA'], tipos: ['TERMO_PRORROGACAO', 'CONTRATO'] },
        SUSPENSO: { tipo: 'EXECUCAO_DURANTE_SUSPENSAO', chaves: ['SUSPENS'], tipos: ['TERMO_SUSPENSAO'] },
        ENCERRADO: { tipo: 'EXECUCAO_POS_ENCERRAMENTO', chaves: ['DATA DE CORTE', 'ENCERRAMENTO'], tipos: ['TERMO_ENCERRAMENTO'] },
      } as const;
      const cfg = mapa[estado.status];

      out.push({
        chaveDedup: `R01:${ctx.contrato.cdContrato}:${medicao.idBoletim}`,
        tipo: cfg.tipo,
        severidade: 'ALTA',
        regraCodigo: this.codigo,
        titulo: `Boletim ${medicao.idBoletim} executado em ${paraBR(medicao.dtExecucao)} com contrato ${estado.status}`,
        idBoletim: medicao.idBoletim,
        nrDocMiro: fb.nrDocs.join(', ') || null,
        competencia: medicao.dtExecucao,
        vlEsperadoCentavos: 0,
        vlCobradoCentavos: fb.valorLiquidoCentavos,
        vlImpactoCentavos: impacto,
        eventoId: estado.eventoDeterminante?.id ?? null,
        clausula: localizarClausula(ctx.anexos, [...cfg.chaves], [...cfg.tipos]),
        memoria: {
          formula: 'estado = resolverEstado(eventos, dt_execucao_servico); remunerável apenas se estado = VIGENTE',
          entradas: {
            dt_execucao_servico: medicao.dtExecucao,
            dt_inicio: estado.dtInicio,
            dt_fim_vigente: estado.dtFimVigente,
            dt_corte: estado.dtCorte,
            versao_contratual: estado.versao,
          },
          passos: [
            { descricao: 'Competência (data de execução do serviço)', valor: paraBR(medicao.dtExecucao) },
            { descricao: 'Início da vigência', valor: paraBR(estado.dtInicio) },
            { descricao: 'Fim vigente (com prorrogações)', valor: paraBR(estado.dtFimVigente) },
            { descricao: 'Data de corte (encerramento)', valor: paraBR(estado.dtCorte) },
            { descricao: 'Estado resolvido na competência', valor: estado.status },
            { descricao: 'Valor faturado líquido do boletim', valor: formatarBRL(fb.valorLiquidoCentavos) },
            { descricao: 'Valor remunerável', valor: formatarBRL(0) },
          ],
          conclusao: `${estado.motivo} Impacto: ${formatarBRL(impacto)}.`,
        },
      });
    }
    return out;
  },
};

/** R02 — Preço unitário cobrado x LPU vigente na competência. */
export const regraPrecoUnitario: Regra = {
  codigo: 'R02_PRECO_LPU',
  descricao: 'Preço unitário faturado diferente da LPU vigente na data de execução',
  avaliar(ctx) {
    const out: ExcecaoProposta[] = [];
    const medicoes = new Map(ctx.medicoes.map((m) => [m.idBoletim, m]));
    for (const l of ctx.lancamentos) {
      if (l.tpMovimento !== 'FATURA' || !l.idBoletimRef) continue;
      const m = medicoes.get(l.idBoletimRef);
      if (!m) continue;
      const { preco, historico } = precoVigente(ctx.precos, m.cdItem, m.dtExecucao);
      if (!preco) continue; // sem preço vigente: coberto pela regra de vigência
      const diff = l.vlUnitarioCentavos - preco.vlUnitarioCentavos;
      if (diff <= ctx.politica.toleranciaPrecoCentavos) continue;

      const esperado = multiplicar(l.qtd, preco.vlUnitarioCentavos);
      const impacto = l.vlTotalCentavos - esperado;
      const precoNaEmissao = precoVigente(ctx.precos, m.cdItem, l.dtEmissao).preco;
      out.push({
        chaveDedup: `R02:${ctx.contrato.cdContrato}:${l.nrDocMiro}:${m.idBoletim}`,
        tipo: 'PRECO_DIVERGENTE',
        severidade: impacto >= 100_000 ? 'ALTA' : 'MEDIA',
        regraCodigo: this.codigo,
        titulo: `${l.nrDocMiro}: ${m.cdItem} cobrado a ${formatarBRL(l.vlUnitarioCentavos)}, LPU vigente ${formatarBRL(preco.vlUnitarioCentavos)}`,
        idBoletim: m.idBoletim,
        nrDocMiro: l.nrDocMiro,
        competencia: m.dtExecucao,
        vlEsperadoCentavos: esperado,
        vlCobradoCentavos: l.vlTotalCentavos,
        vlImpactoCentavos: impacto,
        clausula: localizarClausula(ctx.anexos, ['REAJUSTE', 'PREÇO', 'PRECOS', 'HORA TECNICA'], ['ADITIVO', 'CONTRATO']),
        memoria: {
          formula: 'impacto = qtd_faturada × (vl_unitario_cobrado − vl_unitario_LPU[dt_execucao])',
          entradas: {
            item: m.cdItem,
            dt_execucao: m.dtExecucao,
            dt_emissao_nf: l.dtEmissao,
            qtd_faturada: l.qtd,
            lpu_id_seq: preco.idSeq,
          },
          passos: [
            ...historico.map((h) => ({
              descricao: `LPU ${h.cdItem} id_seq ${h.idSeq}${h.nrAditivo ? ` (aditivo ${h.nrAditivo})` : ''}: ${paraBR(h.dtInicio)} → ${h.dtFimResolvida ? paraBR(h.dtFimResolvida) : 'em aberto'}${h.dtFimOrigem === null && h.dtFimResolvida ? ' (dt_fim NULL na origem, resolvido)' : ''}`,
              valor: formatarBRL(h.vlUnitarioCentavos),
            })),
            { descricao: `Preço vigente na competência ${paraBR(m.dtExecucao)}`, valor: formatarBRL(preco.vlUnitarioCentavos) },
            ...(precoNaEmissao && precoNaEmissao.idSeq !== preco.idSeq
              ? [{ descricao: `Atenção: preço vigente na EMISSÃO (${paraBR(l.dtEmissao)}) seria`, valor: formatarBRL(precoNaEmissao.vlUnitarioCentavos) }]
              : []),
            { descricao: 'Preço unitário cobrado', valor: formatarBRL(l.vlUnitarioCentavos) },
            { descricao: `Valor esperado (${fmtQtd(l.qtd)} × ${formatarBRL(preco.vlUnitarioCentavos)})`, valor: formatarBRL(esperado) },
            { descricao: 'Valor cobrado', valor: formatarBRL(l.vlTotalCentavos) },
          ],
          conclusao: `Cobrança acima da LPU vigente na competência. Diferença: ${formatarBRL(impacto)}.`,
        },
      });
    }
    return out;
  },
};

/** R03 — Quantidade faturada líquida (faturas − estornos) acima da medida. */
export const regraQuantidade: Regra = {
  codigo: 'R03_QUANTIDADE',
  descricao: 'Quantidade faturada líquida maior que a quantidade medida no boletim',
  avaliar(ctx) {
    return faturamentoPorBoletim(ctx.medicoes, ctx.lancamentos)
      .filter((fb) => fb.qtdLiquida > fb.medicao.qtd)
      .map((fb) => {
        const excesso = Math.round((fb.qtdLiquida - fb.medicao.qtd) * 1000) / 1000;
        const unit = fb.lancamentos.find((l) => l.tpMovimento === 'FATURA')?.vlUnitarioCentavos ?? 0;
        const impacto = multiplicar(excesso, unit);
        return {
          chaveDedup: `R03:${ctx.contrato.cdContrato}:${fb.medicao.idBoletim}`,
          tipo: 'QUANTIDADE_EXCEDENTE' as const,
          severidade: 'ALTA' as const,
          regraCodigo: this.codigo,
          titulo: `Boletim ${fb.medicao.idBoletim}: faturado ${fmtQtd(fb.qtdLiquida)} para ${fmtQtd(fb.medicao.qtd)} medidos`,
          idBoletim: fb.medicao.idBoletim,
          nrDocMiro: fb.nrDocs.join(', '),
          competencia: fb.medicao.dtExecucao,
          vlEsperadoCentavos: fb.valorLiquidoCentavos - impacto,
          vlCobradoCentavos: fb.valorLiquidoCentavos,
          vlImpactoCentavos: impacto,
          clausula: localizarClausula(ctx.anexos, ['BOLETIM', 'MEDICAO', 'FATURAMENTO']),
          memoria: {
            formula: 'excesso = Σ qtd_faturada(FATURA) − Σ qtd_faturada(ESTORNO) − qtd_medida',
            entradas: { qtd_medida: fb.medicao.qtd, qtd_liquida_faturada: fb.qtdLiquida },
            passos: [
              ...fb.lancamentos.map((l) => ({
                descricao: `${l.nrDocMiro} ${l.tpMovimento} em ${paraBR(l.dtEmissao)}`,
                valor: `${l.qtd > 0 ? '+' : ''}${fmtQtd(l.qtd)}`,
              })),
              { descricao: 'Quantidade líquida faturada', valor: fmtQtd(fb.qtdLiquida) },
              { descricao: 'Quantidade medida em campo', valor: fmtQtd(fb.medicao.qtd) },
              { descricao: 'Excesso', valor: fmtQtd(excesso) },
            ],
            conclusao: `Excesso de ${fmtQtd(excesso)} unidade(s) × ${formatarBRL(unit)} = ${formatarBRL(impacto)}.`,
          },
        };
      });
  },
};

/**
 * R04 — Deflator de SLA não aplicado.
 * A meta e a curva de deflator vêm da POLÍTICA DA CATEGORIA; a regra é geral.
 * O impacto isola apenas a parcela de SLA (preço é avaliado pela R02).
 */
export const regraSla: Regra = {
  codigo: 'R04_SLA',
  descricao: 'Faturamento sem aplicação do deflator de SLA da categoria',
  avaliar(ctx) {
    const { politica } = ctx;
    if (politica.metaSlaPct === null) return [];
    const out: ExcecaoProposta[] = [];
    for (const fb of faturamentoPorBoletim(ctx.medicoes, ctx.lancamentos)) {
      const { medicao } = fb;
      if (medicao.pctSla === null || fb.valorLiquidoCentavos <= 0) continue;
      const deflatorBp = politica.calcularDeflatorBp(medicao.pctSla);
      if (deflatorBp <= 0) continue;
      const preco = precoVigente(ctx.precos, medicao.cdItem, medicao.dtExecucao).preco;
      if (!preco) continue;
      const qtd = Math.min(fb.qtdLiquida, medicao.qtd);
      const bruto = multiplicar(qtd, preco.vlUnitarioCentavos);
      const esperado = aplicarDeflator(bruto, deflatorBp);
      const base = Math.min(fb.valorLiquidoCentavos, bruto);
      const impacto = base - esperado;
      if (impacto <= politica.toleranciaPrecoCentavos) continue;
      out.push({
        chaveDedup: `R04:${ctx.contrato.cdContrato}:${medicao.idBoletim}`,
        tipo: 'GLOSA_SLA_NAO_APLICADA',
        severidade: 'MEDIA',
        regraCodigo: this.codigo,
        titulo: `Boletim ${medicao.idBoletim}: SLA ${medicao.pctSla}% (meta ${politica.metaSlaPct}%) sem deflator de ${formatarBp(deflatorBp)}`,
        idBoletim: medicao.idBoletim,
        nrDocMiro: fb.nrDocs.join(', '),
        competencia: medicao.dtExecucao,
        vlEsperadoCentavos: esperado,
        vlCobradoCentavos: fb.valorLiquidoCentavos,
        vlImpactoCentavos: impacto,
        clausula: localizarClausula(ctx.anexos, politica.palavrasChaveSla, ['CONTRATO']),
        memoria: {
          formula: 'esperado = qtd × LPU[dt_execucao] × (1 − deflator(pct_sla)); impacto = min(cobrado, bruto) − esperado',
          entradas: {
            politica: politica.codigo,
            pct_sla_atingido: medicao.pctSla,
            meta_sla: politica.metaSlaPct,
            deflator_bp: deflatorBp,
          },
          passos: [
            { descricao: `Política da categoria (${politica.nome})`, valor: politica.descricaoDeflator },
            { descricao: 'SLA bruto atingido', valor: `${medicao.pctSla}%` },
            { descricao: 'Deflator aplicável', valor: formatarBp(deflatorBp) },
            { descricao: `Valor bruto (${fmtQtd(qtd)} × ${formatarBRL(preco.vlUnitarioCentavos)})`, valor: formatarBRL(bruto) },
            { descricao: 'Valor esperado com deflator', valor: formatarBRL(esperado) },
            { descricao: 'Valor faturado líquido', valor: formatarBRL(fb.valorLiquidoCentavos) },
          ],
          conclusao: `Deflator não aplicado no faturamento. Glosa devida: ${formatarBRL(impacto)}.`,
        },
      });
    }
    return out;
  },
};

/** R05 — Fatura sem boletim de referência (faturamento antecedeu a medição). */
export const regraFaturaSemBoletim: Regra = {
  codigo: 'R05_SEM_BOLETIM',
  descricao: 'Fatura lançada sem boletim de medição de referência',
  avaliar(ctx) {
    const boletinsFaturados = new Set(ctx.lancamentos.map((l) => l.idBoletimRef).filter(Boolean));
    const semFatura = ctx.medicoes.filter((m) => !boletinsFaturados.has(m.idBoletim));
    return ctx.lancamentos
      .filter((l) => l.tpMovimento === 'FATURA' && !l.idBoletimRef)
      .map((l) => {
        const candidatos = semFatura.filter((m) => {
          const p = precoVigente(ctx.precos, m.cdItem, m.dtExecucao).preco;
          return p && multiplicar(m.qtd, p.vlUnitarioCentavos) === l.vlTotalCentavos;
        });
        return {
          chaveDedup: `R05:${ctx.contrato.cdContrato}:${l.nrDocMiro}:${l.id}`,
          tipo: 'FATURA_SEM_BOLETIM' as const,
          severidade: 'MEDIA' as const,
          regraCodigo: this.codigo,
          titulo: `${l.nrDocMiro} (${formatarBRL(l.vlTotalCentavos)}) sem boletim de medição vinculado`,
          nrDocMiro: l.nrDocMiro,
          competencia: null,
          vlEsperadoCentavos: null,
          vlCobradoCentavos: l.vlTotalCentavos,
          vlImpactoCentavos: l.vlTotalCentavos,
          clausula: localizarClausula(ctx.anexos, ['BOLETIM', 'FATURAMENTO']),
          memoria: {
            formula: 'id_boletim_ref IS NULL → valor em risco até conciliação com boletim aprovado',
            entradas: { nr_doc_miro: l.nrDocMiro, dt_emissao_nf: l.dtEmissao, qtd_faturada: l.qtd },
            passos: [
              { descricao: 'Valor da fatura sem lastro de medição', valor: formatarBRL(l.vlTotalCentavos) },
              ...(candidatos.length
                ? candidatos.map((m) => ({
                    descricao: `Boletim candidato à conciliação: ${m.idBoletim} (execução ${paraBR(m.dtExecucao)}, qtd ${fmtQtd(m.qtd)})`,
                    valor: 'mesmo valor',
                  }))
                : [{ descricao: 'Boletins candidatos à conciliação', valor: 'nenhum' }]),
            ],
            conclusao: candidatos.length
              ? `Provável correspondência com ${candidatos.map((c) => c.idBoletim).join(', ')}; confirmar vínculo no SAP.`
              : 'Nenhum boletim compatível encontrado; valor integral em risco.',
          },
        };
      });
  },
};

/** R06 — Saldo contratual excedido (com estornos retroativos compensados). */
export const regraSaldo: Regra = {
  codigo: 'R06_SALDO',
  descricao: 'Faturamento acumulado acima do teto vigente (inicial + aditivos)',
  avaliar(ctx) {
    const posicao = calcularSaldo(
      ctx.lancamentos,
      (d) => tetoNaData(ctx.contrato, ctx.eventos, d),
      ctx.dataReferencia,
    );
    return posicao.documentos
      .filter((d) => d.excedenteCentavos > 0)
      .map((d) => ({
        chaveDedup: `R06:${ctx.contrato.cdContrato}:${d.nrDocMiro}`,
        tipo: 'SALDO_EXCEDIDO' as const,
        severidade: 'ALTA' as const,
        regraCodigo: this.codigo,
        titulo: `${d.nrDocMiro} ultrapassa o teto contratual em ${formatarBRL(d.excedenteCentavos)}`,
        nrDocMiro: d.nrDocMiro,
        competencia: d.dtReferencia,
        vlEsperadoCentavos: d.valorLiquidoCentavos - d.excedenteCentavos,
        vlCobradoCentavos: d.valorLiquidoCentavos,
        vlImpactoCentavos: d.excedenteCentavos,
        clausula: localizarClausula(ctx.anexos, ['VALOR GLOBAL', 'TETO', 'ACRESCIMO'], ['ADITIVO', 'CONTRATO']),
        memoria: {
          formula: 'acumulado = Σ (faturas − estornos) por documento, em ordem de emissão; excedente = min(líquido_doc, acumulado − teto[dt])',
          entradas: { teto_na_data: d.tetoCentavos / 100, acumulado: d.acumuladoCentavos / 100 },
          passos: [
            ...posicao.documentos
              .filter((x) => x.dtReferencia <= d.dtReferencia)
              .map((x) => ({
                descricao: `${x.nrDocMiro} (${paraBR(x.dtReferencia)})${x.valorEstornadoCentavos ? ` — fatura ${formatarBRL(x.valorFaturadoCentavos)}, estorno ${formatarBRL(x.valorEstornadoCentavos)}` : ''} · acumulado ${formatarBRL(x.acumuladoCentavos)}`,
                valor: formatarBRL(x.valorLiquidoCentavos),
              })),
            { descricao: `Teto vigente em ${paraBR(d.dtReferencia)}`, valor: formatarBRL(d.tetoCentavos) },
            { descricao: 'Excedente atribuído a este documento', valor: formatarBRL(d.excedenteCentavos) },
          ],
          conclusao: `Faturamento sem saldo contratual. Excedente: ${formatarBRL(d.excedenteCentavos)}.`,
        },
      }));
  },
};

export const REGRAS_GERAIS: Regra[] = [
  regraVigenciaNaCompetencia,
  regraPrecoUnitario,
  regraQuantidade,
  regraSla,
  regraFaturaSemBoletim,
  regraSaldo,
];
