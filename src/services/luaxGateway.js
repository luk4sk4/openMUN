import { io } from 'socket.io-client';

// The single way the app talks to the OpenMUN server after signing in: one Socket.IO connection
// per session, every read and write as an 'rpc' request with an acknowledgement, and pushes for
// whatever that session is allowed to see.
const conferenceEvents = {
  'notice.created': 'openmun_nuevo_aviso',
  'notice.archived': 'openmun_aviso_desactivado',
  'checklist.changed': 'openmun_checklist_actualizado',
  'committees.changed': 'openmun_comites_actualizados',
  'conference.changed': 'openmun_conferencia_actualizada',
  'profiles.changed': 'openmun_perfiles_actualizados',
  'documents.changed': 'openmun_documentos_actualizados'
};

export function createGateway(baseUrl, { connect = io, timeout = 15000, dispatch = defaultDispatch } = {}) {
  const connections = new Map();
  // 'renewed' (the server extended the session) and 'revoked' (it ended it: expired, signed out
  // by the Mesa or the organization, or a PIN or password changed).
  const sessionListeners = new Set();
  const notify = (type, session) => { for (const listener of sessionListeners) listener(type, session); };
  const ended = session => {
    if (connections.get(session.token)?.leaving) return; // signing out: nobody needs to be told
    connections.delete(session.token);
    notify('revoked', session);
    dispatch('openmun_sesion_revocada', { conferenceId: session.conferenceId, committeeId: session.committeeId ?? null, role: session.role });
  };

  function open(session) {
    const existing = connections.get(session.token);
    if (existing && (existing.socket.connected || existing.socket.active)) return existing;
    const socket = connect(baseUrl, { auth: { token: session.token }, transports: ['websocket', 'polling'] });
    const entry = { socket, session };
    socket.on('conf-event', event => {
      const name = conferenceEvents[event?.type];
      if (!name) return;
      dispatch(name, { ...event.data, conferencia_id: event.data?.conferencia_id ?? session.conferenceId });
      if (event.type.startsWith('notice.')) dispatch('openmun_avisos_actualizados', { conferencia_id: session.conferenceId });
    });
    socket.on('connect_error', error => {
      if (/Sesión inválida/.test(error?.message || '')) ended(session);
    });
    socket.on('disconnect', reason => {
      // The server only closes a connection itself when the session was revoked or expired.
      if (reason === 'io server disconnect') ended(session);
    });
    // While connected the server renews the session before it expires.
    socket.on('session-renewed', data => {
      if (Number.isFinite(data?.expiresAt) && data.expiresAt > (session.expiresAt || 0)) {
        session.expiresAt = data.expiresAt;
        notify('renewed', session);
      }
    });
    connections.set(session.token, entry);
    return entry;
  }

  // A tablet left aside is frozen: it comes back with a connection that looks open but that the server already
  // closed, and until its timer runs what comes from the room is missing. Asking Socket.IO whether the last
  // ping is overdue (what it does itself before sending) closes that connection, and it connects again.
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    for (const { socket } of connections.values()) if (socket.connected) socket.io?.engine?._hasPingExpired?.();
  });

  function ready(socket) {
    if (socket.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { cleanup(); reject(Object.assign(new Error('Sin conexión con el servidor'), { status: 503 })); }, timeout);
      const onConnect = () => { cleanup(); resolve(); };
      const onError = error => {
        if (!/Sesión inválida/.test(error?.message || '')) return;
        cleanup();
        reject(Object.assign(new Error('Sesión no disponible'), { status: 401 }));
      };
      const cleanup = () => { clearTimeout(timer); socket.off('connect', onConnect); socket.off('connect_error', onError); };
      socket.on('connect', onConnect);
      socket.on('connect_error', onError);
    });
  }

  async function rpc(session, action, payload = {}) {
    const { socket } = open(session);
    await ready(socket);
    const result = await socket.timeout(timeout).emitWithAck('rpc', { action, payload });
    if (!result?.ok) throw Object.assign(new Error(result?.error || 'No se pudo completar la operación'), { status: result?.status });
    return result.data;
  }

  // A view of the shared connection limited to one committee. the live room treats it as its
  // socket: disconnect() leaves the committee instead of closing the connection.
  function channel(session, committeeId) {
    const { socket } = open(session);
    const listeners = [];
    const own = data => data?.comiteId === undefined || data.comiteId === committeeId;
    return {
      get connected() { return socket.connected; },
      get id() { return socket.id; },
      on(event, handler) {
        const wrapped = ['connect', 'disconnect', 'connect_error'].includes(event) ? handler : data => { if (own(data)) handler(data); };
        socket.on(event, wrapped);
        listeners.push([event, wrapped]);
      },
      rpc: (action, payload = {}) => rpc(session, action, { comiteId: committeeId, ...payload }),
      removeAllListeners() {
        for (const [event, handler] of listeners.splice(0)) socket.off(event, handler);
      },
      disconnect() {
        this.removeAllListeners();
        if (socket.connected) socket.timeout(timeout).emitWithAck('rpc', { action: 'committee.leave', payload: { comiteId: committeeId } }).catch(() => {});
      }
    };
  }

  function close(token) {
    const entry = connections.get(token);
    connections.delete(token);
    entry?.socket.disconnect();
  }

  // The person leaves: the server ends the session and the connection closes. Without a connection
  // the server cannot be told, and the session expires there by itself.
  async function signOut(session) {
    const entry = open(session);
    entry.leaving = true;
    try {
      await ready(entry.socket);
      await entry.socket.timeout(timeout).emitWithAck('rpc', { action: 'session.signOut', payload: {} });
    } catch { /* closed below either way */ }
    if (connections.get(session.token) === entry) close(session.token);
  }

  return {
    rpc,
    channel,
    signOut,
    onSession(listener) {
      sessionListeners.add(listener);
      return () => sessionListeners.delete(listener);
    },
    close,
    // Those signing out close by themselves once the server has answered.
    closeAll() {
      for (const [token, entry] of connections) if (!entry.leaving) close(token);
    }
  };
}

function defaultDispatch(name, detail) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
}
