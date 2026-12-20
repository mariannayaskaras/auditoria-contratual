import { DataISO, maxData, minData, paraBR, somarDias } from './datas';
import { Centavos } from './dinheiro';
import { ContratoBase, EstadoContratual, EventoContratual, StatusVigencia, TipoEvento } from './tipos';

const ORDEM_TIPO: Record<TipoEvento, number> = {
  ORIGINAL: 0,
  ADITIVO_VALOR: 1,
  REAJUSTE_LPU: 2,
  PRORROGACAO: 3,
  SUSPENSAO: 4,
  ENCERRAMENTO: 5,
};

/**
 * Remove eventos SUPERADOS sem apagá-los do histórico:
 * um ADITIVO_VALOR com data inferida (vindo da coluna fixa do mestre) é
 * substituído pelo mesmo aditivo extraído do GED e validado por humano,
 * que traz a data real de assinatura.
 */
export function eventosEfetivos(eventos: EventoContratual[]): EventoContratual[] {
  const aditivosConfirmados = new Set(
    eventos
      .filter((e) => e.tipo === 'ADITIVO_VALOR' && !e.dataInferida && e.nrAditivo != null)
      .map((e) => e.nrAditivo),
  );
  return eventos
    .filter(
      (e) =>
        !(e.tipo === 'ADITIVO_VALOR' && e.dataInferida && e.nrAditivo != null && aditivosConfirmados.has(e.nrAditivo)),
    )
    .sort((a, b) =>
      a.dtEfeito === b.dtEfeito ? ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo] : a.dtEfeito < b.dtEfeito ? -1 : 1,
    );
}

/**
 * Fim de vigência considerando TODAS as prorrogações conhecidas.
 * Prorrogação estende o prazo e não altera o teto ("sem acréscimo de verba").
 */
export function fimVigente(base: ContratoBase, eventos: EventoContratual[]): DataISO {
  return (
    maxData(base.dtFimOriginal, ...eventos.filter((e) => e.tipo === 'PRORROGACAO').map((e) => e.novaDtFim)) ??
    base.dtFimOriginal
  );
}

/** Data de corte = menor data de corte entre os encerramentos conhecidos. */
export function dataDeCorte(eventos: EventoContratual[]): DataISO | null {
  return minData(...eventos.filter((e) => e.tipo === 'ENCERRAMENTO').map((e) => e.dtFim ?? e.dtEfeito));
}

/** Teto financeiro vigente na data: inicial + aditivos de valor com efeito até a data. */
export function tetoNaData(base: ContratoBase, eventos: EventoContratual[], data: DataISO): Centavos {
  return eventosEfetivos(eventos)
    .filter((e) => e.tipo === 'ADITIVO_VALOR' && e.dtEfeito <= data)
    .reduce((acc, e) => acc + e.vlDeltaCentavos, base.tetoInicialCentavos);
}

/**
 * Resolve o estado jurídico do contrato na data de COMPETÊNCIA (execução do serviço).
 *
 * Usa "tempo de validade" (valid time): um encerramento assinado depois da
 * data de corte, ou uma suspensão registrada tardiamente, valem para o período
 * a que se referem. A ordem de precedência é:
 *   NAO_INICIADO > ENCERRADO (após corte) > EXPIRADO > SUSPENSO > VIGENTE
 */
