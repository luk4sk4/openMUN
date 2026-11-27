const { randomUUID } = require('node:crypto');
const { field, httpError, isGlobal } = require('../../services/auth');
const { publicState, privateState, chairState } = require('../../services/committeeState');
const { commands, sessionActions, has } = require('../../services/policy');
const { rooms, senderRooms } = require('../rooms');
const { peerView } = require('../live');

const symbolicRoles = { CHAIR: 'chair', MESA: 'chair', STAFF: 'staff', BACKROOM: 'backroom', SECRETARIA: 'secretariat' };
const votes = ['favor', 'contra', 'abstencion', 'pasar', 'favor_derechos', 'contra_derechos'];
const speeches = ['GSL', 'CAUCUS', 'MOTION', 'POINT_MOTION', 'POINT'];
const statusView = { pending_approval: 'pending', delivered: 'approved', rejected: 'rejected' };
const isPublicKey = key => typeof key === 'string' && Object.hasOwn(publicState({ [key]: null }), key);
const messageIdPattern = /^[1-9][0-9]{0,18}$/;

function createCommitteeHandlers({ io, db, sessions, live, socketsOf }) {
  const normalize = live.normalize;
  const noteView = row => ({ ...JSON.parse(row.contenido), id: row.client_id, serverId: row.id, status: statusView[row.estado] });
  const send = (target, cid, type, payload) => target.emit('luax-message', { comiteId: cid, type, payload });

  function membership(ctx) {
    const entry = live.peek(ctx.committeeId);
    const member = entry?.members.get(ctx.socket.id);
    if (!member) throw httpError(403, 'Debe entrar al comité');
    return { entry, member };
  }

  // Everyone allowed to read a committee note: its sender, staff while it awaits moderation,
  // and after delivery the whole room, one role, or one delegation.
  function noteRooms(entry, row, { moderators = false } = {}) {
    const k = entry.id;
    const names = senderRooms(entry.conferenceId, row.emisor_rol, row.emisor_id);
    if (row.estado === 'pending_approval' || moderators) names.push(rooms.liveRole(k, 'staff'));
    if (row.estado === 'delivered') {
      if (row.destino_tipo === 'all') names.push(rooms.live(k));
      else if (row.destino_tipo === 'role') names.push(rooms.liveRole(k, row.destino_rol));
      else names.push(rooms.liveCountry(k, row.destino_id));
    }
    return names;
  }

  const announcementRooms = (entry, row) => [...senderRooms(entry.conferenceId, row.emisor_rol, row.emisor_id),
    row.destino_rol ? rooms.liveRole(entry.id, row.destino_rol) : rooms.live(entry.id)];

  async function history(entry, actor, country) {
    const result = await db.query(`SELECT * FROM mensajes WHERE conferencia_id=$1 AND comite_id=$2
      AND tipo_aviso IS NULL AND client_id IS NOT NULL
      AND (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' > statement_timestamp() AT TIME ZONE 'UTC'
      AND ((emisor_rol=$3 AND emisor_id=$4) OR ($3='staff' AND estado='pending_approval')
        OR (estado='delivered' AND (destino_tipo='all' OR (destino_rol=$3 AND (destino_tipo='role' OR destino_id=$5)))))
      ORDER BY creado_en DESC,id DESC LIMIT 500`,
    [entry.conferenceId, entry.id, actor.role, actor.userId, actor.role === 'delegate' ? normalize(country) : null]);
    return result.rows.map(noteView);
  }

  async function announcements(entry, actor) {
    const result = await db.query(`SELECT contenido FROM mensajes WHERE conferencia_id=$1 AND comite_id=$2
      AND tipo_aviso='room_announcement' AND estado='delivered'
      AND (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' > statement_timestamp() AT TIME ZONE 'UTC'
      AND (destino_tipo='all' OR destino_rol=$3 OR (emisor_rol=$3 AND emisor_id=$4))
      ORDER BY creado_en DESC,id DESC LIMIT 200`, [entry.conferenceId, entry.id, actor.role, actor.userId]);
    return result.rows.map(row => JSON.parse(row.contenido));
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
    send(io.to(prefix), cid, 'PEER_LEFT', { peerId: socket.id });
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
    const result = await db.query(`INSERT INTO mensajes(conferencia_id,comite_id,emisor_rol,emisor_id,destino_tipo,
      destino_rol,destino_id,contenido,estado,client_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (comite_id,emisor_rol,emisor_id,client_id) WHERE client_id IS NOT NULL
      DO UPDATE SET client_id=EXCLUDED.client_id RETURNING *`,
    [entry.conferenceId, entry.id, actor.role, actor.userId, all ? 'all' : symbolic ? 'role' : 'direct',
      all ? null : targetRole, targetRole === 'delegate' && !all ? normalize(target) : null, JSON.stringify(note), status, clientId]);
    const row = result.rows[0];
    send(io.to(noteRooms(entry, row)), entry.id, 'NOTE_RECEIVED', noteView(row));
    return { note: noteView(row) };
  }

  async function reviewNote(ctx, entry, payload) {
    if (!['approved', 'rejected'].includes(payload.status)) throw httpError(400, 'Decisión inválida');
    const messageId = typeof payload.mensajeId === 'string' ? payload.mensajeId : '';
    if (!messageIdPattern.test(messageId) || BigInt(messageId) > 9223372036854775807n) throw httpError(400, 'Mensaje inválido');
    const result = await db.query(`UPDATE mensajes SET estado=$4 WHERE conferencia_id=$1 AND comite_id=$2
      AND id=$3 AND estado='pending_approval' AND tipo_aviso IS NULL RETURNING *`,
    [entry.conferenceId, entry.id, messageId, payload.status === 'approved' ? 'delivered' : 'rejected']);
    if (result.rows.length !== 1) throw httpError(409, 'Nota no disponible');
    const row = result.rows[0];
    send(io.to(noteRooms(entry, row, { moderators: true })), entry.id, 'NOTE_RECEIVED', noteView(row));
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
      row = (await db.query(`INSERT INTO mensajes(conferencia_id,comite_id,emisor_rol,emisor_id,destino_tipo,
        destino_rol,contenido,tipo_aviso,client_id) VALUES($1,$2,$3,$4,$5,$6,$7,'room_announcement',$8)
        ON CONFLICT (comite_id,emisor_rol,emisor_id,client_id) WHERE client_id IS NOT NULL
        DO UPDATE SET client_id=EXCLUDED.client_id RETURNING *`,
      [entry.conferenceId, entry.id, actor.role, actor.userId, targetRole ? 'role' : 'all', targetRole || null,
        JSON.stringify(notice), notice.id])).rows[0];
    } else {
      row = (await db.query(`UPDATE mensajes SET estado='archived' WHERE conferencia_id=$1 AND comite_id=$2
        AND client_id=$3 AND tipo_aviso='room_announcement' AND estado='delivered'
        AND ($4 IN ('chair','org') OR (emisor_rol=$4 AND emisor_id=$5)) RETURNING *`,
      [entry.conferenceId, entry.id, field(payload.id, 128), actor.role, actor.userId])).rows[0];
      if (!row) throw httpError(404, 'Aviso no disponible');
    }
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
      const [privateRow, notes, roomAnnouncements] = await Promise.all([
        privileged ? db.query('SELECT private_state FROM comites WHERE id=$1', [cid]).then(result => result.rows[0]) : null,
        history(entry, actor, actor.country),
        announcements(entry, actor)
      ]);
      // Nothing below awaits: membership, writer and the returned state belong to one instant.
      const current = sessions.byDigest(digest);
      if (!socket.connected || !current || live.peek(cid) !== entry) throw httpError(401, 'Sesión no disponible');
      const country = current.role === 'delegate' ? current.country : null;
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
      socket.join([rooms.live(cid), rooms.liveRole(cid, current.role),
        ...(country ? [rooms.liveCountry(cid, normalize(country))] : [])]);
      socket.data.committees.add(cid);
      live.addMember(entry, socket.id, member);
      if (fresh) send(socket.to(rooms.live(cid)), cid, 'PEER_JOINED', peerView(socket.id, member));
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
        const notes = await history(entry, actor, selected);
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

module.exports = { createCommitteeHandlers };
