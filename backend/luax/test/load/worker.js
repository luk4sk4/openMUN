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
// Soak (config.soakMinutes > 0): round 0 is the first activity window, then one round a minute.
// busy names the phase running; between phases a server restart may drop people, and the next
// churn brings them back with the session they had.
let round = 0;
let busy = null;
let reconnections = 0;
// Why people dropped between rounds ({ 'ping timeout': 3, ... }), sent with each phase's result.
let drops = {};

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

// Someone offline is already reported (disconnect or connect failure). Their actions return at
// once: on a disconnected socket each would wait out its 60 s timeout, and a chair's 20 actions
// would stall the whole run for 20 minutes.
async function rpc(user, action, payload) {
  if (!user.socket?.connected) return { ok: false, status: 'offline' };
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
  socket.on('disconnect', reason => {
    // A socket this worker closed or replaced ends quietly.
    if (stopping || socket !== user.socket) return;
    if (config.soakMinutes && !busy) {
      user.dropped = true;
      drops[reason] = (drops[reason] ?? 0) + 1;
      return;
    }
    fail(`${user.label} disconnected: ${reason}`);
    // In a soak, someone dropped in the middle of a round fails it and comes back next minute.
    if (config.soakMinutes) user.dropped = true;
  });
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
  copy.revision = copy.joined = copy.base = result.revision;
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

// Each round changes every delegation's vote, so every vote is a revision.
const voteOf = n => n % 2 ? 'contra' : 'favor';

// What each person must have received once a round settles; [] means complete. Notes and the own
// vote count per round; notices only come in round 0.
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
    const actions = round === 0 ? config.speakers + config.chairs * config.patches : config.chairs * config.roundPatches;
    const wantRevision = (copy?.base ?? 0) + config.delegates + actions;
    if (!copy?.state || copy.revision !== wantRevision || copy.disorder) {
      missing.push(`${cid} revision ${copy?.revision}/${wantRevision} disorder ${copy?.disorder}`);
    } else if (user.kind === 'delegate' && !user.voteSeen) {
      missing.push(`${cid} own vote never pushed`);
    } else if (user.rebuild) {
      const votes = Object.values(copy.state.votacionSesion?.votos ?? {});
      const requests = copy.state.speakingRequests?.length ?? 0;
      const cast = votes.filter(vote => vote === voteOf(round)).length;
      if (votes.length !== config.delegates || cast !== config.delegates) missing.push(`${cid} votes ${cast}/${config.delegates} ${voteOf(round)}`);
      // Only the Mesa and the organization (and the Secretaría, which this test does not simulate)
      // receive what delegations ask the Mesa.
      const wantRequests = ['chair', 'org'].includes(user.role) ? config.speakers : 0;
      if (requests !== wantRequests) missing.push(`${cid} requests to speak ${requests}/${wantRequests}`);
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

async function signIn(user) {
  const start = performance.now();
  user.token = null;
  try {
    const response = await fetch(base + '/api/acceso', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo: user.code }), signal: AbortSignal.timeout(30_000) });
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
}

async function open(user) {
  const start = performance.now();
  user.socket = io(base, { transports: ['websocket'], auth: { token: user.token }, forceNew: true, reconnection: false, timeout: 60_000 });
  listen(user);
  // A connection that closes before it enters ends with 'disconnect', not 'connect_error' (listen()
  // reports it); one that never answers is reported after 90 s. Either way the phase moves on.
  // Returns why the connection did not open, or null.
  const problem = await new Promise(resolve => {
    const timer = setTimeout(() => {
      fail(`${user.label} connect: no answer in 90 s (${user.socket.io.engine?.readyState ?? 'no transport'})`);
      resolve('no answer');
    }, 90_000);
    const done = why => { clearTimeout(timer); resolve(why); };
    user.socket.once('connect', () => done(null));
    user.socket.once('disconnect', reason => done(reason));
    user.socket.once('connect_error', error => { fail(`${user.label} connect ${error.message}`); done(error.message); });
  });
  record('connect', performance.now() - start);
  return problem;
}

// Enter one committee's live room with a fresh copy of its state and of who is present.
async function joinRoom(user, cid) {
  // Peers announced between the server's reply and this continuation arrive first: keep them.
  const presence = new Set();
  user.presence.set(cid, presence);
  user.states.set(cid, { state: null, revision: 0, joined: 0, base: 0, disorder: 0, early: [] });
  const result = await rpc(user, 'committee.join', { comiteId: cid });
  if (!result.ok) return null;
  enter(user, cid, result.data);
  for (const peer of result.data.connectedPeers) presence.add(peer.peerId);
  return result.data;
}

// Each person acts at a random moment of the activity window (all at once when it is 0).
const later = run => new Promise(resolve => setTimeout(resolve, Math.random() * config.activityWindow)).then(run);

