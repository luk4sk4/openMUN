import { luaxAccess } from './luaxAccess.js';
import { applyOps } from '../../backend/luax/src/shared/debate.mjs';
import { esAccionPuntuacion } from '../../backend/luax/src/shared/puntuacion.mjs';
import { crisisStore } from './crisisStore.js';
import { guardarEnCola, leerCola, quitarDeCola } from './colaPuntuacion.js';
import { mensajeErrorServidor } from '../utils/mensajesServidor.js';
import i18n from '../languages/index.js';

// Live committee connection over the session's gateway socket. The server holds the committee's
// debate state and applies every change: chairs, secretariat and organization send actions,
// delegates send votes and requests, and everyone (the sender included) receives the result as
// small operations per revision ({ from, revision, steps: [[revision, ops]], ids }) merged into
// the full state the views expect.

// Messages only the server produces, from its own state; a browser never sends them.
const serverOwned = new Set(['SYNC_STATE', 'DELTA_STATE', 'PEER_LIST_UPDATED', 'AUTH_RESULT', 'NOTE_RECEIVED',
  'SPEAKING_PROCESSED', 'SPEAKING_REQUESTS_UPDATED', 'ROOM_SETTINGS_UPDATED', 'AMENDMENTS_PROPOSALS_UPDATED']);
// Actions sent while the connection is down wait here, in order, and go out once it is back.
const outboxLimit = 200;
// Scoring a delegation is different: its actions can be repeated without counting twice, and a chair may
// tick faster than the server lets one connection send. They wait in a line of their own and go one at a
// time, each until the server answers it, so a cut or a "too many requests" loses none and never
// changes their order. The line is also kept in this browser, per committee (colaPuntuacion.js), so neither
// a reload nor leaving the room loses it.
const scoringLimit = 5000;
const isScoring = message => message.type === 'SESSION_ACTION' && esAccionPuntuacion(message.payload?.action);

function setPeers(service, peers) {
  service.peerMetadata = new Map(peers.map(peer => [peer.peerId, peer]));
  service.emit('peer_list_updated', [...service.peerMetadata.values()]);
}

function applyPeers(service, change) {
  for (const peer of change.joined || []) service.peerMetadata.set(peer.peerId, peer);
  for (const peerId of change.left || []) service.peerMetadata.delete(peerId);
  service.emit('peer_list_updated', [...service.peerMetadata.values()]);
}

// The server's time, as an offset from this browser's clock (data.at comes with every push and reply).
function noteServerTime(service, at) {
  if (Number.isFinite(at)) service.luaxClockOffset = at - Date.now();
}

// The state as this browser shows it: the debate clock's starting point moves from the server's
// time to this browser's, so a device whose clock is a few seconds off still counts down in step
// with everyone. The same server clock always gives the same local copy.
export function localView(service, state = service.latestSessionState) {
  const clock = state?.relojDebateState;
  if (!clock || !Number.isFinite(clock.timestamp) || !clock.timestamp) return state;
  if (service.luaxClockCache?.server !== clock) {
    const offset = Number.isFinite(service.luaxClockOffset) ? service.luaxClockOffset : 0;
    service.luaxClockCache = { server: clock, local: { ...clock, timestamp: clock.timestamp - offset } };
  }
  return { ...state, relojDebateState: service.luaxClockCache.local };
}

// Apply a state push from the server. Returns false when a revision is missing.
export function applyState(service, data) {
  noteServerTime(service, data.at);
  if (data.revision <= service.luaxRevision) return true;
  if (data.state) service.latestSessionState = data.state;
  else if (data.steps) {
    // Revisions already in this state (from a join or a full sync) are skipped.
    if (data.from > service.luaxRevision + 1) return false;
    let state = service.latestSessionState || {};
    for (const [revision, ops] of data.steps) if (revision > service.luaxRevision) state = applyOps(state, ops);
    service.latestSessionState = state;
  } else {
    if (data.revision !== service.luaxRevision + 1) return false;
    const next = { ...service.latestSessionState, ...data.patch };
    for (const name of data.removed || []) delete next[name];
    service.latestSessionState = next;
  }
  service.luaxRevision = data.revision;
  return true;
}

