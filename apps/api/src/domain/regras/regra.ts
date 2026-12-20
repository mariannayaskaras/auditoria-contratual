import { ClausulaLocalizada } from '../clausulas';
import { DataISO } from '../datas';
import { Centavos } from '../dinheiro';
import { Anexo, ContratoBase, EventoContratual, Lancamento, Medicao, PrecoLpu } from '../tipos';

export type Severidade = 'ALTA' | 'MEDIA' | 'BAIXA';

export type TipoExcecao =
  | 'EXECUCAO_FORA_VIGENCIA'
  | 'EXECUCAO_DURANTE_SUSPENSAO'
  | 'EXECUCAO_POS_ENCERRAMENTO'
  | 'PRECO_DIVERGENTE'
  | 'QUANTIDADE_EXCEDENTE'
  | 'GLOSA_SLA_NAO_APLICADA'
  | 'FATURA_SEM_BOLETIM'
  | 'SALDO_EXCEDIDO'
  | 'APROVACAO_TARDIA';

/** Memória de cálculo: passo a passo legível e reproduzível do alerta. */
export interface MemoriaCalculo {
  formula: string;
  passos: { descricao: string; valor: string }[];
  entradas: Record<string, string | number | null>;
  conclusao: string;
}

export interface ExcecaoProposta {
  chaveDedup: string;
  tipo: TipoExcecao;
  severidade: Severidade;
  regraCodigo: string;
  titulo: string;
  idBoletim?: string | null;
  nrDocMiro?: string | null;
  competencia?: DataISO | null;
  vlEsperadoCentavos?: Centavos | null;
  vlCobradoCentavos?: Centavos | null;
  vlImpactoCentavos: Centavos;
  memoria: MemoriaCalculo;
  eventoId?: string | null;
  clausula?: ClausulaLocalizada | null;
}

/** Tudo que uma regra precisa — já normalizado e com vigências resolvidas. */
export interface ContextoAuditoria {
  contrato: ContratoBase;
  eventos: EventoContratual[];
  precos: PrecoLpu[];
  medicoes: Medicao[];
  lancamentos: Lancamento[];
  anexos: Anexo[];
  politica: PoliticaCategoria;
  dataReferencia: DataISO;
}

/** Uma regra é uma função pura: contexto -> alertas. Sem I/O, sem IA. */
export interface Regra {
  codigo: string;
  descricao: string;
  avaliar(ctx: ContextoAuditoria): ExcecaoProposta[];
}

/**
 * Política de categoria: parâmetros + regras adicionais.
 * O núcleo (regras gerais) nunca conhece categorias específicas —
 * novas categorias entram registrando uma nova política.
 */
export interface PoliticaCategoria {
  codigo: string;
  nome: string;
  metaSlaPct: number | null;           // null = categoria sem SLA com deflator
  descricaoDeflator: string;
  calcularDeflatorBp(pctSla: number): number;
  toleranciaPrecoCentavos: number;
  palavrasChaveSla: string[];
  regrasAdicionais: Regra[];
}
