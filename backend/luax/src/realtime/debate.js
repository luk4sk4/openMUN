// The server holds each committee's debate state and is the only one that changes it. Chairs,
// secretariat, organization and delegates send actions; every action is applied here with the
// shared rules (src/shared/debate.mjs), stored through the debounced queue and pushed to the room
// as small operations. Any chair can run the room, several at once, and nothing stops when one
// closes the tab.
const { httpError } = require('../services/auth');
const { publicState, privateState } = require('../services/committeeState');
const { reduceDebate, diffOps, CHAIR_ONLY_KEYS } = require('../shared/debate.mjs');
const { rooms } = require('./rooms');

const chairOnly = new Set(CHAIR_ONLY_KEYS);
// Roles that also receive the speech log and the motion history.
const privileged = ['chair', 'org'];
const isPublicKey = key => typeof key === 'string' && !chairOnly.has(key) && Object.hasOwn(publicState({ [key]: null }), key);

// Pushes for one committee are grouped: the first change after a quiet moment goes out at once,
// later ones travel together after a pause that grows with the room (4 ms per member, 50 ms to
// 1 s). Each push costs one socket write per member, so a full room of 264 where every delegate
// votes in the same seconds receives one push a second with all the votes, not one per vote.
const stateWindow = entry => Math.min(1000, Math.max(50, entry.members.size * 4));

function createDebate({ io, live }) {
  const chairRooms = cid => privileged.map(role => rooms.liveRole(cid, role));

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
    if (!out.steps.some(([, ops]) => ops.some(op => chairOnly.has(op[0][0])))) {
      io.to(rooms.live(entry.id)).emit('luax-state', { ...base, steps: out.steps });
      return;
    }
    const shared = out.steps.map(([revision, ops]) => [revision, ops.filter(op => !chairOnly.has(op[0][0]))])
      .filter(([, ops]) => ops.length);
    io.to(chairRooms(entry.id)).emit('luax-state', { ...base, steps: out.steps });
    io.to(rooms.live(entry.id)).except(chairRooms(entry.id)).emit('luax-state', { ...base, steps: shared });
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

  return {
    flush,

    // What one member is allowed to see of the committee's state.
    stateFor(entry, role) {
      return privileged.includes(role) ? { ...entry.state, ...entry.private } : entry.state;
    },

    // Apply one action. Returns the revision it produced, or the current one when nothing changed.
    // echo: the push names the action, for the browser that sent it.
    apply(entry, action, { echo = false } = {}) {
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
      const cleanPublic = publicState(changedPublic);
      const cleanPrivate = Object.keys(changedPrivate).length ? privateState(changedPrivate) : {};
      const ops = [...diffOps(entry.state, cleanPublic, Object.keys(cleanPublic)),
        ...diffOps(entry.private, cleanPrivate, Object.keys(cleanPrivate))];
      if (!ops.length) return { changed: false, revision: entry.revision };
      const revision = entry.revision + 1;
      entry.private = { ...entry.private, ...cleanPrivate };
      live.apply(entry, revision, { ...entry.state, ...cleanPublic });
      queue(entry, revision, ops, echo ? action.id : null);
      return { changed: true, revision };
    },

    // An import or an organization edit replaces part of the state at once.
    replace(entry, state, privatePart) {
      flush(entry);
      const revision = entry.revision + 1;
      if (privatePart) entry.private = { ...entry.private, ...privatePart };
      live.apply(entry, revision, state);
      entry.lastFlush = Date.now();
      const at = Date.now();
      io.to(chairRooms(entry.id)).emit('luax-state', { comiteId: entry.id, revision, at, state: { ...state, ...entry.private } });
      io.to(rooms.live(entry.id)).except(chairRooms(entry.id)).emit('luax-state', { comiteId: entry.id, revision, at, state });
      return revision;
    }
  };
}

module.exports = { createDebate, isPublicKey, stateWindow };