// ── Sala rápida: un comité sin conferencia ───────────────────────────────────────────────────
// Una Mesa que abre una sala en vivo sin conferencia crea, en el servidor, una conferencia con
// ese único comité. Sus claves se guardan en este navegador y se muestran en «Sala en vivo»:
//   PIN de Mesa: para que otras Mesas entren («Unirse a una sala» → Mesa) y para volver a
//     entrar cuando la sesión caduca (8 h).
//   Código y PIN de organización: para abrir el panel de la conferencia (perfiles, avisos…).
const SALAS_RAPIDAS = 'openmun_salas_rapidas';
const LEGIBLES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function aleatorio(longitud, alfabeto = LEGIBLES) {
  return Array.from(crypto.getRandomValues(new Uint32Array(longitud)), n => alfabeto[n % alfabeto.length]).join('');
}

// Las claves de una sala rápida se olvidan 30 días después de su último uso (y al «Eliminar sesión»):
// no quedan para siempre en un ordenador compartido, y una conferencia de varios días no las pierde.
const VIDA_SALA_RAPIDA = 30 * 24 * 60 * 60 * 1000;

function salasGuardadas() {
  let salas = {};
  try { salas = JSON.parse(localStorage.getItem(SALAS_RAPIDAS) || '{}') || {}; } catch { return {}; }
  const vigentes = Object.fromEntries(Object.entries(salas).filter(([, datos]) =>
    Date.now() - (datos?.usadaEn || datos?.creadaEn || 0) < VIDA_SALA_RAPIDA));
  if (Object.keys(vigentes).length !== Object.keys(salas).length) {
    try { localStorage.setItem(SALAS_RAPIDAS, JSON.stringify(vigentes)); } catch { /* sin almacenamiento */ }
  }
  return vigentes;
}

export function salaRapida(cid) {
  return salasGuardadas()[cid] || null;
}

function guardarSalaRapida(cid, datos) {
  try {
    localStorage.setItem(SALAS_RAPIDAS, JSON.stringify({ ...salasGuardadas(), [cid]: { ...datos, usadaEn: Date.now() } }));
  } catch { /* sin almacenamiento: las claves siguen a la vista en «Sala en vivo» */ }
}

// Claves de una sala rápida que llegan en una copia de la nube: así la Mesa vuelve a entrar en su
// sala desde otro ordenador.
export function recordarSalaRapida(cid, datos) {
  if (typeof cid !== 'string' || !cid || typeof datos?.chairPin !== 'string' || typeof datos?.conferenceId !== 'string') return false;
  guardarSalaRapida(cid.toLowerCase(), { conferenceId: datos.conferenceId, orgPin: datos.orgPin || '', chairPin: datos.chairPin, creadaEn: datos.creadaEn || Date.now() });
  return true;
}

export function olvidarSalasRapidas() {
  try { localStorage.removeItem(SALAS_RAPIDAS); } catch { /* nada que borrar */ }
}

async function crearSalaRapida(service, cid) {
  const orgPin = aleatorio(4) + '-' + aleatorio(4);
  const chairPin = aleatorio(6, '0123456789');
  const estado = service.latestSessionState || {};
  const nombre = estado.nombreComite || estado.comision || cid.toUpperCase();
  let conferenceId = ('sala-' + cid).slice(0, 58);
  // Conferencia y comité en una sola petición: si algo falla, no queda una conferencia vacía.
  const comite = { id: cid, nombre, pin_mesa: chairPin, datos_json: estado };
  try {
    await luaxAccess.registerConference({ id: conferenceId, nombre, pin_admin: orgPin, comite });
  } catch (error) {
    if (error.status !== 409) throw error;
    // Otra conferencia ya usa ese nombre: se prueba con uno distinto. Si vuelve el 409, el código de
    // sala (el comité) ya existe y LiveRoomContext propone uno nuevo.
    conferenceId = conferenceId + '-' + aleatorio(5).toLowerCase();
    await luaxAccess.registerConference({ id: conferenceId, nombre, pin_admin: orgPin, comite });
  }
  await luaxAccess.enterChairWithoutPin(conferenceId, cid);
  const datos = { conferenceId, orgPin, chairPin, creadaEn: Date.now() };
  guardarSalaRapida(cid, datos);
  localStorage.setItem('openmun_current_conf_id', conferenceId);
  localStorage.setItem('openmun_current_comite_id', cid);
  service.emit('quick_room', { committeeId: cid, ...datos });
  return conferenceId;
}

