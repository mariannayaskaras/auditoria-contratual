import { Centavos } from './dinheiro';
import { DataISO } from './datas';

export type TipoEvento =
  | 'ORIGINAL'
  | 'ADITIVO_VALOR'
  | 'REAJUSTE_LPU'
  | 'PRORROGACAO'
  | 'SUSPENSAO'
  | 'ENCERRAMENTO';

export type FonteEvento = 'ORIGEM_MESTRE' | 'ORIGEM_LPU' | 'EXTRACAO_IA';

/**
 * Evento jurídico imutável. O estado do contrato em qualquer data é uma
 * DOBRA (fold) determinística sobre a lista de eventos.
 *  - dtEfeito: início do efeito (assinatura / vigência do aditivo)
 *  - dtFim: fim da suspensão ou DATA DE CORTE do encerramento
 *  - novaDtFim: novo término na prorrogação
 */
export interface EventoContratual {
  id: string;
  tipo: TipoEvento;
  dtEfeito: DataISO;
  dtFim?: DataISO | null;
  vlDeltaCentavos: Centavos;
  novaDtFim?: DataISO | null;
  nrAditivo?: number | null;
  descricao: string;
  dataInferida?: boolean;
  fonteTipo: FonteEvento;
  fonteRef: string;
  clausulaLiteral?: string | null;
}

export interface ContratoBase {
  id: string;
  cdContrato: string;
  cdCategoria: string;
  cdRegional: string;
  dtInicio: DataISO;
  dtFimOriginal: DataISO;
  tetoInicialCentavos: Centavos;
}

export type StatusVigencia = 'NAO_INICIADO' | 'VIGENTE' | 'SUSPENSO' | 'ENCERRADO' | 'EXPIRADO';

export interface EstadoContratual {
  data: DataISO;
  status: StatusVigencia;
  dtInicio: DataISO;
  dtFimVigente: DataISO;
  dtCorte: DataISO | null;
  tetoCentavos: Centavos;
  versao: number;
  eventosAplicados: string[];
  eventoDeterminante: EventoContratual | null;
  motivo: string;
}

export interface PrecoLpu {
  idSeq: number;
  cdItem: string;
  vlUnitarioCentavos: Centavos;
  dtInicio: DataISO;
  dtFimOrigem: DataISO | null;
  dtFimResolvida: DataISO | null;
  nrAditivo: number | null;
  sobreposicaoCorrigida?: boolean;
}

export interface Medicao {
  idBoletim: string;
  cdItem: string;
  dtExecucao: DataISO;
  dtAprovacao: DataISO | null;
  qtd: number;
  pctSla: number | null;
}

/** Lançamento com sinal normalizado: ESTORNO tem qtd e valor NEGATIVOS. */
export interface Lancamento {
  id: string;
  nrDocMiro: string;
  idBoletimRef: string | null;
  tpMovimento: 'FATURA' | 'ESTORNO';
  dtEmissao: DataISO;
  qtd: number;
  vlUnitarioCentavos: Centavos;
  vlTotalCentavos: Centavos;
}

export interface Anexo {
  idAnexo: string;
  tpDocumento: string;
  nmArquivo: string;
  dtUpload: DataISO;
  conteudo: string;
}
