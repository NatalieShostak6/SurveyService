import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    'postgres://survey:survey@localhost:5432/surveydb',
  max: Number(process.env.PG_POOL_MAX ?? 10),
  connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS ?? 5000),
});

pool.on('error', (error) => {
  console.error('[vote-api] неочікувана помилка пулу PostgreSQL:', error.message);
});

/** Код помилки PostgreSQL для порушення унікального обмеження. */
export const UNIQUE_VIOLATION = '23505';

export function query(text, params) {
  return pool.query(text, params);
}

export async function closePool() {
  await pool.end();
}
