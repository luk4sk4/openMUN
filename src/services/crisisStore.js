import i18n from '../languages/index.js';
import { mensajeErrorServidor } from '../utils/mensajesServidor.js';
import { mesaProyectada } from '../utils/mesaProyectada.js';
import { LUAX_API_URL } from './luaxAccess.js';
import {
  SEVERITIES, TOPICS, SCOPES, SPEEDS, LIMITS, DEFAULT_CHANNEL, DEFAULT_CLOCK, LEGACY_CATEGORIES,
  clockMinutes, msUntil, isPresetImage
} from '../../backend/luax/src/shared/crisis.mjs';

// The crisis room as this browser sees it.
//
// With a live room (any role), the server holds the crisis (backend/luax/src/realtime/crisis.js):
// this store keeps the copy the server sends at join time and the patches it pushes ('CRISIS'), and
// every change is a request to the server. Without a live room (a Mesa working on its own), the same
// operations run here and the crisis is kept in this browser; when the Mesa later opens the live
// room, it can bring those events into it (importLocal).

const KEYS = {
  events: 'openmun_crisis_eventos',
  clock: 'openmun_crisis_reloj',
  prepared: 'openmun_crisis_preparados',
  settings: 'openmun_crisis_ajustes'
};

const read = (key, empty) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value ?? empty;
  } catch {
    return empty;
  }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
};
const newId = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
// Every message is ready to be shown, in the language of the interface.
const failure = message => Object.assign(new Error(message), { public: true });
const refused = key => failure(i18n.t('crisisRoom.errors.' + key));

// "Día 2 · 09:15 hrs" (the old format) as simulated minutes.
function legacyMinutes(value) {
  const match = typeof value === 'string' && /(\d+)\D+(\d{1,2}):(\d{2})/.exec(value);
  return match ? (Number(match[1]) - 1) * 1440 + Number(match[2]) * 60 + Number(match[3]) : null;
}

// An event as this version uses it, from this version's shape or the old one (categoria, titulo…).
export function normalizeEvent(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const legacy = LEGACY_CATEGORIES[raw.categoria] || LEGACY_CATEGORIES.CRITICA;
  const title = String(raw.title ?? raw.titulo ?? '').slice(0, LIMITS.title).trim();
  if (!title) return null;
  const at = Number.isFinite(raw.at) ? raw.at : legacyMinutes(raw.horaSimulada);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('ev'),
    title,
    severity: SEVERITIES.includes(raw.severity) ? raw.severity : legacy.severity,
    topic: TOPICS.includes(raw.topic) ? raw.topic : legacy.topic,
    source: String(raw.source ?? raw.fuente ?? '').slice(0, LIMITS.source),
    text: String(raw.text ?? raw.descripcion ?? '').slice(0, LIMITS.text),
    scope: SCOPES.includes(raw.scope) ? raw.scope : 'sala',
    countries: (Array.isArray(raw.countries ?? raw.paisesInvolucrados) ? (raw.countries ?? raw.paisesInvolucrados) : [])
      .filter(name => typeof name === 'string').slice(0, LIMITS.countries),
    image: isPresetImage(raw.image) ? raw.image : null,
    at: Number.isFinite(at) ? Math.max(0, Math.floor(at)) : DEFAULT_CLOCK.base,
    issuedAt: Number.isFinite(raw.issuedAt) ? raw.issuedAt : Date.now() - index,
    status: raw.status === 'resuelto' || raw.estado === 'Resuelto' ? 'resuelto' : 'activo',
    by: typeof raw.by === 'string' ? raw.by : 'chair',
    ...(raw.fijadoComoBanner && { pinned: true })
  };
}

// The old clock ({ dia, horas, minutos, velocidad, activo }) or this version's.
function normalizeClock(raw) {
  if (raw && Number.isFinite(raw.base)) {
    return { base: raw.base, since: Number.isFinite(raw.since) ? raw.since : null, speed: SPEEDS.includes(raw.speed) ? raw.speed : 1 };
  }
  if (raw && Number.isFinite(raw.dia)) {
    const base = (raw.dia - 1) * 1440 + (raw.horas || 0) * 60 + (raw.minutos || 0);
    return { base, since: null, speed: 1 };
  }
  return { ...DEFAULT_CLOCK };
}

