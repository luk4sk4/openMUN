const { httpError } = require('../services/auth');
const { createDebateQueue } = require('../services/debateQueue');
const { publicState, privateState } = require('../services/committeeState');
const { CHAIR_ONLY_KEYS } = require('../shared/debate.mjs');

const normalize = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : null;

// The speech log and the motion history: kept with the private state, sent to chairs only.
// options: { limit: false } for what the server stored itself (see committeeState.js).
function chairOnlyState(value, options) {
  const picked = Object.fromEntries(CHAIR_ONLY_KEYS.filter(key => Array.isArray(value?.[key])).map(key => [key, value[key]]));
  return privateState(picked, options);
}

// A stored state is loaded as it is, whatever its size. If it cannot be read at all, the committee
// does not open: falling back to an empty state would let the next action store it over the real one.
function storedState(cid, row) {
  try {
    return { state: publicState(row.estado_debate?.state || row.estado_debate || {}, { limit: false }),
      private: chairOnlyState(row.chair_only, { limit: false }) };
  } catch (error) {
    console.error('Stored debate state of committee ' + cid + ' cannot be read:', error.message);
    throw httpError(500, 'No se pudo abrir el estado guardado de este comité y no se ha modificado nada. Avisa a la organización.');
  }
}

// Debounced, ordered snapshot persistence: the latest revision of each committee is written at
// most every `delay` ms. Broadcasting does not wait for it. A failed write is retried (see
// services/debateQueue.js); a 409 means a newer revision is stored or the committee is gone.
function createPersistence(db, delay = 3000, options = {}) {
  return createDebateQueue(async (committee, { conference, revision, snapshot, chairOnly = {} }) => {
    const result = await db.query(`
      WITH saved AS (
        UPDATE comites SET estado_debate=$3, debate_revision=$4, private_state=private_state || $5::jsonb, actualizado_en=now()
        WHERE id=$1 AND conferencia_id=$2 AND debate_revision<$4
        RETURNING conferencia_id
      )
      UPDATE conferencias SET ultimo_cambio=now() WHERE id IN (SELECT conferencia_id FROM saved)
      RETURNING id
    `, [committee, conference, snapshot, revision, JSON.stringify(chairOnly)]);
    if (!result.rowCount) throw httpError(409, 'Revisión obsoleta o comité no disponible');
    return revision;
  }, delay, (incoming, pending) => incoming.revision > pending.revision, {
    onRetry: (committee, error, failures) => console.error('Snapshot of committee ' + committee + ' not stored (attempt ' + failures +
      '), retrying:', error.code || error.name),
    ...options
  });
}

// In-memory registry of committees with live members. The debate state lives here while a
// committee is in use: the server applies every change to it (realtime/debate.js), so commands
// and joins never read it from the database.
const noteCache = 1000;
const monthAgo = () => { const date = new Date(); date.setUTCMonth(date.getUTCMonth() - 1); return date.getTime(); };

