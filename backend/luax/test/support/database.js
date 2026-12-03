// Test database: real PostgreSQL compiled to WASM (PGlite), in-process, behind the subset of the
// node-postgres Pool API the backend uses. Set DATABASE_URL to run the same tests against a server.
const { Pool } = require('pg');
const { migrate } = require('../../src/db/migrate');

async function createPglite() {
  const { PGlite, types } = await import('@electric-sql/pglite');
  // node-postgres returns bigint columns as strings; keep that contract.
  const pg = await PGlite.create({ parsers: { [types.INT8]: value => value } });
  const shape = result => ({ rows: result.rows, rowCount: result.affectedRows || result.rows.length });
  const db = {
    async query(sql, params) {
      if (!params || !params.length) {
        const results = await pg.exec(sql);
        return shape(results.at(-1) ?? { rows: [], affectedRows: 0 });
      }
      return shape(await pg.query(sql, params));
    },
    async connect() {
      return { query: db.query, release() {} };
    },
    async end() {
      await pg.close();
    }
  };
  return db;
}

// DATABASE_URL: a real PostgreSQL. PGLITE_THREAD=1: PGlite on its own thread (load test).
// Otherwise PGlite in-process (unit and security tests).
async function createTestDatabase({ upTo } = {}) {
  const db = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, max: 20 })
    : process.env.PGLITE_THREAD === '1' ? require('./pglite-thread')() : await createPglite();
  await migrate(db, { upTo });
  return db;
}

module.exports = { createTestDatabase };
