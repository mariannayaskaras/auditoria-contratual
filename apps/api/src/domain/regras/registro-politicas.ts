import { PoliticaCategoria } from './regra';
import { politicaLimpeza, politicaManutencao, politicaPadrao, politicaTI } from './politicas/politicas';

/**
 * Registro de políticas por categoria.
 * Com centenas de categorias, a maioria compartilha uma política por FAMÍLIA
 * (prefixo do cd_categoria). Só categorias com regras realmente distintas
 * ganham política própria. O núcleo do motor não muda para isso.
 */
export class RegistroPoliticas {
  private readonly porPrefixo = new Map<string, PoliticaCategoria>();
  private readonly porCategoria = new Map<string, PoliticaCategoria>();

  constructor(private readonly padrao: PoliticaCategoria = politicaPadrao) {}

  registrarFamilia(prefixo: string, politica: PoliticaCategoria): this {
    this.porPrefixo.set(prefixo.toUpperCase(), politica);
    return this;
  }

  registrarCategoria(cdCategoria: string, politica: PoliticaCategoria): this {
    this.porCategoria.set(cdCategoria.toUpperCase(), politica);
    return this;
  }

  /** Específica > família (prefixo mais longo) > padrão. */
  resolver(cdCategoria: string): PoliticaCategoria {
    const cat = cdCategoria.toUpperCase();
    const especifica = this.porCategoria.get(cat);
    if (especifica) return especifica;
    const prefixo = [...this.porPrefixo.keys()]
      .filter((p) => cat.startsWith(p))
      .sort((a, b) => b.length - a.length)[0];
    return prefixo ? this.porPrefixo.get(prefixo)! : this.padrao;
  }
}

export const registroPadrao = () =>
  new RegistroPoliticas()
    .registrarFamilia('MANUT', politicaManutencao)
    .registrarFamilia('LIMP', politicaLimpeza)
    .registrarFamilia('TI', politicaTI);
