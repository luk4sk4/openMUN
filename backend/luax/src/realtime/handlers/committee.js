const { randomUUID } = require('node:crypto');
const { field, httpError, isGlobal } = require('../../services/auth');
const { privateState, chairState, viewFor } = require('../../services/committeeState');
const { commands, scoringActions, maySendSessionAction, SCORERS, has } = require('../../services/policy');
const { VOTES, SPEECHES, speakingOutcome, puedeAbstenerse, soloObserva, esSustantiva, solicitudCorta, enmiendasPendientes, LIMITES_DELEGACION, DEFAULT_ROOM_SETTINGS, solicitudesDe } = require('../../shared/debate.mjs');
const { aplicarPuntuacion, MOTIVOS_PUNTUACION } = require('../../shared/puntuacion.mjs');
const { fueraDeJuego } = require('../../shared/camara.mjs');
const { createBatcher } = require('../../services/batch');
const { rooms, senderRooms, isDesk, readersOf } = require('../rooms');
const { momentOf, actionKey } = require('../debate');
const { peerView, normalize } = require('../live');
const { profileEvaluator, signScore } = require('../evaluators');

const symbolicRoles = { CHAIR: 'chair', MESA: 'chair', STAFF: 'staff', BACKROOM: 'backroom', SECRETARIA: 'secretariat' };
const statusView = { pending_approval: 'pending', delivered: 'approved', rejected: 'rejected' };
const settledOutcome = { Aprobada: 'passed', Fallida: 'failed', 'No votada': 'notVoted', Retirada: 'withdrawn' };
const messageIdPattern = /^[1-9][0-9]{0,18}$/;
const actionIdPattern = /^[A-Za-z0-9_.:-]{1,64}$/;
// A chair's browser names its actions, so its own copy and the server's give new items the same id;
// the push echoes that id so the browser knows its change was applied.
const clientActionId = value => typeof value === 'string' && actionIdPattern.test(value) ? value : null;
// Who entered or left goes to the whole room at most every presenceWindow ms: while a venue
// arrives, each window costs one write per member, so a wider one means fewer writes.
const presenceWindow = 250;
// Notes for moderators and recipients go out together every pushWindow ms at most (see coalesce).
const pushWindow = 250;
// How long a delegation stays with a device that disconnected (see holdCountry).
const holdTime = 5 * 60 * 1000;
const takenCountryMessage = 'Esa delegación ya está conectada en otro dispositivo. Si es el tuyo, pide a la Mesa que lo desconecte.';
// The other device is not in the room (it just disconnected), so the chair has nothing to disconnect.
const heldCountryMessage = 'Esa delegación se desconectó hace un momento y se guarda 5 minutos para su dispositivo. ' +
  'Si era el tuyo, vuelve a entrar desde él o espera unos minutos.';
const profileCountryMessage = 'Esta delegación tiene código personal: entra con él.';

// A browser sends an action again when its answer was lost. The last ones of each committee keep their
// answer, so a speaker is not passed twice and a tick another chair undid meanwhile does not come back.
// Loading a committee puts here the ones its log already holds (realtime/live.js).
const rememberedActions = 1000;
function once(entry, key, run) {
  const done = entry.answered ??= new Map();
  if (done.has(key)) return done.get(key);
  const answer = run();
  done.set(key, answer);
  answer.catch(() => done.delete(key));
  if (done.size > rememberedActions) done.delete(done.keys().next().value);
  return answer;
}

// Who may read a committee note: its sender (for the Mesa, the whole desk: its answers show on both
// screens), staff while it awaits moderation, and after delivery the whole room, one role, or one delegation. noteRooms must deliver to exactly these members.
function canReadNote(member, row) {
  return (row.emisor_rol === member.role && row.emisor_id === member.userId) ||
    (isDesk(member.role) && isDesk(row.emisor_rol)) ||
    (member.role === 'staff' && row.estado === 'pending_approval') ||
    (row.estado === 'delivered' && (row.destino_tipo === 'all' || (readersOf(row.destino_rol).includes(member.role) &&
      (row.destino_tipo === 'role' || (member.role === 'delegate' && row.destino_id === normalize(member.country))))));
}

