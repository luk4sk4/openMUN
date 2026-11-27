// PGlite on its own thread. The load test uses it so database work never runs on the server's
// event loop (as with a separate PostgreSQL) while keeping PGlite's in-process speed.
const { Worker, isMainThread, parentPort } = require('node:worker_threads');

if (isMainThread) {
  module.exports = function createPgliteThread() {
    const worker = new Worker(__filename);
    const waiting = new Map();
    let next = 0;
    worker.on('message', ({ id, result, error }) => {
      const pending = waiting.get(id);
      waiting.delete(id);
      if (error) pending.reject(Object.assign(new Error(error.message), { code: error.code }));
      else pending.resolve(result);
    });
    const call = (kind, sql, params) => new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, kind, sql, params });
    });
    const db = {
      query: (sql, params) => call('query', sql, params),
      connect: async () => ({ query: db.query, release() {} }),
      end: async () => { await call('end'); await worker.terminate(); }
    };
    return db;
  };
} else {
  const ready = (async () => {
    const { PGlite, types } = await import('@electric-sql/pglite');
    return PGlite.create({ parsers: { [types.INT8]: value => value } });
  })();
  const shape = result => ({ rows: result.rows, rowCount: result.affectedRows || result.rows.length });
  // One statement at a time, in arrival order, like a single database session.
  let chain = Promise.resolve();
  parentPort.on('message', ({ id, kind, sql, params }) => {
    chain = chain.then(async () => {
      try {
        const pg = await ready;
        if (kind === 'end') {
          await pg.close();
          return parentPort.postMessage({ id, result: null });
        }
        const result = params?.length ? shape(await pg.query(sql, params))
          : shape((await pg.exec(sql)).at(-1) ?? { rows: [], affectedRows: 0 });
        parentPort.postMessage({ id, result });
      } catch (error) {
        parentPort.postMessage({ id, error: { message: error.message, code: error.code } });
      }
    });
  });
}
