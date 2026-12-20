/**
 * Datas de negócio são tratadas como strings ISO 'YYYY-MM-DD' (sem fuso).
 * Comparação lexicográfica é segura nesse formato e evita bugs de timezone.
 */
export type DataISO = string;

const RE_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function validar(ano: number, mes: number, dia: number): boolean {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Converte 'DD/MM/YYYY' (formato da origem) em ISO. Lança erro em data inválida. */
export function parseDataBR(valor: string | null | undefined): DataISO | null {
  if (valor === null || valor === undefined || valor.trim() === '') return null;
  const m = RE_BR.exec(valor.trim());
  if (!m) throw new Error(`Data em formato inválido (esperado DD/MM/YYYY): "${valor}"`);
  const [, dd, mm, yyyy] = m;
  if (!validar(+yyyy, +mm, +dd)) throw new Error(`Data inexistente: "${valor}"`);
  return `${yyyy}-${mm}-${dd}`;
}

/** Normaliza Date | string ISO vinda do driver pg em DataISO. */
export function paraISO(valor: Date | string | null | undefined): DataISO | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    const y = valor.getFullYear();
    const m = String(valor.getMonth() + 1).padStart(2, '0');
    const d = String(valor.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = valor.slice(0, 10);
  if (!RE_ISO.test(s)) throw new Error(`Data ISO inválida: "${valor}"`);
  return s;
}

export function paraBR(iso: DataISO | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function toDate(iso: DataISO): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function somarDias(iso: DataISO, dias: number): DataISO {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function diferencaDias(inicio: DataISO, fim: DataISO): number {
  return Math.round((toDate(fim).getTime() - toDate(inicio).getTime()) / 86_400_000);
}

export function maxData(...datas: (DataISO | null | undefined)[]): DataISO | null {
  const v = datas.filter((d): d is DataISO => !!d);
  return v.length ? v.reduce((a, b) => (a > b ? a : b)) : null;
}

export function minData(...datas: (DataISO | null | undefined)[]): DataISO | null {
  const v = datas.filter((d): d is DataISO => !!d);
  return v.length ? v.reduce((a, b) => (a < b ? a : b)) : null;
}

/** Intervalo fechado [inicio, fim]; fim null = em aberto. */
export function dentroDoIntervalo(data: DataISO, inicio: DataISO, fim: DataISO | null): boolean {
  return data >= inicio && (fim === null || data <= fim);
}