function createLive(db, persistence, { idle = 10 * 60 * 1000, retryUnload = Math.min(idle, 30_000) } = {}) {
  const committees = new Map();
  const loading = new Map();
  const conferences = new Map();

  // An idle committee leaves memory only once everything it changed is stored: unloading while a
  // write still fails would drop the newest state and load an older one from the database next time.
  function unloadLater(entry, wait) {
    entry.idleTimer = setTimeout(async () => {
      entry.idleTimer = null;
      if (entry.members.size || committees.get(entry.id) !== entry) return;
      try {
        await persistence.settle(entry.id);
      } catch {
        // Still failing: the queue keeps retrying and the committee stays loaded meanwhile.
      }
      if (entry.members.size || committees.get(entry.id) !== entry || entry.idleTimer) return;
      if (persistence.pending(entry.id)) unloadLater(entry, retryUnload);
      else committees.delete(entry.id);
    }, wait);
    entry.idleTimer.unref?.();
  }

  async function loadProfiles(entry) {
    const result = await db.query(`SELECT pais FROM perfiles WHERE comite_id=$1 AND rol='delegate'
      AND pais IS NOT NULL AND revocado_en IS NULL`, [entry.id]);
    entry.profileCountries = new Set(result.rows.map(row => normalize(row.pais)));
  }

  // Recent notes and room announcements stay in memory, so entering a committee reads nothing
  // from the database; each person's view is filtered with the same rule the pushes follow.
  async function loadMessages(entry) {
    const recent = "(creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' > statement_timestamp() AT TIME ZONE 'UTC'";
    const [notes, announcements] = await Promise.all([
      db.query(`SELECT * FROM mensajes WHERE conferencia_id=$1 AND comite_id=$2 AND tipo_aviso IS NULL
        AND client_id IS NOT NULL AND ${recent} ORDER BY creado_en DESC,id DESC LIMIT ${noteCache}`, [entry.conferenceId, entry.id]),
      db.query(`SELECT * FROM mensajes WHERE conferencia_id=$1 AND comite_id=$2 AND tipo_aviso='room_announcement'
        AND estado='delivered' AND ${recent} ORDER BY creado_en DESC,id DESC LIMIT 200`, [entry.conferenceId, entry.id])
    ]);
    entry.notes = notes.rows;
    entry.announcements = announcements.rows;
  }

  async function load(cid) {
    const row = (await db.query(`SELECT conferencia_id,estado_debate,debate_revision,
      jsonb_build_object(${CHAIR_ONLY_KEYS.map(key => `'${key}',private_state->'${key}'`).join(',')}) AS chair_only
      FROM comites WHERE id=$1`, [cid])).rows[0];
    if (!row) throw httpError(404, 'Comité no disponible');
    const entry = { id: cid, conferenceId: row.conferencia_id, revision: Number(row.debate_revision),
      ...storedState(cid, row), members: new Map(),
      // holds: delegations kept for PIN delegates who just disconnected (handlers/committee.js).
      profileCountries: new Set(), holds: new Map(), idleTimer: null, outbox: null, lastFlush: 0,
      notes: [], announcements: [], presence: { joined: new Map(), left: new Set(), timer: null } };
    await Promise.all([loadProfiles(entry), loadMessages(entry)]);
    conferences.set(cid, row.conferencia_id);
    committees.set(cid, entry);
    return entry;
  }

  return {
    normalize,
    async get(cid) {
      const existing = committees.get(cid);
      if (existing) return existing;
      if (!loading.has(cid)) loading.set(cid, load(cid).finally(() => loading.delete(cid)));
      return loading.get(cid);
    },
    peek: cid => committees.get(cid),
    // Committees held in memory right now (someone is in them, or they still have writes to store).
    get loadedCount() { return committees.size; },
    async conferenceOf(cid) {
      if (conferences.has(cid)) return conferences.get(cid);
      const row = (await db.query('SELECT conferencia_id FROM comites WHERE id=$1', [cid])).rows[0];
      if (!row) return null;
      if (conferences.size >= 10_000) conferences.delete(conferences.keys().next().value);
      conferences.set(cid, row.conferencia_id);
      return row.conferencia_id;
    },
    addMember(entry, socketId, member) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
      entry.members.set(socketId, member);
    },
    removeMember(entry, socketId) {
      entry.members.delete(socketId);
      if (!entry.members.size && !entry.idleTimer) unloadLater(entry, idle);
    },
    // Keep a newer state (see realtime/debate.js) and queue it for persistence.
    apply(entry, revision, state) {
      entry.revision = revision;
      entry.state = state;
      persistence.enqueue(entry.id, { conference: entry.conferenceId, revision,
        snapshot: { version: 2, state }, chairOnly: entry.private }).catch(error => {
        if (error.status === 409) {
          console.warn('Snapshot of committee ' + entry.id + ' revision ' + revision +
            ' not stored: a newer revision is stored or the committee was removed');
        } else {
          console.error('Snapshot of committee ' + entry.id + ' revision ' + revision + ' was not stored:',
            error.cause?.code || error.code || error.name);
        }
      });
    },
    settle: cid => persistence.settle(cid),
    // Keep the cached history in step with every stored note and announcement.
    recordNote(entry, row) {
      const index = entry.notes.findIndex(note => note.id === row.id);
      if (index >= 0) entry.notes[index] = row;
      else {
        entry.notes.unshift(row);
        if (entry.notes.length > noteCache) entry.notes.length = noteCache;
      }
    },
    recordAnnouncement(entry, row) {
      const rest = entry.announcements.filter(item => item.id !== row.id);
      entry.announcements = (row.estado === 'delivered' ? [row, ...rest] : rest).slice(0, 200);
    },
    recentNotes: entry => { const since = monthAgo(); return entry.notes.filter(row => new Date(row.creado_en).getTime() > since); },
    recentAnnouncements: entry => { const since = monthAgo(); return entry.announcements.filter(row => new Date(row.creado_en).getTime() > since); },
    // History restored from a backup bypasses the live path; reload what members will be shown.
    async reloadMessages(cid) {
      const entry = committees.get(cid);
      if (entry) await loadMessages(entry);
    },
    async refreshProfiles(cids) {
      for (const cid of cids) {
        const entry = cid && committees.get(cid);
        if (entry) await loadProfiles(entry);
      }
    },
    drop(cid) {
      const entry = committees.get(cid);
      if (entry) {
        clearTimeout(entry.idleTimer);
        clearTimeout(entry.outbox?.timer);
      }
      committees.delete(cid);
      conferences.delete(cid);
      return entry;
    },
    peers(entry) {
      return [...entry.members.entries()].map(([socketId, member]) => peerView(socketId, member));
    },
    get size() {
      return committees.size;
    }
  };
}

function peerView(socketId, member) {
  return { peerId: socketId, socketId, role: member.role, country: member.country, clientId: member.userId,
    name: member.name, global: member.global };
}

module.exports = { createLive, createPersistence, normalize, peerView, chairOnlyState };
