const { randomUUID } = require('node:crypto');
const { field, id, httpError, hashPin, matchesPin, newPin, isGlobal } = require('../../services/auth');
const { publicState, importedState, chairState, backupState, viewFor, stateLimit, tooLarge } = require('../../services/committeeState');
const { CHAIR_ONLY_KEYS } = require('../../shared/debate.mjs');
const { TOPE_PUNTUACION, MOTIVOS_PUNTUACION, conservarIds, importarPuntuacion } = require('../../shared/puntuacion.mjs');
const { chairOnlyState } = require('../live');
const { rooms } = require('../rooms');
const { profileEvaluator } = require('../evaluators');
const { SCORERS } = require('../../services/policy');

const maxCountries = 400;
const sessionRoles = ['chair', 'staff', 'delegate', 'backroom', 'secretariat'];

function createConferenceHandlers({ io, db, sessions, live, pepper, debate }) {
  const emit = (names, type, data) => io.to(names).emit('conf-event', { type, data });
  const committeeAudience = (c, k) => [rooms.member(c, k), rooms.global(c), rooms.conferenceRole(c, 'observer')];

  async function committeeRow(cid) {
    const row = (await db.query(`SELECT id,conferencia_id,nombre,pin_mesa,tipo_sesion,topico_actual,private_state,
      estado_debate,debate_revision,role_credentials FROM comites WHERE id=$1`, [cid])).rows[0];
    if (!row) throw httpError(404, 'Comité no disponible');
    return row;
  }

  return {
    async 'conference.summary'({ actor }) {
      const conference = (await db.query(`SELECT id,nombre,pin_acceso IS NOT NULL AS "requierePin",
        solo_perfiles AS "soloPerfiles" FROM conferencias WHERE id=$1`, [actor.conferenceId])).rows[0];
      if (!conference) throw httpError(404, 'Conferencia no encontrada');
      const committees = await db.query(`SELECT id,conferencia_id,nombre,tipo_sesion,topico_actual,actualizado_en,
        pin_mesa IS NOT NULL AS "requierePinMesa" FROM comites WHERE conferencia_id=$1 AND ($2::text IS NULL OR id=$2)
        ORDER BY id`, [actor.conferenceId, actor.committeeId]);
      return { ...conference, comites: committees.rows,
        sesion: { role: actor.role, committeeId: actor.committeeId, country: actor.country, name: actor.name, global: isGlobal(actor) } };
    },

    async 'conference.update'({ actor, payload }) {
      const updates = { ultimo_cambio: new Date() };
      if (payload.nombre !== undefined) updates.nombre = field(payload.nombre, 255);
      if (payload.email_admin !== undefined) updates.email_admin = payload.email_admin ? field(payload.email_admin, 255) : null;
      if (payload.nuevo_pin_admin !== undefined) updates.pin_admin = await hashPin(newPin(payload.nuevo_pin_admin, 'org'), pepper);
      if (payload.pin_acceso !== undefined) updates.pin_acceso = payload.pin_acceso ? await hashPin(payload.pin_acceso, pepper) : null;
      if (payload.solo_perfiles !== undefined) {
        if (typeof payload.solo_perfiles !== 'boolean') throw httpError(400, 'Valor inválido');
        updates.solo_perfiles = payload.solo_perfiles;
      }
      const columns = Object.keys(updates);
      const result = await db.query(`UPDATE conferencias SET ${columns.map((key, i) => key + '=$' + (i + 2)).join(',')}
        WHERE id=$1 RETURNING id,nombre,email_admin,solo_perfiles AS "soloPerfiles"`, [actor.conferenceId, ...Object.values(updates)]);
      if (!result.rows[0]) throw httpError(404, 'Conferencia no disponible');
      // Changing a shared PIN signs out the people who used it; profile sessions are unaffected.
      const c = actor.conferenceId;
      if ('pin_admin' in updates) await sessions.revoke({ conferenceId: c, role: 'org', profileId: null });
      if ('pin_acceso' in updates) await sessions.revoke({ conferenceId: c, role: ['observer', 'delegate'], profileId: null });
      if (updates.solo_perfiles === true) {
        await sessions.revoke({ conferenceId: c, role: ['observer', 'delegate', 'chair', 'staff', 'secretariat', 'backroom'], profileId: null });
      }
      emit(rooms.conference(c), 'conference.changed', { id: c });
      return { ...result.rows[0], reauthenticate: 'pin_admin' in updates && !actor.profileId };
    },

    async 'committee.create'({ actor, payload }) {
      const comiteId = id(payload.id);
      const name = field(payload.nombre, 255);
      const verifier = payload.pin_mesa == null ? null : await hashPin(newPin(payload.pin_mesa, 'chair'), pepper);
      const state = importedState(payload.datos_json || {});
      try {
        await db.query(`INSERT INTO comites(id,conferencia_id,nombre,pin_mesa,private_state,estado_debate,debate_revision)
          VALUES($1,$2,$3,$4,$5,$6,1)`, [comiteId, actor.conferenceId, name, verifier, state, { version: 2, state: publicState(state, { limit: false }) }]);
      } catch (error) {
        // Committee codes are unique across conferences: the same answer whichever conference holds it.
        if (error.code === '23505') throw httpError(409, 'Ese código de comité ya está en uso. Elige otro.');
        throw error;
      }
      emit(committeeAudience(actor.conferenceId, comiteId), 'committees.changed', { comiteId });
      return { comiteId };
    },

    async 'committee.get'({ actor, committeeId }) {
      const row = await committeeRow(committeeId);
      const cached = live.peek(committeeId);
      const state = cached ? cached.state : publicState(row.estado_debate?.state || row.estado_debate || {}, { limit: false });
      return { id: row.id, conferencia_id: row.conferencia_id, nombre: row.nombre, tipo_sesion: row.tipo_sesion,
        topico_actual: row.topico_actual, requierePinMesa: Boolean(row.pin_mesa),
        debate_revision: cached ? cached.revision : Number(row.debate_revision || 0),
        datos_json: viewFor(actor.role, SCORERS.includes(actor.role) ? chairState(row.private_state, state) : state, cached?.private) };
    },

    async 'committee.update'({ actor, payload, committeeId }) {
      const updates = { actualizado_en: new Date() };
      if (payload.nombre !== undefined) updates.nombre = field(payload.nombre, 255);
      if (payload.tipo_sesion !== undefined) updates.tipo_sesion = field(payload.tipo_sesion, 32);
      if (payload.topico_actual !== undefined) {
        if (typeof payload.topico_actual !== 'string' || payload.topico_actual.length > 2000 || payload.topico_actual.includes('\0')) {
          throw httpError(400, 'Tópico inválido');
        }
        updates.topico_actual = payload.topico_actual;
      }
      if (payload.pin_mesa !== undefined) {
        // A chair PIN is the organization's to hand out: a chair changing it would lock out the
        // other chairs of the committee.
        if (actor.role !== 'org') throw httpError(403, 'Solo la organización puede cambiar el PIN de Mesa');
        updates.pin_mesa = payload.pin_mesa ? await hashPin(newPin(payload.pin_mesa, 'chair'), pepper) : null;
      }
      const updatePublic = payload.datos_json !== undefined && payload.backupOnly !== true;
      const imported = updatePublic ? importedState(payload.datos_json) : null;
      const scoringFile = imported?.puntuacion;
      if (payload.datos_json !== undefined) {
        // A browser's periodic backup (backupOnly) keeps only its private notes and settings: the
        // debate state, the logs, the scoring and the corrections of the history are the server's, and a tab saving
        // late, or while nobody has the room open, must never write an older copy over them.
        updates.private_state = updatePublic ? imported : backupState(payload.datos_json, CHAIR_ONLY_KEYS);
      }
      const columns = Object.keys(updates);
      // Partial backups must preserve private fields omitted by the periodic autosave.
      const expressions = columns.map((key, i) => key + '=' + (key === 'private_state' ? 'private_state || ' : '') + '$' + (i + 2));
      const values = [committeeId, ...Object.values(updates)];
      const importedPublic = updatePublic ? publicState(imported, { limit: false }) : null;
      const importedLogs = updatePublic ? chairOnlyState(imported, { limit: false }) : null;
      // An import never takes a state over the limit either (see realtime/debate.js).
      const growsTooLarge = (before, after) => {
        const size = Buffer.byteLength(JSON.stringify(after));
        if (size > stateLimit && size > Buffer.byteLength(JSON.stringify(before))) throw tooLarge();
      };
      // An import goes through the committee held in memory, loading it when nobody is in it, in order
      // with the actions around it; the debounced queue stores it. Written to the database instead, it
      // would be lost to a room opening at that moment with the state it read before.
      const fitScoring = entry => {
        const { puntuacion } = entry.private;
        // A list of delegations without its scoring: those already here keep their id, and their scores.
        if (imported.puntuacion === undefined && imported.paises) {
          // Each copy on its own: the public one was already cleaned of what only the chairs may see.
          imported.paises = conservarIds(entry.state.paises, imported.paises, puntuacion);
          importedPublic.paises = conservarIds(entry.state.paises, importedPublic.paises, puntuacion);
        }
        // Only the organization is trusted with what a file says somebody else signed.
        if (scoringFile !== undefined && actor.role !== 'org') {
          imported.puntuacion = importedLogs.puntuacion = importarPuntuacion(puntuacion, scoringFile, { propio: profileEvaluator(actor)?.id });
        }
      };
      if (updatePublic) {
        const entry = await live.get(committeeId);
        fitScoring(entry);
        growsTooLarge(entry.state, { ...entry.state, ...importedPublic });
        growsTooLarge(entry.private, { ...entry.private, ...importedLogs });
        const scoring = value => Buffer.byteLength(JSON.stringify(value ?? null));
        if (importedLogs.puntuacion && scoring(importedLogs.puntuacion) > Math.max(TOPE_PUNTUACION, scoring(entry.private.puntuacion))) {
          throw httpError(413, MOTIVOS_PUNTUACION.lleno);
        }
      }
      const result = await db.query(`UPDATE comites SET ${expressions.join(',')} WHERE id=$1 AND conferencia_id=$${values.length + 1}
        RETURNING id`, [...values, actor.conferenceId]);
      if (!result.rows[0]) throw httpError(404, 'Comité no disponible');
      if (updatePublic) {
        // Loaded again if it left memory meanwhile; nothing awaits between the check and the change.
        let entry;
        do entry = await live.get(committeeId); while (live.peek(committeeId) !== entry);
        fitScoring(entry);
        debate.replace(entry, { ...entry.state, ...importedPublic }, importedLogs);
        // An import is not in the action log: it is acknowledged once its snapshot is stored.
        await live.settle(committeeId);
      }
      if ('pin_mesa' in updates) await sessions.revoke({ committeeId, role: 'chair', profileId: null });
      if (columns.some(key => ['nombre', 'tipo_sesion', 'topico_actual', 'pin_mesa'].includes(key))) {
        emit(committeeAudience(actor.conferenceId, committeeId), 'committees.changed', { comiteId: committeeId });
      }
      return { id: committeeId };
    },

    // Adds the delegations the list lacks, one by one, as a chair would: the attendance, the scores and
    // the names of those already there stay as they are, also with the room open.
    async 'committee.addCountries'({ actor, payload, committeeId }) {
      if (!Array.isArray(payload.paises) || !payload.paises.length || payload.paises.length > maxCountries) {
        throw httpError(400, 'Añade entre 1 y ' + maxCountries + ' delegaciones');
      }
      const asked = payload.paises.map(country => ({ nombre: field(country?.nombre, 128),
        ...(country.bandera ? { bandera: field(country.bandera, 2048) } : {}), veto: country.veto === true }));
      const nameOf = country => String(country?.nombre ?? country ?? '').trim().toLowerCase();
      // Loaded again if it left memory meanwhile; nothing awaits between the check and the change.
      let entry;
      do entry = await live.get(committeeId); while (live.peek(committeeId) !== entry);
      const known = new Set(entry.state.paises?.map(nameOf));
      const stored = [];
      for (const pais of asked) {
        if (known.has(nameOf(pais))) continue;
        known.add(nameOf(pais));
        const result = debate.apply(entry, { type: 'agregarPais', payload: { pais }, id: randomUUID(), at: Date.now() });
        if (result.changed) stored.push(result.stored);
      }
      await Promise.all(stored);
      if (stored.length) emit(committeeAudience(actor.conferenceId, committeeId), 'committees.changed', { comiteId: committeeId });
      return { added: stored.length };
    },

    async 'committee.delete'({ actor, committeeId }) {
      await live.settle(committeeId);
      await db.query(`WITH removed AS (DELETE FROM comites WHERE id=$1 AND conferencia_id=$2 RETURNING conferencia_id)
        UPDATE conferencias SET ultimo_cambio=now() WHERE id IN (SELECT conferencia_id FROM removed)`, [committeeId, actor.conferenceId]);
      emit(committeeAudience(actor.conferenceId, committeeId), 'committees.changed', { comiteId: committeeId, removed: true });
      live.drop(committeeId);
      await sessions.revoke({ committeeId });
      return {};
    },

    // Shared passwords for staff, secretariat and backroom of one committee. A changed password
    // signs out whoever entered with the old one. onlyMissing (a chair starting the live room)
    // sets only the roles that have none yet, so a second chair never replaces the first's.
    // kept: roles whose password stays as someone else set it.
    async 'committee.credentials'({ payload, committeeId }) {
      const row = await committeeRow(committeeId);
      const updates = {};
      const kept = [];
      for (const role of ['secretariat', 'staff', 'backroom']) {
        if (payload[role] === undefined || payload[role] === null) continue;
        if (payload.onlyMissing === true && row.role_credentials?.[role]) {
          if (!await matchesPin(field(payload[role], 64), row.role_credentials[role], pepper)) kept.push(role);
          continue;
        }
        if (!await matchesPin(field(payload[role], 64), row.role_credentials?.[role] || '', pepper)) {
          updates[role] = await hashPin(payload[role], pepper);
        }
      }
      if (Object.keys(updates).length) {
        await db.query('UPDATE comites SET role_credentials=role_credentials || $2::jsonb WHERE id=$1', [committeeId, updates]);
        await sessions.revoke({ committeeId, role: Object.keys(updates), profileId: null });
      }
      return { updated: Object.keys(updates), kept };
    },

    // The organization opens a committee role (normally the chair) without its PIN.
    async 'committee.session'({ actor, payload, committeeId }) {
      const role = payload.role ?? 'chair';
      if (!sessionRoles.includes(role)) throw httpError(400, 'Rol inválido');
      const identity = { conferenceId: actor.conferenceId, committeeId, role,
        userId: role === 'chair' ? 'chair:' + committeeId : randomUUID() };
      const { token, expiresAt } = await sessions.issue(identity);
      return { token, expiresAt, ...identity };
    },

    async 'speakerNotes.create'({ actor, payload, committeeId }) {
      const country = payload.pais == null ? null : field(payload.pais, 128);
      const content = field(payload.contenido, 8000);
      const result = await db.query(`INSERT INTO notas_intervenciones(comite_id,pais,autor,contenido)
        VALUES($1,$2,$3,$4) RETURNING id,creado_en`, [committeeId, country, actor.userId, content]);
      return { nota: result.rows[0] };
    },

    async 'speakerNotes.list'({ payload, committeeId }) {
      const country = payload.pais == null ? null : field(payload.pais, 128);
      const result = await db.query(`SELECT id,pais,autor,contenido,creado_en FROM notas_intervenciones
        WHERE comite_id=$1 AND ($2::text IS NULL OR lower(pais)=lower($2)) ORDER BY creado_en DESC LIMIT 1000`, [committeeId, country]);
      return { notas: result.rows };
    }
  };
}

module.exports = { createConferenceHandlers };
