import { DataISO } from './datas';
import { Centavos } from './dinheiro';
import { Lancamento } from './tipos';

export interface DocumentoConsolidado {
  nrDocMiro: string;
  dtReferencia: DataISO;          // emissão da FATURA original do documento
  valorFaturadoCentavos: Centavos;
  valorEstornadoCentavos: Centavos; // negativo
  valorLiquidoCentavos: Centavos;
  acumuladoCentavos: Centavos;
  tetoCentavos: Centavos;
  excedenteCentavos: Centavos;    // quanto este documento ultrapassou o teto
  lancamentos: string[];
}

export interface PosicaoSaldo {
  tetoAtualCentavos: Centavos;
  consumidoCentavos: Centavos;
  saldoCentavos: Centavos;
  percentualConsumido: number;
  documentos: DocumentoConsolidado[];
}

/**
 * Controle de saldo determinístico.
 *
 * Um ESTORNO sob o mesmo nr_doc_miro é tratado como correção RETROATIVA do
 * documento original: é compensado na data da fatura que ele corrige. Assim,
 * um estorno posterior "desfaz" o excesso daquela fatura, e não abre saldo
 * artificial para faturas emitidas no intervalo.
 *
 * @param tetoEm função que devolve o teto vigente numa data (aditivos com efeito).
 */
export function calcularSaldo(
  lancamentos: Lancamento[],
  tetoEm: (data: DataISO) => Centavos,
  dataPosicao: DataISO,
): PosicaoSaldo {
  const porDoc = new Map<string, Lancamento[]>();
  for (const l of lancamentos) {
    const lista = porDoc.get(l.nrDocMiro) ?? [];
    lista.push(l);
    porDoc.set(l.nrDocMiro, lista);
  }

  const docs = [...porDoc.entries()].map(([nrDocMiro, ls]) => {
    const faturas = ls.filter((l) => l.tpMovimento === 'FATURA');
    const datas = (faturas.length ? faturas : ls).map((l) => l.dtEmissao).sort();
    const faturado = faturas.reduce((a, l) => a + l.vlTotalCentavos, 0);
    const estornado = ls.filter((l) => l.tpMovimento === 'ESTORNO').reduce((a, l) => a + l.vlTotalCentavos, 0);
    return { nrDocMiro, dtReferencia: datas[0], faturado, estornado, ids: ls.map((l) => l.id) };
  });
  docs.sort((a, b) =>
    a.dtReferencia === b.dtReferencia ? a.nrDocMiro.localeCompare(b.nrDocMiro) : a.dtReferencia < b.dtReferencia ? -1 : 1,
  );

  let acumulado = 0;
  const documentos: DocumentoConsolidado[] = docs.map((d) => {
    const liquido = d.faturado + d.estornado;
    acumulado += liquido;
    const teto = tetoEm(d.dtReferencia);
    // Excedente atribuído a ESTE documento: a parte do seu valor líquido que ficou acima do teto.
    return {
      nrDocMiro: d.nrDocMiro,
      dtReferencia: d.dtReferencia,
      valorFaturadoCentavos: d.faturado,
      valorEstornadoCentavos: d.estornado,
      valorLiquidoCentavos: liquido,
      acumuladoCentavos: acumulado,
      tetoCentavos: teto,
      excedenteCentavos: acumulado > teto ? Math.min(Math.max(liquido, 0), acumulado - teto) : 0,
      lancamentos: d.ids,
    };
  });

  const tetoAtual = tetoEm(dataPosicao);
  return {
    tetoAtualCentavos: tetoAtual,
    consumidoCentavos: acumulado,
    saldoCentavos: tetoAtual - acumulado,
    percentualConsumido: tetoAtual > 0 ? Math.round((acumulado / tetoAtual) * 10_000) / 100 : 0,
    documentos,
  };
}
