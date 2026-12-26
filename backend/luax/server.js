try { process.loadEnvFile(); } catch {}
const express = require('express');
const http = require('node:http');
const cors = require('cors');
const { Server } = require('socket.io');
const { databaseConfig, Pool } = require('./src/config/db');
const { checkReadiness } = require('./src/db/init');
const { cleanup } = require('./src/db/cleanup');
const { createSessionStore } = require('./src/services/auth');
const { routes } = require('./src/routes');
const { createGateway } = require('./src/realtime/gateway');
const { createLive, createPersistence } = require('./src/realtime/live');
const { createDocuments, documentSettings } = require('./src/services/documents');
const { documentRoutes } = require('./src/routes/documents');
const { crisisRoutes } = require('./src/routes/crisis');
const { adminRoutes } = require('./src/routes/admin');
const { createServerStats } = require('./src/services/serverStats');
const { corkQueuedFrames, textParser } = require('./src/realtime/transport');

corkQueuedFrames();

function createServer(db, env = process.env, options = {}) {
  const host = env.HOST || '127.0.0.1';
  if (host !== '127.0.0.1') throw new Error('The backend must listen on 127.0.0.1');
  const origins = new Set((env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean));
  if (!origins.size || [...origins].some(origin => {
    const url = new URL(origin);
    return !['http:', 'https:'].includes(url.protocol) || url.origin !== origin;
  })) throw new Error('Set ALLOWED_ORIGINS to exact HTTP origins');
  for (const name of ['BOOTSTRAP_TOKEN', 'PIN_PEPPER']) {
    if (Buffer.byteLength(env[name] || '') < 32) throw new Error(name + ' must be at least 32 bytes');
  }
  // Committee documents are files under DOCUMENTS_DIR (required, outside the release folders).
  const documentConfig = documentSettings(env);
  const documents = createDocuments(db, documentConfig, options.documents);
  const originAllowed = origin => origin === undefined || origins.has(origin);
  const corsOptions = { origin: (origin, callback) => callback(null, originAllowed(origin)) };
  // A full session store closes anonymous sessions without a live socket first.
  const sessions = createSessionStore(db, { lifetime: options.sessionLifetime, cloudLifetime: options.cloudSessionLifetime,
    limit: options.sessionLimit,
    connected: () => new Set(Array.from(io.sockets.sockets.values(), socket => socket.data.digest)) });
  const persistence = createPersistence(db, options.persistDelay ?? 3000);
  const live = createLive(db, persistence);
  const app = express();
  const server = http.createServer(app);
  let accepting = false;
  let closing = false;

  // The backend listens on loopback only, so every request comes through the local Nginx. With
  // TRUST_LOCAL_PROXY=true the sign-in limits see each person's address (X-Forwarded-For, which
  // Nginx overwrites); without it the whole audience shares 127.0.0.1 and one budget of failures.
  const trustProxy = env.TRUST_LOCAL_PROXY === 'true';
  if (trustProxy) app.set('trust proxy', 1);
  let proxyWarned = false;
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (!trustProxy && !proxyWarned && req.get('x-forwarded-for')) {
      proxyWarned = true;
      console.warn('Requests arrive through a proxy but TRUST_LOCAL_PROXY is not true: sign-in limits treat every client as one address');
    }
    // The API answers JSON and file downloads only: nothing in it may run, load or be framed. Its
    // host is not covered by the web app's HSTS (another name), so it sends its own; Nginx serves
    // it over TLS only.
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
    });
    if (!originAllowed(req.get('origin'))) return res.status(403).json({ error: 'Origen no permitido' });
    if (!accepting) return res.status(503).json({ error: 'Servicio no disponible' });
    next();
  });
  app.use(cors(corsOptions));
  // Before the JSON parser: an upload's body is the file itself, streamed to disk.
  app.use('/api', documentRoutes(db, sessions, documents, live));
  app.use('/api', crisisRoutes(db, sessions, () => gateway.crisis));
  // A quick room arrives with its committee: up to 1 MB of public state and 1 MB of the chairs' own
  // (logs and scoring), the same 2 MB a Socket.IO message may carry.
  app.post('/api/conferencias/registro', express.json({ limit: '2mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.get('/readyz', async (_req, res) => {
    try {
      await checkReadiness(db);
      res.json({ ready: true });
    } catch (error) {
      console.error('Readiness check failed:', error.code || error.name);
      res.status(503).json({ ready: false });
    }
  });
  // The server owner's panel: load, memory, disk and tables (src/routes/admin.js).
  const stats = createServerStats({ db, io: () => io, sessions, live, documentsDir: documentConfig.dir });
  app.use('/api/admin', adminRoutes(stats, { password: env.ADMIN_PASSWORD }));
  app.use('/api', routes(db, sessions, { bootstrapToken: env.BOOTSTRAP_TOKEN, pepper: env.PIN_PEPPER, live, signInLimits: options.signInLimits }));
  app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.code === '23505' || error.code === '23P01' ? 409 : error.status || 500;
    // 507 (document space) is logged where it is decided, with its reason.
    if (status >= 500 && status !== 507) console.error('HTTP operation failed:', error.code || error.name);
    // Errors raised on purpose carry a message for people (e.g. «El PIN de Mesa debe tener al menos 6
    // caracteres»); parser and database errors get a generic one.
    const messages = { 400: 'Solicitud inválida', 409: 'Conflicto', 413: 'Solicitud demasiado grande' };
    res.status(status).json({ error: error.public ? error.message : messages[status] || (status < 500 ? error.message : 'Error interno') });
  });

  const io = new Server(server, {
    cors: corsOptions,
    allowRequest: (req, callback) => callback(null, accepting && originAllowed(req.headers.origin)),
    perMessageDeflate: false,
    // Text-only encoding: see src/realtime/transport.js.
    parser: textParser,
    // Above the 1 MB state limit on purpose: a message over this size makes Socket.IO cut the
    // connection without a word, while a state import of up to 1 MB plus its envelope, or an older
    // browser's autosave that still sends the whole state, must reach the server to be stored or
    // refused with a clear 413.
    maxHttpBufferSize: 2 * 1024 * 1024
  });
  const gateway = createGateway({ io, db, sessions, live, pepper: env.PIN_PEPPER, accepting: () => accepting,
    documents, limits: options.limits });

  return {
    io,
    sessions,
    live,
    documents,
    async start(port = Number(env.PORT || 3005)) {
      await checkReadiness(db);
      await documents.prepare();
      await sessions.load();
      // Acknowledged debate actions the last process logged but did not snapshot (it died).
      const recovered = await live.recover();
      if (recovered) console.log('Recovered logged debate actions of ' + recovered + ' committees');
      if (closing) throw new Error('OpenMUN is shutting down');
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        // A conference opens with thousands of people connecting within seconds.
        server.listen(port, host, 2048, () => {
          server.off('error', reject);
          accepting = true;
          resolve();
        });
      });
      return server.address();
    },
    async close() {
      closing = true;
      accepting = false;
      stats.stop();
      await gateway.drain();
      // Failed writes are retried for a few seconds, within PM2's kill_timeout (20 s).
      const lost = await persistence.drain();
      if (lost.length) console.error('Debate state not stored before shutdown for committees:', lost.join(', '));
      await io.close();
    }
  };
}

