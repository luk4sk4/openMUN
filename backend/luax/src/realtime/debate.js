// The server holds each committee's debate state and is the only one that changes it. Chairs,
// secretariat, organization and delegates send actions; every action is applied here with the
// shared rules (src/shared/debate.mjs), stored through the debounced queue and pushed to the room
// as small operations. Any chair can run the room, several at once, and nothing stops when one
// closes the tab.
const { httpError } = require('../services/auth');
const { publicState, privateState, viewFor, REQUEST_KEYS, CHAIR_ROLES, REQUEST_ROLES, stateLimit, tooLarge } = require('../services/committeeState');
const { reduceDebate, diffOps, CHAIR_ONLY_KEYS } = require('../shared/debate.mjs');
const { rooms } = require('./rooms');

const chairOnly = new Set(CHAIR_ONLY_KEYS);
// The three audiences of a room, as viewFor sees them: [roles, keys their pushes leave out]. No roles:
// everyone else in the room, so a role nobody listed receives the least.
const audiences = [
  [CHAIR_ROLES, new Set()],
  [REQUEST_ROLES.filter(role => !CHAIR_ROLES.includes(role)), chairOnly],
  [null, new Set([...CHAIR_ONLY_KEYS, ...REQUEST_KEYS])]
];
const restricted = audiences.at(-1)[1];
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
// Both lists are newest first. Returns the changes, with trimmed lists added when needed.
function fitLogs(entry, sizes, changes) {
  const changed = sizesOf(changes);
  if (bytesWith(sizes, changed) <= stateLimit) return changes;
  const merged = { ...entry.private, ...changes };
  const fitted = { ...changes };
  let trimmed = 0;
  while (bytesWith(sizes, changed) > stateLimit) {
    const key = CHAIR_ONLY_KEYS.filter(name => Array.isArray(merged[name]) && merged[name].length > 1)
      .sort((a, b) => (changed.get(b) ?? sizes.get(b) ?? 0) - (changed.get(a) ?? sizes.get(a) ?? 0))[0];
    if (!key) throw tooLarge();
    const keep = Math.floor(merged[key].length * 0.9);
    trimmed += merged[key].length - keep;
    merged[key] = fitted[key] = merged[key].slice(0, keep);
    changed.set(key, keyBytes(key, merged[key]));
  }
  console.warn('Committee ' + entry.id + ': dropped the ' + trimmed + ' oldest log entries to stay under 1 MB');
  return fitted;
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
  const cleanPrivate = Object.keys(changedPrivate).length
    ? fitLogs(entry, sizes.private, privateState(changedPrivate, { limit: false }, entry.private)) : {};
  const ops = [...diffOps(entry.state, cleanPublic, Object.keys(cleanPublic)),
    ...diffOps(entry.private, cleanPrivate, Object.keys(cleanPrivate))];
  if (!ops.length) return { changed: false, revision: entry.revision };
  for (const [key, size] of publicSizes) sizes.state.set(key, size);
  for (const [key, size] of sizesOf(cleanPrivate)) sizes.private.set(key, size);
  entry.private = { ...entry.private, ...cleanPrivate };
  entry.state = { ...entry.state, ...cleanPublic };
  entry.revision = revision;
  return { changed: true, revision, ops };
}

function createDebate({ io, live }) {
  const roleRooms = (cid, roles) => roles.map(role => rooms.liveRole(cid, role));
  // Where to send what one audience receives; each member is in exactly one role room.
  const audience = (cid, roles) => roles ? io.to(roleRooms(cid, roles))
    : io.to(rooms.live(cid)).except(roleRooms(cid, REQUEST_ROLES));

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
    for (const [roles, hidden] of audiences) {
      const steps = hidden.size ? out.steps.map(([revision, ops]) => [revision, ops.filter(op => !hidden.has(op[0][0]))])
        .filter(([, ops]) => ops.length) : out.steps;
      audience(entry.id, roles).emit('luax-state', { ...base, steps });
    }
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
      const result = step(entry, action);
      if (!result.changed) return { changed: false, revision: entry.revision, stored: null };
      const stored = live.record(entry, result.revision, action);
      live.apply(entry, result.revision, entry.state);
      queue(entry, result.revision, result.ops, echo ? action.id : null);
      live.followRenames(entry, paises, documentsMoved(entry));
      return { changed: true, revision: result.revision, stored };
    },

    // An import or an organization edit replaces part of the state at once.
    // The caller checks the size of what it imports (see handlers/conference.js).
    replace(entry, state, privatePart) {
      flush(entry);
      entry.sizes = null;
      const revision = entry.revision + 1;
      const { paises } = entry.state;
      if (privatePart) entry.private = { ...entry.private, ...privatePart };
      live.apply(entry, revision, state);
      live.followRenames(entry, paises, documentsMoved(entry));
      entry.lastFlush = Date.now();
      const at = Date.now();
      for (const [roles] of audiences) {
        audience(entry.id, roles).emit('luax-state', { comiteId: entry.id, revision, at, state: viewFor(roles?.[0], state, entry.private) });
      }
      return revision;
    }
  };
}

module.exports = { createDebate, step, isPublicKey, stateWindow, keyBytes, measure, totalBytes };
