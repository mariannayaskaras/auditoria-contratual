/**
 * Todo cálculo financeiro usa CENTAVOS inteiros — nunca ponto flutuante em reais.
 * numeric(15,2) * 100 cabe com folga em Number.MAX_SAFE_INTEGER (9e15).
 */
export type Centavos = number;

/** Converte string/number decimal (ex.: "1234.56" do driver pg) em centavos, sem erro de float. */
export function paraCentavos(valor: string | number | null | undefined): Centavos {
  if (valor === null || valor === undefined || valor === '') return 0;
  const s = typeof valor === 'number' ? valor.toFixed(2) : valor.trim();
  const negativo = s.startsWith('-');
  const [inteiro, frac = ''] = s.replace('-', '').split('.');
  const c = Number(inteiro) * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isFinite(c)) throw new Error(`Valor monetário inválido: "${valor}"`);
  return negativo ? -c : c;
}

/** Centavos -> string decimal "1234.56" (formato aceito por numeric no Postgres). */
export function deCentavos(c: Centavos): string {
  const neg = c < 0;
  const abs = Math.abs(c);
  return `${neg ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function formatarBRL(c: Centavos): string {
  const neg = c < 0;
  const abs = Math.abs(c);
  const inteiro = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}R$ ${inteiro},${String(abs % 100).padStart(2, '0')}`;
}

/** Quantidade (até 3 casas) x preço unitário em centavos, arredondando meio-para-cima. */
export function multiplicar(qtd: number, unitario: Centavos): Centavos {
  // qtd em milésimos para evitar float: 1.5 -> 1500
  const qtdMil = Math.round(qtd * 1000);
  return Math.round((qtdMil * unitario) / 1000);
}

/** Aplica deflator em pontos-base (500 = 5%). */
export function aplicarDeflator(valor: Centavos, deflatorBp: number): Centavos {
  return Math.round((valor * (10_000 - deflatorBp)) / 10_000);
}

export function formatarBp(bp: number): string {
  return `${(bp / 100).toFixed(2).replace('.', ',')}%`;
}
