// One load worker: signs in, connects and drives a slice of the simulated conference, records
// everything its people receive, and checks it against what each person should receive. Every
// person rebuilds each committee's debate state from the server's pushes alone; at the end it must
// hold every vote and request, at the exact revision the server reached, with no gap. A person
// receives nothing of another conference or of a committee outside their scope (checks.js).
const { parentPort, workerData } = require('node:worker_threads');
const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const { io } = require('socket.io-client');
const { applyOps } = require('../../src/shared/debate.mjs');
const { foreignEvents } = require('./checks');

const { base, users: people, config } = workerData;
const latencies = {};
const failures = [];
let stopping = false;

const record = (name, ms) => (latencies[name] ||= []).push(Math.round(ms * 10) / 10);
const fail = message => { if (failures.length < 200) failures.push(message); };
const hash = text => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

async function pool(items, limit, run) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await run(items[next++]);
  }));
}

// Chairs, staff, the conference-wide people and every eighth delegate rebuild the full state;
// the rest only follow the revisions (no gap, last one reached), which keeps the clients, who
// share the machine with the server, light.
const watchers = new Set(['org', 'global']);
// Conference-wide people see every committee of their own conference; everyone else, their committee.
const users = people.map(person => {
  const conference = config.conferences[person.conference];
  const scope = watchers.has(person.kind) ? conference.committees : [person.committee];
  return {
    ...person, token: null, socket: null, rebuild: person.kind !== 'delegate' || person.index % 8 === 0, scope,
    own: { conferenceId: person.conference, committeeIds: new Set(scope) }, noticeTexts: conference.notices,
    firstCommittee: conference.firstCommittee,
    notes: new Map(), notices: [], states: new Map(), presence: new Map(), approvals: [], voteSentAt: 0, voteSeen: false
  };
});
// How late this client thread runs its callbacks: client time included in every latency.
const lag = monitorEventLoopDelay({ resolution: 10 });
lag.enable();
const scopes = user => user.scope;
// A push of another conference, or of a committee outside the person's scope, is a leak.
const leaked = (user, event, data) => {
  if (!foreignEvents([{ event, data }], user.own).length) return false;
  fail(`${user.label} received ${event} ${data?.type ?? ''} of another conference or committee: ${JSON.stringify(data).slice(0, 160)}`);
  return true;
};

async function rpc(user, action, payload) {
  if (!user.socket) return { ok: false, status: 'offline' };
  const start = performance.now();
  let result;
  try {
    result = await user.socket.timeout(60_000).emitWithAck('rpc', { action, payload });
  } catch (error) {
    result = { ok: false, status: 'timeout', error: error.message };
  }
  record(action === 'committee.command' ? 'command:' + payload.type : action, performance.now() - start);
  if (!result?.ok) fail(`${user.label} ${action}${payload?.type ? ' ' + payload.type : ''}: ${result?.status} ${result?.error}`);
  return result;
}

function counter(map, key) {
  let entry = map.get(key);
  if (!entry) map.set(key, entry = { pending: 0, approved: 0 });
  return entry;
}

