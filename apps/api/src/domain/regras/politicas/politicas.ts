import { paraBR, diferencaDias } from '../../datas';
import { localizarClausula } from '../../clausulas';
import { PoliticaCategoria, Regra } from '../regra';

/** Diferença meta − SLA em centésimos de ponto, sem erro de float (98 − 97,3 = 70). */
const gapCentesimos = (meta: number, pct: number) => Math.max(0, Math.round(meta * 100) - Math.round(pct * 100));

/**
 * Política PADRÃO: usada por qualquer categoria sem política própria.
 * Meta 98% (padrão corporativo); 1% de deflator por ponto abaixo da meta, até 10%.
 */
export const politicaPadrao: PoliticaCategoria = {
  codigo: 'PADRAO',
  nome: 'Padrão corporativo',
  metaSlaPct: 98,
  descricaoDeflator: 'Meta 98%; 1% por ponto percentual abaixo da meta, limitado a 10%',
  calcularDeflatorBp: (pct) => Math.min(1000, gapCentesimos(98, pct)),
  toleranciaPrecoCentavos: 0,
  palavrasChaveSla: ['NIVEIS DE SERVICO', 'SLA'],
  regrasAdicionais: [],
};

/** Manutenção predial: deflator por FAIXAS (cláusula de níveis de serviço). */
export const politicaManutencao: PoliticaCategoria = {
  ...politicaPadrao,
  codigo: 'MANUTENCAO',
  nome: 'Manutenção predial',
  descricaoDeflator: 'Meta 98%; 95–97,99% → 5%; 90–94,99% → 10%; < 90% → 20%',
  calcularDeflatorBp: (pct) => (pct >= 98 ? 0 : pct >= 95 ? 500 : pct >= 90 ? 1000 : 2000),
};

/** Regra exclusiva de limpeza: boletim aprovado após o prazo contratual. */
export const regraAprovacaoTardia = (prazoDias: number): Regra => ({
  codigo: 'LIMP01_APROVACAO_TARDIA',
  descricao: `Boletim aprovado mais de ${prazoDias} dias após a execução`,
  avaliar(ctx) {
    return ctx.medicoes
      .filter((m) => m.dtAprovacao && diferencaDias(m.dtExecucao, m.dtAprovacao) > prazoDias)
      .map((m) => {
        const dias = diferencaDias(m.dtExecucao, m.dtAprovacao!);
        return {
          chaveDedup: `LIMP01:${ctx.contrato.cdContrato}:${m.idBoletim}`,
          tipo: 'APROVACAO_TARDIA' as const,
          severidade: 'BAIXA' as const,
          regraCodigo: this.codigo,
          titulo: `Boletim ${m.idBoletim} aprovado ${dias} dias após a execução (prazo ${prazoDias})`,
          idBoletim: m.idBoletim,
          competencia: m.dtExecucao,
          vlImpactoCentavos: 0,
          clausula: localizarClausula(ctx.anexos, ['APROVADOS PELO FISCAL', 'MEDICAO'], ['CONTRATO']),
          memoria: {
            formula: 'dias = dt_aprovacao_campo − dt_execucao_servico; alerta se dias > prazo da categoria',
            entradas: { dt_execucao: m.dtExecucao, dt_aprovacao: m.dtAprovacao, prazo_dias: prazoDias },
            passos: [
              { descricao: 'Execução do serviço', valor: paraBR(m.dtExecucao) },
              { descricao: 'Aprovação em campo', valor: paraBR(m.dtAprovacao) },
              { descricao: 'Dias decorridos', valor: String(dias) },
              { descricao: 'Prazo contratual da categoria', valor: `${prazoDias} dias` },
            ],
            conclusao: 'Falha de controle (sem impacto financeiro direto): risco de medição retroativa sem fiscalização tempestiva.',
          },
        };
      });
  },
});

/** Limpeza: meta 95%, 2% por ponto abaixo (até 20%) + regra de aprovação tardia. */
export const politicaLimpeza: PoliticaCategoria = {
  ...politicaPadrao,
  codigo: 'LIMPEZA',
  nome: 'Limpeza e conservação',
  metaSlaPct: 95,
  descricaoDeflator: 'Meta 95%; 2% por ponto percentual abaixo da meta, limitado a 20%',
  calcularDeflatorBp: (pct) => Math.min(2000, gapCentesimos(95, pct) * 2),
  regrasAdicionais: [regraAprovacaoTardia(30)],
};

/** TI por hora técnica: sem deflator de SLA sobre quantidade. */
export const politicaTI: PoliticaCategoria = {
  ...politicaPadrao,
  codigo: 'TI',
  nome: 'Sustentação de TI (hora técnica)',
  metaSlaPct: null,
  descricaoDeflator: 'Sem deflator de SLA (remuneração por hora técnica)',
  calcularDeflatorBp: () => 0,
};
