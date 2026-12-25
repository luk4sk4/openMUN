// The server holds each committee's debate state and is the only one that changes it. Chairs,
// secretariat, organization and delegates send actions; every action is applied here with the
// shared rules (src/shared/debate.mjs), stored through the debounced queue and pushed to the room
// as small operations. Any chair can run the room, several at once, and nothing stops when one
// closes the tab.
const { httpError } = require('../services/auth');
const { publicState, privateState, viewFor, REQUEST_KEYS, stateLimit, tooLarge } = require('../services/committeeState');
const { reduceDebate, diffOps, followRenames, parcheInverso, CHAIR_ONLY_KEYS, CHAIR_ONLY_LOGS } = require('../shared/debate.mjs');
const { DESHACIBLES } = require('../shared/deshacer.mjs');
const { TOPE_PUNTUACION, MOTIVOS_PUNTUACION, recordarBajas, esAccionPuntuacion } = require('../shared/puntuacion.mjs');
const { SCORERS } = require('../services/policy');
const { automaticMinimum } = require('../services/documents');
const { rooms } = require('./rooms');

const chairOnly = new Set(CHAIR_ONLY_KEYS);
// What the pushes leave out for whoever is not a chair or the organization, as viewFor does.
const restricted = new Set([...CHAIR_ONLY_KEYS, ...REQUEST_KEYS]);
const publicKeyCache = new Map();
const isPublicKey = key => {
  if (typeof key !== 'string' || chairOnly.has(key)) return false;
  if (!publicKeyCache.has(key)) {
    if (publicKeyCache.size >= 1000) publicKeyCache.clear();
    publicKeyCache.set(key, Object.hasOwn(publicState({ [key]: null }), key));
  }
  return publicKeyCache.get(key);
};

// Pushes for one committee are grouped: the first change after a quiet moment goes out at once,
// later ones travel together after a pause that grows with the room (4 ms per member, 50 ms to
// 1 s). Each push costs one socket write per member, so a full room of 264 where every delegate
// votes in the same seconds receives one push a second with all the votes, not one per vote.
const stateWindow = entry => Math.min(1000, Math.max(50, entry.members.size * 4));

// Bytes one top-level key takes in the stored JSON ("key":value). Each committee keeps them per key, so an
// action measures only what it changed, not the whole state.
const keyBytes = (key, value) => value === undefined ? 0
  : Buffer.byteLength(JSON.stringify(key)) + 1 + Buffer.byteLength(JSON.stringify(value));
const measure = state => new Map(Object.entries(state).map(([key, value]) => [key, keyBytes(key, value)]));
// Length of JSON.stringify({ ...state, ...changes }) from the sizes of state's keys and of the changes.
function bytesWith(sizes, changes) {
  let bytes = 2;
  let keys = 0;
  for (const [key, size] of sizes) if (size && !changes.has(key)) { bytes += size; keys++; }
  for (const size of changes.values()) if (size) { bytes += size; keys++; }
  return bytes + Math.max(0, keys - 1);
}
const totalBytes = sizes => bytesWith(sizes, new Map());
const sizesOf = changes => new Map(Object.entries(changes).map(([key, value]) => [key, keyBytes(key, value)]));

// The speech log and the motion history only grow and no action empties them, so refusing a change
// once they are full would stop the debate (every speaker passed is logged). They keep instead their
// newest entries that fit in the limit, as they already keep only the newest MAX_LOG entries.
// All of them are newest first. The scoring is never trimmed: it has its own limit, below the
// shared one, and only the actions that would take it over that limit are refused. Returns the
// changes, with trimmed lists added when needed, and the size of each one.
function fitLogs(entry, sizes, changes) {
  const changed = sizesOf(changes);
  const scoring = changed.get('puntuacion') ?? 0;
  if (scoring > TOPE_PUNTUACION && scoring > (sizes.get('puntuacion') ?? 0)) throw httpError(413, MOTIVOS_PUNTUACION.lleno);
  if (bytesWith(sizes, changed) <= stateLimit) return { changes, changed };
  const merged = { ...entry.private, ...changes };
  const fitted = { ...changes };
  let trimmed = 0;
  while (bytesWith(sizes, changed) > stateLimit) {
    const key = CHAIR_ONLY_LOGS.filter(name => Array.isArray(merged[name]) && merged[name].length > 1)
      .sort((a, b) => (changed.get(b) ?? sizes.get(b) ?? 0) - (changed.get(a) ?? sizes.get(a) ?? 0))[0];
    if (!key) throw tooLarge();
    const keep = Math.floor(merged[key].length * 0.9);
    trimmed += merged[key].length - keep;
    merged[key] = fitted[key] = merged[key].slice(0, keep);
    changed.set(key, keyBytes(key, merged[key]));
  }
  console.warn('Committee ' + entry.id + ': dropped the ' + trimmed + ' oldest log entries to stay under 1 MB');
  return { changes: fitted, changed };
}