if (require.main === module) {
  const db = new Pool(databaseConfig());
  const server = createServer(db);
  let stopping = false;
  let cleanupTimer;
  let cleaning;
  function runCleanup() {
    if (cleaning) return;
    // Expired conferences and drafts first, so the sweep frees their files in the same run.
    const retention = cleanup(db).then(async result => ({ ...result, ...await server.documents.sweep() }));
    cleaning = Promise.all([retention, server.sessions.prune()]).then(([result, sessions]) => {
      if (result.messages || result.conferences || result.drafts || result.files || sessions) {
        console.log('Retention cleanup:', { ...result, sessions });
      }
    }).catch(error => {
      console.error('Retention cleanup failed:', error.code || error.name);
    }).finally(() => { cleaning = null; });
  }
  async function stop() {
    if (stopping) return;
    stopping = true;
    clearInterval(cleanupTimer);
    try {
      await server.close();
      await cleaning;
    } finally {
      await db.end();
    }
  }
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => stop().catch(() => { process.exitCode = 1; }));
  }
  server.start().then(({ address, port }) => {
    console.log('OpenMUN listening on ' + address + ':' + port);
    if (!stopping) {
      cleanupTimer = setInterval(runCleanup, 60 * 60 * 1000);
      runCleanup();
    }
  }).catch(error => {
    console.error('OpenMUN startup failed:', error.code || error.message);
    process.exitCode = 1;
    return db.end();
  });
}

module.exports = { createServer };
