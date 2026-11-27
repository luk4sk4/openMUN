const { randomUUID } = require('node:crypto');
const { field, httpError, isGlobal } = require('../../services/auth');
const { publicState, privateState, chairState } = require('../../services/committeeState');
const { commands, sessionActions, has } = require('../../services/policy');
const { createBatcher } = require('../../services/batch');
const { rooms, senderRooms } = require('../rooms');
const { peerView, normalize } = require('../live');

const symbolicRoles = { CHAIR: 'chair', MESA: 'chair', STAFF: 'staff', BACKROOM: 'backroom', SECRETARIA: 'secretariat' };
const votes = ['favor', 'contra', 'abstencion', 'pasar', 'favor_derechos', 'contra_derechos'];
const speeches = ['GSL', 'CAUCUS', 'MOTION', 'POINT_MOTION', 'POINT'];
const statusView = { pending_approval: 'pending', delivered: 'approved', rejected: 'rejected' };
const isPublicKey = key => typeof key === 'string' && Object.hasOwn(publicState({ [key]: null }), key);
const messageIdPattern = /^[1-9][0-9]{0,18}$/;
const presenceWindow = 100;
const pushWindow = 50;

// Who may read a committee note: its sender, staff while it awaits moderation, and after delivery
// the whole room, one role, or one delegation. noteRooms must deliver to exactly these members.
function canReadNote(member, row) {
  return (row.emisor_rol === member.role && row.emisor_id === member.userId) ||
    (member.role === 'staff' && row.estado === 'pending_approval') ||
    (row.estado === 'delivered' && (row.destino_tipo === 'all' || (row.destino_rol === member.role &&
      (row.destino_tipo === 'role' || (member.role === 'delegate' && row.destino_id === normalize(member.country))))));
}

function noteRooms(conferenceId, cid, row, { moderators = false } = {}) {
  const names = senderRooms(conferenceId, row.emisor_rol, row.emisor_id);
  if (row.estado === 'pending_approval' || moderators) names.push(rooms.liveRole(cid, 'staff'));
  if (row.estado === 'delivered') {
    if (row.destino_tipo === 'all') names.push(rooms.live(cid));
    else if (row.destino_tipo === 'role') names.push(rooms.liveRole(cid, row.destino_rol));
    else names.push(rooms.liveCountry(cid, row.destino_id));
  }
  return names;
}

// Rooms a joined member is in for one committee (besides its identity rooms).
function liveRooms(cid, member) {
  return [rooms.live(cid), rooms.liveRole(cid, member.role),
    ...(member.role === 'delegate' && member.country ? [rooms.liveCountry(cid, normalize(member.country))] : [])];
}

const messageColumns = 'conferencia_id,comite_id,emisor_rol,emisor_id,destino_tipo,destino_rol,destino_id,contenido,estado,client_id,tipo_aviso';
const messageKey = row => [row.comite_id, row.emisor_rol, row.emisor_id, row.client_id].join('|');

