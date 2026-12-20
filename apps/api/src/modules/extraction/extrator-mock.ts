/**
 * Extrator determinístico (regex) usado como resposta do provedor MOCK.
 * Simula a saída estruturada que o Gemini devolveria com o mesmo esquema,
 * permitindo rodar o pipeline completo sem chave de API.
 */
export interface EventoExtraido {
  tipo: 'SUSPENSAO' | 'ENCERRAMENTO' | 'ADITIVO_VALOR';
  dt_efeito: string;
  dt_fim?: string | null;
  vl_delta?: number | null;
  nr_aditivo?: number | null;
  trecho_literal: string;
  confianca: number;
}

const DATA = '(\\d{2}/\\d{2}/\\d{4})';
const ORDINAIS: Record<string, number> = { PRIMEIRO: 1, SEGUNDO: 2, TERCEIRO: 3, QUARTO: 4, QUINTO: 5 };

/** Frase que contém o índice: termina em ponto seguido de espaço/fim (ignora "100.000,00"). */
const frase = (texto: string, idx: number) => {
  const ini = Math.max(texto.lastIndexOf('\n', idx), texto.lastIndexOf('. ', idx) + 1, 0);
  const m = /\.(\s|$)/.exec(texto.slice(idx));
  const fim = m ? idx + m.index + 1 : texto.length;
  return texto.slice(ini, fim).trim();
};

const valorBR = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

export function extrairEventosMock(texto: string): { eventos: EventoExtraido[] } {
  const eventos: EventoExtraido[] = [];
  const assinatura = new RegExp(`assinad[oa] em ${DATA}`, 'i').exec(texto)?.[1];

  const susp = new RegExp(`suspens\\w*[^.]*?${DATA}\\s*a\\s*${DATA}`, 'i').exec(texto);
  if (susp) {
    eventos.push({ tipo: 'SUSPENSAO', dt_efeito: susp[1], dt_fim: susp[2], trecho_literal: frase(texto, susp.index), confianca: 0.93 });
  }

  const corte = new RegExp(`data de corte em ${DATA}`, 'i').exec(texto);
  if (corte) {
    eventos.push({
      tipo: 'ENCERRAMENTO',
      dt_efeito: assinatura ?? corte[1],
      dt_fim: corte[1],
      trecho_literal: frase(texto, corte.index),
      confianca: assinatura ? 0.95 : 0.8,
    });
  }

  const acrescimo = /acrescid[oa][^.]*?R\$\s*([\d.]+,\d{2})/i.exec(texto);
  if (acrescimo) {
    const ord = /(PRIMEIRO|SEGUNDO|TERCEIRO|QUARTO|QUINTO)\s+TERMO\s+ADITIVO/i.exec(texto)?.[1]?.toUpperCase();
    const nr = ord ? ORDINAIS[ord] : Number(/aditivo\s+n[ºo°]\s*(\d+)/i.exec(texto)?.[1] ?? NaN);
    eventos.push({
      tipo: 'ADITIVO_VALOR',
      dt_efeito: assinatura ?? '',
      vl_delta: valorBR(acrescimo[1]),
      nr_aditivo: Number.isFinite(nr) ? nr : null,
      trecho_literal: frase(texto, acrescimo.index),
      confianca: assinatura ? 0.9 : 0.6,
    });
  }
  return { eventos };
}
