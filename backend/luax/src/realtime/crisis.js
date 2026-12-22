// The crisis room of each committee, held by the server: events (what happened), prepared events
// (drafts and events scheduled for a simulated time), the simulated clock, what the projection screen
// shows and which delegations received each event. The Mesa, the Secretariat, the Backroom and the
// organization run it; delegations read what reaches them and reply.
//
// Who sees what:
//   managers (org, chair, secretariat, backroom): everything, replies and receipts included.
//   a delegation: events for the whole room and the ones that name it, its own replies.
//   everyone else in the room (staff, a delegate with no delegation yet): events for the whole room.
// Pushes follow the same rule: each change goes as a small patch ('CRISIS') to the rooms allowed to
// see it. The room sees a change at once and the sender is answered once the state is stored (table
// comites_crisis), as in the debate (live.js): a write that fails is answered with a 503 and retried
// until it is stored.
const { randomUUID } = require('node:crypto');
const { httpError } = require('../services/auth');
const { createDebateQueue } = require('../services/debateQueue');
const { rooms } = require('./rooms');
const {
  SEVERITIES, TOPICS, SCOPES, SPEEDS, STATUSES, LIMITS, DEFAULT_CHANNEL, DEFAULT_CLOCK, LEGACY_CATEGORIES,
  clockMinutes, msUntil, reaches, involves, isPresetImage
} = require('../shared/crisis.mjs');

