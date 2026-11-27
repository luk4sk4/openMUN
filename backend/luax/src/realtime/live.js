const { httpError } = require('../services/auth');
const { createDebateQueue } = require('../services/debateQueue');
const { publicState } = require('../services/committeeState');

const normalize = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : null;

function safePublic(value) {
  try {
    return publicState(value?.state || value || {});
  } catch {
    return {};
  }
}

// Debounced, ordered snapshot persistence: the latest revision of each committee is written at
// most every `delay` ms. Broadcasting does not wait for it.
function createPersistence(db, delay = 3000) {
  return createDebateQueue(async (committee, { conference, revision, snapshot }) => {
    const result = await db.query(`
      WITH saved AS (
        UPDATE comites SET estado_debate=$3, debate_revision=$4, actualizado_en=now()
        WHERE id=$1 AND conferencia_id=$2 AND debate_revision<$4
        RETURNING conferencia_id
      )
      UPDATE conferencias SET ultimo_cambio=now() WHERE id IN (SELECT conferencia_id FROM saved)
      RETURNING id
    `, [committee, conference, snapshot, revision]);
    if (!result.rowCount) throw httpError(409, 'Revisión obsoleta o comité no disponible');
    return revision;
  }, delay, (incoming, pending) => incoming.revision > pending.revision);
}

// In-memory registry of committees with live members. The public state lives here while a
// committee is in use, so commands and joins never read the debate state from the database.
const noteCache = 1000;
const monthAgo = () => { const date = new Date(); date.setUTCMonth(date.getUTCMonth() - 1); return date.getTime(); };

function createLive(db, persistence, { idle = 10 * 60 * 1000 } = {}) {
  const committees = new Map();
  const loading = new Map();
  const conferences = new Map();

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
    const row = (await db.query('SELECT conferencia_id,estado_debate,debate_revision FROM comites WHERE id=$1', [cid])).rows[0];
    if (!row) throw httpError(404, 'Comité no disponible');
    const entry = { id: cid, conferenceId: row.conferencia_id, revision: Number(row.debate_revision),
      state: safePublic(row.estado_debate), writer: null, members: new Map(), profileCountries: new Set(), idleTimer: null,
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
      const releasedWriter = entry.writer === socketId;
      if (releasedWriter) entry.writer = null;
      if (!entry.members.size && !entry.idleTimer) {
        entry.idleTimer = setTimeout(() => {
          if (!entry.members.size && committees.get(entry.id) === entry) committees.delete(entry.id);
        }, idle);
        entry.idleTimer.unref?.();
      }
      return releasedWriter;
    },
    // Accept a newer state from the writing chair and queue it for persistence.
    apply(entry, revision, state) {
      entry.revision = revision;
      entry.state = state;
      persistence.enqueue(entry.id, { conference: entry.conferenceId, revision,
        snapshot: { version: 2, state } }).catch(error => {
        if (error.status !== 409) console.error('Snapshot persistence failed:', error.code || error.name);
      });
    },
    // Edits outside the live stream (import, organization edit) replace the cached state.
    replace(cid, revision, state) {
      const entry = committees.get(cid);
      if (!entry) return null;
      entry.revision = revision;
      entry.state = safePublic(state);
      return entry;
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
      if (entry) clearTimeout(entry.idleTimer);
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

module.exports = { createLive, createPersistence, normalize, peerView };
