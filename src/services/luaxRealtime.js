import { luaxAccess } from './luaxAccess.js';

// Live committee connection over the session's gateway socket. The writing chair sends only the
// state keys that changed; everyone else merges them into the full state the views expect.

const stateKeys = state => Object.keys(state || {});

// Keys whose value changed since the last state the server accepted, and keys that disappeared.
export function diffState(sent, state) {
  const patch = {};
  const encoded = new Map();
  for (const name of stateKeys(state)) {
    const value = JSON.stringify(state[name]);
    encoded.set(name, value);
    if (sent.get(name) !== value) patch[name] = state[name];
  }
  const removed = [...sent.keys()].filter(name => !encoded.has(name));
  return { patch, removed, encoded };
}

function setPeers(service, peers) {
  service.peerMetadata = new Map(peers.map(peer => [peer.peerId, peer]));
  service.emit('peer_list_updated', [...service.peerMetadata.values()]);
}

function applyPeers(service, change) {
  for (const peer of change.joined || []) service.peerMetadata.set(peer.peerId, peer);
  for (const peerId of change.left || []) service.peerMetadata.delete(peerId);
  service.emit('peer_list_updated', [...service.peerMetadata.values()]);
}

// Apply a state push from the writing chair. Returns false when a revision is missing.
export function applyState(service, data) {
  if (data.revision <= service.luaxRevision) return true;
  if (data.state) service.latestSessionState = data.state;
  else {
    if (data.revision !== service.luaxRevision + 1) return false;
    const next = { ...(service.latestSessionState || {}), ...data.patch };
    for (const name of data.removed || []) delete next[name];
    service.latestSessionState = next;
  }
  service.luaxRevision = data.revision;
  return true;
}

export async function connectLuax(service, { password, ...options } = {}) {
  const cid = service.roomId.toLowerCase();
  let conferenceId = localStorage.getItem('openmun_current_conf_id');
  if (service.isHost) {
    if (!luaxAccess.hasChair(cid)) {
      if (conferenceId && luaxAccess.hasOrganization(conferenceId)) {
        await luaxAccess.enterChairWithoutPin(conferenceId, cid);
      } else if (!conferenceId) {
        const pin = crypto.randomUUID();
        conferenceId = 'room-' + crypto.randomUUID();
        await luaxAccess.registerConference({ id: conferenceId, nombre: cid, pin_admin: pin });
        await luaxAccess.createCommittee(conferenceId, { id: cid, nombre: cid, datos_json: service.latestSessionState || {} });
        await luaxAccess.enterChairWithoutPin(conferenceId, cid);
        localStorage.setItem('openmun_current_conf_id', conferenceId);
        localStorage.setItem('openmun_current_comite_id', cid);
      } else throw new Error('Vuelve a acceder con el PIN de Mesa antes de emitir');
    }
    await luaxAccess.configureParticipants(cid, conferenceId, {
      secretariat: options.secretPassword, staff: options.staffPassword, backroom: options.backroomPassword
    });
  } else {
    await luaxAccess.accessParticipant(cid, service.role, password, conferenceId);
  }
  const session = luaxAccess.socketSession(cid, conferenceId, service.role);
  if (!session) throw new Error('Sesión no disponible');
  service.luaxSession = session;
  localStorage.setItem('openmun_current_conf_id', session.conferenceId);
  localStorage.setItem('openmun_current_comite_id', cid);
  service.luaxRevision = 0;
  service.luaxJoined = false;
  service.luaxSent = new Map();
  service.luaxSentFull = false;
  const channel = luaxAccess.gateway.channel(session, cid);
  service.socket = channel;

  // Pushes that arrive between the join reply and its processing are applied afterwards.
  let early = null;
  function receive(message) {
    if (message.type === 'BATCH') {
      for (const item of message.payload) receive(item);
      return;
    }
    if (message.type === 'PEERS_CHANGED') {
      if (early) return early.push(() => applyPeers(service, message.payload));
      return applyPeers(service, message.payload);
    }
    if (message.type === 'PEER_UPDATED') {
      service.peerMetadata.set(message.payload.peerId, message.payload);
      return service.emit('peer_list_updated', [...service.peerMetadata.values()]);
    }
    if (message.type === 'NOTE_RECEIVED') {
      service.latestNotes = [message.payload, ...service.latestNotes.filter(note => note.id !== message.payload.id)];
    }
    if (message.type === 'SELECT_COUNTRY_RESULT') {
      if (message.payload.success) {
        service.clientCountry = message.payload.country;
        service.latestNotes = message.payload.notes || [];
        service.emit('notes_replaced', service.latestNotes);
      } else if (message.payload.country === null) service.clientCountry = null;
    }
    service.emit('message', message);
  }
  async function resync() {
    const result = await channel.rpc('committee.command', { type: 'REQUEST_FULL_SYNC', payload: {} });
    service.luaxRevision = result.revision;
    service.latestSessionState = result.state;
  }
  channel.on('luax-message', receive);
  channel.on('luax-command', message => {
    if (!service.isHost) return;
    service.peerMetadata.set(message.senderSocketId, message.senderMeta);
    service.handleIncomingMessage(message.senderSocketId, message, false);
  });
  channel.on('luax-state', data => {
    if (service.isHost) return;
    if (early) return early.push(() => channel.emitState(data));
    channel.emitState(data);
  });
  channel.emitState = data => {
    if (applyState(service, data)) return receive({ type: 'SYNC_STATE', payload: service.latestSessionState });
    resync().then(() => receive({ type: 'SYNC_STATE', payload: service.latestSessionState }), () => {});
  };
  channel.on('disconnect', reason => {
    service.luaxJoined = false;
    service.emit(reason === 'io server disconnect' ? 'disconnected' : 'connection_lost', { reason });
  });

  async function join() {
    early = [];
    try {
      const result = await channel.rpc('committee.join');
      if (service.isHost && !result.writer) {
        const claimed = await channel.rpc('committee.claim').catch(() => null);
        if (!claimed) throw new Error('Ya hay una Mesa emitiendo en este comité');
      }
      // Edits made while offline win; otherwise the chair continues from the server's state.
      const pendingState = service.isHost ? service.luaxPendingState : null;
      service.luaxRevision = result.revision;
      service.luaxJoined = true;
      service.luaxSent = new Map();
      service.luaxSentFull = false;
      service.latestSessionState = pendingState || result.sessionState;
      service.latestNotes = result.notes;
      service.latestAnnouncements = result.announcements || [];
      service.latestSpeakingRequests = result.speakingRequests;
      service.roomSettings = { ...service.roomSettings, ...result.roomSettings };
      setPeers(service, result.connectedPeers || []);
      for (const apply of early) apply();
      early = null;
      service.emit('notes_replaced', result.notes);
      service.emit('announcements_replaced', service.latestAnnouncements);
      if (service.role === 'delegate' && result.country) {
        // A personal profile arrives with its delegation already assigned.
        receive({ type: 'SELECT_COUNTRY_RESULT', payload: { success: true, country: result.country, notes: result.notes } });
      }
      if (service.isHost) {
        receive({ type: 'SYNC_STATE', payload: service.latestSessionState });
        service.emit('host_ready', { roomId: service.roomId, roomSettings: service.roomSettings });
        if (pendingState) void sendLuax(service, { type: 'SYNC_STATE' });
      } else service.emit('connected', result);
      return result;
    } finally {
      early = null;
    }
  }

  // Rejoin after the connection comes back (network change, server restart).
  let joining = null;
  const ensureJoined = () => joining ??= join().finally(() => { joining = null; });
  let joinedOnce = false;
  channel.on('connect', () => {
    if (joinedOnce && service.socket === channel && !service.luaxJoined) ensureJoined().catch(error => service.emit('error', error.message));
  });

  const result = await Promise.race([ensureJoined(), new Promise((_, reject) => setTimeout(() => reject(new Error('Tiempo de conexión agotado')), 20000))])
    .catch(error => {
      service.emit('error', error.message);
      throw error;
    });
  joinedOnce = true;
  service.socketId = channel.id;
  return service.isHost ? service.roomId : result;
}