function listen(user) {
  const socket = user.socket;
  const receive = message => {
    const cid = message.comiteId;
    if (leaked(user, 'luax-message', message)) return;
    if (message.type === 'PEERS_CHANGED') {
      const peers = user.presence.get(cid);
      for (const peer of message.payload.joined) peers?.add(peer.peerId);
      for (const peerId of message.payload.left) peers?.delete(peerId);
    }
    else if (message.type === 'NOTE_RECEIVED') {
      const note = message.payload;
      const entry = counter(user.notes, cid);
      if (note.status === 'pending') entry.pending++;
      else if (note.status === 'approved') entry.approved++;
      const own = user.kind === 'delegate' && note.from === user.country;
      const allowed = own || user.kind === 'staff' || user.kind === 'global' ||
        (user.kind === 'chair' && note.status === 'approved' && note.to === 'CHAIR');
      if (!allowed) fail(`${user.label} must not receive note ${note.id} (${note.status} from ${note.from})`);
      if (user.kind === 'staff' && note.status === 'pending' && hash(note.id) % config.staff === user.index) {
        user.approvals.push(rpc(user, 'committee.command', { comiteId: cid, type: 'REVIEW_NOTE',
          payload: { mensajeId: note.serverId, status: 'approved' } }));
      }
    }
  };
  socket.on('luax-message', message => {
    if (message.type !== 'BATCH') return receive(message);
    for (const item of message.payload) receive({ comiteId: message.comiteId, ...item });
  });
  socket.on('luax-state', data => {
    const cid = data.comiteId;
    if (leaked(user, 'luax-state', data)) return;
    const copy = user.states.get(cid);
    if (!copy) return fail(`${user.label} received state for ${cid} before entering it`);
    // Pushes that overtake the join reply wait for it.
    if (!copy.state) return copy.early.push(data);
    applyPush(user, copy, data);
    // Delivery time of chair actions, sampled so the clients' own work stays small.
    if (user.kind !== 'delegate' || user.index % 8 === 0) {
      for (const id of data.ids || []) {
        if (id.startsWith('load-')) record('delivery:state', Date.now() - Number(id.split('-')[1]));
      }
    }
  });
  socket.on('luax-command', () => fail(`${user.label} received a forwarded command: the server applies them now`));
  socket.on('conf-event', event => {
    if (leaked(user, 'conf-event', event)) return;
    if (event.type === 'notice.created') user.notices.push(event.data.mensaje);
  });
  socket.on('disconnect', reason => { if (!stopping) fail(`${user.label} disconnected: ${reason}`); });
}

// Merge one push into a person's copy of a committee's state, in revision order.
function applyPush(user, copy, data) {
  if (data.revision <= copy.revision) return;
  if (data.state) copy.state = data.state;
  else if (data.from > copy.revision + 1) {
    copy.disorder++;
    return;
  } else {
    for (const [revision, ops] of data.steps) {
      if (revision <= copy.revision) continue;
      if (user.rebuild) copy.state = applyOps(copy.state, ops);
      if (user.voteSentAt && !user.voteSeen && ops.some(op => carriesVote(op, user.country))) {
        user.voteSeen = true;
        record('delivery:vote', Date.now() - user.voteSentAt);
      }
    }
  }
  copy.revision = data.revision;
}

// Whether one operation sets this delegation's vote.
function carriesVote([path, value], country) {
  if (path[0] !== 'votacionSesion') return false;
  if (path.length === 1) return Boolean(value?.votos?.[country]);
  if (path[1] !== 'votos') return false;
  return path.length === 2 ? Boolean(value?.[country]) : path[2] === country && value !== undefined;
}

function enter(user, cid, result) {
  const copy = user.states.get(cid);
  copy.state = result.sessionState;
  copy.revision = copy.joined = result.revision;
  for (const data of copy.early.splice(0)) applyPush(user, copy, data);
}

function expectedNotices(user) {
  const texts = [user.noticeTexts.global];
  if (user.kind === 'org' || user.kind === 'chair') texts.push(user.noticeTexts.chairs);
  if (user.kind === 'org' || user.kind === 'global' || (user.kind === 'staff' && user.committee === user.firstCommittee)) {
    texts.push(user.noticeTexts.staff);
  }
  return texts.sort();
}