function noteRooms(conferenceId, cid, row, { moderators = false } = {}) {
  const names = senderRooms(conferenceId, row.emisor_rol, row.emisor_id);
  const toRole = role => readersOf(role).map(reader => rooms.liveRole(cid, reader));
  if (isDesk(row.emisor_rol)) names.push(...toRole(row.emisor_rol));
  if (row.estado === 'pending_approval' || moderators) names.push(rooms.liveRole(cid, 'staff'));
  if (row.estado === 'delivered') {
    if (row.destino_tipo === 'all') names.push(rooms.live(cid));
    else if (row.destino_tipo === 'role') names.push(...toRole(row.destino_rol));
    else names.push(rooms.liveCountry(cid, row.destino_id));
  }
  return [...new Set(names)];
}

// Rooms a joined member is in for one committee (besides its identity rooms).
function liveRooms(cid, member) {
  return [rooms.live(cid), rooms.liveRole(cid, member.role),
    ...(member.role === 'delegate' && member.country ? [rooms.liveCountry(cid, normalize(member.country))] : [])];
}

const messageColumns = 'conferencia_id,comite_id,emisor_rol,emisor_id,destino_tipo,destino_rol,destino_id,contenido,estado,client_id,tipo_aviso';
const messageKey = row => [row.comite_id, row.emisor_rol, row.emisor_id, row.client_id].join('|');

const trayFull = () => httpError(409, 'La bandeja de la Mesa está llena. Espera a que atienda lo pendiente y vuelve a enviarlo.');