function createCommitteeHandlers({ io, db, sessions, live, socketsOf }) {
  const noteView = row => ({ ...JSON.parse(row.contenido), id: row.client_id, serverId: row.id, status: statusView[row.estado] });
  const send = (target, cid, type, payload) => target.emit('luax-message', { comiteId: cid, type, payload });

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
  // are grouped per committee and recipient rooms for up to pushWindow ms and sent as one 'BATCH'
  // message, in order. The same people receive the same notes, in a fraction of the messages.
  const pending = new Map();
  let pendingTimer = null;
  function flushPushes() {
    pendingTimer = null;
    for (const { names, cid, items } of pending.values()) {
      if (items.length === 1) send(io.to(names), cid, items[0].type, items[0].payload);
      else send(io.to(names), cid, 'BATCH', items);
    }
    pending.clear();
  }
  function coalesce(cid, names, type, payload) {
    const key = cid + '\n' + [...names].sort().join('\n');
    let group = pending.get(key);
    if (!group) pending.set(key, group = { names, cid, items: [] });
    group.items.push({ type, payload });
    pendingTimer ??= setTimeout(flushPushes, pushWindow);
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

  const announcementRooms = (entry, row) => [...senderRooms(entry.conferenceId, row.emisor_rol, row.emisor_id),
    row.destino_rol ? rooms.liveRole(entry.id, row.destino_rol) : rooms.live(entry.id)];

  function history(entry, actor, country) {
    const reader = { role: actor.role, userId: actor.userId, country };
    return live.recentNotes(entry).filter(row => canReadNote(reader, row)).slice(0, 500).map(noteView);
  }

  function announcements(entry, actor) {
    return live.recentAnnouncements(entry).filter(row => row.destino_tipo === 'all' || row.destino_rol === actor.role ||
      (row.emisor_rol === actor.role && row.emisor_id === actor.userId)).map(row => JSON.parse(row.contenido));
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

  // A profile owns its delegation: a PIN delegate holding the same country gives it up.
  function yieldCountry(entry, country) {
    const wanted = normalize(country);
    for (const [socketId, member] of entry.members) {
      if (member.role !== 'delegate' || member.profileId || normalize(member.country) !== wanted) continue;
      assignCountry(entry, member.digest, null).then(() => {
        const socket = io.sockets.sockets.get(socketId);
        if (socket) send(socket, entry.id, 'SELECT_COUNTRY_RESULT', { success: false, country: null,
          message: 'La delegación está asignada a un perfil' });
      }, () => {});
    }
  }

  function leave(socket, cid) {
    socket.data.committees.delete(cid);
    const prefix = rooms.live(cid);
    for (const room of socket.rooms) if (room === prefix || room.startsWith(prefix + '|')) socket.leave(room);
    const entry = live.peek(cid);
    if (!entry?.members.has(socket.id)) return;
    const releasedWriter = live.removeMember(entry, socket.id);
    presence(entry, { left: socket.id });
    if (releasedWriter) send(io.to(rooms.liveRole(cid, 'chair')), cid, 'WRITER_RELEASED', {});
  }

  async function sendNote(entry, member, actor, payload) {
    const content = field(payload.text, 8000);
    const target = field(payload.to, 64);
    const all = ['TODOS', 'ALL'].includes(target.toUpperCase());
    const symbolic = symbolicRoles[target.toUpperCase()];
    const targetRole = symbolic || 'delegate';
    const settings = entry.state.roomSettings || {};
    if (actor.role === 'delegate' && (!member.country || all)) throw httpError(403, 'Seleccione una delegación y un destinatario');
    if (actor.role === 'delegate' && (targetRole === 'chair' ? settings.allowChairNotes === false
      : targetRole !== 'backroom' && settings.allowDelegateNotes === false)) throw httpError(403, 'Notas desactivadas');
    if (!all && targetRole === 'delegate' && !entry.state.paises?.some(p => normalize(p?.nombre) === normalize(target))) {
      throw httpError(400, 'Destinatario inválido');
    }
    const clientId = field(payload.id || randomUUID(), 128);
    const note = { id: clientId, from: member.country || actor.role.toUpperCase(), fromRole: actor.role, to: target,
      text: content, type: field(payload.type || 'general', 64), timestamp: Date.now() };
    const status = actor.role === 'delegate' && settings.requireStaffNoteApproval !== false ? 'pending_approval' : 'delivered';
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

  async function announcement(ctx, entry, type, payload) {
    const { actor } = ctx;
    let row;
    if (type === 'BROADCAST_ANNOUNCEMENT') {
      const target = field(payload.target || 'ALL', 64).toUpperCase();
      const targetRole = symbolicRoles[target];
      if (!['ALL', 'TODOS'].includes(target) && !targetRole) throw httpError(400, 'Destinatario inválido');
      const notice = { id: field(payload.id || randomUUID(), 128), title: field(payload.title || 'Aviso', 255),
        text: field(payload.text, 8000), priority: field(payload.priority || 'general', 32), target,
        senderRole: actor.role, senderName: actor.name || actor.role, timestamp: Date.now() };
      row = await insertMessages.add({ conferencia_id: entry.conferenceId, comite_id: entry.id, emisor_rol: actor.role,
        emisor_id: actor.userId, destino_tipo: targetRole ? 'role' : 'all', destino_rol: targetRole || null, destino_id: null,
        contenido: JSON.stringify(notice), estado: 'delivered', client_id: notice.id, tipo_aviso: 'room_announcement' });
    } else {
      row = (await db.query(`UPDATE mensajes SET estado='archived' WHERE conferencia_id=$1 AND comite_id=$2
        AND client_id=$3 AND tipo_aviso='room_announcement' AND estado='delivered'
        AND ($4 IN ('chair','org') OR (emisor_rol=$4 AND emisor_id=$5)) RETURNING *`,
      [entry.conferenceId, entry.id, field(payload.id, 128), actor.role, actor.userId])).rows[0];
      if (!row) throw httpError(404, 'Aviso no disponible');
    }
    live.recordAnnouncement(entry, row);
    send(io.to(announcementRooms(entry, row)), entry.id, type,
      type === 'DELETE_ANNOUNCEMENT' ? { id: row.client_id } : JSON.parse(row.contenido));
    return {};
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
      const privileged = actor.role === 'chair' || actor.role === 'org';
      const privateRow = privileged
        ? (await db.query('SELECT private_state FROM comites WHERE id=$1', [cid])).rows[0] : null;
      // Nothing below awaits: membership, writer and the returned state belong to one instant.
      const current = sessions.byDigest(digest);
      if (!socket.connected || !current || live.peek(cid) !== entry) throw httpError(401, 'Sesión no disponible');
      const country = current.role === 'delegate' ? current.country : null;
      const notes = history(entry, current, country);
      const roomAnnouncements = announcements(entry, current);
      let writer = false;
      if (current.role === 'chair') {
        const holder = entry.writer && io.sockets.sockets.get(entry.writer);
        if (!holder?.connected || entry.writer === socket.id) {
          entry.writer = socket.id;
          writer = true;
        }
      }
      const fresh = !entry.members.has(socket.id);
      const member = { role: current.role, userId: current.userId, profileId: current.profileId, name: current.name,
        country, global: isGlobal(current), digest };
      socket.join(liveRooms(cid, member));
      socket.data.committees.add(cid);
      live.addMember(entry, socket.id, member);
      if (fresh) presence(entry, { joined: peerView(socket.id, member) });
      if (current.profileId && country) yieldCountry(entry, country);
      const state = entry.state;
      return { comiteId: cid, revision: entry.revision, role: current.role, country, writer,
        sessionState: privateRow ? chairState(privateRow.private_state, state) : state,
        roomSettings: state.roomSettings || {}, speakingRequests: state.speakingRequests || [],
        connectedPeers: live.peers(entry), notes, announcements: roomAnnouncements };
    },

    'committee.leave'(ctx) {
      leave(ctx.socket, ctx.committeeId);
      return {};
    },

    // A co-chair takes over writing once the previous writing chair has left.
    'committee.claim'(ctx) {
      const { entry } = membership(ctx);
      const holder = entry.writer && io.sockets.sockets.get(entry.writer);
      if (holder?.connected && entry.writer !== ctx.socket.id) throw httpError(409, 'Ya hay una Mesa emitiendo');
      entry.writer = ctx.socket.id;
      send(ctx.socket.to(rooms.liveRole(entry.id, 'chair')), entry.id, 'WRITER_CHANGED', { peerId: ctx.socket.id });
      return { writer: true, revision: entry.revision, sessionState: entry.state };
    },

    // The writing chair sends either the full public state or only the keys that changed.
    'committee.snapshot'(ctx) {
      const { entry } = membership(ctx);
      if (entry.writer !== ctx.socket.id) throw httpError(403, 'Mesa no autorizada');
      const { revision, state, patch, removed } = ctx.payload;
      if (!Number.isSafeInteger(revision) || revision < 1) throw httpError(400, 'Revisión inválida');
      if (revision <= entry.revision) throw httpError(409, 'Revisión obsoleta');
      let next;
      let out;
      if (state !== undefined) {
        next = publicState(state);
        out = { comiteId: entry.id, revision, state: next };
      } else {
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw httpError(400, 'Cambio inválido');
        const changes = publicState(patch);
        if (removed !== undefined && (!Array.isArray(removed) || removed.length > 64)) throw httpError(400, 'Cambio inválido');
        const gone = (removed || []).filter(key => isPublicKey(key) && !Object.hasOwn(changes, key));
        next = { ...entry.state, ...changes };
        for (const key of gone) delete next[key];
        out = { comiteId: entry.id, revision, patch: changes, removed: gone };
      }
      live.apply(entry, revision, next);
      ctx.socket.to(rooms.live(entry.id)).emit('luax-state', out);
      return { accepted: revision };
    },

    async 'committee.command'(ctx) {
      const { entry, member } = membership(ctx);
      const { actor, socket } = ctx;
      const type = ctx.payload.type;
      if (!has(commands, type)) throw httpError(400, 'Evento no permitido');
      const rule = commands[type];
      if (!rule.roles.includes(actor.role)) throw httpError(403, 'Acceso denegado');
      if (rule.writer && entry.writer !== socket.id) throw httpError(403, 'Acceso denegado');
      if (rule.country && !member.country) throw httpError(403, 'Delegación no asignada');
      const payload = privateState({ value: ctx.payload.payload || {} }).value;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw httpError(400, 'Datos inválidos');
      const cid = entry.id;

      if (type === 'REQUEST_FULL_SYNC') {
        send(socket, cid, 'SYNC_STATE', entry.state);
        return { revision: entry.revision, state: entry.state };
      }
      if (type === 'SELECT_COUNTRY' || type === 'RELEASE_COUNTRY') {
        if (actor.profileId) throw httpError(403, 'La organización asigna la delegación de este perfil');
        let selected = null;
        if (type === 'SELECT_COUNTRY') {
          selected = entry.state.paises?.find(p => normalize(p?.nombre) === normalize(payload.country))?.nombre;
          if (typeof selected !== 'string') throw httpError(400, 'Delegación inválida');
          const wanted = normalize(selected);
          if (entry.profileCountries.has(wanted)) throw httpError(409, 'Delegación asignada a un perfil');
          if ([...entry.members.values()].some(other => other.userId !== actor.userId && normalize(other.country) === wanted)) {
            throw httpError(409, 'Delegación ocupada');
          }
        }
        await assignCountry(entry, ctx.digest, selected);
        const notes = history(entry, actor, selected);
        send(socket, cid, 'SELECT_COUNTRY_RESULT', { success: true, country: selected, notes });
        return { country: selected, notes };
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
      if (type === 'BROADCAST_ANNOUNCEMENT' || type === 'DELETE_ANNOUNCEMENT') return announcement(ctx, entry, type, payload);
      if (rule.writer) {
        const targetId = ctx.payload.targetSocketId;
        if (targetId !== undefined) {
          if (typeof targetId !== 'string' || !entry.members.has(targetId)) throw httpError(403, 'Destinatario inválido');
          send(io.to(targetId), cid, type, payload);
        } else send(io.to(rooms.live(cid)), cid, type, payload);
        return {};
      }
      if (type === 'SESSION_ACTION' && !sessionActions.has(payload.action)) throw httpError(403, 'Acción no permitida');
      if (type === 'CAST_VOTE' && (entry.state.roomSettings?.allowLiveVoting === false || !votes.includes(payload.vote))) {
        throw httpError(400, 'Voto inválido');
      }
      if (type === 'REQUEST_SPEAKING' && !speeches.includes(payload.speechType)) throw httpError(400, 'Solicitud inválida');
      if (rule.country) {
        payload.country = member.country;
        if (payload.details && typeof payload.details === 'object') payload.details.country = member.country;
        payload.paisProponente = member.country;
        payload.timestamp = Date.now();
        payload.id = randomUUID();
      }
      const writer = entry.writer;
      if (!writer) throw httpError(409, 'La Mesa no está conectada');
      io.to(writer).emit('luax-command', { comiteId: cid, type, payload, senderSocketId: socket.id,
        senderMeta: { role: actor.role, country: member.country, clientId: actor.userId, socketId: socket.id } });
      return { delivered: true };
    }
  };
}

module.exports = { createCommitteeHandlers, canReadNote, noteRooms, liveRooms };