// The conference last opened in this browser, when it is not the one of the room being entered, would
// make its screens ask for the notices and committees of the wrong conference.
export function forgetOtherConference(conferenceId, storage = localStorage) {
  try {
    const active = JSON.parse(storage.getItem('openmun_active_conference') || 'null');
    if (active?.id && String(active.id).toLowerCase() !== conferenceId) storage.removeItem('openmun_active_conference');
  } catch { storage.removeItem('openmun_active_conference'); }
}

// Cómo entra la Mesa de este navegador en la sala de su comité. sala: el código si aún no tiene uno.
//   'abierta': esta pestaña ya tiene su sesión de Mesa.
//   'organizacion': la sesión de la organización se la abre.
//   'sala-rapida': la abre el PIN guardado de la sala rápida que creó este navegador.
//   'caducada': es la Mesa de un comité que está en el servidor, pero su sesión terminó: necesita el PIN.
//   'crear': el comité no es de ninguna conferencia; hay que crearle una.
// Que el navegador recuerde una conferencia (openmun_current_conf_id) no dice que este comité sea
// suyo: también queda tras mirarla o tras entrar en ella como delegación.
export function entradaDeMesa(sala) {
  const guardado = clave => (localStorage.getItem(clave) || '').toLowerCase();
  const actual = guardado('openmun_current_comite_id');
  const cid = actual || String(sala || '').toLowerCase();
  const rol = guardado('openmun_user_role');
  const esMesa = (rol === 'chair' || guardado('openmun_mesa_activa') === 'true') &&
    [actual, guardado('openmun_last_room_id')].includes(cid);
  if (luaxAccess.hasChair(cid)) return 'abierta';
  // La organización solo abre los comités de su conferencia: ni una sala rápida de otra, ni una sala
  // en la que este navegador entró como delegación.
  const conferencia = localStorage.getItem('openmun_current_conf_id');
  const rapida = salaRapida(cid);
  const suyo = rapida ? rapida.conferenceId === conferencia : esMesa || (actual && rol !== 'delegate');
  if (suyo && luaxAccess.hasOrganization(conferencia)) return 'organizacion';
  if (rapida) return 'sala-rapida';
  return esMesa ? 'caducada' : 'crear';
}

