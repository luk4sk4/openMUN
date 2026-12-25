const { httpError } = require('../services/auth');
const { createDebateQueue } = require('../services/debateQueue');
const { createBatcher } = require('../services/batch');
const { publicState, privateState } = require('../services/committeeState');
const { CHAIR_ONLY_KEYS, CHAIR_ONLY_LOGS, normalizarAjustes, renamedDelegations } = require('../shared/debate.mjs');
const { normalizarPuntuacion } = require('../shared/puntuacion.mjs');
const { moveDocuments, moveProfiles } = require('../services/documents');
const { step, actionKey } = require('./debate');

const notLogged = () => httpError(503, 'No se pudo confirmar que este cambio quedara guardado. La sala ya lo muestra: ' +
  'compruébalo antes de repetirlo.');

const normalize = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : null;

// The logs, the scoring of the delegations and the corrections of the history table: kept with the private state, sent to chairs only.
// options: { limit: false } for what the server stored itself (see committeeState.js).
// A value that names `puntuacion` replaces it, also with nothing (null): a backup made before scoring.
function chairOnlyState(value, options) {
  const picked = Object.fromEntries(CHAIR_ONLY_LOGS.filter(key => Array.isArray(value?.[key])).map(key => [key, value[key]]));
  if (value?.puntuacion !== undefined) picked.puntuacion = normalizarPuntuacion(value.puntuacion);
  // null too: the column answers it for a committee without any.
  if (value?.ajustesHistorico != null) picked.ajustesHistorico = normalizarAjustes(value.ajustesHistorico);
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
//
// Other state kept in memory with a committee (the crisis room) has its own queue: once attached, the
// committee stays in memory while that queue still has something to store, and shutting down drains it.
function createPersistence(db, delay = 3000, options = {}) {
  const queue = createDebateQueue(async (committee, { conference, revision, snapshot, chairOnly = {} }) => {
    // The logged actions the snapshot now holds go in the same statement (one transaction).
    const result = await db.query(`
      WITH saved AS (
        UPDATE comites SET estado_debate=$3, debate_revision=$4, private_state=private_state || $5::jsonb, actualizado_en=now()
        WHERE id=$1 AND conferencia_id=$2 AND debate_revision<$4
        RETURNING conferencia_id
      ), covered AS (
        DELETE FROM acciones_debate WHERE comite_id=$1 AND revision<=$4 AND EXISTS (SELECT 1 FROM saved)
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
  const queues = [queue];
  return {
    ...queue,
    attach: other => { queues.push(other); },
    pending: key => queues.some(item => item.pending(key)),
    drain: async options => [...new Set((await Promise.all(queues.map(item => item.drain(options)))).flat())]
  };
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

  // Recent notes stay in memory, so entering a committee reads nothing from the database; each
  // person's view is filtered with the same rule the pushes follow. Notices (handlers/notices.js)
  // are read on request.
  async function loadMessages(entry) {
    const recent = "(creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' > statement_timestamp() AT TIME ZONE 'UTC'";
    const notes = await db.query(`SELECT * FROM mensajes WHERE conferencia_id=$1 AND comite_id=$2 AND tipo_aviso IS NULL
      AND client_id IS NOT NULL AND ${recent} ORDER BY creado_en DESC,id DESC LIMIT ${noteCache}`, [entry.conferenceId, entry.id]);
    entry.notes = notes.rows;
  }

  // Queue the committee's current state for the debounced snapshot write.
  function store(entry) {
    persistence.enqueue(entry.id, { conference: entry.conferenceId, revision: entry.revision,
      snapshot: { version: 2, state: entry.state }, chairOnly: entry.private }).catch(error => {
      if (error.status === 409) {
        console.warn('Snapshot of committee ' + entry.id + ' revision ' + entry.revision +
          ' not stored: a newer revision is stored or the committee was removed');
      } else {
        console.error('Snapshot of committee ' + entry.id + ' was not stored:', error.cause?.code || error.code || error.name);
      }
    });
  }

  // The write-ahead log of debate actions (table acciones_debate): every action applied in the same
  // moment goes in one INSERT (services/batch.js), and its sender is answered after that INSERT.
  const actionLog = createBatcher(async rows => {
    await db.query(`INSERT INTO acciones_debate(comite_id,revision,accion)
      SELECT comite_id,revision,accion FROM jsonb_to_recordset($1::jsonb) AS a(comite_id text,revision bigint,accion jsonb)`,
    [JSON.stringify(rows)]);
    return rows.map(() => true);
  });

  // Documents and profiles carry their delegation's name: when the Mesa renames it, they follow. One
  // committee's renames are done in order, retried while the database fails (the committee stays in
  // memory meanwhile) and finished before the server closes. A rename the database refuses for good
  // (its committee is gone) is dropped: they stay under the old name. The people in the room are told
  // at once by the listener (onRename, handlers/committee.js).
  let renameListener = null;
  const documentMoves = createDebateQueue(async (cid, entry) => {
    while (entry.renames.length) {
      const { from, to, moved } = entry.renames[0];
      let count = 0;
      try {
        if (await moveProfiles(db, cid, from, to)) await loadProfiles(entry);
        count = await moveDocuments(db, cid, from, to);
      } catch (error) {
        if (!/^(22|23(?!505))/.test(error.code)) throw error;
        console.error('Documents of a renamed delegation of committee ' + cid + ' not moved:', error.code);
      }
      entry.renames.shift();
      if (count) moved?.();
    }
  }, 0, undefined, {
    onRetry: (cid, error, failures) => console.error('Documents of a renamed delegation of committee ' + cid +
      ' not moved (attempt ' + failures + '), retrying:', error.code || error.name)
  });
  persistence.attach?.(documentMoves);

  // before: the committee's list as it was. moved: called once documents changed.
  function followRenames(entry, before, moved) {
    const renamed = renamedDelegations(before, entry.state.paises);
    if (!renamed.length) return;
    entry.renames.push(...renamed.map(([from, to]) => ({ from, to, moved })));
    for (const [from, to] of renamed) {
      if (entry.profileCountries.delete(normalize(from))) entry.profileCountries.add(normalize(to));
      renameListener?.(entry, from, to);
    }
    documentMoves.enqueue(entry.id, entry).catch(error => {
      console.error('Documents of a renamed delegation of committee ' + entry.id + ' not moved:', error.cause?.code || error.code || error.name);
    });
  }

  // The actions logged after the stored snapshot, applied again in order with the shared rules
  // (realtime/debate.js, step). Nothing is written while replaying, so loading twice, or dying
  // half-way, reaches the same state; the snapshot queued afterwards then covers them.
  async function replay(entry) {
    const result = await db.query('SELECT revision,accion FROM acciones_debate WHERE comite_id=$1 AND revision>$2 ORDER BY revision',
      [entry.id, entry.revision]);
    for (const row of result.rows) {
      const revision = Number(row.revision);
      const { paises } = entry.state;
      try {
        step(entry, row.accion, revision);
        followRenames(entry, paises);
        // Its sender may not have heard the answer before the restart, and will send it again.
        (entry.answered ??= new Map()).set(actionKey(row.accion.type, row.accion.payload, row.accion.id), Promise.resolve({ revision }));
      } catch (error) {
        console.error('Logged action ' + revision + ' of committee ' + entry.id + ' could not be applied again:', error.message);
      }
      // Its revision stays taken even when it changes nothing now, so later ones keep their numbers.
      entry.revision = Math.max(entry.revision, revision);
    }
    return result.rows.length;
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
      notes: [], renames: [], presence: { joined: new Map(), left: new Set(), timer: null } };
    const [replayed] = await Promise.all([replay(entry), loadProfiles(entry), loadMessages(entry)]);
    conferences.set(cid, row.conferencia_id);
    committees.set(cid, entry);
    if (replayed) {
      console.log('Committee ' + cid + ': ' + replayed + ' logged actions applied again after the stored snapshot');
      store(entry);
    }
    // Loaded for someone who may never come in (they left while it opened, or an import): it goes
    // like any other empty committee. Joining stops this timer.
    unloadLater(entry, idle);
    return entry;
  }

  async function get(cid) {
    const existing = committees.get(cid);
    if (existing) return existing;
    if (!loading.has(cid)) loading.set(cid, load(cid).finally(() => loading.delete(cid)));
    return loading.get(cid);
  }

  return {
    normalize,
    get,
    peek: cid => committees.get(cid),
    // Store one applied action in the log. The promise settles once it is stored (the sender's
    // answer waits for it) and fails with a 503 for people when it could not be: the room already
    // shows the change and the next snapshot will hold it, so the sender is told to check, not
    // that it failed. A rejection nobody awaits is never unhandled.
    record(entry, revision, action) {
      const stored = actionLog.add({ comite_id: entry.id, revision, accion: action }).catch(error => {
        console.error('Action ' + revision + ' of committee ' + entry.id + ' not logged:', error.code || error.name);
        persistence.settle(entry.id).catch(() => {});
        throw notLogged();
      });
      stored.catch(() => {});
      return stored;
    },
    // At startup, before anyone connects: committees whose logged actions are newer than their
    // stored snapshot (the process died before writing it) are loaded, which applies them again,
    // and their snapshot is written, so every reader of the database sees them. Rows the snapshot
    // already covers (logged just after a snapshot removed the older ones) are removed.
    async recover() {
      await db.query(`DELETE FROM acciones_debate a USING comites c WHERE c.id=a.comite_id AND a.revision<=c.debate_revision`);
      const pending = (await db.query(`SELECT DISTINCT a.comite_id AS id FROM acciones_debate a
        JOIN comites c ON c.id=a.comite_id WHERE a.revision>c.debate_revision`)).rows;
      for (const { id: cid } of pending) {
        try {
          // It stays in memory for as long as any empty committee: its people are about to come back, and may
          // send again an action whose answer they never heard (entry.answered, see replay).
          await get(cid);
          await persistence.settle(cid);
        } catch (error) {
          console.error('Logged actions of committee ' + cid + ' not recovered:', error.code || error.message);
        }
      }
      return pending.length;
    },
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
      store(entry);
    },
    followRenames,
    onRename: listener => { renameListener = listener; },
    settle: cid => persistence.settle(cid),
    // Another write queue keyed by committee (see createPersistence).
    attach: queue => persistence.attach(queue),
    // Keep the cached history in step with every stored note and announcement.
    recordNote(entry, row) {
      const index = entry.notes.findIndex(note => note.id === row.id);
      if (index >= 0) entry.notes[index] = row;
      else {
        entry.notes.unshift(row);
        if (entry.notes.length > noteCache) entry.notes.length = noteCache;
      }
    },
    recentNotes: entry => { const since = monthAgo(); return entry.notes.filter(row => new Date(row.creado_en).getTime() > since); },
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
