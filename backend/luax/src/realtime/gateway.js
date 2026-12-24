const { httpError, id, withinDepth } = require('../services/auth');
const { actions, has } = require('../services/policy');
const { identityRooms } = require('./rooms');
const { createCommitteeHandlers } = require('./handlers/committee');
const { createConferenceHandlers } = require('./handlers/conference');
const { createNoticeHandlers } = require('./handlers/notices');
const { createChecklistHandlers } = require('./handlers/checklist');
const { createProfileHandlers } = require('./handlers/profiles');
const { createDocumentHandlers } = require('./handlers/documents');
const { createCloudHandlers } = require('./handlers/cloud');
const { createSessionHandlers } = require('./handlers/session');
const { createTeamHandlers } = require('./handlers/teams');
const { createDebate } = require('./debate');
const { createCrisis } = require('./crisis');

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
function createGateway({ io, db, sessions, live, pepper, accepting, documents, limits = {} }) {
  const bySession = new Map();
  const socketsOf = digest => bySession.get(digest) ?? new Set();
  const debate = createDebate({ io, live, documents });
  const crisis = createCrisis({ io, db, live });
  const deps = { io, db, sessions, live, pepper, socketsOf, debate, documents, crisis };
  const committee = createCommitteeHandlers(deps);
  const handlers = { ...createConferenceHandlers(deps), ...createNoticeHandlers(deps), ...createChecklistHandlers(deps),
    ...createProfileHandlers(deps), ...createDocumentHandlers(deps), ...createCloudHandlers(deps), ...createTeamHandlers(deps),
    ...createSessionHandlers(deps), ...committee };
  for (const action of Object.keys(actions)) {
    if (typeof handlers[action] !== 'function') throw new Error('Missing realtime handler: ' + action);
  }
  const pending = new Set();
  const perSession = limits.socketsPerSession ?? 5;

  // A revoked session's connections close at once, except one still answering a request: it closes
  // right after that answer, so whoever changed their own PIN learns that the change was made (and
  // signs in again) instead of seeing a lost connection. The session is gone meanwhile, so the
  // connection takes no further request.
  sessions.onRevoke(digests => {
    for (const digest of digests) {
      for (const socket of [...socketsOf(digest)]) {
        if (socket.data.inflight) socket.data.revoked = true;
        else socket.disconnect(true);
      }
    }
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
    // Shutting down for a restart: the session survives it, so the client keeps it and retries.
    if (!accepting()) throw httpError(503, 'Servicio no disponible');
    const actor = sessions.byDigest(digest);
    if (!actor) {
      // Revoked while answering another request: that answer closes the connection when it is sent.
      if (!socket.data.revoked) socket.disconnect(true);
      throw httpError(401, 'Sesión no disponible');
    }
    const action = message?.action;
    if (!has(actions, action)) throw httpError(400, 'Acción desconocida');
    if (!withinDepth(message)) throw httpError(400, 'Datos demasiado anidados');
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
      if (conferenceId !== actor.conferenceId || (spec.committee !== 'conference' &&
          actor.committeeId !== cid && !(actor.committeeId == null && ['org', 'staff'].includes(actor.role)))) {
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
    // While connected the session is renewed before it expires; the client stores the new expiry.
    // A venue's renewals are spread over a few minutes instead of landing in the same second.
    let expiry;
    let closed = false;
    const keepAlive = () => {
      if (closed) return;
      const current = sessions.byDigest(digest);
      if (!current) return socket.disconnect(true);
      const ahead = sessions.lifetimeOf(current) / 2;
      const wait = Math.max(0, current.expiresAt - Date.now() - ahead) + Math.random() * Math.min(ahead / 4, 5 * 60_000);
      expiry = setTimeout(async () => {
        try {
          if (closed) return;
          const renewed = await sessions.renew(digest);
          if (closed) return;
          if (!renewed) return socket.disconnect(true);
          socket.emit('session-renewed', { expiresAt: renewed.expiresAt });
          keepAlive();
        } catch (error) {
          console.error('Session renewal failed:', error.code || error.name);
          const left = (sessions.byDigest(digest)?.expiresAt ?? 0) - Date.now();
          if (left <= 0) return socket.disconnect(true);
          expiry = setTimeout(keepAlive, Math.min(60_000, left));
        }
      }, wait);
    };
    keepAlive();
    const take = createBucket(limits.rate ?? 20, limits.burst ?? 60);

    socket.data.inflight = 0;
    socket.on('rpc', (message, reply) => {
      const ack = typeof reply === 'function' ? reply : () => {};
      if (!take()) return ack({ ok: false, status: 429, error: 'Demasiadas solicitudes' });
      socket.data.inflight++;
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
      job.finally(() => {
        pending.delete(job);
        // The answer is queued before the close, and the transport sends it first.
        if (--socket.data.inflight === 0 && socket.data.revoked) socket.disconnect(true);
      });
    });

    socket.on('disconnect', () => {
      closed = true;
      clearTimeout(expiry);
      committee.disconnected(socket);
      group.delete(socket);
      if (!group.size && bySession.get(digest) === group) bySession.delete(digest);
    });
  });

  return {
    crisis,
    async drain() {
      await Promise.allSettled([...pending]);
    },
    get connections() {
      return io.sockets.sockets.size;
    }
  };
}

module.exports = { createGateway, createBucket };
