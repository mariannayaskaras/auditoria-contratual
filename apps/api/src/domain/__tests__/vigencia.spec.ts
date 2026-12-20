import { construirLinhaDoTempo, resolverEstado, tetoNaData, versaoNaCompetencia } from '../vigencia';
import { contrato, evento } from './fixtures';

describe('Resolução temporal do contrato (vigência na competência)', () => {
  const base = contrato();
  const original = evento('ORIGINAL', { dtEfeito: base.dtInicio });

  it('é VIGENTE dentro do prazo original e NAO_INICIADO antes do início', () => {
    expect(resolverEstado(base, [original], '2025-06-01').status).toBe('VIGENTE');
    expect(resolverEstado(base, [original], '2024-12-31').status).toBe('NAO_INICIADO');
  });

  it('é EXPIRADO após o fim original quando não há prorrogação', () => {
    expect(resolverEstado(base, [original], '2026-01-01').status).toBe('EXPIRADO');
  });

  it('prorrogação SEM verba estende o prazo mas NÃO altera o teto', () => {
    const prorrog = evento('PRORROGACAO', { dtEfeito: '2025-12-31', novaDtFim: '2026-06-30' });
    const estado = resolverEstado(base, [original, prorrog], '2026-03-10');
    expect(estado.status).toBe('VIGENTE');
    expect(estado.dtFimVigente).toBe('2026-06-30');
    expect(estado.tetoCentavos).toBe(base.tetoInicialCentavos);
    expect(estado.eventoDeterminante?.id).toBe(prorrog.id);
    expect(resolverEstado(base, [original, prorrog], '2026-07-01').status).toBe('EXPIRADO');
  });

  it('suspensão temporária: SUSPENSO dentro do intervalo (inclusive) e VIGENTE fora dele', () => {
    const susp = evento('SUSPENSAO', { dtEfeito: '2025-04-01', dtFim: '2025-04-30' });
    expect(resolverEstado(base, [original, susp], '2025-04-01').status).toBe('SUSPENSO');
    expect(resolverEstado(base, [original, susp], '2025-04-30').status).toBe('SUSPENSO');
    expect(resolverEstado(base, [original, susp], '2025-03-31').status).toBe('VIGENTE');
    expect(resolverEstado(base, [original, susp], '2025-05-01').status).toBe('VIGENTE');
  });

  it('encerramento antecipado vale pela DATA DE CORTE, mesmo assinado depois dela (valid time)', () => {
    const enc = evento('ENCERRAMENTO', { dtEfeito: '2025-09-15', dtFim: '2025-08-31' });
    expect(resolverEstado(base, [original, enc], '2025-08-31').status).toBe('VIGENTE');
    expect(resolverEstado(base, [original, enc], '2025-09-01').status).toBe('ENCERRADO');
  });

  it('encerramento prevalece sobre prorrogação posterior ao corte', () => {
    const prorrog = evento('PRORROGACAO', { dtEfeito: '2025-12-31', novaDtFim: '2026-06-30' });
    const enc = evento('ENCERRAMENTO', { dtEfeito: '2026-01-10', dtFim: '2026-01-31' });
    expect(resolverEstado(base, [original, prorrog, enc], '2026-02-15').status).toBe('ENCERRADO');
  });

  it('teto considera apenas aditivos com efeito até a data', () => {
    const ad = evento('ADITIVO_VALOR', { dtEfeito: '2025-06-20', vlDeltaCentavos: 50_000_00, nrAditivo: 1 });
    expect(tetoNaData(base, [original, ad], '2025-06-19')).toBe(100_000_00);
    expect(tetoNaData(base, [original, ad], '2025-06-20')).toBe(150_000_00);
  });

  it('aditivo validado do GED SUPERA o aditivo com data inferida do mestre (sem contar em dobro)', () => {
    const inferido = evento('ADITIVO_VALOR', { dtEfeito: '2025-01-01', vlDeltaCentavos: 50_000_00, nrAditivo: 1, dataInferida: true });
    const confirmado = evento('ADITIVO_VALOR', { dtEfeito: '2025-06-20', vlDeltaCentavos: 50_000_00, nrAditivo: 1, fonteTipo: 'EXTRACAO_IA' });
    expect(tetoNaData(base, [original, inferido, confirmado], '2025-03-01')).toBe(100_000_00);
    expect(tetoNaData(base, [original, inferido, confirmado], '2025-07-01')).toBe(150_000_00);
  });

  it('monta versões e faixas de status e encontra a versão vigente na competência', () => {
    const ad = evento('ADITIVO_VALOR', { dtEfeito: '2025-06-20', vlDeltaCentavos: 10_00, nrAditivo: 1 });
    const susp = evento('SUSPENSAO', { dtEfeito: '2025-08-01', dtFim: '2025-08-31' });
    const { versoes, faixas } = construirLinhaDoTempo(base, [original, ad, susp]);
    expect(versoes.map((v) => v.versao)).toEqual([1, 2, 3]);
    expect(versoes[0].fim).toBe('2025-06-19');
    expect(versaoNaCompetencia(versoes, '2025-07-15')?.evento.id).toBe(ad.id);
    expect(faixas.map((f) => f.status)).toEqual(['VIGENTE', 'SUSPENSO', 'VIGENTE']);
    expect(faixas[1]).toEqual({ inicio: '2025-08-01', fim: '2025-08-31', status: 'SUSPENSO' });
  });
});