function localState() {
  const raw = read(KEYS.events, []);
  const events = (Array.isArray(raw) ? raw : []).map(normalizeEvent).filter(Boolean);
  const settings = read(KEYS.settings, {}) || {};
  const pinned = events.find(event => event.pinned);
  const prepared = (Array.isArray(read(KEYS.prepared, [])) ? read(KEYS.prepared, []) : [])
    .map((item, index) => {
      const event = normalizeEvent(item, index);
      return event && { ...event, id: typeof item.id === 'string' ? item.id : newId('pr'), when: Number.isFinite(item.when) ? item.when : null };
    }).filter(Boolean);
  for (const event of events) delete event.pinned;
  const onAir = typeof settings.onAir === 'string' && events.some(event => event.id === settings.onAir) ? settings.onAir
    : settings.onAir === null ? null : (pinned || events.find(event => event.scope === 'sala'))?.id ?? null;
  return { clock: normalizeClock(read(KEYS.clock, null)), events, prepared, onAir,
    channel: typeof settings.channel === 'string' && settings.channel ? settings.channel : DEFAULT_CHANNEL };
}

function saveLocal(state) {
  write(KEYS.events, state.events);
  write(KEYS.clock, state.clock);
  write(KEYS.prepared, state.prepared);
  write(KEYS.settings, { channel: state.channel, onAir: state.onAir });
}

// Item checks shared by the local engine (the server makes the same ones).
function checkItem(item, paises) {
  const title = String(item?.title || '').trim();
  if (!title) throw failure('Escribe el titular.');
  if (title.length > LIMITS.title) throw failure(`El titular admite como máximo ${LIMITS.title} caracteres.`);
  if (!SEVERITIES.includes(item.severity)) throw failure('Elige la gravedad del suceso.');
  if (!TOPICS.includes(item.topic)) throw failure('Elige el tema del suceso.');
  const scope = SCOPES.includes(item.scope) ? item.scope : 'sala';
  const names = new Set((paises || []).map(pais => pais?.nombre));
  const countries = [...new Set(Array.isArray(item.countries) ? item.countries : [])].filter(name => names.has(name));
  if (scope === 'implicadas' && !countries.length) throw failure('Marca al menos una delegación implicada o envía el suceso a toda la sala.');
  return { title, severity: item.severity, topic: item.topic, source: String(item.source || '').trim().slice(0, LIMITS.source),
    text: String(item.text || '').trim().slice(0, LIMITS.text), scope, countries, image: item.image || null };
}

