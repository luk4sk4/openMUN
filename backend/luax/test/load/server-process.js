// The server under load runs alone in this process so client work never skews its timings.
// It reports its port once listening and answers 'metrics' requests over IPC.
const { monitorEventLoopDelay, performance } = require('node:perf_hooks');
const { env } = require('../support/harness');
const { createTestDatabase } = require('../support/database');
const { createServer } = require('../../server');

(async () => {
  const db = await createTestDatabase();
  // Time every statement (pool wait + execution) to tell server cost from database cost.
  const statements = new Map();
  const query = db.query.bind(db);
  db.query = async (sql, params) => {
    const start = performance.now();
    try {
      return await query(sql, params);
    } finally {
      const key = sql.replace(/\s+/g, ' ').trim().slice(0, 60);
      const entry = statements.get(key) ?? { count: 0, ms: 0, max: 0 };
      const ms = performance.now() - start;
      entry.count++;
      entry.ms += ms;
      entry.max = Math.max(entry.max, ms);
      statements.set(key, entry);
    }
  };
  const server = createServer(db, env, { persistDelay: 3000 });
  const { port } = await server.start(0);
  let delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  let utilization = performance.eventLoopUtilization();
  let cpu = process.cpuUsage();
  let since = Date.now();
  process.on('message', async message => {
    if (message === 'reset') {
      delay.disable();
      delay = monitorEventLoopDelay({ resolution: 10 });
      delay.enable();
      utilization = performance.eventLoopUtilization();
      cpu = process.cpuUsage();
      since = Date.now();
      statements.clear();
      process.send({ kind: 'reset' });
    }
    if (message === 'metrics') {
      const used = process.cpuUsage(cpu);
      process.send({ kind: 'metrics', metrics: {
        eventLoopBusy: Math.round(performance.eventLoopUtilization(utilization).utilization * 100) + '%',
        cpuCores: Math.round((used.user + used.system) / 1000 / (Date.now() - since) * 100) / 100,
        eventLoopP50: delay.percentile(50) / 1e6, eventLoopP99: delay.percentile(99) / 1e6, eventLoopMax: delay.max / 1e6,
        rssMb: Math.round(process.memoryUsage().rss / 1048576), connections: server.io.sockets.sockets.size,
        sessions: server.sessions.size, liveCommittees: server.live.size,
        // Every statement and the writes among them, to compare builds (WS3 adds a write-ahead log).
        statements: [...statements.values()].reduce((sum, entry) => sum + entry.count, 0),
        writeStatements: [...statements.entries()].filter(([sql]) => /^(INSERT|UPDATE|DELETE|WITH)/i.test(sql))
          .reduce((sum, [, entry]) => sum + entry.count, 0),
        database: [...statements.entries()].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8)
          .map(([sql, entry]) => ({ sql, count: entry.count, avgMs: Math.round(entry.ms / entry.count), maxMs: Math.round(entry.max) }))
      } });
    }
    if (message === 'stop') {
      await server.close();
      await db.end();
      process.exit(0);
    }
  });
  process.send({ kind: 'ready', port });
})().catch(error => {
  console.error(error);
  process.exit(1);
});
