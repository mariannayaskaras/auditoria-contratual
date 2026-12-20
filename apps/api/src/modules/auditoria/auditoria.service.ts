import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { deCentavos } from '../../domain/dinheiro';
import { auditarContrato } from '../../domain/regras/motor-auditoria';
import { ContextoRepository } from './contexto.repository';

export const hojeISO = () => new Date().toISOString().slice(0, 10);

export interface ResumoReauditoria {
  contrato: string;
  politica: string;
  geradas: number;
  inseridas: number;
  superadas: number;
}

@Injectable()
export class AuditoriaService {
  constructor(private readonly db: DatabaseService, private readonly repo: ContextoRepository) {}

  /**
   * Reaudita um contrato e persiste os alertas de forma idempotente.
   *  - advisory lock por contrato: reprocessamentos paralelos (ingestão +
   *    aprovação de extração) são serializados, sem duplicar alertas;
   *  - upsert por chave_dedup: decisões humanas (CONFIRMADA/REJEITADA) nunca
   *    são sobrescritas;
   *  - alerta ABERTO que deixou de ocorrer vira SUPERADA (histórico preservado).
   */
  async reauditar(contratoId: string): Promise<ResumoReauditoria> {
    return this.db.transaction(async (tx) => {
      await tx.query('select pg_advisory_xact_lock(hashtext($1))', [contratoId]);
      const ctx = await this.repo.carregar(contratoId, hojeISO(), tx);
      const resultado = auditarContrato(ctx);
      let inseridas = 0;

      for (const e of resultado.excecoes) {
        const r = await tx.query<{ inserida: boolean }>(
          `insert into auditoria.excecao
             (chave_dedup, contrato_id, cd_regional, tipo, severidade, regra_codigo, politica, id_boletim, nr_doc_miro,
              competencia, vl_esperado, vl_cobrado, vl_impacto, titulo, memoria_calculo, clausula, evento_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           on conflict (chave_dedup) do update set
             tipo = excluded.tipo, severidade = excluded.severidade, politica = excluded.politica,
             competencia = excluded.competencia, vl_esperado = excluded.vl_esperado, vl_cobrado = excluded.vl_cobrado,
             vl_impacto = excluded.vl_impacto, titulo = excluded.titulo, memoria_calculo = excluded.memoria_calculo,
             clausula = excluded.clausula, evento_id = excluded.evento_id,
             status = case when auditoria.excecao.status = 'SUPERADA' then 'ABERTA' else auditoria.excecao.status end,
             versao = auditoria.excecao.versao + 1, atualizado_em = now()
           where auditoria.excecao.status in ('ABERTA','SUPERADA')
             and (auditoria.excecao.status = 'SUPERADA'
                  or auditoria.excecao.memoria_calculo is distinct from excluded.memoria_calculo
                  or auditoria.excecao.clausula is distinct from excluded.clausula)
           returning (xmax = 0) as inserida`,
          [
            e.chaveDedup, ctx.contrato.id, ctx.contrato.cdRegional, e.tipo, e.severidade, e.regraCodigo, resultado.politica,
            e.idBoletim ?? null, e.nrDocMiro ?? null, e.competencia ?? null,
            e.vlEsperadoCentavos == null ? null : deCentavos(e.vlEsperadoCentavos),
            e.vlCobradoCentavos == null ? null : deCentavos(e.vlCobradoCentavos),
            deCentavos(e.vlImpactoCentavos), e.titulo, JSON.stringify(e.memoria),
            e.clausula ? JSON.stringify(e.clausula) : null, e.eventoId ?? null,
          ],
        );
        if (r.rows[0]?.inserida) inseridas++;
      }

      const superadas = await tx.query(
        `update auditoria.excecao set status = 'SUPERADA', versao = versao + 1, atualizado_em = now()
          where contrato_id = $1 and status = 'ABERTA' and not (chave_dedup = any($2::varchar[]))`,
        [ctx.contrato.id, resultado.excecoes.map((e) => e.chaveDedup)],
      );

      return {
        contrato: ctx.contrato.cdContrato,
        politica: resultado.politica,
        geradas: resultado.excecoes.length,
        inseridas,
        superadas: superadas.rowCount ?? 0,
      };
    });
  }
}