export function resolverEstado(
  base: ContratoBase,
  eventos: EventoContratual[],
  data: DataISO,
): EstadoContratual {
  const efetivos = eventosEfetivos(eventos);
  const aplicados = efetivos.filter((e) => e.dtEfeito <= data);
  const dtFim = fimVigente(base, efetivos);
  const dtCorte = dataDeCorte(efetivos);
  const teto = tetoNaData(base, efetivos, data);
  const suspensao = efetivos.find(
    (e) => e.tipo === 'SUSPENSAO' && e.dtEfeito <= data && (e.dtFim == null || data <= e.dtFim),
  );
  const encerramento = efetivos.find((e) => e.tipo === 'ENCERRAMENTO' && (e.dtFim ?? e.dtEfeito) === dtCorte);
  const prorrogacao = [...efetivos].reverse().find((e) => e.tipo === 'PRORROGACAO' && e.novaDtFim === dtFim);

  let status: StatusVigencia;
  let motivo: string;
  let determinante: EventoContratual | null = null;

  if (data < base.dtInicio) {
    status = 'NAO_INICIADO';
    motivo = `Data anterior ao início da vigência (${paraBR(base.dtInicio)}).`;
  } else if (dtCorte && data > dtCorte) {
    status = 'ENCERRADO';
    motivo = `Contrato encerrado antecipadamente; data de corte ${paraBR(dtCorte)}.`;
    determinante = encerramento ?? null;
  } else if (data > dtFim) {
    status = 'EXPIRADO';
    motivo = `Data posterior ao fim da vigência (${paraBR(dtFim)}).`;
    determinante = prorrogacao ?? null;
  } else if (suspensao) {
    status = 'SUSPENSO';
    motivo = `Contrato suspenso de ${paraBR(suspensao.dtEfeito)} a ${suspensao.dtFim ? paraBR(suspensao.dtFim) : 'data indeterminada'}.`;
    determinante = suspensao;
  } else {
    status = 'VIGENTE';
    motivo =
      data > base.dtFimOriginal
        ? `Vigente por prorrogação (fim original ${paraBR(base.dtFimOriginal)}, novo fim ${paraBR(dtFim)}).`
        : 'Vigente no prazo original.';
    determinante = data > base.dtFimOriginal ? prorrogacao ?? null : null;
  }

  return {
    data,
    status,
    dtInicio: base.dtInicio,
    dtFimVigente: dtFim,
    dtCorte,
    tetoCentavos: teto,
    versao: aplicados.length,
    eventosAplicados: aplicados.map((e) => e.id),
    eventoDeterminante: determinante,
    motivo,
  };
}

export interface VersaoContratual {
  versao: number;
  evento: EventoContratual;
  inicio: DataISO;
  fim: DataISO | null; // véspera da próxima versão; null = versão atual
  tetoCentavos: Centavos;
  dtFimVigente: DataISO;
}

export interface FaixaStatus {
  inicio: DataISO;
  fim: DataISO;
  status: StatusVigencia;
}

/**
 * Linha do tempo consolidada:
 *  - versões: cada evento, em ordem de efeito, gera uma nova versão contratual;
 *  - faixas: períodos contínuos de mesmo status (para a barra visual).
 */
export function construirLinhaDoTempo(base: ContratoBase, eventos: EventoContratual[]) {
  const efetivos = eventosEfetivos(eventos);
  const versoes: VersaoContratual[] = efetivos.map((evento, i) => {
    const proximo = efetivos[i + 1];
    const parciais = efetivos.slice(0, i + 1);
    return {
      versao: i + 1,
      evento,
      inicio: evento.dtEfeito,
      fim: proximo && proximo.dtEfeito > evento.dtEfeito ? somarDias(proximo.dtEfeito, -1) : proximo ? evento.dtEfeito : null,
      tetoCentavos: tetoNaData(base, parciais, evento.dtEfeito),
      dtFimVigente: fimVigente(base, parciais),
    };
  });

  const dtFim = fimVigente(base, efetivos);
  const dtCorte = dataDeCorte(efetivos);
  const fimEfetivo = dtCorte && dtCorte < dtFim ? dtCorte : dtFim;
  const pontos = new Set<DataISO>([base.dtInicio, somarDias(fimEfetivo, 1)]);
  for (const e of efetivos) {
    if (e.tipo === 'SUSPENSAO') {
      pontos.add(e.dtEfeito);
      if (e.dtFim) pontos.add(somarDias(e.dtFim, 1));
    }
  }
  const ordenados = [...pontos].filter((p) => p >= base.dtInicio).sort();
  const faixas: FaixaStatus[] = [];
  for (let i = 0; i < ordenados.length - 1; i++) {
    const inicio = ordenados[i];
    const fim = somarDias(ordenados[i + 1], -1);
    const { status } = resolverEstado(base, efetivos, inicio);
    const ultima = faixas[faixas.length - 1];
    if (ultima && ultima.status === status) ultima.fim = fim;
    else faixas.push({ inicio, fim, status });
  }
  return { versoes, faixas, dtFimVigente: dtFim, dtCorte };
}

/** Versão contratual vigente numa competência (última versão com efeito até a data). */
export function versaoNaCompetencia(versoes: VersaoContratual[], competencia: DataISO): VersaoContratual | null {
  return [...versoes].reverse().find((v) => v.inicio <= competencia) ?? null;
}
