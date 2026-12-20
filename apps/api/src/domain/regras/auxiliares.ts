import { Centavos } from '../dinheiro';
import { Lancamento, Medicao } from '../tipos';

export interface FaturamentoBoletim {
  medicao: Medicao;
  lancamentos: Lancamento[];
  qtdLiquida: number;
  valorLiquidoCentavos: Centavos;
  nrDocs: string[];
}

/** Agrupa lançamentos por boletim, já líquidos de estornos. */
export function faturamentoPorBoletim(medicoes: Medicao[], lancamentos: Lancamento[]): FaturamentoBoletim[] {
  return medicoes.map((medicao) => {
    const ls = lancamentos.filter((l) => l.idBoletimRef === medicao.idBoletim);
    return {
      medicao,
      lancamentos: ls,
      qtdLiquida: Math.round(ls.reduce((a, l) => a + l.qtd, 0) * 1000) / 1000,
      valorLiquidoCentavos: ls.reduce((a, l) => a + l.vlTotalCentavos, 0),
      nrDocs: [...new Set(ls.map((l) => l.nrDocMiro))],
    };
  });
}

export const fmtQtd = (q: number) => q.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