export async function sendLuax(service, message) {
  const channel = service.socket;
  const isSnapshot = message.type === 'SYNC_STATE' || message.type === 'DELTA_STATE';
  if (isSnapshot) service.luaxPendingState = service.latestSessionState;
  if (!channel?.connected || !service.luaxJoined) return false;
  try {
    if (message.type === 'PEER_LIST_UPDATED' || message.type === 'AUTH_RESULT' || message.type === 'NOTE_RECEIVED') return false;
    if (isSnapshot) {
      if (service.luaxSaving) return true;
      service.luaxSaving = true;
      try {
        while (service.luaxPendingState && channel === service.socket && service.luaxJoined) {
          const state = service.luaxPendingState;
          service.luaxPendingState = null;
          const { patch, removed, encoded } = diffState(service.luaxSent, state);
          if (service.luaxSentFull && !Object.keys(patch).length && !removed.length) continue;
          const revision = service.luaxRevision + 1;
          const body = service.luaxSentFull ? { revision, patch, removed } : { revision, state };
          try {
            const saved = await channel.rpc('committee.snapshot', body);
            if (saved.accepted !== revision) throw new Error('El servidor no aceptó la revisión del estado');
          } catch (error) {
            if (!service.luaxPendingState) service.luaxPendingState = state;
            throw error;
          }
          service.luaxRevision = revision;
          service.luaxSent = encoded;
          service.luaxSentFull = true;
          service.emit('state_persisted', { revision });
        }
      } finally { service.luaxSaving = false; }
      return true;
    }
    if (message.type === 'KICK') message = { type: 'KICK_PEER', payload: { peerId: message.targetSocketId } };
    if (message.type === 'REVIEW_NOTE') {
      const note = service.latestNotes.find(note => note.id === message.payload.id);
      message = { ...message, payload: { mensajeId: note?.serverId, status: message.payload.status } };
    }
    const data = await channel.rpc('committee.command', { type: message.type, payload: message.payload,
      ...(message.targetSocketId && message.type !== 'KICK_PEER' && { targetSocketId: message.targetSocketId }) });
    if (message.type === 'SEND_NOTE' && data?.note) {
      service.latestNotes = [data.note, ...service.latestNotes.filter(note => note.id !== data.note.id)];
      service.emit('message', { type: 'NOTE_RECEIVED', payload: data.note });
    }
    return true;
  } catch (error) {
    if (message.type === 'SELECT_COUNTRY') service.emit('message', { type: 'SELECT_COUNTRY_RESULT', payload: { success: false, message: error.message } });
    service.emit('error', error.message);
    return false;
  }
}