// Applies one action to a committee in memory with the shared rules: what the server does for each
// action it receives, and what loading a committee does again for the actions logged after its
// stored snapshot (realtime/live.js), so both reach the same state. `revision` is the one the action
// produces (the next one, or the logged one on replay). Returns { changed, revision, ops }.
function step(entry, action, revision = entry.revision + 1) {
  const current = { ...entry.state, ...entry.private };
  let next;
  try {
    next = reduceDebate(current, action);
  } catch {
    throw httpError(400, 'Acción inválida');
  }
  if (next === current) return { changed: false, revision: entry.revision };
  const changedPublic = {};
  const changedPrivate = {};
  for (const key of Object.keys(next)) {
    if (next[key] === current[key]) continue;
    if (chairOnly.has(key)) changedPrivate[key] = next[key];
    else if (isPublicKey(key)) changedPublic[key] = next[key];
  }
  // Only what reaches the room is sanitized and compared, so a vote costs one small operation.
  // Sizes are checked on the whole state, from the stored size of each key.
  const sizes = entry.sizes ??= { state: measure(entry.state), private: measure(entry.private) };
  // Against the clean state in memory: what the action did not touch is not cleaned again.
  const cleanPublic = publicState(changedPublic, { limit: false }, entry.state);
  // The public state never grows past the limit: the action is refused before anything changes,
  // and the chairs can shorten lists to go on. A state already over it (an old import) still
  // takes every action that does not make it bigger.
  const publicSizes = sizesOf(cleanPublic);
  const after = bytesWith(sizes.state, publicSizes);
  if (after > stateLimit && after > totalBytes(sizes.state)) throw tooLarge();
  const { changes: cleanPrivate, changed: privateSizes } = Object.keys(changedPrivate).length
    ? fitLogs(entry, sizes.private, privateState(changedPrivate, { limit: false }, entry.private)) : { changes: {}, changed: [] };
  const ops = [...diffOps(entry.state, cleanPublic, Object.keys(cleanPublic)),
    ...diffOps(entry.private, cleanPrivate, Object.keys(cleanPrivate))];
  if (!ops.length) return { changed: false, revision: entry.revision };
  for (const [key, size] of publicSizes) sizes.state.set(key, size);
  for (const [key, size] of privateSizes) sizes.private.set(key, size);
  entry.private = { ...entry.private, ...cleanPrivate };
  entry.state = { ...entry.state, ...cleanPublic };
  entry.revision = revision;
  return { changed: true, revision, ops };
}

// When a chair did something, as their browser says it in the server's time: what was done without
// connection counts from then, not from when it arrived. Never in the future, nor from another day, nor
// before the clock's last change. An old order for a clock that somebody moved since is refused: theirs stays.
const LONGEST_CUT = 12 * 3600 * 1000;
const SAME_MOMENT = 5000;
function momentOf(entry, type, at, now = Date.now()) {
  if (!Number.isFinite(at)) return now;
  const moved = Math.min(now, entry.state.relojDebateState?.timestamp || 0);
  if (type === 'controlarRelojDebate' && at < moved - SAME_MOMENT) {
    throw httpError(409, 'Otra Mesa movió el reloj mientras no tenías conexión: queda como está en la sala.');
  }
  return Math.round(Math.min(now, Math.max(at, moved, now - LONGEST_CUT)));
}

// What tells an action from another: its id, and for the scoring who scores as well.
const actionKey = (type, payload, id) => (esAccionPuntuacion(type) ? payload?.a ?? '' : '') + id;

// The last actions of the chairs in a committee, with the state before and after each (references: what
// did not change is shared). They live only in memory: after a restart there is nothing left to undo.
const MAX_UNDO = 60;
const snapshot = entry => ({ ...entry.state, ...entry.private });
function remember(entry, action, before) {
  // The clock, because passing to the next speaker also moves it; an undo, to redo it.
  if (!DESHACIBLES.has(action.type) && !['deshacer', 'controlarRelojDebate'].includes(action.type)) return;
  entry.done = [...(entry.done ?? []), { id: action.id, at: action.at, before, after: snapshot(entry) }].slice(-MAX_UNDO);
}
// «Undo» names the actions; what they changed is worked out here, never taken from the browser, and
// travels in the logged action so that replaying it reaches the same state.
function resolveUndo(entry, action) {
  const ids = Array.isArray(action.payload.acciones) ? action.payload.acciones.slice(0, 10) : [];
  const done = (entry.done ?? []).filter(item => ids.includes(item.id));
  if (!ids.length || done.length !== new Set(ids).size) throw httpError(409, 'Esto ya no se puede deshacer.');
  const parches = done.reverse().map(item => parcheInverso(item.before, item.after, item.at)).filter(Boolean);
  return { ...action, payload: { parches } };
}