function createCommitteeHandlers({ io, db, sessions, live, socketsOf, debate, crisis }) {
  const noteView = row => ({ ...JSON.parse(row.contenido), id: row.client_id, serverId: row.id, status: statusView[row.estado] });
  const send = (target, cid, type, payload) => target.emit('luax-message', { comiteId: cid, type, payload });

  // A delegation's own requests, and what the chairs decided about one: nobody else in the room sees them.
  function ownRequests(entry, country, extra = {}) {
    send(io.to(rooms.liveCountry(entry.id, normalize(country))), entry.id, 'MY_REQUESTS', { requests: solicitudesDe(entry.state, country), ...extra });
  }

  // A motion a delegation asked for leaves the board: it hears what the committee made of it (the
  // log that says so is only for the chairs).
  function tellSettledMotions(entry, before) {
    if (!before || before === entry.state.mociones) return;
    const onBoard = new Set((entry.state.mociones || []).map(motion => motion?.id));
    for (const motion of before) {
      if (!motion?.solicitudId || onBoard.has(motion.id)) continue;
      const outcome = settledOutcome[entry.private.historicoMociones?.find(item => item?.id === motion.id)?.estado];
      if (outcome) ownRequests(entry, motion.proponente, { resolved: { id: motion.solicitudId, speechType: 'MOTION', tipo: motion.tipo, tema: motion.tema, outcome } });
    }
  }

  // The same for an amendment it proposed: the chairs admit it or leave it out, and the committee votes it.
  function tellSettledAmendments(entry, { enmiendasPropuestas: proposed = [], enmiendasSesion }, discarded) {
    const { state } = entry;
    const tell = (item, outcome) => ownRequests(entry, item.paisProponente,
      { resolved: { id: item.id, speechType: 'AMENDMENT', tema: String(item.textoPropuesto || item.textoOriginal || '').slice(0, 200), outcome } });
    const now = new Map((state.enmiendasSesion?.enmiendas || []).map(item => [item?.id, item]));
    if (proposed !== state.enmiendasPropuestas) {
      const waiting = new Set((state.enmiendasPropuestas || []).map(item => item?.id));
      for (const item of proposed) {
        if (!item?.paisProponente || waiting.has(item.id)) continue;
        if (now.has(item.id)) tell(item, 'accept');
        else if (discarded) tell(item, 'reject');
      }
    }
    if (enmiendasSesion === state.enmiendasSesion) return;
    for (const item of enmiendasSesion?.enmiendas || []) {
      const outcome = item?.estado === 'pendiente' && { aceptada: 'passed', rechazada: 'failed' }[now.get(item.id)?.estado];
      if (outcome && item.paisProponente) tell(item, outcome);
    }
  }

  function membership(ctx) {
    const entry = live.peek(ctx.committeeId);
    const member = entry?.members.get(ctx.socket.id);
    if (!member) throw httpError(403, 'Debe entrar al comité');
    return { entry, member };
  }

  // Notes and announcements written in the same moment share one INSERT (see services/batch.js).
  // A retried note (same sender and client id) returns the stored row instead of a duplicate.
  const insertMessages = createBatcher(async rows => {
    const unique = new Map(rows.map(row => [messageKey(row), row]));
    const result = await db.query(`INSERT INTO mensajes(${messageColumns}) SELECT ${messageColumns}
      FROM jsonb_to_recordset($1::jsonb) AS m(conferencia_id text,comite_id text,emisor_rol text,emisor_id text,
        destino_tipo text,destino_rol text,destino_id text,contenido text,estado text,client_id text,tipo_aviso text)
      ON CONFLICT (comite_id,emisor_rol,emisor_id,client_id) WHERE client_id IS NOT NULL
      DO UPDATE SET client_id=EXCLUDED.client_id RETURNING *`, [JSON.stringify([...unique.values()])]);
    const stored = new Map(result.rows.map(row => [messageKey(row), row]));
    return rows.map(row => {
      if (!stored.has(messageKey(row))) throw new Error('A message was not stored');
      return stored.get(messageKey(row));
    });
  });

  // Moderation decisions made together share one UPDATE; the first decision on a note wins.
  const reviewMessages = createBatcher(async items => {
    const first = new Map();
    for (const item of items) if (!first.has(item.id)) first.set(item.id, item);
    const result = await db.query(`UPDATE mensajes m SET estado=v.estado
      FROM jsonb_to_recordset($1::jsonb) AS v(id bigint,conferencia_id text,comite_id text,estado text)
      WHERE m.id=v.id AND m.conferencia_id=v.conferencia_id AND m.comite_id=v.comite_id
        AND m.estado='pending_approval' AND m.tipo_aviso IS NULL RETURNING m.*`, [JSON.stringify([...first.values()])]);
    const updated = new Map(result.rows.map(row => [String(row.id), row]));
    return items.map(item => first.get(item.id) === item ? updated.get(item.id) ?? null : null);
  });

  // Notes reach dozens of moderators and chairs; in a burst (every delegate writing at once) they
  // are grouped per committee and recipient rooms and sent as one 'BATCH' message, in order. The
  // first note after a quiet moment goes out at once (in the same tick as any written with it);
  // later ones wait until pushWindow ms after the previous delivery. Conference-wide staff moderate
  // every committee, so each of them gets one message per committee and window instead of one per
  // note: at 50 ms they were most of what the server wrote under load (docs/RESULTADOS_CARGA.md).
  const pending = new Map();
  // Notes waiting in any group: a note that changes again (approved right after being sent) first
  // sends what is waiting, so nobody receives its new status before its old one.
  const waitingNotes = new Set();
  let pendingTimer = null;
  let lastPush = 0;
  function flushPushes() {
    clearTimeout(pendingTimer);
    pendingTimer = null;
    lastPush = Date.now();
    for (const { names, cid, items } of pending.values()) {
      if (items.length === 1) send(io.to(names), cid, items[0].type, items[0].payload);
      else send(io.to(names), cid, 'BATCH', items);
    }
    pending.clear();
    waitingNotes.clear();
  }
  function coalesce(cid, names, type, payload) {
    const noteKey = cid + '\n' + payload.serverId;
    if (waitingNotes.has(noteKey)) flushPushes();
    waitingNotes.add(noteKey);
    // Each member is in exactly one role room of the committee, so notes for several roles (a note
    // to the chairs once approved also goes to the moderators) join each role's group: the
    // moderators get pending and approved notes in one message.
    const rolePrefix = rooms.live(cid) + '|r|';
    const groups = names.every(name => name.startsWith(rolePrefix)) ? names.map(name => [name]) : [names];
    for (const group of groups) {
      const key = cid + '\n' + [...group].sort().join('\n');
      let entry = pending.get(key);
      if (!entry) pending.set(key, entry = { names: group, cid, items: [] });
      entry.items.push({ type, payload });
    }
    pendingTimer ??= setTimeout(flushPushes, Math.max(0, lastPush + pushWindow - Date.now()));
  }

  // The sender's own copy goes out at once; everyone else's copy is grouped.
  function pushNote(entry, row, options) {
    const view = noteView(row);
    const sender = senderRooms(entry.conferenceId, row.emisor_rol, row.emisor_id);
    const shared = noteRooms(entry.conferenceId, entry.id, row, options).filter(name => !sender.includes(name));
    if (shared.length) coalesce(entry.id, shared, 'NOTE_RECEIVED', view);
    io.to(sender).except(shared).emit('luax-message', { comiteId: entry.id, type: 'NOTE_RECEIVED', payload: view });
  }

  // Presence changes are grouped per committee, so a venue joining at once costs a few messages
  // per committee instead of one per pair of people.
  function presence(entry, change) {
    const pending = entry.presence;
    if (change.joined) pending.joined.set(change.joined.peerId, change.joined);
    if (change.left) {
      pending.joined.delete(change.left);
      pending.left.add(change.left);
    }
    if (pending.timer) return;
    pending.timer = setTimeout(() => {
      pending.timer = null;
      const joined = [...pending.joined.values()];
      const left = [...pending.left];
      pending.joined.clear();
      pending.left.clear();
      if (joined.length || left.length) send(io.to(rooms.live(entry.id)), entry.id, 'PEERS_CHANGED', { joined, left });
    }, presenceWindow);
  }

  function history(entry, actor, country) {
    const reader = { role: actor.role, userId: actor.userId, country };
    return live.recentNotes(entry).filter(row => canReadNote(reader, row)).slice(0, 500).map(noteView);
  }

  // Move every connected socket of one session to its new delegation room.
  function moveCountry(digest, entry, country) {
    for (const socket of socketsOf(digest)) {
      const member = entry.members.get(socket.id);
      if (!member) continue;
      if (member.country) socket.leave(rooms.liveCountry(entry.id, normalize(member.country)));
      member.country = country;
      if (country) socket.join(rooms.liveCountry(entry.id, normalize(country)));
    }
  }

  async function assignCountry(entry, digest, country) {
    const previous = sessions.byDigest(digest)?.country ?? null;
    moveCountry(digest, entry, country);
    try {
      await sessions.setCountry(digest, country);
    } catch (error) {
      moveCountry(digest, entry, previous);
      throw error;
    }
    const member = [...socketsOf(digest)].map(socket => entry.members.get(socket.id)).find(Boolean);
    const socketId = [...socketsOf(digest)].find(socket => entry.members.has(socket.id))?.id;
    if (member) send(io.to(rooms.live(entry.id)), entry.id, 'PEER_UPDATED', peerView(socketId, member));
  }

  // The Mesa renamed a delegation: whoever represents it, in the room or away, keeps it under its new
  // name. Without this they could no longer vote, speak or find their documents.
  live.onRename((entry, from, to) => {
    const [before, after] = [normalize(from), normalize(to)];
    const hold = entry.holds.get(before);
    if (hold) {
      entry.holds.delete(before);
      entry.holds.set(after, hold);
    }
    for (const [digest, session] of sessions.delegatesOf(entry.id)) {
      if (normalize(session.country) !== before) continue;
      assignCountry(entry, digest, to).then(() => {
        for (const socket of socketsOf(digest)) {
          const member = entry.members.get(socket.id);
          if (member) send(socket, entry.id, 'SELECT_COUNTRY_RESULT', { success: true, country: to, notes: history(entry, member, to) });
        }
      }, error => console.error('A delegate of committee ' + entry.id + ' did not follow the new name of its delegation:', error.code || error.message));
    }
  });

  // The committee's delegation with this name (any case), from an index rebuilt only when the list
  // changes: every vote, note and request of a full room looks one up.
  function delegationNamed(entry, name) {
    const paises = entry.state.paises;
    if (entry.delegations?.list !== paises) {
      const byName = new Map();
      for (const pais of Array.isArray(paises) ? paises : []) {
        const key = normalize(pais?.nombre);
        if (key !== null && !byName.has(key)) byName.set(key, pais);
      }
      entry.delegations = { list: paises, byName };
    }
    return entry.delegations.byName.get(normalize(name));
  }

  // A profile owns its delegation: a PIN delegate holding the same country gives it up.
  function yieldCountry(entry, country) {
    const wanted = normalize(country);
    entry.holds.delete(wanted);
    for (const [socketId, member] of entry.members) {
      if (member.role !== 'delegate' || member.profileId || normalize(member.country) !== wanted) continue;
      assignCountry(entry, member.digest, null).then(() => {
        const socket = io.sockets.sockets.get(socketId);
        if (socket) send(socket, entry.id, 'SELECT_COUNTRY_RESULT', { success: false, country: null, message: profileCountryMessage });
      }, () => {});
    }
  }

  // Why someone other than `userId` has a delegation, as the message to show: a member in the room
  // holds it, or a session left it less than holdTime ago and still exists. null when it is free.
  function heldByOther(entry, country, userId) {
    const wanted = normalize(country);
    for (const other of entry.members.values()) {
      if (other.userId !== userId && normalize(other.country) === wanted) return takenCountryMessage;
    }
    const hold = entry.holds.get(wanted);
    if (!hold) return null;
    if (hold.until <= Date.now() || !sessions.byDigest(hold.digest)) {
      entry.holds.delete(wanted);
      return null;
    }
    return hold.userId !== userId ? heldCountryMessage : null;
  }

  // A PIN delegate leaving the room keeps its delegation for holdTime (a phone locking, a change of
  // Wi-Fi): the same session gets it back on return and no other device can take it meanwhile. A
  // revoked session (disconnected by the chair, PIN changed) keeps nothing.
  function holdCountry(entry, member) {
    if (member.role !== 'delegate' || member.profileId || !member.country || !sessions.byDigest(member.digest)) return;
    const wanted = normalize(member.country);
    for (const other of entry.members.values()) if (other.userId === member.userId && normalize(other.country) === wanted) return;
    entry.holds.set(wanted, { userId: member.userId, digest: member.digest, until: Date.now() + holdTime });
  }

  function leave(socket, cid) {
    socket.data.committees.delete(cid);
    const prefix = rooms.live(cid);
    for (const room of socket.rooms) if (room === prefix || room.startsWith(prefix + '|')) socket.leave(room);
    const entry = live.peek(cid);
    const member = entry?.members.get(socket.id);
    if (!member) return;
    live.removeMember(entry, socket.id);
    holdCountry(entry, member);
    presence(entry, { left: socket.id });
  }

  async function sendNote(entry, member, actor, payload) {
    const content = field(payload.text, 8000);
    const target = field(payload.to, 64);
    const all = ['TODOS', 'ALL'].includes(target.toUpperCase());
    const symbolic = symbolicRoles[target.toUpperCase()];
    const targetRole = symbolic || 'delegate';
    // What the chairs never touched is as they see it in «Ajustes y permisos», not something else.
    const settings = { ...DEFAULT_ROOM_SETTINGS, ...entry.state.roomSettings };
    if (actor.role === 'delegate' && (!member.country || all)) throw httpError(403, 'Seleccione una delegación y un destinatario');
    if (actor.role === 'delegate' && (isDesk(targetRole) ? settings.allowChairNotes === false
      : targetRole !== 'backroom' && settings.allowDelegateNotes === false)) throw httpError(403, 'Notas desactivadas');
    if (!all && targetRole === 'delegate' && !delegationNamed(entry, target)) {
      throw httpError(400, 'Destinatario inválido');
    }
    const clientId = field(payload.id || randomUUID(), 128);
    const note = { id: clientId, from: member.country || actor.role.toUpperCase(), fromRole: actor.role, to: target,
      text: content, type: field(payload.type || 'general', 64), timestamp: Date.now() };
    const status = actor.role === 'delegate' && settings.requireStaffNoteApproval ? 'pending_approval' : 'delivered';
    const row = await insertMessages.add({ conferencia_id: entry.conferenceId, comite_id: entry.id, emisor_rol: actor.role,
      emisor_id: actor.userId, destino_tipo: all ? 'all' : symbolic ? 'role' : 'direct', destino_rol: all ? null : targetRole,
      destino_id: targetRole === 'delegate' && !all ? normalize(target) : null, contenido: JSON.stringify(note),
      estado: status, client_id: clientId, tipo_aviso: null });
    live.recordNote(entry, row);
    pushNote(entry, row);
    return { note: noteView(row) };
  }

  async function reviewNote(ctx, entry, payload) {
    if (!['approved', 'rejected'].includes(payload.status)) throw httpError(400, 'Decisión inválida');
    const messageId = typeof payload.mensajeId === 'string' ? payload.mensajeId : '';
    if (!messageIdPattern.test(messageId) || BigInt(messageId) > 9223372036854775807n) throw httpError(400, 'Mensaje inválido');
    const row = await reviewMessages.add({ id: messageId, conferencia_id: entry.conferenceId, comite_id: entry.id,
      estado: payload.status === 'approved' ? 'delivered' : 'rejected' });
    if (!row) throw httpError(409, 'Nota no disponible');
    live.recordNote(entry, row);
    pushNote(entry, row, { moderators: true });
    return { note: noteView(row) };
  }

  return {
    leave,
    disconnected(socket) {
      for (const cid of [...socket.data.committees]) leave(socket, cid);
    },

    async 'committee.join'(ctx) {
      const { actor, socket, digest } = ctx;
      const cid = ctx.committeeId;
      const entry = await live.get(cid);
      if (entry.conferenceId !== actor.conferenceId) throw httpError(403, 'Acceso denegado');
      const privateRow = SCORERS.includes(actor.role)
        ? (await db.query('SELECT private_state FROM comites WHERE id=$1', [cid])).rows[0] : null;
      await crisis.load(entry);
      // Nothing below awaits: membership and the returned state belong to one instant.
      const current = sessions.byDigest(digest);
      if (!socket.connected || !current || live.peek(cid) !== entry) throw httpError(401, 'Sesión no disponible');
      let country = current.role === 'delegate' ? current.country : null;
      // A PIN delegate coming back to a delegation that someone else took meanwhile (its own hold
      // expired) or that now has a personal code loses it and is told why; its own hold is returned.
      let countryMessage = null;
      if (country && !current.profileId) {
        if (entry.profileCountries.has(normalize(country))) countryMessage = profileCountryMessage;
        else countryMessage = heldByOther(entry, country, current.userId);
        if (countryMessage) country = null;
        else entry.holds.delete(normalize(country));
      }
      const notes = history(entry, current, country);
      const fresh = !entry.members.has(socket.id);
      const member = { role: current.role, userId: current.userId, profileId: current.profileId, name: current.name,
        country, global: isGlobal(current), digest };
      socket.join(liveRooms(cid, member));
      socket.data.committees.add(cid);
      live.addMember(entry, socket.id, member);
      if (fresh) presence(entry, { joined: peerView(socket.id, member) });
      if (current.profileId && country) yieldCountry(entry, country);
      if (countryMessage) {
        sessions.setCountry(digest, null).catch(() => {});
        // After the join answer, so the browser already shows the room when it reads it.
        setImmediate(() => send(socket, cid, 'SELECT_COUNTRY_RESULT', { success: false, country: null, message: countryMessage }));
      }
      const state = viewFor(actor.role, privateRow ? chairState(privateRow.private_state, entry.state) : entry.state, entry.private);
      return { comiteId: cid, revision: entry.revision, at: Date.now(), role: current.role, country,
        ...(countryMessage && { countryMessage }),
        sessionState: state, roomSettings: state.roomSettings || {},
        ...(SCORERS.includes(actor.role) && { evaluador: profileEvaluator(current), speakingRequests: state.speakingRequests || [] }),
        ...(country && { requests: solicitudesDe(entry.state, country) }),
        connectedPeers: live.peers(entry), notes, crisis: crisis.view(entry, current.role, country) };
    },

    'committee.leave'(ctx) {
      leave(ctx.socket, ctx.committeeId);
      return {};
    },

    async 'committee.command'(ctx) {
      const { entry, member } = membership(ctx);
      const { actor, socket } = ctx;
      const type = ctx.payload.type;
      if (!has(commands, type)) throw httpError(400, 'Evento no permitido');
      const rule = commands[type];
      if (!rule.roles.includes(actor.role)) throw httpError(403, 'Acceso denegado');
      if (rule.country && !member.country) throw httpError(403, 'Delegación no asignada');
      const payload = privateState({ value: ctx.payload.payload || {} }).value;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw httpError(400, 'Datos inválidos');
      const cid = entry.id;

      if (type === 'REQUEST_FULL_SYNC') {
        const state = debate.stateFor(entry, actor.role);
        send(socket, cid, 'SYNC_STATE', state);
        return { revision: entry.revision, at: Date.now(), state };
      }
      if (type === 'SELECT_COUNTRY' || type === 'RELEASE_COUNTRY') {
        if (actor.profileId) throw httpError(403, 'La organización asigna la delegación de este perfil');
        let selected = null;
        if (type === 'SELECT_COUNTRY') {
          selected = delegationNamed(entry, payload.country)?.nombre;
          if (typeof selected !== 'string') throw httpError(400, 'Delegación inválida');
          if (entry.profileCountries.has(normalize(selected))) throw httpError(409, profileCountryMessage);
          const taken = heldByOther(entry, selected, actor.userId);
          if (taken) throw httpError(409, taken);
        }
        await assignCountry(entry, ctx.digest, selected);
        const notes = history(entry, actor, selected);
        send(socket, cid, 'SELECT_COUNTRY_RESULT', { success: true, country: selected, notes, requests: solicitudesDe(entry.state, selected) });
        return { country: selected, notes, requests: solicitudesDe(entry.state, selected) };
      }
      if (type === 'SEND_NOTE') return sendNote(entry, member, actor, payload);
      if (type === 'REVIEW_NOTE') return reviewNote(ctx, entry, payload);
      if (type === 'KICK_PEER') {
        const target = typeof payload.peerId === 'string' && entry.members.get(payload.peerId);
        if (!target || ['chair', 'org'].includes(target.role) || target.global) throw httpError(403, 'Destinatario inválido');
        await sessions.revoke(target.profileId ? { profileId: target.profileId }
          : { conferenceId: entry.conferenceId, committeeId: cid, userId: target.userId });
        io.sockets.sockets.get(payload.peerId)?.disconnect(true);
        return {};
      }
      if (crisis.has(type)) return crisis.run(type, entry, member, actor, payload);

      // Everything else changes the debate: the server applies it, whoever sends it. The room sees the
      // change at once; the sender's answer waits until the action is in the debate log, so an
      // acknowledged action survives the server dying right after (realtime/live.js, record).
      const apply = (name, body, id = null, at = Date.now()) => debate.apply(entry, { type: name, payload: body, id: id ?? randomUUID(), at },
        { echo: id !== null });
      const confirmed = async (result, extra = {}) => {
        await result.stored;
        return { revision: result.revision, ...extra };
      };
      if (type === 'SESSION_ACTION') {
        if (!maySendSessionAction(actor.role, payload.action)) throw httpError(403, 'Acción no permitida');
        let inner = payload.payload ?? {};
        if (!inner || typeof inner !== 'object' || Array.isArray(inner)) throw httpError(400, 'Datos inválidos');
        if (scoringActions.has(payload.action)) {
          inner = signScore(actor, ctx.digest, inner);
          const score = async () => {
            // Refused with its reason (closed, a delegation that is gone…) instead of answered as done:
            // the browser takes back what it was already showing.
            const { motivo } = aplicarPuntuacion(entry.private.puntuacion, { type: payload.action, payload: inner, at: Date.now() },
              { paises: entry.state.paises });
            if (motivo) throw httpError(409, MOTIVOS_PUNTUACION[motivo]);
            return confirmed(apply(payload.action, inner, clientActionId(payload.id)));
          };
          return clientActionId(payload.id) ? once(entry, actionKey(payload.action, inner, payload.id), score) : score();
        }
        const act = async () => {
          const before = entry.state;
          const result = apply(payload.action, inner, clientActionId(payload.id), momentOf(entry, payload.action, payload.at));
          tellSettledMotions(entry, before.mociones);
          tellSettledAmendments(entry, before, payload.action === 'eliminar_propuesta_enmienda');
          return confirmed(result);
        };
        return clientActionId(payload.id) ? once(entry, actionKey(payload.action, inner, payload.id), act) : act();
      }
      if (type === 'UPDATE_ROOM_SETTINGS') {
        const result = apply('actualizarAjustesSala', { settings: payload });
        if (result.changed) send(io.to(rooms.live(cid)), cid, 'ROOM_SETTINGS_UPDATED', entry.state.roomSettings);
        return confirmed(result);
      }
      if (type === 'PROCESS_SPEAKING_REQUEST') {
        // answer: a point of the delegation's, answered with a note.
        if (!['accept', 'reject', 'answer'].includes(payload.action) || typeof payload.requestId !== 'string') throw httpError(400, 'Solicitud inválida');
        const request = entry.state.speakingRequests?.find(item => item?.id === payload.requestId);
        const result = apply('procesarSolicitud', { requestId: payload.requestId, decision: payload.action }, clientActionId(payload.id));
        if (request && result.changed) ownRequests(entry, request.country, { resolved: { ...solicitudesDe({ speakingRequests: [request] }, request.country)[0], outcome: payload.action } });
        return confirmed(result);
      }
      // Votes, requests and amendments carry the sender's delegation, whatever the payload claims,
      // and only while it is still on the committee's list: a vote stored under a renamed or removed
      // delegation would never be counted while the delegate saw it accepted.
      const delegation = delegationNamed(entry, member.country);
      if (!delegation) {
        throw httpError(409, actor.profileId
          ? 'Tu delegación ya no está en la lista del comité. Pide a la organización que actualice tu perfil.'
          : 'Tu delegación ya no está en la lista del comité. Vuelve a elegirla.');
      }
      const country = delegation.nombre;
      if (type === 'CAST_VOTE') {
        if (entry.state.roomSettings?.allowLiveVoting === false || !VOTES.includes(payload.vote)) throw httpError(400, 'Voto inválido');
        if (normalize(delegation.estatus) === 'ausente') {
          throw httpError(409, 'Tu delegación figura como ausente. Pide a la Mesa que registre tu asistencia para votar.');
        }
        if (payload.vote === 'abstencion' && !puedeAbstenerse(delegation, entry.state.votacionSesion)) {
          throw httpError(409, entry.state.votacionSesion?.sinAbstencion ? 'En esta cámara no hay abstenciones.' : esSustantiva(entry.state.votacionSesion)
            ? 'Tu delegación está «presente y votando»: no puede abstenerse.'
            : 'En una votación procedimental no hay abstenciones.');
        }
        // ronda: the vote the browser was showing. A vote meant for one that has since been reset or
        // replaced is refused instead of landing in the new one.
        const ronda = typeof payload.ronda === 'string' ? payload.ronda : undefined;
        if (ronda && entry.state.votacionSesion?.ronda && ronda !== entry.state.votacionSesion.ronda) {
          throw httpError(409, 'La votación cambió mientras votabas. Vota de nuevo en la votación actual.');
        }
        // These would leave the state as it is: said out loud, or the phone would show a vote that does not count.
        if (entry.state.votacionSesion?.cerrada) throw httpError(409, 'La Mesa ya ha cerrado esta votación.');
        if (entry.state.votacionSesion?.manos) throw httpError(409, 'La Mesa está contando esta votación a mano alzada.');
        if (fueraDeJuego(delegation)) throw httpError(409, 'Tu personaje está fuera de juego y no puede votar.');
        if (soloObserva(delegation, entry.state.votacionSesion)) throw httpError(409, 'Tu delegación es observadora: no vota lo sustantivo.');
        return confirmed(apply('votoDelegacion', { country, vote: payload.vote, ronda }));
      }
      if (type === 'REQUEST_SPEAKING') {
        if (!SPEECHES.includes(payload.speechType)) throw httpError(400, 'Solicitud inválida');
        const processed = speakingOutcome(entry.state, payload.speechType);
        const details = payload.details && typeof payload.details === 'object' && !Array.isArray(payload.details) ? payload.details : {};
        if (!solicitudCorta(details)) throw httpError(400, 'El texto es demasiado largo. Acórtalo y vuelve a enviarlo.');
        const result = apply('solicitarPalabra', { country, speechType: payload.speechType, details: { ...details, country } });
        // Unchanged is fine for a delegation already on the list it joins directly; a request that needs the chairs did not fit.
        if (processed.success && processed.mode !== 'direct' && !result.changed) throw trayFull();
        if (result.changed && processed.mode !== 'direct') ownRequests(entry, country);
        return confirmed(result, { processed });
      }
      if (type === 'WITHDRAW_REQUEST') {
        if (typeof payload.requestId !== 'string') throw httpError(400, 'Solicitud inválida');
        const result = apply('retirarSolicitud', { country, requestId: payload.requestId });
        ownRequests(entry, country); // also when the chairs had just answered it: the browser learns it is gone
        return confirmed(result);
      }
      if (type === 'SUBMIT_AMENDMENT') {
        if (!solicitudCorta(payload)) throw httpError(400, 'El texto es demasiado largo. Acórtalo y vuelve a enviarlo.');
        if (enmiendasPendientes(entry.state, country) >= LIMITES_DELEGACION.enmiendasPendientes) {
          throw httpError(409, 'Tu delegación ya tiene demasiadas enmiendas pendientes. Espera a que la Mesa las resuelva.');
        }
        const result = apply('proponerEnmienda', { ...payload, country });
        if (!result.changed) throw trayFull();
        return confirmed(result, { processed: { success: true, mode: 'amendment' } });
      }
      throw httpError(400, 'Evento no permitido');
    }
  };
}

module.exports = { createCommitteeHandlers, canReadNote, noteRooms, liveRooms };
