import { io } from 'socket.io-client';
import { createGateway } from './luaxGateway.js';

export const LUAX_API_URL = import.meta.env?.VITE_LUAX_API_URL?.trim().replace(/\/$/, '') || '';

const storageKey = 'openmun_luax_perfiles';

function tabStorage() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

const announce = (name, detail) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
};

// What the server pushed while a connection was down is not sent again, so the lists kept from those
// pushes have to be asked for once more: this says when a lost connection came back.
export const connectAnnouncing = (connect = io, back = () => announce('openmun_conexion_recuperada')) => (url, options) => {
  const socket = connect(url, options);
  let lost = false;
  socket.on('disconnect', () => { lost = true; });
  socket.on('connect', () => {
    if (lost) back();
    lost = false;
  });
  return socket;
};

// Sessions and requests for the OpenMUN server. Signing in (PINs, passwords, personal profile
// codes) and committee history backups use HTTP; every other read and write goes through the
// realtime gateway on the session's single connection.
//
// Sessions are kept in the tab's sessionStorage, so reloading the page keeps the person signed in
// (a chair pressing F5 can still start the room, a delegate stays in their delegation); they are
// never shared with other tabs and disappear when the tab closes. While connected the server
// renews them, and the new expiry is stored too.
export function createLuaxAccess(baseUrl, fetcher = fetch, now = Date.now, gateway = createGateway(baseUrl, { connect: connectAnnouncing() }), storage = tabStorage()) {
  const origin = new URL(baseUrl);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if ((origin.protocol !== 'https:' && !(loopback && origin.protocol === 'http:')) || origin.origin !== baseUrl) {
    throw new Error('VITE_LUAX_API_URL must be an HTTPS origin or local HTTP origin');
  }
  const sessions = new Map();
  let generation = 0;
  const key = (role, id) => role + ':' + id;
  const unauthorized = () => Object.assign(new Error('Sesión no disponible'), { status: 401 });

  function persist() {
    if (!storage) return;
    const kept = [...sessions].filter(([, session]) => session.expiresAt > now());
    try {
      if (kept.length) storage.setItem(storageKey, JSON.stringify(Object.fromEntries(kept)));
      else storage.removeItem(storageKey);
    } catch { /* storage full or blocked: the session still works until the page reloads */ }
  }

  function forget(scope) {
    sessions.delete(scope);
    persist();
  }

  function current(scope) {
    const session = sessions.get(scope);
    if (session?.expiresAt > now()) return session;
    if (sessions.has(scope)) forget(scope);
    return null;
  }

  async function request(path, { body, scope, method = body ? 'POST' : 'GET' } = {}) {
    const session = scope ? current(scope) : null;
    if (scope && !session) throw unauthorized();
    const response = await fetcher(baseUrl + '/api' + path, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(session && { Authorization: 'Bearer ' + session.token })
      },
      ...(body && { body: JSON.stringify(body) })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401 && session && sessions.get(scope) === session) forget(scope);
      throw Object.assign(new Error(data?.error || response.statusText), { status: response.status, data });
    }
    if (!data || typeof data !== 'object') throw new Error('Respuesta inválida de LUAX');
    return data;
  }

  async function call(scope, action, payload) {
    const session = current(scope);
    if (!session) throw unauthorized();
    try {
      return await gateway.rpc(session, action, payload);
    } catch (error) {
      if (error.status === 401 && sessions.get(scope) === session) {
        forget(scope);
        gateway.close(session.token);
      }
      throw error;
    }
  }
  const done = data => ({ ok: true, ...data });

  function remember(data, scopeId) {
    sessions.set(key(data.role, scopeId), data);
    persist();
    announce('openmun_sesion_abierta', { conferenceId: data.conferenceId });
    return data;
  }

  async function authenticate(path, body, role, { conferenceId, committeeId = null, scope }) {
    const start = generation;
    const data = await request(path, { body, scope });
    if (generation !== start || !validSession(data) || data.role !== role || data.committeeId !== committeeId ||
        (conferenceId && data.conferenceId !== conferenceId)) throw unauthorized();
    return remember(data, committeeId ?? conferenceId ?? data.conferenceId);
  }
  const validSession = data => typeof data?.token === 'string' && data.token && Number.isFinite(data.expiresAt) &&
    data.expiresAt > now() && typeof data.conferenceId === 'string' && data.conferenceId;

  // Bring back this tab's personal-code sessions after a reload; drop expired or malformed ones.
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) || '{}');
    for (const [scope, data] of Object.entries(saved)) {
      if (validSession(data) && typeof data.role === 'string' &&
          scope === key(data.role, data.committeeId ?? data.conferenceId)) sessions.set(scope, data);
    }
  } catch { /* unreadable storage: start signed out */ }
  persist();
  // A session the server renewed is stored with its new expiry; one it ended is forgotten.
  gateway.onSession?.((type, session) => {
    if (type === 'revoked') {
      for (const [scope, kept] of sessions) if (kept.token === session.token) sessions.delete(scope);
    }
    persist();
  });

  const conferencePath = id => '/conferencias/' + encodeURIComponent(id);
  const committeePath = id => '/comites/' + encodeURIComponent(id);
  // A faculty advisor's profile session reads the conference like an observer (summary, notices).
  const conferenceScope = id => current(key('org', id)) ? key('org', id)
    : current(key('staff', id)) ? key('staff', id)
      : current(key('faculty', id)) ? key('faculty', id) : key('observer', id);
  // The session of one role in a committee. Staff of the whole conference (no committee) may enter
  // any of its committees.
  const roleScope = (role, id, conferenceId) => {
    if (current(key(role, id))) return key(role, id);
    const whole = role === 'staff' && conferenceId ? current(key('staff', conferenceId)) : null;
    return whole && whole.committeeId == null ? key('staff', conferenceId) : null;
  };
  // A tab may hold several sessions of one committee (the organization opened it as the Mesa, the Mesa
  // opened Staff). The role is chosen here, never by the order they were opened in: the role of the
  // room this tab is in, else the organization, the Mesa and then the others.
  const screens = new Map(); // committee id -> role of the room this tab entered
  const committeeScope = (id, conferenceId) => {
    const screen = screens.has(id) && roleScope(screens.get(id), id, conferenceId);
    if (screen) return screen;
    if (conferenceId && current(key('org', conferenceId))) return key('org', conferenceId);
    for (const role of ['chair', 'secretariat', 'staff', 'backroom', 'delegate']) {
      const scope = roleScope(role, id, conferenceId);
      if (scope) return scope;
    }
    return key('chair', id);
  };
  const staffScope = id => current(key('org', id)) ? key('org', id)
    : [...sessions.entries()].find(([scope, session]) => scope.startsWith('staff:') && session.conferenceId === id && current(scope))?.[0] || key('org', id);
  // Notices go out with the session of the screen that sends them: that role's in the committee when
  // the tab has it (a Staff tab the Mesa opened also holds the Mesa's session, and a Staff notice must
  // not be signed by the Mesa), else any of the committee, else the organization's or the conference's.
  const committeeRoles = { chair: 'chair', mesa: 'chair', staff: 'staff', secretariat: 'secretariat', backroom: 'backroom', delegate: 'delegate' };
  const noticeScope = (id, committee, role) => {
    const own = committee && Object.hasOwn(committeeRoles, role) ? roleScope(committeeRoles[role], committee, id) : null;
    if (own) return own;
    return committee && current(committeeScope(committee, id)) ? committeeScope(committee, id) : conferenceScope(id);
  };
  // Whoever entered a committee with its password may read the conference's list of committees too.
  const summaryScope = id => current(conferenceScope(id)) ? conferenceScope(id)
    : [...sessions.keys()].find(scope => current(scope)?.conferenceId === id) || conferenceScope(id);
  const getSummary = id => call(summaryScope(id), 'conference.summary');

  // Committee documents travel as files over HTTP (like history backups); listing, reviewing and
  // deleting go through the gateway like everything else.
  async function fileRequest(path, scope, { method = 'GET', body, type } = {}) {
    const session = current(scope);
    if (!session) throw unauthorized();
    let response;
    try {
      response = await fetcher(baseUrl + '/api' + path, {
        method,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + session.token, ...(type && { 'Content-Type': type }) },
        ...(body && { body })
      });
    } catch (error) {
      throw Object.assign(new Error(error?.message || 'Failed to fetch'), { status: 503 });
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      if (response.status === 401 && sessions.get(scope) === session) forget(scope);
      // Nginx answers an oversized upload with its own HTML page, not JSON.
      const message = data?.error || (response.status === 413 ? 'El archivo es demasiado grande para subirlo al servidor.' : response.statusText);
      throw Object.assign(new Error(message), { status: response.status, data });
    }
    return response;
  }
  const fileName = header => {
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header || '')?.[1];
    if (encoded) {
      try { return decodeURIComponent(encoded); } catch { /* fall through */ }
    }
    return /filename="?([^";]+)"?/i.exec(header || '')?.[1] || 'documento';
  };
  const roleSession = (role, id, conferenceId) => {
    const scope = roleScope(role, id, conferenceId);
    return scope ? current(scope) : null;
  };
  // Forgets one session in this tab at once, and then ends it on the server.
  function drop(scope, until) {
    const session = sessions.get(scope);
    if (!session) return;
    forget(scope);
    Promise.resolve(until).catch(() => {}).then(() => gateway.signOut(session));
  }
  const checklistFilter = committee => committee ? { comite_id: committee } : {};

  return {
    gateway,
    configureParticipants: (id, conferenceId, body) => call(committeeScope(id, conferenceId), 'committee.credentials', { comiteId: id, ...body }).then(done),
    // A typed password is always checked by the server: a session left in this tab by whoever used it
    // before never stands in for it. Without one (a reload, a personal code), the session is reused.
    async accessParticipant(id, role, password, conferenceId) {
      if (password) {
        drop(key(role, id));
      } else {
        const existing = roleSession(role, id, conferenceId);
        if (existing) return existing;
      }
      // A conference session already open here lets a delegation in without its PIN, only when no PIN was typed.
      const scope = !password && conferenceId && current(conferenceScope(conferenceId)) ? conferenceScope(conferenceId) : undefined;
      return authenticate(committeePath(id) + '/participantes', { role, password }, role, { committeeId: id, scope });
    },
    // The room this tab is in: its requests about that committee go out with that role's session.
    enterScreen: (id, role) => { screens.set(id, role); },
    // Leaving a room signs that role out of this tab, so the next person at a shared computer has to
    // identify themselves. keepConference: a Staff member of the whole conference who goes back to the
    // conference keeps that session. until: the connection stays open until this promise settles.
    leaveScreen(id, role, conferenceId, { keepConference = false, until } = {}) {
      generation++; // a sign-in still on its way does not come back after leaving
      screens.delete(id);
      const scope = roleScope(role, id, conferenceId);
      const session = scope && sessions.get(scope);
      if (session && !(keepConference && session.committeeId == null)) drop(scope, until);
    },
    // Personal profile code: the server decides role, committee and delegation.
    async accessProfile(code) {
      const start = generation;
      const data = await request('/acceso', { body: { codigo: code } });
      if (generation !== start || !validSession(data) || typeof data.role !== 'string') throw unauthorized();
      return remember(data, data.committeeId ?? data.conferenceId);
    },
    getNotices: (id, committee, all, role) => call(noticeScope(id, committee, role), 'notices.list', { todos: Boolean(all) }),
    createNotice: (id, committee, body, role) => call(noticeScope(id, committee, role), 'notices.create', body).then(done),
    deactivateNotice: (id, committee, notice, role) => call(noticeScope(id, committee, role), 'notices.archive', { id: String(notice) }).then(done),
    async registerConference(body) {
      await authenticate('/conferencias/registro', body, 'org', { conferenceId: body.id });
      return getSummary(body.id);
    },
    updateConference: (id, body) => call(key('org', id), 'conference.update', body).then(done),
    setProfileOnly: (id, enabled) => call(key('org', id), 'conference.update', { solo_perfiles: enabled }).then(done),
    createCommittee: (id, body) => call(key('org', id), 'committee.create', body).then(done),
    updateCommittee: (id, conferenceId, body) => call(current(key('org', conferenceId)) ? key('org', conferenceId) : key('chair', id),
      'committee.update', { comiteId: id, ...body }).then(done),
    addCountries: (id, conferenceId, paises) => call(key('org', conferenceId), 'committee.addCountries', { comiteId: id, paises }),
    deleteCommittee: (id, conferenceId) => call(key('org', conferenceId), 'committee.delete', { comiteId: id }).then(done),
    getCommitteeHistory: (id, conferenceId) =>
      request(committeePath(id) + '/historial-respaldo', { scope: key('org', conferenceId) }),
    restoreCommitteeHistory: (id, conferenceId, mensajes) =>
      request(committeePath(id) + '/historial-respaldo', { scope: key('org', conferenceId), body: { mensajes } }),
    listProfiles: (id, committee) => call(key('org', id), 'profiles.list', committee ? { comiteId: committee } : {}),
    importProfiles: (id, perfiles) => call(key('org', id), 'profiles.import', { perfiles }),
    updateProfile: (id, profile) => call(key('org', id), 'profiles.update', profile),
    revokeProfile: (id, profileId) => call(key('org', id), 'profiles.revoke', { id: profileId }),
    rotateProfile: (id, profileId) => call(key('org', id), 'profiles.rotate', { id: profileId }),
    // Team performance: the organization sees every delegation (or the team it names); a faculty
    // advisor's code always gets its own team, whatever it asks for.
    getTeamPerformance: (id, team) => call(current(key('org', id)) ? key('org', id) : key('faculty', id), 'teams.performance',
      team ? { equipo: team } : {}),
    facultySession: id => current(key('faculty', id)),
    signOutFaculty: id => drop(key('faculty', id)),
    socketSession: (id, conferenceId, role) => role ? roleSession(role, id, conferenceId) : current(committeeScope(id, conferenceId)),
    async accessConference(id, pin) {
      if (pin || !current(conferenceScope(id))) {
        await authenticate(conferencePath(id) + '/acceso', { pin: pin || undefined, role: 'observer' },
          'observer', { conferenceId: id });
      }
      return getSummary(id);
    },
    async verifyOrganization(id, pin) {
      await authenticate(conferencePath(id) + '/acceso', { pin, role: 'org' }, 'org', { conferenceId: id });
      return { admin: true };
    },
    async verifyChair(id, pin) {
      await authenticate(committeePath(id) + '/acceso', { pin }, 'chair', { committeeId: id });
      return { ok: true, comiteId: id };
    },
    async enterChairWithoutPin(conferenceId, committeeId) {
      return this.enterRoleWithoutPin(conferenceId, committeeId, 'chair');
    },
    // The organization opens a committee role (chair, staff…) without its PIN or password.
    async enterRoleWithoutPin(conferenceId, committeeId, role) {
      const start = generation;
      const data = await call(key('org', conferenceId), 'committee.session', { comiteId: committeeId, role });
      if (generation !== start || !validSession(data) || data.role !== role || data.committeeId !== committeeId ||
          data.conferenceId !== conferenceId) throw unauthorized();
      remember(data, committeeId);
    },
    // Another tab of this same Mesa, in this browser, hands over its session (services/canalLocal.js).
    adoptSession(data) {
      if (!validSession(data) || data.role !== 'chair' || !data.committeeId) return false;
      sessions.set(key(data.role, data.committeeId), data);
      persist();
      return true;
    },
    getSummary,
    listDocuments: (id, conferenceId) => call(committeeScope(id, conferenceId), 'documents.list', { comiteId: id }),
    reviewDocument: (id, conferenceId, body) => call(committeeScope(id, conferenceId), 'documents.review', { comiteId: id, ...body }).then(done),
    setDocumentVisibility: (id, conferenceId, body) => call(committeeScope(id, conferenceId), 'documents.visibility', { comiteId: id, ...body }),
    deleteDocument: (id, conferenceId, documentId) => call(committeeScope(id, conferenceId), 'documents.delete', { comiteId: id, id: documentId }).then(done),
    endorseDocument: (id, conferenceId, body) => call(committeeScope(id, conferenceId), 'documents.endorse', { comiteId: id, ...body }),
    setEndorsementThreshold: (id, conferenceId, minimo) => call(committeeScope(id, conferenceId), 'documents.threshold', { comiteId: id, minimo }),
    async uploadDocument(id, conferenceId, { tipo, file, nombre, pais, titulo, publico, recibido, version }) {
      const params = new URLSearchParams({ tipo, nombre: nombre || file?.name || 'documento' });
      if (pais) params.set('pais', pais);
      if (titulo) params.set('titulo', titulo);
      if (typeof publico === 'boolean') params.set('publico', publico ? '1' : '0');
      if (recibido) {
        params.set('recibido', '1');
        params.set('version', String(version ?? 0));
      }
      const response = await fileRequest(committeePath(id) + '/documentos?' + params, committeeScope(id, conferenceId),
        { method: 'POST', body: file, type: file?.type || 'application/octet-stream' });
      const data = await response.json().catch(() => null);
      if (!data?.documento) throw new Error('Respuesta inválida de LUAX');
      return data.documento;
    },
    async downloadDocument(id, conferenceId, documentId) {
      const response = await fileRequest('/documentos/' + encodeURIComponent(documentId), committeeScope(id, conferenceId));
      return { blob: await response.blob(), nombre: fileName(response.headers.get('Content-Disposition')) };
    },
    getChecklist: (id, committee) => call(staffScope(id), 'checklist.list', checklistFilter(committee)),
    createChecklistTask: (id, body) => call(staffScope(id), 'checklist.create', body).then(done),
    setChecklistTaskDone: (id, task, completado) => call(staffScope(id), 'checklist.toggle', { id: String(task), completado }).then(done),
    removeChecklistTask: (id, task) => call(staffScope(id), 'checklist.delete', { id: String(task) }).then(done),
    removeCompletedChecklistTasks: (id, committee) => call(staffScope(id), 'checklist.clearDone', checklistFilter(committee)).then(done),
    getCommittee(id, conferenceId, { organization = false } = {}) {
      return call(organization ? key('org', conferenceId) : committeeScope(id, conferenceId), 'committee.get', { comiteId: id });
    },
    hasOrganization: id => Boolean(current(key('org', id))),
    // Staff without a committee: works across the whole conference (notices, checklist).
    hasConferenceStaff: id => Boolean(current(key('staff', id))),
    hasChair: id => Boolean(current(key('chair', id))),
    lockOrganization(id) {
      generation++;
      drop(key('org', id));
    },
    clear() {
      generation++;
      for (const session of sessions.values()) gateway.signOut(session);
      sessions.clear();
      screens.clear();
      persist();
      gateway.closeAll();
    }
  };
}

export const luaxAccess = LUAX_API_URL ? createLuaxAccess(LUAX_API_URL) : null;
