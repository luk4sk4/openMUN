const { httpError, id } = require('../services/auth');
const { actions, has } = require('../services/policy');
const { identityRooms } = require('./rooms');
const { createCommitteeHandlers } = require('./handlers/committee');
const { createConferenceHandlers } = require('./handlers/conference');
const { createNoticeHandlers } = require('./handlers/notices');
const { createChecklistHandlers } = require('./handlers/checklist');
const { createProfileHandlers } = require('./handlers/profiles');
const { createDebate } = require('./debate');

function createBucket(rate, burst, now = Date.now) {
  let tokens = burst;
  let last = now();
  return () => {
    const time = now();
    tokens = Math.min(burst, tokens + (time - last) * rate / 1000);
    last = time;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

// The only way clients talk to OpenMUN after signing in: one Socket.IO connection per session,
// one 'rpc' event for every read and write, and pushes ('conf-event', 'luax-message',
// 'luax-state') sent to the rooms allowed to see them.
function createGateway({ io, db, sessions, live, pepper, accepting, limits = {} }) {
  const bySession = new Map();
  const socketsOf = digest => bySession.get(digest) ?? new Set();
  const debate = createDebate({ io, live });
  const deps = { io, db, sessions, live, pepper, socketsOf, debate };
  const committee = createCommitteeHandlers(deps);
  const handlers = { ...createConferenceHandlers(deps), ...createNoticeHandlers(deps), ...createChecklistHandlers(deps),
    ...createProfileHandlers(deps), ...committee };
  for (const action of Object.keys(actions)) {
    if (typeof handlers[action] !== 'function') throw new Error('Missing realtime handler: ' + action);
  }
  const pending = new Set();
  const perSession = limits.socketsPerSession ?? 5;

  sessions.onRevoke(digests => {
    for (const digest of digests) for (const socket of [...socketsOf(digest)]) socket.disconnect(true);
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const actor = accepting() ? sessions.get(token) : undefined;
    if (!actor) return next(new Error('Sesión inválida'));
    const digest = sessions.digestOf(token);
    if (socketsOf(digest).size >= perSession) return next(new Error('Demasiadas conexiones para esta sesión'));
    socket.data.digest = digest;
    next();
  });

  async function run(socket, message) {
    const digest = socket.data.digest;
    const actor = sessions.byDigest(digest);
    if (!accepting() || !actor) {
      socket.disconnect(true);
      throw httpError(401, 'Sesión no disponible');
    }
    const action = message?.action;
    if (!has(actions, action)) throw httpError(400, 'Acción desconocida');
    const spec = actions[action];
    if (!spec.roles.includes(actor.role)) throw httpError(403, 'Acceso denegado');
    const payload = message.payload ?? {};
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw httpError(400, 'Datos inválidos');
    if (payload.confId !== undefined && payload.confId !== actor.conferenceId) throw httpError(403, 'Acceso denegado');
    const ctx = { actor, socket, digest, payload, committeeId: null };
    if (spec.committee) {
      const cid = id(payload.comiteId);
      const conferenceId = await live.conferenceOf(cid);
      if (!conferenceId) throw httpError(404, 'Comité no disponible');
      if (conferenceId !== actor.conferenceId ||
          (actor.committeeId !== cid && !(actor.committeeId == null && ['org', 'staff'].includes(actor.role)))) {
        throw httpError(403, 'Acceso denegado');
      }
      if (spec.joined && !socket.data.committees.has(cid)) throw httpError(403, 'Debe entrar al comité');
      ctx.committeeId = cid;
    }
    return handlers[action](ctx);
  }

  io.on('connection', socket => {
    const digest = socket.data.digest;
    const actor = sessions.byDigest(digest);
    if (!actor) return socket.disconnect(true);
    socket.data.committees = new Set();
    let group = bySession.get(digest);
    if (!group) bySession.set(digest, group = new Set());
    group.add(socket);
    socket.join(identityRooms(actor));
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, actor.expiresAt - Date.now()));
    const take = createBucket(limits.rate ?? 20, limits.burst ?? 60);

    socket.on('rpc', (message, reply) => {
      const ack = typeof reply === 'function' ? reply : () => {};
      if (!take()) return ack({ ok: false, status: 429, error: 'Demasiadas solicitudes' });
      const job = Promise.resolve().then(() => run(socket, message)).then(
        data => ack({ ok: true, data: data ?? {} }),
        error => {
          if (!error.status) {
            console.error('Realtime operation failed:', message?.action, error.code || error.name,
              process.env.OPENMUN_DEBUG ? error.message : '');
          }
          ack({ ok: false, status: error.status || 500, error: error.status ? error.message : 'No se pudo completar la operación' });
        });
      pending.add(job);
      job.finally(() => pending.delete(job));
    });

    socket.on('disconnect', () => {
      clearTimeout(expiry);
      committee.disconnected(socket);
      group.delete(socket);
      if (!group.size && bySession.get(digest) === group) bySession.delete(digest);
    });
  });

  return {
    async drain() {
      await Promise.allSettled([...pending]);
    },
    get connections() {
      return io.sockets.sockets.size;
    }
  };
}

module.exports = { createGateway, createBucket };
