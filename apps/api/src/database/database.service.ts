import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow, types } from 'pg';
import { env } from '../config/env';

// DATE (oid 1082) volta como string 'YYYY-MM-DD' — evita conversão de fuso do JS Date.
types.setTypeParser(1082, (v: string) => v);
// NUMERIC (oid 1700) permanece string para conversão exata em centavos.

export type Executor = Pick<PoolClient, 'query'>;

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor() {
    const cfg = env();
    this.pool = new Pool({
      connectionString: cfg.DATABASE_URL,
      ssl: cfg.DATABASE_SSL ? { rejectUnauthorized: false } : undefined,
      // Serverless (Vercel): poucas conexões por instância; o pooler do Supabase multiplexa.
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const r = await this.pool.query<T>(sql, params);
    return r.rows;
  }

  async one<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  /** Executa em transação; rollback automático em erro. */
  async transaction<T>(fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (e) {
      await client.query('rollback').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
