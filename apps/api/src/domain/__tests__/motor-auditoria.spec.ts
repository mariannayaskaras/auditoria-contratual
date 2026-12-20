import { auditarContrato } from '../regras/motor-auditoria';
import { politicaLimpeza, politicaManutencao, politicaPadrao, politicaTI } from '../regras/politicas/politicas';
import { registroPadrao, RegistroPoliticas } from '../regras/registro-politicas';
import { Regra } from '../regras/regra';
import { anexo, contrato, ctx, estorno, evento, fatura, medicao, preco } from './fixtures';

const tipos = (r: ReturnType<typeof auditarContrato>) => r.excecoes.map((e) => e.tipo).sort();

describe('Motor de auditoria — regras gerais', () => {
  it('reajuste de LPU: cobra pela competência, não pela emissão (preço novo aplicado retroativamente)', () => {
    const m = medicao({ idBoletim: 'B1', dtExecucao: '2025-06-28', qtd: 10 });
    const r = auditarContrato(
      ctx({
        precos: [preco({ vlUnitarioCentavos: 150_00 }), preco({ vlUnitarioCentavos: 165_00, dtInicio: '2025-07-01', nrAditivo: 1 })],
        medicoes: [m],
        lancamentos: [fatura({ idBoletimRef: 'B1', qtd: 10, vlUnitarioCentavos: 165_00, dtEmissao: '2025-07-10' })],
      }),
    );
    expect(tipos(r)).toEqual(['PRECO_DIVERGENTE']);
    expect(r.excecoes[0].vlImpactoCentavos).toBe(150_00);
    expect(r.excecoes[0].memoria.passos.some((p) => p.descricao.includes('EMISSÃO'))).toBe(true);
  });

  it('não alerta quando o preço cobrado é o vigente na competência', () => {
    const m = medicao({ idBoletim: 'B1', dtExecucao: '2025-07-02' });
    const r = auditarContrato(
      ctx({
        precos: [preco({ vlUnitarioCentavos: 150_00 }), preco({ vlUnitarioCentavos: 165_00, dtInicio: '2025-07-01' })],
        medicoes: [m],
        lancamentos: [fatura({ idBoletimRef: 'B1', vlUnitarioCentavos: 165_00 })],
      }),
    );
    expect(r.excecoes).toHaveLength(0);
  });

  it('suspensão: execução no período suspenso é glosada integralmente e cita o termo de suspensão', () => {
    const r = auditarContrato(
      ctx({
        eventos: [evento('ORIGINAL'), evento('SUSPENSAO', { dtEfeito: '2025-04-01', dtFim: '2025-04-30' })],
        medicoes: [medicao({ idBoletim: 'B1', dtExecucao: '2025-04-15', qtd: 10 })],
        lancamentos: [fatura({ idBoletimRef: 'B1', qtd: 10 })],
        anexos: [anexo('TERMO_SUSPENSAO', 'CLÁUSULA PRIMEIRA – DA SUSPENSÃO: fica suspensa a execução.')],
      }),
    );
    expect(tipos(r)).toEqual(['EXECUCAO_DURANTE_SUSPENSAO']);
    expect(r.excecoes[0].vlImpactoCentavos).toBe(1_000_00);
    expect(r.excecoes[0].clausula?.tpDocumento).toBe('TERMO_SUSPENSAO');
  });

  it('encerramento com faturamento RESIDUAL: execução antes do corte faturada depois é válida', () => {
    const r = auditarContrato(
      ctx({
        eventos: [evento('ORIGINAL'), evento('ENCERRAMENTO', { dtEfeito: '2025-08-15', dtFim: '2025-08-31' })],
        medicoes: [
          medicao({ idBoletim: 'ANTES', dtExecucao: '2025-08-20' }),
          medicao({ idBoletim: 'DEPOIS', dtExecucao: '2025-09-05' }),
        ],
        lancamentos: [
          fatura({ idBoletimRef: 'ANTES', dtEmissao: '2025-09-15' }),
          fatura({ idBoletimRef: 'DEPOIS', dtEmissao: '2025-09-20' }),
        ],
      }),
    );
    expect(r.excecoes.map((e) => [e.tipo, e.idBoletim])).toEqual([['EXECUCAO_POS_ENCERRAMENTO', 'DEPOIS']]);
  });

  it('prorrogação sem verba: execução no período prorrogado é válida', () => {
    const r = auditarContrato(
      ctx({
        eventos: [evento('ORIGINAL'), evento('PRORROGACAO', { dtEfeito: '2025-12-31', novaDtFim: '2026-06-30' })],
        medicoes: [medicao({ idBoletim: 'B1', dtExecucao: '2026-03-10' })],
        lancamentos: [fatura({ idBoletimRef: 'B1' })],
      }),
    );
    expect(r.excecoes).toHaveLength(0);
  });

  it('fora da vigência: execução após o fim sem prorrogação', () => {
    const r = auditarContrato(
      ctx({
        medicoes: [medicao({ idBoletim: 'B1', dtExecucao: '2026-01-20' })],
        lancamentos: [fatura({ idBoletimRef: 'B1' })],
      }),
    );
    expect(tipos(r)).toEqual(['EXECUCAO_FORA_VIGENCIA']);
  });

  it('estorno retroativo neutraliza excesso de quantidade e de saldo', () => {
    const c = contrato({ tetoInicialCentavos: 1_000_00 });
    const base = {
      contrato: c,
      medicoes: [medicao({ idBoletim: 'B1', qtd: 10 })],
    };
    const semEstorno = auditarContrato(ctx({ ...base, lancamentos: [fatura({ nrDocMiro: 'D1', idBoletimRef: 'B1', qtd: 12 })] }));
    expect(tipos(semEstorno)).toEqual(['QUANTIDADE_EXCEDENTE', 'SALDO_EXCEDIDO']);

    const comEstorno = auditarContrato(
      ctx({
        ...base,
        lancamentos: [
          fatura({ nrDocMiro: 'D1', idBoletimRef: 'B1', qtd: 12 }),
          estorno({ nrDocMiro: 'D1', idBoletimRef: 'B1', qtd: 2, dtEmissao: '2025-05-01' }),
        ],
      }),
    );
    expect(comEstorno.excecoes).toHaveLength(0);
  });

  it('fatura sem boletim sugere boletim candidato de mesmo valor', () => {
    const r = auditarContrato(
      ctx({
        medicoes: [medicao({ idBoletim: 'B-ORFAO', qtd: 5 })],
        lancamentos: [fatura({ idBoletimRef: null, qtd: 5 })],
      }),
    );
    expect(tipos(r)).toEqual(['FATURA_SEM_BOLETIM']);
    expect(r.excecoes[0].memoria.conclusao).toContain('B-ORFAO');
  });

  it('é idempotente: reauditar a mesma entrada gera as mesmas chaves de deduplicação', () => {
    const entrada = ctx({ medicoes: [medicao({ idBoletim: 'B1', dtExecucao: '2026-02-01' })], lancamentos: [fatura({ idBoletimRef: 'B1' })] });
    expect(auditarContrato(entrada).excecoes.map((e) => e.chaveDedup)).toEqual(auditarContrato(entrada).excecoes.map((e) => e.chaveDedup));
  });
});

