import { extrairEventosMock } from '../../modules/extraction/extrator-mock';
import { EventoExtraidoSchema } from '../../modules/extraction/extraction.service';
import { localizarClausula } from '../clausulas';
import { anexo } from './fixtures';

describe('Extrator (resposta do provedor mock)', () => {
  it('extrai aditivo com valor em milhar sem cortar o trecho literal no ponto do milhar', () => {
    const { eventos } = extrairEventosMock(
      'PRIMEIRO TERMO ADITIVO, assinado em 15/10/2025.\n\nCLÁUSULA PRIMEIRA – Fica acrescido ao valor global o montante de R$ 100.000,00.',
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ tipo: 'ADITIVO_VALOR', dt_efeito: '15/10/2025', vl_delta: 100000, nr_aditivo: 1 });
    expect(eventos[0].trecho_literal).toContain('R$ 100.000,00.');
  });

  it('extrai suspensão e encerramento com data de corte', () => {
    const susp = extrairEventosMock('Contrato suspenso no período de 01/04/2025 a 30/04/2025 por interdição.').eventos[0];
    expect(susp).toMatchObject({ tipo: 'SUSPENSAO', dt_efeito: '01/04/2025', dt_fim: '30/04/2025' });
    const enc = extrairEventosMock('Termo assinado em 15/08/2025, com data de corte em 31/08/2025.').eventos[0];
    expect(enc).toMatchObject({ tipo: 'ENCERRAMENTO', dt_efeito: '15/08/2025', dt_fim: '31/08/2025' });
  });

  it('não inventa eventos em texto sem cláusulas relevantes', () => {
    expect(extrairEventosMock('Contrato de prestação de serviços.').eventos).toEqual([]);
  });

  it('saída da IA fora do esquema é rejeitada antes de virar proposta', () => {
    expect(EventoExtraidoSchema.safeParse({ tipo: 'SUSPENSAO', dt_efeito: '2025-04-01', trecho_literal: 'texto qualquer', confianca: 0.9 }).success).toBe(false);
    expect(EventoExtraidoSchema.safeParse({ tipo: 'RESCISAO', dt_efeito: '01/04/2025', trecho_literal: 'texto qualquer', confianca: 0.9 }).success).toBe(false);
    expect(EventoExtraidoSchema.safeParse({ tipo: 'ADITIVO_VALOR', dt_efeito: '01/04/2025', vl_delta: -10, trecho_literal: 'texto qualquer', confianca: 0.9 }).success).toBe(false);
  });
});

describe('Localização determinística de cláusula', () => {
  const termo = anexo('TERMO_SUSPENSAO', 'TERMO DE SUSPENSÃO Nº 1 AO CONTRATO.\n\nCLÁUSULA PRIMEIRA – DA SUSPENSÃO: Fica suspensa a execução.');
  const contrato = anexo('CONTRATO', 'CLÁUSULA OITAVA – suspensão por força maior.');

  it('prefere o parágrafo de cláusula ao título do documento', () => {
    expect(localizarClausula([termo], ['SUSPENS'])?.trecho).toMatch(/^CLÁUSULA PRIMEIRA/);
  });

  it('respeita a prioridade de tipo de documento e ignora acentos', () => {
    expect(localizarClausula([contrato, termo], ['suspensao'], ['TERMO_SUSPENSAO'])?.tpDocumento).toBe('TERMO_SUSPENSAO');
    expect(localizarClausula([contrato], ['inexistente'])).toBeNull();
  });
});
