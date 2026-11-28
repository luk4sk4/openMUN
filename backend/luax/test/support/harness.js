const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

// Committee documents of this process go to a temporary folder, removed when it exits.
const documentsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openmun-documents-'));
process.once('exit', () => fs.rmSync(documentsDir, { recursive: true, force: true }));

const env = {
  ALLOWED_ORIGINS: 'https://openmun.test',
  BOOTSTRAP_TOKEN: 'a-test-only-bootstrap-token-with-enough-entropy',
  PIN_PEPPER: 'a-test-only-pepper-with-enough-entropy',
  DOCUMENTS_DIR: documentsDir
};
process.env.PIN_PEPPER = env.PIN_PEPPER;

async function startServer({ db, limits, persistDelay = 50, sessionLifetime, cloudSessionLifetime, sessionLimit, documents,
  env: extra = {} } = {}) {
  const { createTestDatabase } = require('./database');
  const { createServer } = require('../../server');
  const database = db || await createTestDatabase();
  const server = createServer(database, { ...env, ...extra }, { limits, persistDelay, sessionLifetime, cloudSessionLifetime, sessionLimit, documents });
  const { port } = await server.start(0);
  const base = 'http://127.0.0.1:' + port;
  return {
    db: database,
    server,
    base,
    post: (path, body, token, headers) => post(base, path, body, token, headers),
    connect: (token, options) => connect(base, token, options),
    async close({ keepDatabase = false } = {}) {
      await server.close();
      if (!keepDatabase) await database.end();
    }
  };
}

async function post(base, path, body = {}, token, headers = {}) {
  const response = await fetch(base + '/api' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }), ...headers },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

// A realtime client that records every push it receives.
function connect(base, token, { record = true } = {}) {
  const socket = io(base, { transports: ['websocket'], auth: { token }, forceNew: true, reconnection: false, timeout: 30_000 });
  const events = [];
  if (record) {
    socket.onAny((event, data) => {
      // A grouped push is recorded as the individual messages it carries.
      if (event === 'luax-message' && data?.type === 'BATCH') {
        for (const item of data.payload) events.push({ event, data: { comiteId: data.comiteId, ...item }, at: Date.now() });
      } else events.push({ event, data, at: Date.now() });
    });
  }
  const client = {
    socket,
    events,
    async rpc(action, payload) {
      return socket.timeout(30_000).emitWithAck('rpc', { action, payload });
    },
    async ok(action, payload) {
      const result = await client.rpc(action, payload);
      if (!result?.ok) throw Object.assign(new Error(action + ' failed: ' + result?.status + ' ' + result?.error), { result });
      return result.data;
    },
    pushes(event, type) {
      return events.filter(entry => entry.event === event && (type === undefined || entry.data?.type === type)).map(entry => entry.data);
    },
    async waitFor(predicate, timeout = 5000) {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const found = events.find(predicate);
        if (found) return found;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error('Timed out waiting for a push');
    },
    close: () => socket.disconnect()
  };
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(client));
    socket.once('connect_error', reject);
  });
}

const settle = (ms = 150) => new Promise(resolve => setTimeout(resolve, ms));

module.exports = { env, startServer, post, connect, settle };