const MANAGERS = ['org', 'chair', 'secretariat', 'backroom'];
const isManager = role => MANAGERS.includes(role);
const idPattern = /^[A-Za-z0-9_.:-]{1,64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const maxMinutes = LIMITS.days * 24 * 60;
// Receipts change with every delegation that opens an event; they are stored a moment later, together.
const receiptDelay = 2000;
// How long a removed event or prepared event keeps its image, so «Deshacer» can bring it back.
const undoWindow = 2 * 60 * 1000;
const norm = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : '';
const control = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function words(value, max, label, { required = false } = {}) {
  if (value == null || value === '') {
    if (required) throw httpError(400, `Escribe ${label}.`);
    return '';
  }
  if (typeof value !== 'string') throw httpError(400, `${label[0].toUpperCase() + label.slice(1)} no es válido.`);
  const clean = value.replace(control, '').trim();
  if (required && !clean) throw httpError(400, `Escribe ${label}.`);
  if (clean.length > max) throw httpError(400, `${label[0].toUpperCase() + label.slice(1)} admite como máximo ${max} caracteres.`);
  return clean;
}

// Only real numbers (or numeric text): an object's valueOf is never called.
const numeric = value => typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
const minutesOf = (value, label) => {
  const number = numeric(value);
  if (!Number.isFinite(number) || number < 0 || number > maxMinutes) throw httpError(400, `${label} no es válida.`);
  return Math.floor(number);
};

// A stored state, whatever an older version left in it, as this version uses it.
function stored(value) {
  const state = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const clock = state.clock && typeof state.clock === 'object' ? state.clock : {};
  return {
    clock: {
      base: Number.isFinite(clock.base) ? clock.base : DEFAULT_CLOCK.base,
      since: Number.isFinite(clock.since) ? clock.since : null,
      speed: SPEEDS.includes(clock.speed) ? clock.speed : DEFAULT_CLOCK.speed
    },
    events: Array.isArray(state.events) ? state.events.filter(item => item && typeof item.id === 'string') : [],
    prepared: Array.isArray(state.prepared) ? state.prepared.filter(item => item && typeof item.id === 'string') : [],
    onAir: typeof state.onAir === 'string' ? state.onAir : null,
    channel: typeof state.channel === 'string' && state.channel ? state.channel : DEFAULT_CHANNEL,
    receipts: state.receipts && typeof state.receipts === 'object' && !Array.isArray(state.receipts) ? state.receipts : {}
  };
}

const replyView = row => ({ id: String(row.id), eventId: row.suceso_id, country: row.pais, text: row.texto,
  at: new Date(row.creado_en).getTime() });

function createCrisis({ io, db, live }) {
  const send = (target, cid, payload) => target.emit('luax-message', { comiteId: cid, type: 'CRISIS', payload });
  const managerRooms = cid => MANAGERS.map(role => rooms.liveRole(cid, role));

  // The committee's delegation with this name (any case), as the committee lists it.
  function delegation(entry, name) {
    const wanted = norm(name);
    const list = Array.isArray(entry.state.paises) ? entry.state.paises : [];
    return list.find(pais => norm(pais?.nombre) === wanted && typeof pais.nombre === 'string')?.nombre ?? null;
  }

  async function load(entry) {
    if (entry.crisis) return entry.crisis;
    entry.crisisLoading ??= (async () => {
      const [row, replies] = await Promise.all([
        db.query('SELECT estado FROM comites_crisis WHERE comite_id=$1', [entry.id]),
        db.query(`SELECT id,suceso_id,pais,texto,creado_en FROM crisis_respuestas WHERE comite_id=$1
          AND (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' > statement_timestamp() AT TIME ZONE 'UTC'
          ORDER BY id`, [entry.id])
      ]);
      entry.crisis = { ...stored(row.rows[0]?.estado), replies: replies.rows.map(replyView) };
      schedule(entry);
      return entry.crisis;
    })().finally(() => { entry.crisisLoading = null; });
    return entry.crisisLoading;
  }

  // Writes the whole crisis state as it is at that moment, one write at a time per committee. The
  // conference counts as changed (it expires a year after its last change). A committee deleted
  // meanwhile has nothing left to store.
  const writes = createDebateQueue(async (cid, entry) => {
    if (live.peek(cid) !== entry) return;
    const { replies, ...state } = entry.crisis;
    await db.query(`WITH saved AS (
        INSERT INTO comites_crisis(comite_id,estado) VALUES($1,$2::jsonb)
        ON CONFLICT (comite_id) DO UPDATE SET estado=EXCLUDED.estado, actualizado_en=now()
        RETURNING comite_id)
      UPDATE conferencias SET ultimo_cambio=now() WHERE id=$3 AND EXISTS (SELECT 1 FROM saved)`,
    [cid, JSON.stringify(state), entry.conferenceId]);
  }, receiptDelay, undefined, {
    permanent: error => error.code === '23503',
    onRetry: (cid, error, failures) => console.error('Crisis state of committee ' + cid + ' not stored (attempt ' + failures +
      '), retrying:', error.code || error.name)
  });
  live.attach(writes);

  // Stored with the next write, at most receiptDelay later.
  function saveLater(entry) {
    writes.enqueue(entry.id, entry).catch(error => {
      console.error('Crisis state of committee ' + entry.id + ' was not stored:', error.cause?.code || error.code || error.name);
    });
  }

  // Stored now. Push the change to the room before waiting for this: when the write fails, the
  // sender is told and the room already shows what the server holds and keeps trying to store.
  async function save(entry) {
    saveLater(entry);
    try {
      await writes.settle(entry.id);
    } catch {
      throw httpError(503, 'No se pudo guardar este cambio de la crisis. La sala ya lo muestra: compruébalo antes de repetirlo.');
    }
  }

  // How many delegations an event reaches: the whole committee or the ones it names.
  function recipients(entry, event) {
    if (event.scope === 'implicadas') return event.countries.length;
    return Array.isArray(entry.state.paises) ? entry.state.paises.length : 0;
  }

  function receiptCounts(entry, events = entry.crisis.events) {
    return Object.fromEntries(events.map(event => [event.id,
      { received: (entry.crisis.receipts[event.id] || []).length, of: recipients(entry, event) }]));
  }

  // What one member may see.
  function view(entry, role, country) {
    const crisis = entry.crisis;
    const base = { clock: crisis.clock, channel: crisis.channel, at: Date.now() };
    if (isManager(role)) {
      return { ...base, manager: true, events: crisis.events, prepared: crisis.prepared, onAir: crisis.onAir,
        receipts: receiptCounts(entry), replies: crisis.replies };
    }
    const own = role === 'delegate' ? country : null;
    const events = crisis.events.filter(event => event.scope === 'sala' || (own && reaches(event, own)));
    const onAir = events.some(event => event.id === crisis.onAir && event.scope === 'sala') ? crisis.onAir : null;
    return { ...base, manager: false, events, onAir,
      replies: own ? crisis.replies.filter(reply => norm(reply.country) === norm(own)) : [],
      received: own ? events.filter(event => (crisis.receipts[event.id] || []).includes(norm(own))).map(event => event.id) : [] };
  }

  // Sends one change to everyone allowed to see it. change: { events: [changed events], removed: [ids],
  // onAir, clock, channel, prepared (managers), receipts (managers), replies }.
  function push(entry, change) {
    const cid = entry.id;
    const managers = managerRooms(cid);
    const full = { ...change, at: Date.now() };
    if (change.events) full.receipts = { ...receiptCounts(entry, change.events), ...change.receipts };
    send(io.to(managers), cid, full);
    const shared = {};
    for (const key of ['removed', 'clock', 'channel']) if (change[key] !== undefined) shared[key] = change[key];
    if (change.onAir !== undefined) {
      const event = entry.crisis.events.find(item => item.id === change.onAir);
      shared.onAir = event?.scope === 'sala' ? change.onAir : null;
    }
    const events = change.events || [];
    const open = events.filter(event => event.scope === 'sala');
    if (open.length) shared.events = open;
    if (Object.keys(shared).length) send(io.to(rooms.live(cid)).except(managers), cid, { ...shared, at: Date.now() });
    // Events for some delegations only reach their rooms.
    const byCountry = new Map();
    for (const event of events.filter(item => item.scope === 'implicadas')) {
      for (const name of event.countries) {
        const key = norm(name);
        if (!byCountry.has(key)) byCountry.set(key, []);
        byCountry.get(key).push(event);
      }
    }
    for (const [country, list] of byCountry) send(io.to(rooms.liveCountry(cid, country)).except(managers), cid, { events: list, at: Date.now() });
    for (const reply of change.replies || []) {
      send(io.to(rooms.liveCountry(cid, norm(reply.country))).except(managers), cid, { replies: [reply], at: Date.now() });
    }
  }

  // Images about to be used, or that «Deshacer» may bring back: kept for undoWindow although no event
  // shows them (see imagesInUse).
  function keepImage(entry, image) {
    const now = Date.now();
    const kept = [...entry.crisisImages ?? []].filter(([, until]) => until > now);
    entry.crisisImages = new Map(kept).set(image, now + undoWindow);
  }

  async function imageExists(entry, image) {
    if (image == null || image === '') return null;
    if (isPresetImage(image)) return image;
    if (typeof image !== 'string' || !uuidPattern.test(image)) throw httpError(400, 'Imagen inválida.');
    // Marks the crisis as in use before looking, so the cleanup of unused images does not remove this
    // one between the check and the moment the event is stored (db/cleanup.js).
    keepImage(entry, image);
    await db.query(`INSERT INTO comites_crisis(comite_id,estado) VALUES($1,'{}'::jsonb)
      ON CONFLICT (comite_id) DO UPDATE SET actualizado_en=now()`, [entry.id]);
    const found = await db.query('SELECT 1 FROM crisis_imagenes WHERE id=$1 AND comite_id=$2', [image, entry.id]);
    if (!found.rowCount) throw httpError(404, 'Esa imagen ya no está en el servidor. Vuelve a subirla.');
    return image;
  }

  // An event or prepared event as the Mesa wrote it, checked against the committee.
  async function item(entry, raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw httpError(400, 'Suceso inválido.');
    const title = words(raw.title, LIMITS.title, 'el titular', { required: true });
    if (!SEVERITIES.includes(raw.severity)) throw httpError(400, 'Elige la gravedad del suceso.');
    if (!TOPICS.includes(raw.topic)) throw httpError(400, 'Elige el tema del suceso.');
    const scope = SCOPES.includes(raw.scope) ? raw.scope : 'sala';
    const names = Array.isArray(raw.countries) ? raw.countries : [];
    if (names.length > LIMITS.countries) throw httpError(400, `Un suceso implica como máximo ${LIMITS.countries} delegaciones.`);
    const countries = [];
    for (const name of names) {
      const found = delegation(entry, name);
      if (!found) throw httpError(400, `${typeof name === 'string' ? name : 'Una delegación'} ya no está en la lista del comité.`);
      if (!countries.includes(found)) countries.push(found);
    }
    if (scope === 'implicadas' && !countries.length) {
      throw httpError(400, 'Marca al menos una delegación implicada o envía el suceso a toda la sala.');
    }
    return { title, severity: raw.severity, topic: raw.topic, source: words(raw.source, LIMITS.source, 'la fuente'),
      text: words(raw.text, LIMITS.text, 'el texto'), scope, countries, image: await imageExists(entry, raw.image) };
  }

  // Keeps the newest events that fit: resolved ones go first, then the oldest.
  function trim(crisis) {
    while (crisis.events.length > LIMITS.events) {
      let index = -1;
      for (let i = crisis.events.length - 1; i >= 0; i--) {
        if (crisis.events[i].status === 'resuelto' && crisis.events[i].id !== crisis.onAir) { index = i; break; }
      }
      if (index < 0) index = crisis.events.length - 1;
      const [gone] = crisis.events.splice(index, 1);
      delete crisis.receipts[gone.id];
      if (crisis.onAir === gone.id) crisis.onAir = null;
    }
  }

  // Images no event or prepared event uses any more are deleted.
  function forgetImages(entry, images) {
    const used = new Set([...entry.crisis.events, ...entry.crisis.prepared].map(item => item.image).filter(Boolean));
    const unused = [...new Set(images)].filter(image => image && !isPresetImage(image) && !used.has(image));
    if (!unused.length) return;
    db.query('DELETE FROM crisis_imagenes WHERE comite_id=$1 AND id = ANY($2::uuid[])', [entry.id, unused])
      .catch(error => console.error('Unused crisis images of committee ' + entry.id + ' not removed:', error.code || error.name));
  }

  // After the moment «Deshacer» is offered, an image nothing uses any more is deleted.
  function forgetLater(entry, image) {
    setTimeout(() => {
      if (live.peek(entry.id) === entry && entry.crisis) forgetImages(entry, [image]);
    }, undoWindow).unref?.();
  }

  // Issues an event now. Returns it. `at`: the simulated time it carries (a scheduled event keeps
  // the time it was planned for).
  function issue(entry, fields, { by, at, id = 'ev-' + randomUUID() }) {
    const crisis = entry.crisis;
    const event = { id, ...fields, at: Math.floor(at ?? clockMinutes(crisis.clock)), issuedAt: Date.now(), status: 'activo', by };
    crisis.events.unshift(event);
    crisis.receipts[event.id] = [];
    if (event.scope === 'sala') crisis.onAir = event.id;
    trim(crisis);
    return event;
  }

  // Scheduled events go out when the clock reaches their time, whoever is connected.
  function schedule(entry) {
    clearTimeout(entry.crisisTimer);
    entry.crisisTimer = null;
    const crisis = entry.crisis;
    if (!crisis) return;
    const due = crisis.prepared.filter(item => Number.isFinite(item.when)).sort((a, b) => a.when - b.when);
    if (!due.length) return;
    const wait = msUntil(crisis.clock, due[0].when);
    if (wait === Infinity) return;
    entry.crisisTimer = setTimeout(() => {
      entry.crisisTimer = null;
      if (live.peek(entry.id) !== entry || entry.crisis !== crisis) return;
      releaseDue(entry);
    }, Math.min(wait, 2 ** 31 - 1));
    entry.crisisTimer.unref?.();
  }

  function releaseDue(entry) {
    const crisis = entry.crisis;
    const now = clockMinutes(crisis.clock);
    const due = crisis.prepared.filter(item => Number.isFinite(item.when) && item.when <= now).sort((a, b) => a.when - b.when);
    if (due.length) {
      crisis.prepared = crisis.prepared.filter(item => !due.includes(item));
      const events = due.map(({ id: _id, when, createdAt: _c, ...fields }) => issue(entry, fields, { by: 'schedule', at: when }));
      push(entry, { events, prepared: crisis.prepared, onAir: crisis.onAir });
      save(entry).catch(() => {});
    }
    schedule(entry);
  }

  const findEvent = (crisis, id) => {
    const event = typeof id === 'string' && crisis.events.find(item => item.id === id);
    if (!event) throw httpError(404, 'Ese suceso ya no está en la crisis.');
    return event;
  };
  const findPrepared = (crisis, id) => {
    const found = typeof id === 'string' && crisis.prepared.find(item => item.id === id);
    if (!found) throw httpError(404, 'Ese suceso preparado ya no está. Puede que otra persona lo haya emitido o borrado.');
    return found;
  };

  const handlers = {
    CRISIS_STATE(entry, member, actor) {
      return view(entry, actor.role, member.country);
    },

    // Issue an event: written now, or a prepared one (preparedId), optionally edited first.
    async CRISIS_PUBLISH(entry, member, actor, payload) {
      const crisis = entry.crisis;
      let fields;
      let prepared = null;
      if (payload.preparedId !== undefined) {
        prepared = findPrepared(crisis, payload.preparedId);
        fields = payload.item ? await item(entry, payload.item) : await item(entry, prepared);
      } else fields = await item(entry, payload.item);
      // Validation awaited the database: the prepared event may have gone meanwhile.
      if (prepared && !crisis.prepared.includes(prepared)) findPrepared(crisis, '');
      if (prepared) crisis.prepared = crisis.prepared.filter(entryItem => entryItem !== prepared);
      const event = issue(entry, fields, { by: actor.role });
      schedule(entry);
      push(entry, { events: [event], onAir: crisis.onAir, ...(prepared && { prepared: crisis.prepared }) });
      await save(entry);
      if (prepared?.image && prepared.image !== event.image) forgetImages(entry, [prepared.image]);
      return { event };
    },

    // Save a draft or schedule an event (when: simulated minutes). id: the prepared event it replaces.
    async CRISIS_PREPARE(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const fields = await item(entry, payload.item);
      const when = payload.when == null ? null : minutesOf(payload.when, 'La hora programada');
      let previous = null;
      if (payload.id !== undefined) previous = findPrepared(crisis, payload.id);
      else if (crisis.prepared.length >= LIMITS.prepared) {
        throw httpError(409, `La crisis ya tiene ${LIMITS.prepared} sucesos preparados. Emite o borra alguno antes de preparar otro.`);
      }
      const id = previous?.id ?? (typeof payload.newId === 'string' && idPattern.test(payload.newId)
        && !crisis.prepared.some(other => other.id === payload.newId) ? payload.newId : 'pr-' + randomUUID());
      const prepared = { id, ...fields, when, createdAt: previous?.createdAt ?? Date.now() };
      crisis.prepared = previous ? crisis.prepared.map(other => other === previous ? prepared : other) : [...crisis.prepared, prepared];
      push(entry, { prepared: crisis.prepared });
      // A time already reached goes out at once.
      schedule(entry);
      if (when !== null && when <= clockMinutes(crisis.clock)) releaseDue(entry);
      await save(entry);
      if (previous?.image && previous.image !== prepared.image) forgetImages(entry, [previous.image]);
      return { prepared };
    },

    async CRISIS_DISCARD(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const prepared = findPrepared(crisis, payload.id);
      crisis.prepared = crisis.prepared.filter(other => other !== prepared);
      if (prepared.image) keepImage(entry, prepared.image);
      schedule(entry);
      push(entry, { prepared: crisis.prepared });
      await save(entry);
      // Its image stays a moment: «Deshacer» brings the prepared event back with it.
      if (prepared.image) forgetLater(entry, prepared.image);
      return { prepared };
    },

    // Mark resolved or active again, or correct an issued event's text.
    async CRISIS_UPDATE(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const event = findEvent(crisis, payload.id);
      const next = { ...event };
      if (payload.status !== undefined) {
        if (!STATUSES.includes(payload.status)) throw httpError(400, 'Estado inválido.');
        next.status = payload.status;
      }
      if (payload.item !== undefined) {
        const fields = await item(entry, payload.item);
        // Who receives an event does not change once it went out: a correction keeps its scope.
        Object.assign(next, { ...fields, scope: event.scope, countries: event.scope === 'implicadas' ? event.countries : fields.countries });
      }
      if (!crisis.events.includes(event)) findEvent(crisis, '');
      crisis.events = crisis.events.map(other => other === event ? next : other);
      push(entry, { events: [next] });
      await save(entry);
      if (event.image && event.image !== next.image) forgetImages(entry, [event.image]);
      return { event: next };
    },

    // What the projection screen and the room banner show: an event for the whole room, or nothing.
    async CRISIS_PROJECT(entry, member, actor, payload) {
      const crisis = entry.crisis;
      if (payload.id === null) crisis.onAir = null;
      else {
        const event = findEvent(crisis, payload.id);
        if (event.scope !== 'sala') throw httpError(409, 'Un suceso solo para algunas delegaciones no se proyecta en la sala.');
        crisis.onAir = event.id;
      }
      push(entry, { onAir: crisis.onAir });
      await save(entry);
      return { onAir: crisis.onAir };
    },

    async CRISIS_REMOVE(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const event = findEvent(crisis, payload.id);
      crisis.events = crisis.events.filter(other => other !== event);
      const receipts = crisis.receipts[event.id] || [];
      delete crisis.receipts[event.id];
      if (crisis.onAir === event.id) crisis.onAir = null;
      if (event.image) keepImage(entry, event.image);
      push(entry, { removed: [event.id], onAir: crisis.onAir });
      await save(entry);
      if (event.image) forgetLater(entry, event.image);
      return { event, receipts };
    },

    // Undo of a removal: the same event (id, time, status) comes back.
    async CRISIS_RESTORE(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const raw = payload.event;
      if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !idPattern.test(raw.id)) throw httpError(400, 'Suceso inválido.');
      if (crisis.events.some(other => other.id === raw.id)) return { event: crisis.events.find(other => other.id === raw.id) };
      const fields = await item(entry, raw);
      const event = { id: raw.id, ...fields, at: minutesOf(raw.at, 'La hora del suceso'),
        issuedAt: Number.isFinite(raw.issuedAt) ? raw.issuedAt : Date.now(),
        status: STATUSES.includes(raw.status) ? raw.status : 'activo', by: MANAGERS.includes(raw.by) || raw.by === 'schedule' ? raw.by : actor.role };
      // Back in its place by issue time.
      const index = crisis.events.findIndex(other => (other.issuedAt ?? 0) < event.issuedAt);
      crisis.events.splice(index < 0 ? crisis.events.length : index, 0, event);
      crisis.receipts[event.id] = Array.isArray(payload.receipts)
        ? payload.receipts.filter(name => typeof name === 'string').map(norm).slice(0, 1000) : [];
      trim(crisis);
      push(entry, { events: [event] });
      await save(entry);
      return { event };
    },

    // set: simulated minutes; running: start or pause; speed; jump: minutes to move forward.
    async CRISIS_CLOCK(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const now = Date.now();
      let minutes = clockMinutes(crisis.clock, now);
      let running = Number.isFinite(crisis.clock.since);
      let speed = crisis.clock.speed;
      if (payload.set !== undefined) minutes = minutesOf(payload.set, 'La hora del reloj');
      if (payload.jump !== undefined) {
        const jump = numeric(payload.jump);
        if (!Number.isFinite(jump) || Math.abs(jump) > maxMinutes) throw httpError(400, 'El salto de tiempo no es válido.');
        minutes = Math.min(maxMinutes, Math.max(0, minutes + jump));
      }
      if (payload.speed !== undefined) {
        if (!SPEEDS.includes(payload.speed)) throw httpError(400, 'Velocidad del reloj inválida.');
        speed = payload.speed;
      }
      if (payload.running !== undefined) running = payload.running === true;
      crisis.clock = { base: minutes, since: running ? now : null, speed };
      push(entry, { clock: crisis.clock });
      releaseDue(entry);
      await save(entry);
      return { clock: crisis.clock };
    },

    async CRISIS_SETTINGS(entry, member, actor, payload) {
      const crisis = entry.crisis;
      crisis.channel = words(payload.channel, LIMITS.channel, 'el nombre del canal') || DEFAULT_CHANNEL;
      push(entry, { channel: crisis.channel });
      await save(entry);
      return { channel: crisis.channel };
    },

    // A delegation's screen showed these events. Stored with the next write.
    CRISIS_ACK(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const country = delegation(entry, member.country);
      if (!country) throw httpError(409, 'Tu delegación ya no está en la lista del comité.');
      const ids = Array.isArray(payload.ids) ? payload.ids.slice(0, LIMITS.events) : [];
      const key = norm(country);
      const changed = [];
      for (const id of ids) {
        const event = typeof id === 'string' && crisis.events.find(item => item.id === id);
        if (!event || !reaches(event, country)) continue;
        const list = crisis.receipts[id] ??= [];
        if (list.includes(key)) continue;
        list.push(key);
        changed.push(event);
      }
      if (changed.length) {
        saveLater(entry);
        send(io.to(managerRooms(entry.id)), entry.id, { receipts: receiptCounts(entry, changed), at: Date.now() });
      }
      return { received: changed.map(event => event.id) };
    },

    // A delegation answers an event that names it.
    async CRISIS_REPLY(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const country = delegation(entry, member.country);
      if (!country) throw httpError(409, 'Tu delegación ya no está en la lista del comité.');
      const event = findEvent(crisis, payload.id);
      if (!involves(event, country)) throw httpError(403, 'Solo las delegaciones implicadas responden a este suceso.');
      if (event.status === 'resuelto') throw httpError(409, 'Este suceso ya está resuelto.');
      const text = words(payload.text, LIMITS.reply, 'la respuesta', { required: true });
      const sent = crisis.replies.filter(reply => reply.eventId === event.id && norm(reply.country) === norm(country)).length;
      if (sent >= LIMITS.repliesPerEvent) throw httpError(409, `Tu delegación ya envió ${LIMITS.repliesPerEvent} respuestas a este suceso.`);
      const row = (await db.query(`INSERT INTO crisis_respuestas(comite_id,suceso_id,pais,texto) VALUES($1,$2,$3,$4)
        RETURNING id,suceso_id,pais,texto,creado_en`, [entry.id, event.id, country, text])).rows[0];
      const reply = replyView(row);
      crisis.replies.push(reply);
      push(entry, { replies: [reply] });
      return { reply };
    },

    // Events and the clock a browser kept before the crisis moved to the server (or an exported
    // file): added once, the ones already here by id are skipped.
    async CRISIS_IMPORT(entry, member, actor, payload) {
      const crisis = entry.crisis;
      const list = Array.isArray(payload.events) ? payload.events.slice(0, LIMITS.events) : [];
      const added = [];
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const legacy = LEGACY_CATEGORIES[raw.categoria] || LEGACY_CATEGORIES.CRITICA;
        const id = typeof raw.id === 'string' && idPattern.test(raw.id) ? raw.id : 'ev-' + randomUUID();
        if (crisis.events.some(other => other.id === id) || added.some(other => other.id === id)) continue;
        let fields;
        try {
          fields = await item(entry, {
            title: typeof raw.title === 'string' ? raw.title : typeof raw.titulo === 'string' ? raw.titulo.slice(0, LIMITS.title) : '',
            severity: SEVERITIES.includes(raw.severity) ? raw.severity : legacy.severity,
            topic: TOPICS.includes(raw.topic) ? raw.topic : legacy.topic,
            source: typeof (raw.source ?? raw.fuente) === 'string' ? (raw.source ?? raw.fuente).slice(0, LIMITS.source) : '',
            text: typeof (raw.text ?? raw.descripcion) === 'string' ? (raw.text ?? raw.descripcion).slice(0, LIMITS.text) : '',
            scope: 'sala',
            // Delegations no longer on the list are left out instead of refusing the whole import.
            countries: (Array.isArray(raw.countries ?? raw.paisesInvolucrados) ? (raw.countries ?? raw.paisesInvolucrados) : [])
              .filter(name => delegation(entry, name)).slice(0, LIMITS.countries)
          });
        } catch {
          continue;
        }
        const at = Number.isFinite(raw.at) ? raw.at : legacyMinutes(raw.horaSimulada);
        added.push({ id, ...fields, at: Math.min(maxMinutes, Math.max(0, Math.floor(at ?? clockMinutes(crisis.clock)))),
          issuedAt: Number.isFinite(raw.issuedAt) ? raw.issuedAt : Date.now() - added.length,
          status: raw.status === 'resuelto' || raw.estado === 'Resuelto' ? 'resuelto' : 'activo', by: actor.role, imported: true });
      }
      if (!added.length) return { added: 0 };
      crisis.events = [...crisis.events, ...added].sort((a, b) => (b.issuedAt ?? 0) - (a.issuedAt ?? 0));
      for (const event of added) crisis.receipts[event.id] = [];
      trim(crisis);
      push(entry, { events: added.filter(event => crisis.events.includes(event)) });
      await save(entry);
      return { added: added.length };
    }
  };

  return {
    MANAGERS,
    load,
    view,
    has: type => Object.hasOwn(handlers, type),
    async run(type, entry, member, actor, payload) {
      await load(entry);
      return handlers[type](entry, member, actor, payload);
    },
    // An image may be read by the managers and by whoever receives an event that shows it. A committee
    // nobody is in is read from the database instead of being loaded into memory.
    async canSeeImage(cid, actor, image) {
      if (isManager(actor.role)) return true;
      const entry = live.peek(cid);
      const events = entry ? (await load(entry)).events
        : stored((await db.query('SELECT estado FROM comites_crisis WHERE comite_id=$1', [cid])).rows[0]?.estado).events;
      return events.some(event => event.image === image &&
        (event.scope === 'sala' || (actor.role === 'delegate' && reaches(event, actor.country))));
    },
    // The images a committee held in memory uses or may bring back, stored or not yet; null when it
    // is not in memory.
    imagesInUse(cid) {
      const entry = live.peek(cid);
      if (!entry?.crisis) return null;
      const kept = [...entry.crisisImages ?? []].filter(([, until]) => until > Date.now()).map(([image]) => image);
      return [...entry.crisis.events, ...entry.crisis.prepared].map(item => item.image).filter(Boolean).concat(kept);
    },
    releaseDue
  };
}

// "Día 2 · 14:05 hrs" (the old browser format) as simulated minutes, or null.
function legacyMinutes(value) {
  const match = typeof value === 'string' && /(\d+)\D+(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  return (Number(match[1]) - 1) * 1440 + Number(match[2]) * 60 + Number(match[3]);
}

module.exports = { createCrisis, MANAGERS };