function createCrisisStore() {
  const listeners = new Set();
  let room = null; // { service, manager, role, country }
  let state = { ...localState(), receipts: {}, replies: [], received: [] };
  let snapshot = null;
  let paises = [];
  let localTimer = null;
  const imageUrls = new Map();

  const offset = () => (Number.isFinite(room?.service?.luaxClockOffset) ? room.service.luaxClockOffset : 0);

  function publish() {
    snapshot = {
      mode: room ? 'room' : 'local',
      ready: room ? Boolean(room.ready) : true,
      connected: room ? Boolean(room.service.connected) : false,
      manager: room ? room.manager : true,
      role: room?.role ?? 'chair',
      country: room?.country ?? null,
      clock: state.clock,
      channel: state.channel,
      events: state.events,
      prepared: room && !room.manager ? [] : state.prepared,
      onAir: state.onAir,
      receipts: state.receipts || {},
      replies: state.replies || [],
      received: state.received || [],
      // Events this browser kept without a live room that the room does not have yet.
      localPending: room?.manager && room.ready ? pendingLocal().length : 0,
      serverOffset: offset()
    };
    for (const listener of listeners) listener();
  }

  function pendingLocal() {
    const here = new Set(state.events.map(event => event.id));
    return localState().events.filter(event => !here.has(event.id));
  }

  // ── Local engine ────────────────────────────────────────────────────────────────────────────
  function commitLocal(next) {
    state = { ...state, ...next };
    saveLocal(state);
    scheduleLocal();
    publish();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('openmun_crisis_update', { detail: { sourceId: 'crisisStore' } }));
  }

  function issueLocal(fields, at) {
    const event = { id: newId('ev'), ...fields, at: Math.floor(at ?? clockMinutes(state.clock)), issuedAt: Date.now(), status: 'activo', by: 'chair' };
    let events = [event, ...state.events];
    if (events.length > LIMITS.events) events = events.slice(0, LIMITS.events);
    return { event, events, onAir: event.scope === 'sala' ? event.id : state.onAir };
  }

  function releaseLocal() {
    if (room) return;
    const now = clockMinutes(state.clock);
    const due = state.prepared.filter(item => Number.isFinite(item.when) && item.when <= now).sort((a, b) => a.when - b.when);
    if (!due.length) return scheduleLocal();
    let events = state.events;
    let onAir = state.onAir;
    for (const item of due) {
      const { id: _id, when, createdAt: _c, ...fields } = item;
      const event = { id: newId('ev'), ...fields, at: when, issuedAt: Date.now(), status: 'activo', by: 'schedule' };
      events = [event, ...events];
      if (event.scope === 'sala') onAir = event.id;
    }
    commitLocal({ events: events.slice(0, LIMITS.events), onAir, prepared: state.prepared.filter(item => !due.includes(item)) });
  }

  function scheduleLocal() {
    clearTimeout(localTimer);
    localTimer = null;
    if (room) return;
    const next = state.prepared.filter(item => Number.isFinite(item.when)).sort((a, b) => a.when - b.when)[0];
    if (!next) return;
    const wait = msUntil(state.clock, next.when);
    if (wait === Infinity) return;
    localTimer = setTimeout(releaseLocal, Math.min(wait, 2 ** 31 - 1));
  }

  const local = {
    CRISIS_PUBLISH({ item, preparedId }) {
      const prepared = preparedId ? state.prepared.find(other => other.id === preparedId) : null;
      if (preparedId && !prepared) throw failure('Ese suceso preparado ya no está.');
      const fields = checkItem(item || prepared, paises);
      const { event, events, onAir } = issueLocal(fields);
      commitLocal({ events, onAir, prepared: prepared ? state.prepared.filter(other => other !== prepared) : state.prepared });
      return { event };
    },
    CRISIS_PREPARE({ item, when, id, newId: wanted }) {
      const fields = checkItem(item, paises);
      const previous = id ? state.prepared.find(other => other.id === id) : null;
      if (id && !previous) throw failure('Ese suceso preparado ya no está.');
      if (!previous && state.prepared.length >= LIMITS.prepared) throw failure(`Ya hay ${LIMITS.prepared} sucesos preparados.`);
      const prepared = { id: previous?.id ?? wanted ?? newId('pr'), ...fields, when: Number.isFinite(when) ? Math.floor(when) : null,
        createdAt: previous?.createdAt ?? Date.now() };
      commitLocal({ prepared: previous ? state.prepared.map(other => other === previous ? prepared : other) : [...state.prepared, prepared] });
      releaseLocal();
      return { prepared };
    },
    CRISIS_DISCARD({ id }) {
      const prepared = state.prepared.find(other => other.id === id);
      if (!prepared) throw failure('Ese suceso preparado ya no está.');
      commitLocal({ prepared: state.prepared.filter(other => other !== prepared) });
      return { prepared };
    },
    CRISIS_UPDATE({ id, status, item }) {
      const event = state.events.find(other => other.id === id);
      if (!event) throw failure('Ese suceso ya no está en la crisis.');
      const next = { ...event, ...(status && { status }), ...(item && { ...checkItem(item, paises), scope: event.scope }) };
      commitLocal({ events: state.events.map(other => other === event ? next : other) });
      return { event: next };
    },
    CRISIS_PROJECT({ id }) {
      if (id !== null && !state.events.some(event => event.id === id && event.scope === 'sala')) throw failure('Ese suceso no se puede proyectar.');
      commitLocal({ onAir: id });
      return { onAir: id };
    },
    CRISIS_REMOVE({ id }) {
      const event = state.events.find(other => other.id === id);
      if (!event) throw failure('Ese suceso ya no está en la crisis.');
      commitLocal({ events: state.events.filter(other => other !== event), onAir: state.onAir === id ? null : state.onAir });
      return { event, receipts: [] };
    },
    CRISIS_RESTORE({ event }) {
      if (state.events.some(other => other.id === event.id)) return { event };
      const events = [...state.events, event].sort((a, b) => (b.issuedAt ?? 0) - (a.issuedAt ?? 0));
      commitLocal({ events });
      return { event };
    },
    CRISIS_CLOCK({ set, jump, speed, running }) {
      const now = Date.now();
      let minutes = clockMinutes(state.clock, now);
      if (Number.isFinite(set)) minutes = set;
      if (Number.isFinite(jump)) minutes = Math.max(0, minutes + jump);
      const nextSpeed = SPEEDS.includes(speed) ? speed : state.clock.speed;
      const isRunning = running === undefined ? Number.isFinite(state.clock.since) : running;
      const clock = { base: minutes, since: isRunning ? now : null, speed: nextSpeed };
      commitLocal({ clock });
      releaseLocal();
      return { clock };
    },
    CRISIS_SETTINGS({ channel }) {
      const value = String(channel || '').trim().slice(0, LIMITS.channel) || DEFAULT_CHANNEL;
      commitLocal({ channel: value });
      return { channel: value };
    }
  };

  // ── Live room ───────────────────────────────────────────────────────────────────────────────
  // The room's crisis is never written over this browser's own: that copy stays for working
  // without a room, and its events can be brought into the room (importLocal).

  function upsert(list, items) {
    const byId = new Map(items.map(item => [item.id, item]));
    const kept = list.map(item => byId.get(item.id) ?? item);
    const added = items.filter(item => !list.some(other => other.id === item.id));
    return [...added, ...kept].sort((a, b) => (b.issuedAt ?? 0) - (a.issuedAt ?? 0));
  }

  async function command(type, payload = {}) {
    if (!room) {
      if (!local[type]) throw refused('needsRoom');
      return local[type](payload);
    }
    const channel = room.service.socket;
    if (!channel?.connected || !room.service.luaxJoined) throw refused('offline');
    try {
      return await channel.rpc('committee.command', { type, payload });
    } catch (error) {
      throw failure(mensajeErrorServidor(error, i18n.t));
    }
  }

  const store = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      if (!snapshot) publish();
      return snapshot;
    },

    // The committee's delegations, to check and show the ones an event names.
    setPaises(list) {
      paises = Array.isArray(list) ? list : [];
    },

    // luaxRealtime calls these: the room's crisis arrives with the join answer, then as patches.
    joined(service, view) {
      clearTimeout(localTimer);
      const manager = Boolean(view?.manager);
      room = { service, manager, role: service.role, country: service.clientCountry, ready: Boolean(view) };
      if (view) {
        state = { clock: normalizeClock(view.clock), channel: view.channel || DEFAULT_CHANNEL, events: view.events || [],
          prepared: view.prepared || [], onAir: view.onAir ?? null, receipts: view.receipts || {}, replies: view.replies || [],
          received: view.received || [] };
      }
      publish();
    },
    patch(change) {
      if (!room || !change) return;
      const next = { ...state };
      if (change.events) next.events = upsert(state.events, change.events);
      if (change.removed) next.events = next.events.filter(event => !change.removed.includes(event.id));
      if (change.onAir !== undefined) next.onAir = change.onAir;
      if (change.clock) next.clock = normalizeClock(change.clock);
      if (change.channel) next.channel = change.channel;
      if (change.prepared) next.prepared = change.prepared;
      if (change.receipts) next.receipts = { ...state.receipts, ...change.receipts };
      // A delegation has answered: whoever runs the crisis hears about it wherever they are.
      if (change.replies && room.manager) for (const reply of change.replies) {
        const event = state.events.find(item => item.id === reply.eventId);
        if (event && !state.replies.some(other => other.id === reply.id)) window.dispatchEvent(new CustomEvent('openmun_toast', { detail: {
          type: 'info', ...(event.scope === 'implicadas' && mesaProyectada(room.role)
            ? { message: i18n.t('crisisRoom.privateReply') }
            : { title: i18n.t('crisisRoom.replyFrom', { country: reply.country }), message: event.title }) } }));
      }
      if (change.replies) next.replies = [...state.replies.filter(reply => !change.replies.some(other => other.id === reply.id)), ...change.replies];
      state = next;
      publish();
    },
    countryChanged(country) {
      if (room) room.country = country;
      publish();
    },
    connection() {
      publish();
    },
    left() {
      room = null;
      state = { ...localState(), receipts: {}, replies: [], received: [] };
      scheduleLocal();
      publish();
    },
    // Session import or another tab changed the browser's copy.
    reloadLocal() {
      if (room) return publish();
      state = { ...localState(), receipts: {}, replies: [], received: [] };
      scheduleLocal();
      publish();
    },

    now() {
      return clockMinutes(state.clock, Date.now() + offset());
    },

    publishEvent: (item, preparedId) => command('CRISIS_PUBLISH', preparedId ? { preparedId, ...(item && { item }) } : { item }),
    prepare: (item, when, id) => command('CRISIS_PREPARE', { item, when, ...(id && { id }) }),
    discard: id => command('CRISIS_DISCARD', { id }),
    restorePrepared: prepared => {
      const { id, when, createdAt: _c, ...item } = prepared;
      return command('CRISIS_PREPARE', { item, when, newId: id });
    },
    setStatus: (id, status) => command('CRISIS_UPDATE', { id, status }),
    edit: (id, item) => command('CRISIS_UPDATE', { id, item }),
    project: id => command('CRISIS_PROJECT', { id }),
    remove: id => command('CRISIS_REMOVE', { id }),
    restore: (event, receipts) => command('CRISIS_RESTORE', { event, receipts }),
    clock: change => command('CRISIS_CLOCK', change),
    settings: change => command('CRISIS_SETTINGS', change),
    async ack(ids) {
      if (!room || room.role !== 'delegate' || !room.country || !ids.length) return;
      const fresh = ids.filter(id => !state.received.includes(id));
      if (!fresh.length) return;
      state = { ...state, received: [...state.received, ...fresh] };
      publish();
      try {
        await command('CRISIS_ACK', { ids: fresh });
      } catch {
        state = { ...state, received: state.received.filter(id => !fresh.includes(id)) };
        publish();
      }
    },
    reply: (id, text) => command('CRISIS_REPLY', { id, text }),

    // Brings the events this browser kept without a live room into the room, once.
    async importLocal() {
      const events = pendingLocal();
      if (!events.length) return { added: 0 };
      const result = await command('CRISIS_IMPORT', { events });
      publish();
      return result;
    },
    // Events from an exported file: into the room, or into this browser's crisis.
    importLocalEvents: events => command('CRISIS_IMPORT', { events }),
    mergeLocalEvents(events) {
      const here = new Set(state.events.map(event => event.id));
      const added = events.filter(event => !here.has(event.id));
      commitLocal({ events: [...state.events, ...added].sort((a, b) => (b.issuedAt ?? 0) - (a.issuedAt ?? 0)).slice(0, LIMITS.events) });
    },
    // Forgets them instead.
    discardLocal() {
      const here = new Set(state.events.map(event => event.id));
      write(KEYS.events, localState().events.filter(event => here.has(event.id)));
      publish();
    },

    // An image shrunk in the browser and stored with the committee. Returns its id.
    async uploadImage(file) {
      if (!room?.service?.luaxSession || !LUAX_API_URL) throw refused('imageNeedsRoom');
      const blob = await shrink(file);
      if (blob.size > LIMITS.imageBytes) throw refused('imageTooBig');
      const cid = room.service.roomId.toLowerCase();
      let response;
      try {
        response = await fetch(`${LUAX_API_URL}/api/comites/${encodeURIComponent(cid)}/crisis/imagenes`, {
          method: 'POST', credentials: 'omit', cache: 'no-store',
          headers: { Authorization: 'Bearer ' + room.service.luaxSession.token, 'Content-Type': blob.type || 'application/octet-stream' },
          body: blob
        });
      } catch {
        throw refused('imageOffline');
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) throw failure(mensajeErrorServidor({ status: response.status, message: data?.error }, i18n.t));
      return data.id;
    },
    // A URL the page can show: OpenMUN's own pictures directly, uploaded ones read with the session.
    async imageUrl(image) {
      if (!image) return null;
      if (isPresetImage(image)) return `/crisis/${image.slice(7)}.svg`;
      if (imageUrls.has(image)) return imageUrls.get(image);
      if (!room?.service?.luaxSession || !LUAX_API_URL) return null;
      const pending = fetch(`${LUAX_API_URL}/api/crisis/imagenes/${encodeURIComponent(image)}`, {
        credentials: 'omit', headers: { Authorization: 'Bearer ' + room.service.luaxSession.token }
      }).then(response => response.ok ? response.blob() : null).then(blob => blob ? URL.createObjectURL(blob) : null).catch(() => null);
      imageUrls.set(image, pending);
      const url = await pending;
      if (!url) imageUrls.delete(image);
      return url;
    }
  };

  if (typeof window !== 'undefined') {
    const reload = () => store.reloadLocal();
    window.addEventListener('openmun_session_imported', reload);
    window.addEventListener('storage', event => { if (Object.values(KEYS).includes(event.key)) reload(); });
    window.addEventListener('openmun_crisis_update', event => { if (event.detail?.sourceId !== 'crisisStore') reload(); });
    scheduleLocal();
  }
  return store;
}

// Shrinks a photo to at most 1600 px wide as JPEG, so it travels and stores small.
async function shrink(file) {
  if (!file || !file.type?.startsWith('image/')) throw refused('imageType');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / bitmap.width, 1200 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    for (const quality of [0.85, 0.72, 0.6]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= LIMITS.imageBytes) return blob;
    }
  } catch {
    // Not decodable here: the original goes, the server checks it.
  }
  return file;
}

export const crisisStore = createCrisisStore();
export default crisisStore;