// What each person must have received once the activity settles; [] means complete.
function gaps(user) {
  const missing = [];
  const notices = [...user.notices].sort();
  if (JSON.stringify(notices) !== JSON.stringify(expectedNotices(user))) missing.push(`notices ${JSON.stringify(notices)}`);
  for (const cid of scopes(user)) {
    const notes = user.notes.get(cid) ?? { pending: 0, approved: 0 };
    const wantNotes = user.kind === 'delegate' ? [1, 1] : ['staff', 'global'].includes(user.kind) ? [config.delegates, config.delegates]
      : user.kind === 'chair' ? [0, config.delegates] : [0, 0];
    if (notes.pending !== wantNotes[0] || notes.approved !== wantNotes[1]) {
      missing.push(`${cid} notes pending ${notes.pending}/${wantNotes[0]} approved ${notes.approved}/${wantNotes[1]}`);
    }
    // Every vote, request and chair action is one revision; the copy must reach the last one.
    const copy = user.states.get(cid);
    const wantRevision = (copy?.joined ?? 0) + config.delegates + config.speakers + config.chairs * config.patches;
    if (!copy?.state || copy.revision !== wantRevision || copy.disorder) {
      missing.push(`${cid} revision ${copy?.revision}/${wantRevision} disorder ${copy?.disorder}`);
    } else if (user.kind === 'delegate' && !user.voteSeen) {
      missing.push(`${cid} own vote never pushed`);
    } else if (user.rebuild) {
      const votes = Object.keys(copy.state.votacionSesion?.votos ?? {}).length;
      const requests = copy.state.speakingRequests?.length ?? 0;
      if (votes !== config.delegates) missing.push(`${cid} votes ${votes}/${config.delegates}`);
      if (requests !== config.speakers) missing.push(`${cid} requests to speak ${requests}/${config.speakers}`);
      if (!copy.state.relojGSLState) missing.push(`${cid} chair actions missing`);
    }
    const presence = user.presence.get(cid)?.size ?? 0;
    if (presence !== config.roomSize) missing.push(`${cid} presence ${presence}/${config.roomSize}`);
  }
  return missing;
}

// People whose sign-in or connection failed are already reported; the rest keep going.
const by = kind => users.filter(user => user.kind === kind && user.socket?.connected);

// Every chair of every committee sends debate actions at the same time. Each one changes the
// state (its own value), so each is one revision; its id carries the time it was sent.
async function sendActions(from, count) {
  await Promise.all(by('chair').map(async chair => {
    for (let seq = from; seq < from + count; seq++) {
      await rpc(chair, 'committee.command', { comiteId: chair.committee, type: 'SESSION_ACTION', payload: {
        action: 'actualizarRelojGSL', id: `load-${Date.now()}-${chair.index}-${seq}`,
        payload: { segundosRestantes: chair.index * 1000 + seq, tiempoInicial: 60, corriendo: true } } });
      await new Promise(resolve => setTimeout(resolve, config.patchInterval));
    }
  }));
}

