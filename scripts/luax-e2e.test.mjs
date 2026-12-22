// The frontend client (luaxAccess + gateway) against the real backend and PostgreSQL (PGlite).
// Needs the backend's dependencies: npm ci in backend/luax.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createLuaxAccess } from '../src/services/luaxAccess.js';
import { createGateway } from '../src/services/luaxGateway.js';

const require = createRequire(import.meta.url);
const { startServer } = require('../backend/luax/test/support/harness.js');

test('organization, profiles, staff and delegates all work through the gateway client', { timeout: 60_000 }, async () => {
  const server = await startServer();
  const events = [];
  const client = () => createLuaxAccess(server.base, fetch, Date.now,
    createGateway(server.base, { dispatch: (name, detail) => events.push({ name, detail }) }));
  const org = client();
  try {
    const summary = await org.registerConference({ id: 'e2e', nombre: 'E2E', pin_admin: 'org-pin-123' });
    assert.equal(summary.nombre, 'E2E');
    assert.equal((await org.createCommittee('e2e', { id: 'one', nombre: 'One', datos_json: { paises: [{ nombre: 'Chad' }, { nombre: 'Peru' }] } })).ok, true);
    const { perfiles } = await org.importProfiles('e2e', [
      { rol: 'delegate', nombre: 'Chad delegate', comiteId: 'one', pais: 'Chad' },
      { rol: 'staff', nombre: 'Floor staff' }
    ]);
    assert.equal((await org.listProfiles('e2e')).perfiles.length, 2);

    const delegate = client();
    const session = await delegate.accessProfile(perfiles[0].codigo);
    assert.deepEqual([session.role, session.committeeId, session.country], ['delegate', 'one', 'Chad']);
    const channel = delegate.gateway.channel(session, 'one');
    const joined = await channel.rpc('committee.join');
    assert.equal(joined.country, 'Chad');
    assert.equal((await delegate.getCommittee('one', 'e2e')).datos_json.paises.length, 2);

    const staff = client();
    await staff.accessProfile(perfiles[1].codigo);
    await staff.createChecklistTask('e2e', { titulo: 'Water for the chairs', comite_id: 'one' });
    assert.equal((await org.getChecklist('e2e')).checklist[0].titulo, 'Water for the chairs');

    await org.createNotice('e2e', null, { comite_id: 'GLOBAL', mensaje: 'Lunch at 13:00' });
    assert.deepEqual((await delegate.getNotices('e2e', 'one')).avisos.map(notice => notice.mensaje), ['Lunch at 13:00']);
    for (let attempt = 0; attempt < 50 && events.filter(event => event.name === 'openmun_nuevo_aviso').length < 3; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(events.filter(event => event.name === 'openmun_nuevo_aviso').length, 3, 'organization, staff and delegate are told at once');

    await assert.rejects(delegate.listProfiles('e2e'), { status: 401 });
    await org.revokeProfile('e2e', perfiles[0].id);
    await assert.rejects(delegate.getNotices('e2e', 'one'), { status: 401 });
    for (const access of [org, delegate, staff]) access.clear();
  } finally {
    await server.close();
  }
});

test('leaving ends the session on the server, without telling the person their session was cut', { timeout: 60_000 }, async () => {
  const server = await startServer();
  const events = [];
  const access = createLuaxAccess(server.base, fetch, Date.now, createGateway(server.base, { dispatch: name => events.push(name) }));
  const works = async token => (await fetch(server.base + '/api/comites/room/participantes', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ role: 'delegate' }) })).status < 400;
  const dead = async token => {
    for (let attempt = 0; attempt < 100 && await works(token); attempt++) await new Promise(resolve => setTimeout(resolve, 20));
    return !await works(token);
  };
  try {
    await access.registerConference({ id: 'leave', nombre: 'Leave', pin_admin: 'org-pin-123', pin_acceso: 'access-123' });
    await access.createCommittee('leave', { id: 'room', nombre: 'Room', pin_mesa: 'chair-pin-123', datos_json: { paises: [{ nombre: 'Chad' }] } });
    await access.verifyChair('room', 'chair-pin-123');
    const chair = access.socketSession('room', 'leave', 'chair').token;
    const org = access.socketSession('room', 'leave').token;
    assert.ok(await works(chair) && await works(org));
    access.leaveScreen('room', 'chair', 'leave');
    assert.ok(await dead(chair), 'the Mesa left');
    assert.ok(await works(org), 'the organization is still in');
    access.lockOrganization('leave');
    assert.ok(await dead(org), 'locked');

    // «Cerrar sesión» leaves everything at once, also a session that never opened its connection.
    await access.verifyChair('room', 'chair-pin-123');
    const again = access.socketSession('room', 'leave', 'chair').token;
    access.clear();
    assert.ok(await dead(again));
    assert.deepEqual(events.filter(name => name === 'openmun_sesion_revocada'), []);
  } finally {
    await server.close();
  }
});
