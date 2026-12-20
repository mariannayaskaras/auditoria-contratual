import { ContextoAuditoria, ExcecaoProposta, Regra } from './regra';
import { REGRAS_GERAIS } from './regras-gerais';

export interface ResultadoAuditoria {
  politica: string;
  regrasExecutadas: string[];
  excecoes: ExcecaoProposta[];
}

/**
 * Motor de auditoria: executa regras gerais + regras da política da categoria.
 * É uma função pura e determinística (mesma entrada → mesma saída),
 * o que permite reprocessar com segurança e testar sem banco.
 */
export function auditarContrato(ctx: ContextoAuditoria, regrasGerais: Regra[] = REGRAS_GERAIS): ResultadoAuditoria {
  const regras = [...regrasGerais, ...ctx.politica.regrasAdicionais];
  const excecoes = regras.flatMap((r) => r.avaliar(ctx));
  const vistos = new Set<string>();
  return {
    politica: ctx.politica.codigo,
    regrasExecutadas: regras.map((r) => r.codigo),
    excecoes: excecoes.filter((e) => (vistos.has(e.chaveDedup) ? false : (vistos.add(e.chaveDedup), true))),
  };
}
