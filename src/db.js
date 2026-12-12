import pg from 'pg';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // NUMERIC -> number
pg.types.setTypeParser(1082, (v) => v);                                     // DATE -> 'YYYY-MM-DD'

export function createPool(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL não definido');
  return new pg.Pool({ connectionString: url, max: 10 });
}

export async function migrate(pool) {
  await pool.query('CREATE TABLE IF NOT EXISTS _migracoes (nome TEXT PRIMARY KEY, aplicada_em TIMESTAMPTZ DEFAULT now())');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const { rowCount } = await pool.query('SELECT 1 FROM _migracoes WHERE nome=$1', [f]);
    if (rowCount) continue;
    const sql = await fs.readFile(path.join(dir, f), 'utf8');
    const c = await pool.connect();
    try { await c.query('BEGIN'); await c.query(sql); await c.query('INSERT INTO _migracoes(nome) VALUES ($1)', [f]); await c.query('COMMIT'); }
    catch (e) { await c.query('ROLLBACK'); throw e; }
    finally { c.release(); }
  }
}
