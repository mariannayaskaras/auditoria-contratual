import { parseDataBR } from '../datas';
import { aplicarDeflator, deCentavos, formatarBRL, multiplicar, paraCentavos } from '../dinheiro';
import { precoVigente, resolverVigenciasLpu } from '../lpu';
import { calcularSaldo } from '../saldo';
import { estorno, fatura, preco } from './fixtures';

describe('Datas da origem (DD/MM/YYYY)', () => {
  it('converte e valida datas', () => {
    expect(parseDataBR('31/12/2025')).toBe('2025-12-31');
    expect(parseDataBR(null)).toBeNull();
    expect(parseDataBR('  ')).toBeNull();
    expect(() => parseDataBR('2025-12-31')).toThrow();
    expect(() => parseDataBR('31/02/2025')).toThrow(/inexistente/);
  });
});

describe('Dinheiro em centavos (sem float)', () => {
  it('converte numeric do Postgres sem erro de arredondamento', () => {
    expect(paraCentavos('0.10') + paraCentavos('0.20')).toBe(30);
    expect(paraCentavos('1234.5')).toBe(123450);
    expect(paraCentavos('-2000.00')).toBe(-200000);
    expect(deCentavos(-123456)).toBe('-1234.56');
    expect(formatarBRL(123456789)).toBe('R$ 1.234.567,89');
  });
  it('multiplica quantidade fracionária e aplica deflator em pontos-base', () => {
    expect(multiplicar(1.5, 1250)).toBe(1875);
    expect(multiplicar(0.333, 100)).toBe(33);
    expect(aplicarDeflator(1_320_000, 500)).toBe(1_254_000);
  });
});

describe('LPU: resolução temporal de preços', () => {
  it('fecha dt_fim NULL deixado pela origem na véspera do reajuste seguinte', () => {
    const precos = resolverVigenciasLpu([
      preco({ idSeq: 1, vlUnitarioCentavos: 150_00, dtInicio: '2025-01-01' }),
      preco({ idSeq: 2, vlUnitarioCentavos: 165_00, dtInicio: '2025-07-01', nrAditivo: 1 }),
    ]);
    expect(precos.find((p) => p.idSeq === 1)?.dtFimResolvida).toBe('2025-06-30');
    expect(precos.find((p) => p.idSeq === 2)?.dtFimResolvida).toBeNull();
    expect(precoVigente(precos, 'ITEM', '2025-06-30').preco?.vlUnitarioCentavos).toBe(150_00);
    expect(precoVigente(precos, 'ITEM', '2025-07-01').preco?.vlUnitarioCentavos).toBe(165_00);
  });

  it('corrige sobreposição quando dt_fim da origem invade o próximo preço', () => {
    const precos = resolverVigenciasLpu([
      preco({ idSeq: 1, dtInicio: '2025-01-01', dtFimOrigem: '2025-12-31' }),
      preco({ idSeq: 2, dtInicio: '2025-07-01' }),
    ]);
    const p1 = precos.find((p) => p.idSeq === 1)!;
    expect(p1.dtFimResolvida).toBe('2025-06-30');
    expect(p1.sobreposicaoCorrigida).toBe(true);
  });

  it('isola itens diferentes e retorna null fora de qualquer vigência', () => {
    const precos = resolverVigenciasLpu([
      preco({ idSeq: 1, cdItem: 'A', dtInicio: '2025-01-01', dtFimOrigem: '2025-03-31' }),
      preco({ idSeq: 2, cdItem: 'B', dtInicio: '2025-05-01' }),
    ]);
    expect(precoVigente(precos, 'A', '2025-04-15').preco).toBeNull();
    expect(precoVigente(precos, 'B', '2025-04-15').preco).toBeNull();
    expect(precoVigente(precos, 'B', '2025-05-01').preco?.idSeq).toBe(2);
  });
});

describe('Saldo contratual com estornos', () => {
  const teto = () => 500_00;

  it('estorno (sinal negativo) reduz o consumido e devolve saldo', () => {
    const pos = calcularSaldo(
      [fatura({ nrDocMiro: 'D1', qtd: 4, vlUnitarioCentavos: 100_00 }), estorno({ nrDocMiro: 'D1', qtd: 1, vlUnitarioCentavos: 100_00, dtEmissao: '2025-04-01' })],
      teto,
      '2025-12-31',
    );
    expect(pos.consumidoCentavos).toBe(300_00);
    expect(pos.saldoCentavos).toBe(200_00);
  });

  it('estorno RETROATIVO compensa o documento original, sem abrir saldo artificial no intervalo', () => {
    const pos = calcularSaldo(
      [
        fatura({ nrDocMiro: 'D1', qtd: 6, vlUnitarioCentavos: 100_00, dtEmissao: '2025-02-01' }), // 600 > teto 500
        fatura({ nrDocMiro: 'D2', qtd: 1, vlUnitarioCentavos: 100_00, dtEmissao: '2025-03-01' }),
        estorno({ nrDocMiro: 'D1', qtd: 2, vlUnitarioCentavos: 100_00, dtEmissao: '2025-04-01' }),
      ],
      teto,
      '2025-12-31',
    );
    const [d1, d2] = pos.documentos;
    expect(d1.valorLiquidoCentavos).toBe(400_00);
    expect(d1.excedenteCentavos).toBe(0);
    expect(d2.acumuladoCentavos).toBe(500_00);
    expect(d2.excedenteCentavos).toBe(0);
  });

  it('atribui ao documento apenas a parcela acima do teto', () => {
    const pos = calcularSaldo(
      [fatura({ nrDocMiro: 'D1', qtd: 4, dtEmissao: '2025-02-01' }), fatura({ nrDocMiro: 'D2', qtd: 3, dtEmissao: '2025-03-01' })],
      teto,
      '2025-12-31',
    );
    expect(pos.documentos[1].excedenteCentavos).toBe(200_00);
    expect(pos.saldoCentavos).toBe(-200_00);
  });

  it('usa o teto vigente na data do documento (aditivo posterior não cobre fatura anterior)', () => {
    const tetoEm = (d: string) => (d >= '2025-06-01' ? 1_000_00 : 500_00);
    const pos = calcularSaldo(
      [fatura({ nrDocMiro: 'D1', qtd: 6, dtEmissao: '2025-02-01' }), fatura({ nrDocMiro: 'D2', qtd: 1, dtEmissao: '2025-07-01' })],
      tetoEm,
      '2025-12-31',
    );
    expect(pos.documentos[0].excedenteCentavos).toBe(100_00);
    expect(pos.documentos[1].excedenteCentavos).toBe(0);
  });
});
