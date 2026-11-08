// Storage for the PROFIN cloud. One small query helper over two engines:
//   • SQLite (node:sqlite, built into Node 22) for development and tests — DATA_DIR/profin.db, or ':memory:'
//   • PostgreSQL when DATABASE_URL is set (needs the `pg` package: npm install pg)
// Queries are written with `?` placeholders; the Postgres adapter numbers them ($1, $2…).
// File store (asset bytes): DATA_DIR/assets/<company>/<id> — swap for S3-compatible object storage in production.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');

export async function openDB({ url = process.env.DATABASE_URL, dataDir = process.env.DATA_DIR || path.join(here, 'data') } = {}) {
  if (url && /^postgres/.test(url)) return openPostgres(url, dataDir);
  return openSQLite(dataDir);
}

async function openSQLite(dataDir) {
  const { DatabaseSync } = await import('node:sqlite');
  const file = dataDir === ':memory:' ? ':memory:' : (fs.mkdirSync(dataDir, { recursive: true }), path.join(dataDir, 'profin.db'));
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  const q = {
    all: async (sql, ...p) => db.prepare(sql).all(...p),
    get: async (sql, ...p) => db.prepare(sql).get(...p) || null,
    run: async (sql, ...p) => { db.prepare(sql).run(...p); },
    tx: async (fn) => { db.exec('BEGIN'); try { const r = await fn(q); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
    close: async () => db.close(),
    engine: 'sqlite',
  };
  return { q, files: fileStore(dataDir === ':memory:' ? fs.mkdtempSync(path.join((process.env.TMPDIR || process.env.TEMP || '/tmp'), 'profin-')) : dataDir) };
}

async function openPostgres(url, dataDir) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url });
  const num = (sql) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
  await pool.query(SCHEMA);
  const make = (client) => ({
    all: async (sql, ...p) => (await client.query(num(sql), p)).rows,
    get: async (sql, ...p) => (await client.query(num(sql), p)).rows[0] || null,
    run: async (sql, ...p) => { await client.query(num(sql), p); },
  });
  const q = {
    ...make(pool),
    tx: async (fn) => { const c = await pool.connect(); try { await c.query('BEGIN'); const r = await fn(make(c)); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } },
    close: async () => pool.end(),
    engine: 'postgres',
  };
  return { q, files: fileStore(dataDir) };
}

/** Asset bytes on disk (development); same interface an S3 adapter would offer. */
function fileStore(dir) {
  const root = path.join(dir, 'assets');
  const safe = (s) => String(s).replace(/[^A-Za-z0-9_.-]/g, '_');
  const at = (company, id) => path.join(root, safe(company), safe(id));
  return {
    put: async (company, id, buf) => { fs.mkdirSync(path.dirname(at(company, id)), { recursive: true }); fs.writeFileSync(at(company, id), buf); },
    get: async (company, id) => { try { return fs.readFileSync(at(company, id)); } catch { return null; } },
    del: async (company, id) => { try { fs.unlinkSync(at(company, id)); return true; } catch { return false; } },
    /** Every file of a company (account deletion). */
    delAll: async (company) => { try { fs.rmSync(path.join(root, safe(company)), { recursive: true, force: true }); return true; } catch { return false; } },
  };
}