const phases = {
  async login() {
    await pool(users, config.loginConcurrency, async user => {
      const start = performance.now();
      try {
        const response = await fetch(base + '/api/acceso', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codigo: user.code }) });
        const data = await response.json();
        if (response.status !== 200) return fail(`${user.label} login ${response.status} ${data?.error}`);
        if (data.role !== user.role || data.committeeId !== user.committee || data.country !== user.country) {
          fail(`${user.label} login returned the wrong identity`);
        }
        user.token = data.token;
      } catch (error) {
        fail(`${user.label} login ${error.message}`);
      } finally {
        record('login', performance.now() - start);
      }
    });
  },
  async connect() {
    await pool(users.filter(user => user.token), config.connectConcurrency, async user => {
      const start = performance.now();
      user.socket = io(base, { transports: ['websocket'], auth: { token: user.token }, forceNew: true, reconnection: false, timeout: 60_000 });
      listen(user);
      await new Promise(resolve => {
        user.socket.once('connect', resolve);
        user.socket.once('connect_error', error => { fail(`${user.label} connect ${error.message}`); resolve(); });
      });
      record('connect', performance.now() - start);
    });
  },
  async join() {
    await pool(users.filter(user => user.socket?.connected && !watchers.has(user.kind)), config.joinConcurrency, async user => {
      // Peers announced between the server's reply and this continuation arrive first: keep them.
      const presence = new Set();
      user.presence.set(user.committee, presence);
      user.states.set(user.committee, { state: null, revision: 0, joined: 0, disorder: 0, early: [] });
      const result = await rpc(user, 'committee.join', { comiteId: user.committee });
      if (!result.ok) return;
      enter(user, user.committee, result.data);
      for (const peer of result.data.connectedPeers) presence.add(peer.peerId);
      if (user.kind === 'delegate' && result.data.country !== user.country) fail(`${user.label} joined as ${result.data.country}`);
      if (user.kind === 'delegate' && 'notes' in result.data.sessionState) fail(`${user.label} received private state`);
    });
  },
  async watch() {
    await pool(users.filter(user => user.socket?.connected && watchers.has(user.kind)), config.joinConcurrency, async user => {
      for (const cid of scopes(user)) {
        const presence = new Set();
        user.presence.set(cid, presence);
        user.states.set(cid, { state: null, revision: 0, joined: 0, disorder: 0, early: [] });
        const result = await rpc(user, 'committee.join', { comiteId: cid });
        if (!result.ok) continue;
        enter(user, cid, result.data);
        for (const peer of result.data.connectedPeers) presence.add(peer.peerId);
      }
    });
  },
  async state() {
    await sendActions(0, config.patchesBefore);
  },
  async activity() {
    // Each person acts at a random moment of the activity window (all at once when it is 0).
    const later = run => new Promise(resolve => setTimeout(resolve, Math.random() * config.activityWindow)).then(run);
    const work = [sendActions(config.patchesBefore, config.patches - config.patchesBefore)];
    for (const user of by('delegate')) {
      work.push(later(() => {
        user.voteSentAt = Date.now();
        return rpc(user, 'committee.command', { comiteId: user.committee, type: 'CAST_VOTE', payload: { vote: 'favor' } });
      }));
      work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'SEND_NOTE',
        payload: { id: user.code + '-note', to: 'CHAIR', text: 'Point of order from ' + user.country } })));
      if (user.index % 10 === 0) work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL' } })));
      if (user.index % 10 === 5) work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'REQUEST_FULL_SYNC', payload: {} })));
    }
    for (const user of by('staff')) work.push(later(() => rpc(user, 'notices.list', {})), later(() => rpc(user, 'checklist.list', {})));
    for (const user of by('chair')) work.push(later(() => rpc(user, 'committee.get', { comiteId: user.committee })));
    for (const user of by('global')) {
      work.push(later(() => rpc(user, 'checklist.create', { titulo: 'Check room ' + user.index, comite_id: user.scope[user.index % user.scope.length] })));
      work.push(later(() => rpc(user, 'checklist.list', {})), later(() => rpc(user, 'notices.list', {})));
    }
    for (const user of by('org')) {
      if (user.index === 0) {
        work.push(later(() => rpc(user, 'notices.create', { comite_id: 'GLOBAL', mensaje: user.noticeTexts.global })));
        work.push(later(() => rpc(user, 'notices.create', { comite_id: 'CHAIRS_ALL', mensaje: user.noticeTexts.chairs })));
        work.push(later(() => rpc(user, 'notices.create', { comite_id: 'STAFF_COMITE_' + user.firstCommittee.toUpperCase(), mensaje: user.noticeTexts.staff })));
      } else if (user.index < 3) work.push(later(() => rpc(user, 'profiles.list', {})));
      else work.push(later(() => rpc(user, 'conference.summary', {})));
    }
    await Promise.all(work);
  },
  async settle() {
    const deadline = Date.now() + config.settleTimeout;
    while (Date.now() < deadline) {
      await Promise.all(users.flatMap(user => user.approvals));
      if (users.every(user => !gaps(user).length)) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    for (const user of users) {
      const missing = gaps(user);
      if (missing.length) fail(`${user.label}: ${missing.slice(0, 3).join('; ')}`);
    }
  },
  async stop() {
    stopping = true;
    for (const user of users) user.socket?.disconnect();
  }
};

parentPort.on('message', async name => {
  const start = performance.now();
  try {
    await phases[name]();
  } catch (error) {
    fail(`${name} crashed: ${error.stack}`);
  }
  parentPort.postMessage({ name, ms: Math.round(performance.now() - start), failures: failures.splice(0),
    lagP99: lag.percentile(99) / 1e6,
    latencies: Object.fromEntries(Object.entries(latencies).map(([key, values]) => [key, values.splice(0)])) });
  lag.reset();
});
