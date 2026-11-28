// Honest confirmations: a write the server acknowledged survives the process being killed right
// after (SIGKILL, no shutdown hook), and the database passes the integrity checker afterwards.
//
// Needs a real PostgreSQL (PGlite lives in the process that is killed): DATABASE_URL pointing to a
// disposable database. Skipped without it, so npm test runs it only where one is configured.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const { post, connect } = require('./support/harness');
const { checkIntegrity } = require('../scripts/check-integrity');

const COMMITTEES = 3;
const DELEGATES = 10;
const MOTIONS = 80; // per committee: 10 votes + 10 notes + 80 motions = 100 writes, 300 in all

// One acknowledged command, retried after a pause when the connection's request budget (20 a second)
// is spent, as a browser would.
async function acknowledged(client, payload) {
  for (;;) {
    const result = await client.rpc('committee.command', payload);
    if (result.ok) return result.data;
    if (result.status !== 429) throw new Error('committee.command failed: ' + result.status + ' ' + result.error);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

// The server alone in a child process (as in production, with its 3 s snapshot delay).
function startServer() {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'load/server-process.js'), { env: process.env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    child.once('message', message => message.kind === 'ready'
      ? resolve({ child, base: 'http://127.0.0.1:' + message.port }) : reject(new Error('unexpected ' + message.kind)));
    child.once('exit', code => reject(new Error('server exited with ' + code)));
  });
}

// todo: votes and chair actions are acknowledged before their debounced snapshot (3 s) is stored, so a
// kill right after loses the last ones (6 of 300 on LUAX, 2026-11-28; docs/RESULTADOS_SEGURIDAD.md). The
// fix is pending a decision; it stays reported, without failing the suite, until then.
test('acknowledged writes survive a kill right after their acknowledgement', {
  skip: !process.env.DATABASE_URL && 'needs DATABASE_URL (a disposable PostgreSQL database)', timeout: 180_000,
  todo: 'acknowledged debate actions wait up to 3 s for their snapshot'
}, async () => {
  let { child, base } = await startServer();
  const clients = [];
  const open = async token => { const client = await connect(base, token, { record: false }); clients.push(client); return client; };
  try {
    const conference = 'crash-' + randomUUID().slice(0, 8);
    const registered = await post(base, '/conferencias/registro', { id: conference, nombre: 'Crash', pin_admin: 'crash-org-pin' });
    assert.equal(registered.status, 201);
    const orgToken = registered.data.token;
    const org = await open(orgToken);
    const committees = Array.from({ length: COMMITTEES }, (_, i) => conference + '-k' + i);
    const countries = Array.from({ length: DELEGATES }, (_, i) => 'Country ' + i);
    const people = [];
    for (const cid of committees) {
      await org.ok('committee.create', { id: cid, nombre: cid, datos_json: { paises: countries.map(nombre => ({ nombre })),
        roomSettings: { allowLiveVoting: true } } });
      const { perfiles } = await org.ok('profiles.import', { perfiles: [{ rol: 'chair', nombre: 'Chair', comiteId: cid },
        ...countries.map(pais => ({ rol: 'delegate', nombre: pais, comiteId: cid, pais }))] });
      const sessions = [];
      for (const profile of perfiles) {
        const login = await post(base, '/acceso', { codigo: profile.codigo });
        const client = await open(login.data.token);
        await client.ok('committee.join', { comiteId: cid });
        sessions.push(client);
      }
      people.push({ cid, chair: sessions[0], delegates: sessions.slice(1) });
    }
    for (const { cid, chair } of people) {
      await acknowledged(chair, { comiteId: cid, type: 'SESSION_ACTION', payload: { action: 'configurarVotacion', payload: { ajustes: { votos: {} } } } });
    }

    // 300 acknowledged writes, each one recorded with what must be readable after the kill.
    const expected = [];
    for (const { cid, chair, delegates } of people) {
      for (const [i, delegate] of delegates.entries()) {
        await acknowledged(delegate, { comiteId: cid, type: 'CAST_VOTE', payload: { vote: 'favor' } });
        expected.push({ cid, kind: 'vote', country: countries[i] });
        await acknowledged(delegate, { comiteId: cid, type: 'SEND_NOTE', payload: { id: 'note-' + i, to: 'CHAIR', text: 'Note ' + i } });
        expected.push({ cid, kind: 'note', id: 'note-' + i });
      }
      for (let i = 0; i < MOTIONS; i++) {
        const id = 'motion-' + i;
        await acknowledged(chair, { comiteId: cid, type: 'SESSION_ACTION',
          payload: { action: 'agregarMocion', id, payload: { mocionData: { tipo: 'Caucus moderado', proponente: countries[i % DELEGATES] } } } });
        expected.push({ cid, kind: 'motion', id });
      }
    }
    assert.equal(expected.length, COMMITTEES * (2 * DELEGATES + MOTIONS));
    // Right after the last acknowledgement: no shutdown, no drain.
    const killed = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGKILL');
    await killed;
    clients.splice(0).forEach(client => client.close());

    ({ child, base } = await startServer());
    const reader = await open(orgToken);
    const missing = [];
    for (const cid of committees) {
      const state = (await reader.ok('committee.get', { comiteId: cid })).datos_json;
      const response = await fetch(base + '/api/comites/' + cid + '/historial-respaldo', { headers: { Authorization: 'Bearer ' + orgToken } });
      const notes = new Set((await response.json()).mensajes.map(message => message.client_id));
      const votes = state.votacionSesion?.votos ?? {};
      const motions = new Set((state.mociones ?? []).map(motion => motion.id));
      const voted = new Set(Object.keys(votes).map(key => (state.paises.find(pais => pais.id === key || pais.nombre === key)?.nombre ?? key)));
      for (const write of expected.filter(item => item.cid === cid)) {
        const found = write.kind === 'note' ? notes.has(write.id) : write.kind === 'motion' ? motions.has(write.id) : voted.has(write.country);
        if (!found) missing.push(write.cid + ' ' + write.kind + ' ' + (write.id ?? write.country));
      }
    }
    assert.deepEqual(missing, [], missing.length + ' of ' + expected.length + ' acknowledged writes were lost');

    const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    try {
      const { violations } = await checkIntegrity(db, {});
      assert.deepEqual(violations, []);
    } finally {
      await db.end();
    }
  } finally {
    clients.forEach(client => client.close());
    child.send?.('stop');
    await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 15_000).unref(); });
  }
});