describe('Motor de auditoria — políticas por categoria', () => {
  it('manutenção: deflator por faixas (SLA 96% → 5%)', () => {
    const r = auditarContrato(
      ctx({
        politica: politicaManutencao,
        medicoes: [medicao({ idBoletim: 'B1', qtd: 80, pctSla: 96 })],
        lancamentos: [fatura({ idBoletimRef: 'B1', qtd: 80, vlUnitarioCentavos: 100_00 })],
      }),
    );
    expect(tipos(r)).toEqual(['GLOSA_SLA_NAO_APLICADA']);
    expect(r.excecoes[0].vlImpactoCentavos).toBe(400_00); // 5% de 8.000
  });

  it('limpeza: meta 95% e 2% por ponto (SLA 93% → 4%) + aprovação tardia (regra exclusiva)', () => {
    const r = auditarContrato(
      ctx({
        contrato: contrato({ cdCategoria: 'LIMP-HOSPITALAR' }),
        politica: politicaLimpeza,
        medicoes: [medicao({ idBoletim: 'B1', qtd: 100, pctSla: 93, dtExecucao: '2025-06-10', dtAprovacao: '2025-07-30' })],
        lancamentos: [fatura({ idBoletimRef: 'B1', qtd: 100 })],
      }),
    );
    expect(tipos(r)).toEqual(['APROVACAO_TARDIA', 'GLOSA_SLA_NAO_APLICADA']);
    expect(r.excecoes.find((e) => e.tipo === 'GLOSA_SLA_NAO_APLICADA')?.vlImpactoCentavos).toBe(400_00);
  });

  it('o mesmo SLA 97% gera glosa na política padrão, mas não na limpeza (meta 95%)', () => {
    const entrada = { medicoes: [medicao({ idBoletim: 'B1', pctSla: 97 })], lancamentos: [fatura({ idBoletimRef: 'B1' })] };
    expect(auditarContrato(ctx({ ...entrada, politica: politicaPadrao })).excecoes).toHaveLength(1);
    expect(auditarContrato(ctx({ ...entrada, politica: politicaLimpeza })).excecoes).toHaveLength(0);
  });

  it('TI: sem deflator de SLA', () => {
    const r = auditarContrato(
      ctx({ politica: politicaTI, medicoes: [medicao({ idBoletim: 'B1', pctSla: 50 })], lancamentos: [fatura({ idBoletimRef: 'B1' })] }),
    );
    expect(r.excecoes).toHaveLength(0);
  });

  it('registro resolve específica > família (prefixo mais longo) > padrão', () => {
    const reg = registroPadrao();
    expect(reg.resolver('MANUT-PREDIAL').codigo).toBe('MANUTENCAO');
    expect(reg.resolver('LIMP-HOSPITALAR').codigo).toBe('LIMPEZA');
    expect(reg.resolver('VIGILANCIA-ARMADA').codigo).toBe('PADRAO');
    reg.registrarCategoria('LIMP-HOSPITALAR', { ...politicaLimpeza, codigo: 'LIMP_HOSP' });
    expect(reg.resolver('limp-hospitalar').codigo).toBe('LIMP_HOSP');
  });

  it('nova categoria entra com regra própria sem alterar o núcleo', () => {
    const regraVigilancia: Regra = {
      codigo: 'VIG01',
      descricao: 'Plantão acima de 12h',
      avaliar: (c) =>
        c.medicoes
          .filter((m) => m.qtd > 12)
          .map((m) => ({
            chaveDedup: `VIG01:${m.idBoletim}`,
            tipo: 'QUANTIDADE_EXCEDENTE',
            severidade: 'BAIXA',
            regraCodigo: 'VIG01',
            titulo: 'Plantão longo',
            vlImpactoCentavos: 0,
            memoria: { formula: 'qtd > 12', passos: [], entradas: {}, conclusao: '' },
          })),
    };
    const reg = new RegistroPoliticas().registrarFamilia('VIG', { ...politicaPadrao, codigo: 'VIGILANCIA', regrasAdicionais: [regraVigilancia] });
    const r = auditarContrato(
      ctx({
        contrato: contrato({ cdCategoria: 'VIG-ARMADA' }),
        politica: reg.resolver('VIG-ARMADA'),
        medicoes: [medicao({ idBoletim: 'B1', qtd: 14 })],
      }),
    );
    expect(r.regrasExecutadas).toContain('VIG01');
    expect(r.excecoes.map((e) => e.regraCodigo)).toEqual(['VIG01']);
  });
});
