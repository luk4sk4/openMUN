// One load worker: signs in, connects and drives a slice of the simulated conference, records
// everything its people receive, and checks it against what each person should receive.
const { parentPort, workerData } = require('node:worker_threads');
const { performance } = require('node:perf_hooks');
const { io } = require('socket.io-client');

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

const users = people.map(person => ({
  ...person, token: null, socket: null, writer: false, revision: 0,
  notes: new Map(), notices: [], patches: new Map(), votes: new Map(), speaking: new Map(),
  presence: new Map(), approvals: []
}));
const watchers = new Set(['org', 'global']);
const scopes = user => watchers.has(user.kind) ? config.committees : [user.committee];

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
  if (!entry) map.set(key, entry = { pending: 0, approved: 0, count: 0, last: 0, disorder: 0 });
  return entry;
}

function listen(user) {
  const socket = user.socket;
  const receive = message => {
    const cid = message.comiteId;
    if (!scopes(user).includes(cid)) return fail(`${user.label} received ${message.type} for foreign committee ${cid}`);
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
    if (!scopes(user).includes(cid)) return fail(`${user.label} received state for foreign committee ${cid}`);
    const entry = counter(user.patches, cid);
    entry.count++;
    if (data.revision <= entry.last) entry.disorder++;
    entry.last = data.revision;
    const sentAt = data.patch?.relojGSLState?.sentAt;
    if (sentAt) record('delivery:state', Date.now() - sentAt);
  });
  socket.on('luax-command', command => {
    if (!user.writer || command.comiteId !== user.committee) return fail(`${user.label} received a command it must not see`);
    if (command.type === 'CAST_VOTE') {
      const votes = user.votes.get(command.comiteId) ?? new Set();
      votes.add(command.payload.country);
      user.votes.set(command.comiteId, votes);
      if (command.payload.sentAt) record('delivery:vote', Date.now() - command.payload.sentAt);
    }
    if (command.type === 'REQUEST_SPEAKING') user.speaking.set(command.comiteId, (user.speaking.get(command.comiteId) ?? 0) + 1);
  });
  socket.on('conf-event', event => {
    if (event.type === 'notice.created') user.notices.push(event.data.mensaje);
  });
  socket.on('disconnect', reason => { if (!stopping) fail(`${user.label} disconnected: ${reason}`); });
}

function expectedNotices(user) {
  const texts = [config.notices.global];
  if (user.kind === 'org' || user.kind === 'chair') texts.push(config.notices.chairs);
  if (user.kind === 'org' || user.kind === 'global' || (user.kind === 'staff' && user.committee === config.firstCommittee)) {
    texts.push(config.notices.staff);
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
    const patches = user.patches.get(cid) ?? { count: 0, disorder: 0 };
    const wantPatches = user.writer ? 0 : config.patches;
    if (patches.count !== wantPatches || patches.disorder) missing.push(`${cid} state ${patches.count}/${wantPatches} disorder ${patches.disorder}`);
    const presence = user.presence.get(cid)?.size ?? 0;
    if (presence !== config.roomSize) missing.push(`${cid} presence ${presence}/${config.roomSize}`);
  }
  if (user.writer) {
    const votes = user.votes.get(user.committee)?.size ?? 0;
    const speaking = user.speaking.get(user.committee) ?? 0;
    if (votes !== config.delegates) missing.push(`votes ${votes}/${config.delegates}`);
    if (speaking !== config.speakers) missing.push(`speaking ${speaking}/${config.speakers}`);
  }
  return missing;
}

// People whose sign-in or connection failed are already reported; the rest keep going.
const by = kind => users.filter(user => user.kind === kind && user.socket?.connected);
const writers = () => users.filter(user => user.writer);

async function sendPatches(count) {
  await Promise.all(writers().map(async writer => {
    for (let seq = 0; seq < count; seq++) {
      writer.revision++;
      await rpc(writer, 'committee.snapshot', { comiteId: writer.committee, revision: writer.revision,
        patch: { relojGSLState: { sentAt: Date.now(), seq } } });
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
      const result = await rpc(user, 'committee.join', { comiteId: user.committee });
      if (!result.ok) return;
      user.writer = result.data.writer;
      user.revision = result.data.revision;
      for (const peer of result.data.connectedPeers) presence.add(peer.peerId);
      if (user.kind === 'delegate' && result.data.country !== user.country) fail(`${user.label} joined as ${result.data.country}`);
      if (user.kind !== 'chair' && result.data.writer) fail(`${user.label} became the writer`);
      if (user.kind === 'delegate' && 'notes' in result.data.sessionState) fail(`${user.label} received private state`);
    });
  },
  async watch() {
    await pool(users.filter(user => user.socket?.connected && watchers.has(user.kind)), config.joinConcurrency, async user => {
      for (const cid of config.committees) {
        const presence = new Set();
        user.presence.set(cid, presence);
        const result = await rpc(user, 'committee.join', { comiteId: cid });
        if (result.ok) for (const peer of result.data.connectedPeers) presence.add(peer.peerId);
      }
    });
  },
  async state() {
    const owned = new Set(by('chair').map(user => user.committee));
    for (const cid of owned) {
      const count = by('chair').filter(user => user.committee === cid && user.writer).length;
      if (count !== 1) fail(`${cid} has ${count} writing chairs`);
    }
    await sendPatches(config.patchesBefore);
  },
  async activity() {
    // Each person acts at a random moment of the activity window (all at once when it is 0).
    const later = run => new Promise(resolve => setTimeout(resolve, Math.random() * config.activityWindow)).then(run);
    const work = [sendPatches(config.patches - config.patchesBefore)];
    for (const user of by('delegate')) {
      work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'CAST_VOTE', payload: { vote: 'favor', sentAt: Date.now() } })));
      work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'SEND_NOTE',
        payload: { id: user.code + '-note', to: 'CHAIR', text: 'Point of order from ' + user.country } })));
      if (user.index % 10 === 0) work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL' } })));
      if (user.index % 10 === 5) work.push(later(() => rpc(user, 'committee.command', { comiteId: user.committee, type: 'REQUEST_FULL_SYNC', payload: {} })));
    }
    for (const user of by('staff')) work.push(later(() => rpc(user, 'notices.list', {})), later(() => rpc(user, 'checklist.list', {})));
    for (const user of by('chair').filter(user => !user.writer)) work.push(later(() => rpc(user, 'committee.get', { comiteId: user.committee })));
    for (const user of by('global')) {
      work.push(later(() => rpc(user, 'checklist.create', { titulo: 'Check room ' + user.index, comite_id: config.committees[user.index % config.committees.length] })));
      work.push(later(() => rpc(user, 'checklist.list', {})), later(() => rpc(user, 'notices.list', {})));
    }
    for (const user of by('org')) {
      if (user.index === 0) {
        work.push(later(() => rpc(user, 'notices.create', { comite_id: 'GLOBAL', mensaje: config.notices.global })));
        work.push(later(() => rpc(user, 'notices.create', { comite_id: 'CHAIRS_ALL', mensaje: config.notices.chairs })));
        work.push(later(() => rpc(user, 'notices.create', { comite_id: 'STAFF_COMITE_' + config.firstCommittee.toUpperCase(), mensaje: config.notices.staff })));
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
    latencies: Object.fromEntries(Object.entries(latencies).map(([key, values]) => [key, values.splice(0)])) });
});
