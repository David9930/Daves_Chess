import pg from 'pg';

const g = globalThis as unknown as { __pgPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!g.__pgPool) {
    g.__pgPool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
  }
  return g.__pgPool;
}

export async function query<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) {
  return (await pool().query<T>(text, params)).rows;
}

export async function one<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) {
  return (await query<T>(text, params))[0] ?? null;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