// What everyone does in one activity window. Round 0 also requests the floor, creates tasks and
// sends the notices; later rounds change every vote, send new notes, re-sync and read again.
function act(work) {
  const first = round === 0;
  for (const user of by('delegate')) {
    work.push(later(() => {
      user.voteSentAt = Date.now();
      return rpc(user, 'committee.command', { comiteId: user.committee, type: 'CAST_VOTE', payload: { vote: voteOf(round) } });
    }));
    work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'SEND_NOTE',
      payload: { id: user.code + '-note' + (first ? '' : '-' + round), to: 'CHAIR', text: 'Point of order from ' + user.country } })));
    if (first && user.index % 10 === 0) work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL' } })));
    if (user.index % 10 === 5) work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'REQUEST_FULL_SYNC', payload: {} })));
  }
  for (const user of by('staff')) work.push(later(() => rpc(user, 'notices.list', {})), later(() => rpc(user, 'checklist.list', {})));
  for (const user of by('chair')) work.push(later(() => rpc(user, 'committee.get', { comiteId: user.committee })));
  for (const user of by('global')) {
    if (first) work.push(later(() => rpc(user, 'checklist.create', { titulo: 'Check room ' + user.index, comite_id: user.scope[user.index % user.scope.length] })));
    work.push(later(() => rpc(user, 'checklist.list', {})), later(() => rpc(user, 'notices.list', {})));
  }
  for (const user of by('org')) {
    if (first && user.index === 0) {
      work.push(later(() => rpc(user, 'notices.create', { comite_id: 'GLOBAL', mensaje: user.noticeTexts.global })));
      work.push(later(() => rpc(user, 'notices.create', { comite_id: 'CHAIRS_ALL', mensaje: user.noticeTexts.chairs })));
      work.push(later(() => rpc(user, 'notices.create', { comite_id: 'STAFF_COMITE_' + user.firstCommittee.toUpperCase(), mensaje: user.noticeTexts.staff })));
    } else if (user.index < 3) work.push(later(() => rpc(user, 'profiles.list', {})));
    else work.push(later(() => rpc(user, 'conference.summary', {})));
  }
  return Promise.all(work);
}

const phases = {
  async login() {
    await pool(users, config.loginConcurrency, signIn);
  },
  async connect() {
    await pool(users.filter(user => user.token), config.connectConcurrency, open);
  },
  async join() {
    await pool(users.filter(user => user.socket?.connected && !watchers.has(user.kind)), config.joinConcurrency, async user => {
      const data = await joinRoom(user, user.committee);
      if (user.kind === 'delegate' && data && data.country !== user.country) fail(`${user.label} joined as ${data.country}`);
      if (user.kind === 'delegate' && data && ['notes', 'speakingRequests', 'enmiendasPropuestas'].some(key => key in data.sessionState)) fail(`${user.label} received private state`);
    });
  },
  async watch() {
    await pool(users.filter(user => user.socket?.connected && watchers.has(user.kind)), config.joinConcurrency, async user => {
      for (const cid of scopes(user)) await joinRoom(user, cid);
    });
  },
  async state() {
    await sendActions(0, config.patchesBefore);
  },
  async activity() {
    await act([sendActions(config.patchesBefore, config.patches - config.patchesBefore)]);
  },
  // Soak, once a minute before the round: people a server restart dropped come back with the
  // session they had (it must still be valid, and no committee may have lost a revision), and a
  // tenth of this worker's people, a different tenth each minute, leave and sign in again.
  async churn() {
    const back = new Set(users.filter(user => user.dropped));
    const again = users.filter((user, i) => !user.dropped && user.socket?.connected && i % 10 === round % 10);
    for (const user of again) {
      const socket = user.socket;
      user.socket = null;
      socket.disconnect();
    }
    reconnections += back.size;
    // Whoever cannot come back now (reported as a failure) stays dropped and is tried again next minute.
    await pool([...back, ...again], config.connectConcurrency, async user => {
      const seen = new Map([...user.states].map(([cid, copy]) => [cid, copy.revision]));
      user.dropped = false;
      if (!back.has(user) || !user.token) await signIn(user);
      if (!user.token) return void (user.dropped = true);
      const problem = await open(user);
      if (!user.socket.connected) {
        // A session the server no longer knows: the person was signed out.
        if (back.has(user) && /sesi[oó]n/i.test(problem ?? '')) {
          fail(`${user.label} was signed out after dropping: ${problem}`);
          user.token = null;
        }
        user.dropped = true;
        return;
      }
      for (const cid of scopes(user)) {
        const data = await joinRoom(user, cid);
        if (data && back.has(user) && data.revision < seen.get(cid)) {
          fail(`${user.label} ${cid} went back from revision ${seen.get(cid)} to ${data.revision}: acknowledged actions lost`);
        }
      }
    });
  },
  async round() {
    round++;
    for (const user of users) {
      user.notes.clear();
      user.approvals = [];
      user.voteSentAt = 0;
      user.voteSeen = false;
      for (const copy of user.states.values()) copy.base = copy.revision;
    }
    await act([sendActions(config.patches + (round - 1) * config.roundPatches, config.roundPatches)]);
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
  busy = name;
  try {
    await phases[name]();
  } catch (error) {
    fail(`${name} crashed: ${error.stack}`);
  }
  busy = null;
  parentPort.postMessage({ name, ms: Math.round(performance.now() - start), failures: failures.splice(0),
    lagP99: lag.percentile(99) / 1e6, reconnections, drops,
    latencies: Object.fromEntries(Object.entries(latencies).map(([key, values]) => [key, values.splice(0)])) });
  reconnections = 0;
  drops = {};
  lag.reset();
});