export async function connectLuax(service, { password, ...options } = {}) {
  const cid = service.roomId.toLowerCase();
  const faltaPin = () => Object.assign(new Error('Vuelve a entrar como Mesa con el PIN de Mesa: «Unirse a una sala» → Mesa.'), { status: 401 });
  service.luaxSession = null;
  service.luaxCountry = null; // the delegation the server confirmed
  let conferenceId = localStorage.getItem('openmun_current_conf_id');
  if (service.isChair) {
    const entrada = entradaDeMesa(cid);
    if (entrada === 'organizacion') {
      // El comité puede ser de otra conferencia que la abierta en esta pestaña: entonces hace falta su PIN.
      await luaxAccess.enterChairWithoutPin(conferenceId, cid).catch(error => { throw error?.status === 403 ? faltaPin() : error; });
    } else if (entrada === 'sala-rapida') {
      // La sesión de Mesa caducó: el PIN de Mesa de la sala rápida la abre de nuevo.
      const rapida = salaRapida(cid);
      await luaxAccess.verifyChair(cid, rapida.chairPin);
      guardarSalaRapida(cid, rapida);
      conferenceId = rapida.conferenceId;
      localStorage.setItem('openmun_current_conf_id', conferenceId);
    } else if (entrada === 'crear') {
      conferenceId = await crearSalaRapida(service, cid);
    } else if (entrada === 'caducada') {
      throw faltaPin();
    }
    // Solo se fijan las contraseñas que la sala aún no tiene: una segunda Mesa no cambia las de
    // la primera ni expulsa a quien ya entró con ellas. kept: las que fijó otra persona.
    const fijadas = await luaxAccess.configureParticipants(cid, conferenceId, {
      secretariat: options.secretPassword, staff: options.staffPassword, backroom: options.backroomPassword, onlyMissing: true
    });
    service.emit('role_passwords', { kept: Array.isArray(fijadas?.kept) ? fijadas.kept : [] });
  } else {
    await luaxAccess.accessParticipant(cid, service.role, password, conferenceId);
  }
  const session = luaxAccess.socketSession(cid, conferenceId, service.role);
  if (!session) throw new Error('Sesión no disponible');
  options.alAutorizar?.();
  service.luaxSession = session;
  luaxAccess.enterScreen(cid, service.role);
  localStorage.setItem('openmun_current_conf_id', session.conferenceId);
  forgetOtherConference(session.conferenceId);
  localStorage.setItem('openmun_current_comite_id', cid);
  service.luaxRevision = 0;
  service.luaxJoined = false;
  service.luaxOutbox = service.luaxOutbox || [];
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
    if (message.type === 'CRISIS') {
      if (early) return early.push(() => { crisisStore.patch(message.payload); service.emit('message', message); });
      crisisStore.patch(message.payload);
    }
    if (message.type === 'NOTE_RECEIVED') {
      service.latestNotes = [message.payload, ...service.latestNotes.filter(note => note.id !== message.payload.id)];
    }
    if (message.type === 'SELECT_COUNTRY_RESULT') {
      if (message.payload.success) {
        service.clientCountry = service.luaxCountry = message.payload.country;
        // Another delegation sees other events: the crisis is read again for it.
        channel.rpc('committee.command', { type: 'CRISIS_STATE', payload: {} })
          .then(view => crisisStore.joined(service, view), () => crisisStore.countryChanged(message.payload.country));
        service.latestNotes = message.payload.notes || [];
        service.emit('notes_replaced', service.latestNotes);
      } else if (message.payload.country === null) service.clientCountry = service.luaxCountry = null;
    }
    service.emit('message', message);
  }
  // The full state, as the server's: applied lists which actions it confirms (none: a full copy).
  const publish = applied => {
    settleAcked(service);
    receive({ type: 'SYNC_STATE', payload: localView(service), servidor: true, applied });
  };
  async function resync() {
    const result = await channel.rpc('committee.command', { type: 'REQUEST_FULL_SYNC', payload: {} });
    noteServerTime(service, result.at);
    service.luaxRevision = result.revision;
    service.latestSessionState = result.state;
  }
  // A full state the server sends on request carries its clock in server time too.
  channel.on('luax-message', message => receive(message.type === 'SYNC_STATE' ? { ...message, payload: localView(service, message.payload) } : message));
  channel.on('luax-state', data => {
    if (early) return early.push(() => channel.emitState(data));
    channel.emitState(data);
  });
  channel.emitState = data => {
    if (applyState(service, data)) return publish(data.state ? null : (data.ids || []));
    resync().then(() => publish(null), () => {});
  };
  // The server closes the connection itself only when the session ended (expired, signed out by
  // the Mesa or the organization, a PIN or password changed). Anything else is a dropped
  // connection that Socket.IO retries.
  let joinedOnce = false;
  channel.on('disconnect', reason => {
    service.luaxJoined = false;
    crisisStore.connection();
    service.emit(reason === 'io server disconnect' ? 'session_ended' : 'connection_lost', {});
  });
  channel.on('connect_error', error => {
    if (joinedOnce && /Sesión inválida/.test(error?.message || '')) service.emit('session_ended', {});
  });

  async function join() {
    early = [];
    try {
      const result = await channel.rpc('committee.join');
      if (service.socket !== channel) return null; // left the room, or went to another, meanwhile
      noteServerTime(service, result.at);
      service.luaxRevision = result.revision;
      service.luaxJoined = true;
      service.latestSessionState = result.sessionState;
      service.latestNotes = result.notes;
      service.luaxCountry = result.country ?? null;
      service.evaluador = result.evaluador ?? null; // who a personal profile scores as
      restoreScoring(service);
      service.latestSpeakingRequests = result.speakingRequests;
      service.roomSettings = { ...service.roomSettings, ...result.roomSettings };
      setPeers(service, result.connectedPeers || []);
      crisisStore.joined(service, result.crisis);
      for (const apply of early) apply();
      early = null;
      service.emit('notes_replaced', result.notes);
      if (service.role === 'delegate' && result.country) {
        // A personal profile arrives with its delegation already assigned.
        receive({ type: 'SELECT_COUNTRY_RESULT', payload: { success: true, country: result.country, notes: result.notes } });
      }
      // Everyone, the Mesa too, enters the same way and starts from the server's state.
      service.emit('connected', { ...result, role: service.role, roomId: service.roomId, roomSettings: service.roomSettings,
        sessionState: localView(service) });
      void flushOutbox(service).then(() => flushScoring(service));
      return result;
    } finally {
      early = null;
    }
  }

  // Rejoin after the connection comes back (network change, server restart), as many times as needed.
  let joining = null;
  const ensureJoined = () => joining ??= join().finally(() => { joining = null; });
  let rejoining = null;
  channel.on('connect', () => {
    if (!joinedOnce || service.socket !== channel || service.luaxJoined) return;
    rejoining ??= joinUntilDone(ensureJoined, {
      pending: () => service.socket === channel && !service.luaxJoined,
      refused: error => service.emit(error.status === 401 ? 'session_ended' : 'rejoin_refused', { error: error.message, status: error.status })
    }).finally(() => { rejoining = null; });
  });

  const result = await Promise.race([ensureJoined(), new Promise((_, reject) => setTimeout(() => reject(new Error('Tiempo de conexión agotado')), 20000))])
    .catch(error => {
      if (service.socket === channel) service.emit('error', { error: error.message, status: error.status });
      throw error;
    });
  joinedOnce = true;
  service.socketId = channel.id;
  service.luaxResync = () => resync().then(() => publish(null));
  return result;
}