function createDebate({ io, live, documents }) {
  // The two audiences of a room; each member is in exactly one role room, so a role nobody listed
  // receives the least.
  const chairRooms = cid => SCORERS.map(role => rooms.liveRole(cid, role));
  const toChairs = cid => io.to(chairRooms(cid));
  const toOthers = cid => io.to(rooms.live(cid)).except(chairRooms(cid));

  // A push carries its changes per revision ({ from, revision, steps: [[revision, ops], ...] }), so a
  // member who just joined or re-synced skips the revisions its state already includes.
  function flush(entry) {
    const out = entry.outbox;
    if (!out) return;
    clearTimeout(out.timer);
    entry.outbox = null;
    entry.lastFlush = Date.now();
    // at: the server's time, so each browser can count the debate clock down with the same reference.
    const base = { comiteId: entry.id, from: out.from, revision: out.revision, ids: out.ids, at: Date.now() };
    if (!out.steps.some(([, ops]) => ops.some(op => restricted.has(op[0][0])))) {
      io.to(rooms.live(entry.id)).emit('luax-state', { ...base, steps: out.steps });
      return;
    }
    // Whoever does not see a change still receives its revision (with fewer steps, or none), so
    // nobody finds a gap and asks for the whole state again.
    toChairs(entry.id).emit('luax-state', { ...base, steps: out.steps });
    toOthers(entry.id).emit('luax-state', { ...base, steps: out.steps
      .map(([revision, ops]) => [revision, ops.filter(op => !restricted.has(op[0][0]))]).filter(([, ops]) => ops.length) });
  }

  function queue(entry, revision, ops, id) {
    const out = entry.outbox ??= { from: revision, revision, steps: [], ids: [], timer: null };
    out.revision = revision;
    out.steps.push([revision, ops]);
    if (id) out.ids.push(id);
    if (out.timer) return;
    const wait = (entry.lastFlush || 0) + stateWindow(entry) - Date.now();
    if (wait <= 0) flush(entry);
    else out.timer = setTimeout(() => flush(entry), wait);
  }

  // Open document lists are told to refresh once a renamed delegation's documents have followed it.
  const documentsMoved = entry => () => io.to([rooms.member(entry.conferenceId, entry.id), rooms.global(entry.conferenceId)])
    .emit('conf-event', { type: 'documents.changed', data: { comiteId: entry.id } });

  // The signatures a draft resolution needs follow the attendance: open lists refresh when it changes.
  const minimumMoved = (entry, before) => {
    const { paises } = entry.state;
    if (paises !== before && automaticMinimum(paises) !== automaticMinimum(before)) documents.changedGrouped(entry.conferenceId, entry.id);
  };

  return {
    flush,

    // What one member is allowed to see of the committee's state.
    stateFor: (entry, role) => viewFor(role, entry.state, entry.private),

    // Apply one action. Returns the revision it produced, or the current one when nothing changed,
    // and `stored`: a promise that settles once the action is in the debate log (live.record). The
    // caller acknowledges only after it, so an acknowledged action survives the process dying.
    // The room sees the change at once, as before. echo: the push names the action, for its sender.
    apply(entry, action, { echo = false } = {}) {
      const { paises } = entry.state;
      const before = snapshot(entry);
      const undone = action.type === 'deshacer' && action.payload.acciones;
      if (action.type === 'deshacer') action = resolveUndo(entry, action);
      const result = step(entry, action);
      if (!result.changed) {
        if (undone) throw httpError(409, 'Alguien lo cambió después: no queda nada que deshacer.');
        return { changed: false, revision: entry.revision, stored: null };
      }
      if (undone) entry.done = entry.done.filter(item => !undone.includes(item.id));
      remember(entry, action, before);
      const stored = live.record(entry, result.revision, action);
      live.apply(entry, result.revision, entry.state);
      queue(entry, result.revision, result.ops, echo ? action.id : null);
      live.followRenames(entry, paises, documentsMoved(entry));
      minimumMoved(entry, paises);
      return { changed: true, revision: result.revision, stored };
    },

    // An import or an organization edit replaces part of the state at once.
    // The caller checks the size of what it imports (see handlers/conference.js).
    replace(entry, state, privatePart) {
      flush(entry);
      entry.sizes = null;
      entry.done = [];
      const revision = entry.revision + 1;
      const { paises } = entry.state;
      // The logs follow a delegation the import renames, as they do when a chair renames it.
      const all = followRenames({ ...state, ...entry.private, ...privatePart }, paises);
      if (all.puntuacion) all.puntuacion = recordarBajas(all.puntuacion, paises, all.paises);
      const pick = source => Object.fromEntries(Object.keys(source).map(key => [key, all[key]]));
      entry.private = pick({ ...entry.private, ...privatePart });
      state = pick(state);
      live.apply(entry, revision, state);
      live.followRenames(entry, paises, documentsMoved(entry));
      minimumMoved(entry, paises);
      entry.lastFlush = Date.now();
      const at = Date.now();
      toChairs(entry.id).emit('luax-state', { comiteId: entry.id, revision, at, state: viewFor(SCORERS[0], state, entry.private) });
      toOthers(entry.id).emit('luax-state', { comiteId: entry.id, revision, at, state: viewFor(null, state) });
      return revision;
    }
  };
}

module.exports = { createDebate, step, momentOf, actionKey, isPublicKey, stateWindow, keyBytes, measure, totalBytes };
