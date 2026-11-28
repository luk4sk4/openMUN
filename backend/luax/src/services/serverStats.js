const os = require('node:os');
const { statfs } = require('node:fs/promises');
const { monitorEventLoopDelay } = require('node:perf_hooks');

// What the admin panel shows: the machine, this process, the realtime gateway and the database.
// Only sizes, counts and activity figures: never the content of a table.
function createServerStats({ db, io, sessions, live, documentsDir, now = Date.now }) {
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  let lastCpu = process.cpuUsage();
  let lastAt = now();

  const disk = async (label, dir) => {
    try {
      const stats = await statfs(dir);
      const total = stats.blocks * stats.bsize;
      return { label, path: dir, total, free: stats.bavail * stats.bsize };
    } catch {
      return { label, path: dir, total: null, free: null };
    }
  };

  // Each query on its own: one the database role may not run must not hide the others.
  const query = async (sql, fallback) => {
    try {
      return (await db.query(sql)).rows;
    } catch (error) {
      console.error('Admin stats query failed:', error.code || error.name);
      return fallback;
    }
  };

  function processLoad() {
    const cpu = process.cpuUsage();
    const at = now();
    const elapsed = Math.max(1, at - lastAt) * 1000;
    const used = (cpu.user - lastCpu.user) + (cpu.system - lastCpu.system);
    lastCpu = cpu;
    lastAt = at;
    const delay = { p50: loop.percentile(50) / 1e6, p99: loop.percentile(99) / 1e6, max: loop.max / 1e6 };
    loop.reset();
    // Share of one core this process used since the previous reading.
    return { cpuPercent: Math.round(used / elapsed * 1000) / 10, eventLoopMs: delay };
  }

  async function database() {
    const [[info], tables, [counts], [connections]] = await Promise.all([
      query('SELECT pg_database_size(current_database()) AS bytes, current_database() AS name, version() AS version', [{}]),
      query(`SELECT relname AS name, n_live_tup AS rows, pg_total_relation_size(relid) AS bytes,
          seq_scan + COALESCE(idx_scan, 0) AS reads, n_tup_ins + n_tup_upd + n_tup_del AS writes,
          n_dead_tup AS dead, GREATEST(last_vacuum, last_autovacuum) AS vacuumed,
          GREATEST(last_analyze, last_autoanalyze) AS analyzed
        FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC, relname`, []),
      query(`SELECT
          (SELECT count(*) FROM conferencias) AS conferences,
          (SELECT count(*) FROM conferencias WHERE ultimo_cambio > now() - interval '1 day') AS conferences_day,
          (SELECT count(*) FROM conferencias WHERE ultimo_cambio > now() - interval '30 days') AS conferences_month,
          (SELECT count(*) FROM comites) AS committees,
          (SELECT count(*) FROM perfiles WHERE revocado_en IS NULL) AS profiles,
          (SELECT count(*) FROM sesiones WHERE expira_en > now()) AS sessions,
          (SELECT count(*) FROM documentos) AS documents,
          (SELECT COALESCE(sum(tamano), 0) FROM documentos) AS document_bytes`, [{}]),
      query(`SELECT count(*) AS total, count(*) FILTER (WHERE state = 'active') AS active
        FROM pg_stat_activity WHERE datname = current_database()`, [{}])
    ]);
    const number = value => value == null ? null : Number(value);
    return {
      name: info.name ?? null,
      version: info.version?.split(' on ')[0] ?? null,
      bytes: number(info.bytes),
      connections: { total: number(connections.total), active: number(connections.active) },
      pool: typeof db.totalCount === 'number' ? { total: db.totalCount, idle: db.idleCount, waiting: db.waitingCount } : null,
      tables: tables.map(row => ({ name: row.name, rows: number(row.rows), bytes: number(row.bytes), reads: number(row.reads),
        writes: number(row.writes), dead: number(row.dead), vacuumed: row.vacuumed, analyzed: row.analyzed })),
      counts: Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, number(value)]))
    };
  }

  return {
    async collect() {
      const memory = process.memoryUsage();
      const [db, disks] = await Promise.all([database(),
        Promise.all([disk('Sistema', '/'), ...(documentsDir ? [disk('Documentos', documentsDir)] : [])])]);
      return {
        at: new Date(now()).toISOString(),
        machine: {
          hostname: os.hostname(),
          platform: os.platform() + ' ' + os.release(),
          cpus: os.cpus().length,
          cpuModel: os.cpus()[0]?.model?.trim() ?? null,
          loadavg: os.loadavg(),
          uptime: os.uptime(),
          memory: { total: os.totalmem(), free: os.freemem() },
          disks
        },
        process: {
          pid: process.pid,
          node: process.version,
          uptime: process.uptime(),
          memory: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal, external: memory.external },
          ...processLoad()
        },
        realtime: {
          sockets: io().engine.clientsCount,
          sessions: sessions.size,
          committeesLoaded: live.loadedCount
        },
        database: db
      };
    },
    stop() {
      loop.disable();
    }
  };
}

module.exports = { createServerStats };