// This person leaves the room for good («Salir»), not just this page: their delegation is freed for
// others at once (a connection that simply drops keeps it 5 minutes), and their role's session is
// closed in this tab, so whoever uses the computer next has to identify themselves.
// keepConference: Staff of the whole conference go back to it without signing in again.
export function leaveLuax(service, { keepConference = false, wait = 2000 } = {}) {
  const { socket: channel, luaxSession: session, role } = service;
  const cid = service.roomId?.toLowerCase();
  const holdsCountry = role === 'delegate' && !session?.profileId && service.connected;
  // Nothing that arrives from here on is for this screen; the room itself is left after the release.
  channel?.removeAllListeners();
  service.socket = null;
  service.luaxSession = null;
  service.destroy();
  if (!cid) return Promise.resolve();
  const released = holdsCountry
    ? Promise.race([channel.rpc('committee.command', { type: 'RELEASE_COUNTRY', payload: {} }).catch(() => {}),
      new Promise(resolve => { setTimeout(resolve, wait); })])
    : Promise.resolve();
  const left = released.then(() => { if (channel && service.socket !== channel) channel.disconnect(); });
  luaxAccess?.leaveScreen(cid, role, session?.conferenceId ?? localStorage.getItem('openmun_current_conf_id'), { keepConference, until: left });
  return left;
}

// Tries to join until it works, waiting a little longer each time (1 to 10 s, spread so a whole venue
// does not come back in the same instant). It stops when nobody is waiting any more (the person left
// or is already in) or when the server says no: session ended, no access, or no such committee.
export async function joinUntilDone(join, { pending, refused, wait = ms => new Promise(resolve => { setTimeout(resolve, ms); }) }) {
  for (let delay = 1000; pending(); delay = Math.min(delay * 2, 10000)) {
    try {
      return await join();
    } catch (error) {
      if (pending() && [401, 403, 404].includes(error?.status)) return void refused(error);
    }
    await wait(delay * (0.75 + Math.random() / 2));
  }
}

async function flushOutbox(service) {
  if (service.luaxFlushing) return;
  service.luaxFlushing = true;
  try {
    while (service.luaxOutbox?.length && service.socket?.connected && service.luaxJoined) {
      const message = service.luaxOutbox.shift();
      await sendLuax(service, message);
    }
  } finally {
    service.luaxFlushing = false;
  }
}

const tell = (name, detail) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
};

// Scoring actions the server accepted whose revision this browser already shows need no local copy.
function settleAcked(service) {
  const acked = service.luaxAcked || [];
  if (!acked.length) return;
  service.luaxAcked = acked.filter(({ revision }) => revision > service.luaxRevision);
  for (const { id, revision } of acked) if (revision <= service.luaxRevision) tell('openmun_session_action_done', { id });
}

const pause = ms => new Promise(resolve => { setTimeout(resolve, ms); });

