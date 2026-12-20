import { DataISO, dentroDoIntervalo, somarDias } from './datas';
import { PrecoLpu } from './tipos';

/**
 * Resolve a vigência dos preços unitários da origem, que não tem FK e pode
 * deixar dt_fim_vigencia NULL mesmo após um novo reajuste.
 * Regra: o preço vale até a véspera do próximo preço do mesmo item
 * (ou até o dt_fim da origem, o que vier primeiro).
 */
export function resolverVigenciasLpu(precos: Omit<PrecoLpu, 'dtFimResolvida'>[]): PrecoLpu[] {
  const porItem = new Map<string, Omit<PrecoLpu, 'dtFimResolvida'>[]>();
  for (const p of precos) {
    const lista = porItem.get(p.cdItem) ?? [];
    lista.push(p);
    porItem.set(p.cdItem, lista);
  }
  const resultado: PrecoLpu[] = [];
  for (const lista of porItem.values()) {
    lista.sort((a, b) => (a.dtInicio === b.dtInicio ? a.idSeq - b.idSeq : a.dtInicio < b.dtInicio ? -1 : 1));
    lista.forEach((p, i) => {
      const proximo = lista[i + 1];
      const limite = proximo ? somarDias(proximo.dtInicio, -1) : null;
      let fim = p.dtFimOrigem;
      let sobreposicaoCorrigida = false;
      if (limite && (fim === null || fim > limite)) {
        sobreposicaoCorrigida = fim !== null;
        fim = limite;
      }
      resultado.push({ ...p, dtFimResolvida: fim, sobreposicaoCorrigida });
    });
  }
  return resultado;
}

export interface ResultadoPreco {
  preco: PrecoLpu | null;
  historico: PrecoLpu[];
}

/** Preço vigente para o item na data de COMPETÊNCIA (execução), nunca na data de emissão. */
export function precoVigente(precos: PrecoLpu[], cdItem: string, competencia: DataISO): ResultadoPreco {
  const historico = precos
    .filter((p) => p.cdItem === cdItem)
    .sort((a, b) => (a.dtInicio < b.dtInicio ? -1 : 1));
  const preco = historico.find((p) => dentroDoIntervalo(competencia, p.dtInicio, p.dtFimResolvida)) ?? null;
  return { preco, historico };
}
