import { resolverVigenciasLpu } from '../lpu';
import { ContextoAuditoria } from '../regras/regra';
import { registroPadrao } from '../regras/registro-politicas';
import { Anexo, ContratoBase, EventoContratual, Lancamento, Medicao, PrecoLpu } from '../tipos';

let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

export const contrato = (over: Partial<ContratoBase> = {}): ContratoBase => ({
  id: 'c1',
  cdContrato: 'CT-T',
  cdCategoria: 'MANUT-PREDIAL',
  cdRegional: 'SUL',
  dtInicio: '2025-01-01',
  dtFimOriginal: '2025-12-31',
  tetoInicialCentavos: 100_000_00,
  ...over,
});

export const evento = (tipo: EventoContratual['tipo'], over: Partial<EventoContratual> = {}): EventoContratual => ({
  id: id('ev'),
  tipo,
  dtEfeito: '2025-01-01',
  vlDeltaCentavos: 0,
  descricao: tipo,
  fonteTipo: 'ORIGEM_MESTRE',
  fonteRef: id('ref'),
  ...over,
});

export const preco = (over: Partial<Omit<PrecoLpu, 'dtFimResolvida'>>): Omit<PrecoLpu, 'dtFimResolvida'> => ({
  idSeq: ++seq,
  cdItem: 'ITEM',
  vlUnitarioCentavos: 100_00,
  dtInicio: '2025-01-01',
  dtFimOrigem: null,
  nrAditivo: null,
  ...over,
});

export const medicao = (over: Partial<Medicao>): Medicao => ({
  idBoletim: id('B'),
  cdItem: 'ITEM',
  dtExecucao: '2025-03-10',
  dtAprovacao: '2025-03-15',
  qtd: 10,
  pctSla: 99,
  ...over,
});

export const fatura = (over: Partial<Lancamento>): Lancamento => {
  const qtd = over.qtd ?? 10;
  const unit = over.vlUnitarioCentavos ?? 100_00;
  return {
    id: id('L'),
    nrDocMiro: id('MIRO'),
    idBoletimRef: null,
    tpMovimento: 'FATURA',
    dtEmissao: '2025-03-20',
    qtd,
    vlUnitarioCentavos: unit,
    vlTotalCentavos: Math.round(qtd * unit),
    ...over,
  };
};

/** Estorno já normalizado (sinal negativo), como faz a ingestão. */
export const estorno = (over: Partial<Lancamento> & { qtd: number }): Lancamento => {
  const f = fatura({ ...over, tpMovimento: 'ESTORNO' });
  return { ...f, qtd: -Math.abs(f.qtd), vlTotalCentavos: -Math.abs(f.vlTotalCentavos) };
};

export const anexo = (tp: string, conteudo: string): Anexo => ({
  idAnexo: id('GED'),
  tpDocumento: tp,
  nmArquivo: `${tp.toLowerCase()}.pdf`,
  dtUpload: '2025-01-01',
  conteudo,
});

export function ctx(over: Partial<Omit<ContextoAuditoria, 'precos'>> & { precos?: Omit<PrecoLpu, 'dtFimResolvida'>[] } = {}): ContextoAuditoria {
  const c = over.contrato ?? contrato();
  return {
    contrato: c,
    eventos: over.eventos ?? [evento('ORIGINAL', { dtEfeito: c.dtInicio })],
    precos: resolverVigenciasLpu(over.precos ?? [preco({})]),
    medicoes: over.medicoes ?? [],
    lancamentos: over.lancamentos ?? [],
    anexos: over.anexos ?? [],
    politica: over.politica ?? registroPadrao().resolver(c.cdCategoria),
    dataReferencia: over.dataReferencia ?? '2026-12-31',
  };
}