async function flushScoring(service, wait = pause) {
  if (service.luaxScoringBusy) return;
  service.luaxScoringBusy = true;
  try {
    let tries = 0;
    while (service.luaxScoring?.length && service.socket?.connected && service.luaxJoined) {
      const channel = service.socket;
      const line = service.luaxScoring;
      const { message, cid, done } = line[0];
      try {
        const data = await channel.rpc('committee.command', { type: message.type, payload: message.payload });
        quitarDeCola(cid, message.payload.id);
        if (service.luaxScoring !== line) return; // left the room meanwhile
        line.shift();
        tries = 0;
        if (message.payload.id) (service.luaxAcked ||= []).push({ id: message.payload.id, revision: data?.revision ?? 0 });
        settleAcked(service);
        done(true);
      } catch (error) {
        if (service.luaxScoring !== line) return; // still kept: it goes when this person comes back
        // No status: no answer (a cut, or the server too slow). 429: too fast. 503: it could not be stored now.
        const again = !error.status || error.status === 429 || (error.status === 503 && ++tries < 5);
        if (!again) {
          line.shift();
          tries = 0;
          quitarDeCola(cid, message.payload.id);
          done(failed(message, error, service));
        } else if (channel.connected) await wait(1000);
      }
    }
  } finally {
    service.luaxScoringBusy = false;
  }
}

// On entering: what this person scored in this committee and the server has not confirmed yet.
function restoreScoring(service) {
  if (!service.esDeMesa) return;
  const line = service.luaxScoring ||= [];
  const waiting = new Set(line.map(({ message }) => message.payload.id));
  const kept = leerCola(service.roomId, service.evaluador?.id ?? null).filter(({ message }) => !waiting.has(message.payload.id));
  line.unshift(...kept.map(({ message }) => ({ message, cid: service.roomId, done: () => {} })));
}

function sendScoring(service, message) {
  const line = service.luaxScoring ||= [];
  if (line.length >= scoringLimit) return failed(message, Object.assign(new Error('Sin conexión con el servidor'), { status: 503 }), service);
  const online = service.socket?.connected && service.luaxJoined;
  const cid = service.roomId;
  guardarEnCola(cid, message, service.evaluador?.id ?? null);
  const sent = new Promise(done => { line.push({ message, cid, done }); });
  if (!online) return true;
  if (service.luaxFlushing) return sent; // what was done offline goes first; this follows it
  void flushScoring(service);
  return sent;
}

function failed(message, error, service) {
  if (message.type === 'SELECT_COUNTRY') {
    // Refused (taken, held, not in the list): this person keeps only what the server confirmed. A lost
    // connection decides nothing.
    const refused = [400, 403, 409].includes(error.status);
    if (refused) service.clientCountry = service.luaxCountry ?? null;
    service.emit('message', { type: 'SELECT_COUNTRY_RESULT', payload: { success: false, message: error.message, status: error.status,
      ...(refused && { country: service.luaxCountry ?? null }) } });
  }
  if (message.type === 'SESSION_ACTION' && message.payload?.id) {
    tell('openmun_session_action_failed', { id: message.payload.id, error: mensajeErrorServidor(error, i18n.t) });
  }
  service.emit('error', { error: error.message, status: error.status });
  return false;
}

export async function sendLuax(service, message) {
  if (serverOwned.has(message.type)) return true;
  if (isScoring(message)) return sendScoring(service, message);
  const channel = service.socket;
  if (!channel?.connected || !service.luaxJoined) {
    // A debate action made while offline is sent once the room is joined again.
    if (message.type === 'SESSION_ACTION' && service.luaxOutbox) {
      service.luaxOutbox = [...service.luaxOutbox.slice(-(outboxLimit - 1)), message];
      return true;
    }
    return false;
  }
  try {
    if (message.type === 'REVIEW_NOTE') {
      const note = service.latestNotes.find(note => note.id === message.payload.id);
      message = { ...message, payload: { mensajeId: note?.serverId, status: message.payload.status } };
    }
    const data = await channel.rpc('committee.command', { type: message.type, payload: message.payload });
    if (message.type === 'SEND_NOTE' && data?.note) {
      service.latestNotes = [data.note, ...service.latestNotes.filter(note => note.id !== data.note.id)];
      service.emit('message', { type: 'NOTE_RECEIVED', payload: data.note });
    }
    // Requests to speak and amendments are answered at once by the server.
    if (data?.processed) service.emit('message', { type: 'SPEAKING_PROCESSED', payload: data.processed });
    return true;
  } catch (error) {
    // Cut while waiting for the answer: Socket.IO's own text says nothing to the person.
    const err = (!error.status && !channel.connected)
      ? Object.assign(new Error('Sin conexión con el servidor'), { status: 503 })
      : error;
    return failed(message, err, service);
  }
}
