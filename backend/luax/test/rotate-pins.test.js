const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./support/harness');
const { rotatePins } = require('../src/db/rotate-pins');

test('rotating a shared PIN closes the sessions opened with it, also after a restart', { timeout: 60_000 }, async () => {
  const first = await startServer();
  const tokens = {};
  const registered = await first.post('/conferencias/registro', { id: 'rot', nombre: 'Rot', pin_admin: 'rot-org-pin', pin_acceso: 'rot-access-pin' });
  tokens.orgPin = registered.data.token;
  const org = await first.connect(tokens.orgPin);
  await org.ok('committee.create', { id: 'r1', nombre: 'R1', pin_mesa: 'rot-chair-one' });
  await org.ok('committee.create', { id: 'r2', nombre: 'R2', pin_mesa: 'rot-chair-two' });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'org', nombre: 'Org profile' }, { rol: 'delegate', nombre: 'Delegate', comiteId: 'r1', pais: 'Chad' }] });
  org.close();
  tokens.orgProfile = (await first.post('/acceso', { codigo: perfiles[0].codigo })).data.token;
  tokens.delegateProfile = (await first.post('/acceso', { codigo: perfiles[1].codigo })).data.token;
  tokens.chairOne = (await first.post('/comites/r1/acceso', { pin: 'rot-chair-one' })).data.token;
  tokens.chairTwo = (await first.post('/comites/r2/acceso', { pin: 'rot-chair-two' })).data.token;
  tokens.observer = (await first.post('/conferencias/rot/acceso', { role: 'observer', pin: 'rot-access-pin' })).data.token;
  tokens.delegatePin = (await first.post('/comites/r1/participantes', { role: 'delegate', password: 'rot-access-pin' })).data.token;
  await first.close({ keepDatabase: true });

  // The operator rotates with the process stopped, as the README says. New PINs follow the rules.
  await assert.rejects(rotatePins(first.db, [{ target: 'chair', id: 'r1', pin: '12345' }]), /PIN de Mesa debe tener al menos 6/);
  await assert.rejects(rotatePins(first.db, [{ target: 'admin', id: 'rot', pin: 'short' }]), /PIN de organización debe tener al menos 8/);
  const closed = await rotatePins(first.db, [
    { target: 'chair', id: 'r1', pin: 'new-chair-one' },
    { target: 'access', id: 'rot', pin: 'new-access-pin' },
    { target: 'admin', id: 'rot', pin: 'new-org-pin-1' }
  ]);
  assert.equal(closed, 4, 'chair r1, observer, PIN delegate and PIN organization');

  const second = await startServer({ db: first.db });
  try {
    for (const name of ['orgPin', 'chairOne', 'observer', 'delegatePin']) {
      await assert.rejects(second.connect(tokens[name]), /Sesión inválida/, name + ' used an old PIN');
    }
    for (const name of ['orgProfile', 'delegateProfile', 'chairTwo']) {
      const client = await second.connect(tokens[name]);
      await client.ok('conference.summary', {});
      client.close();
    }
    assert.equal((await second.post('/comites/r1/acceso', { pin: 'rot-chair-one' })).status, 401);
    assert.equal((await second.post('/comites/r1/acceso', { pin: 'new-chair-one' })).status, 200);
    assert.equal((await second.post('/conferencias/rot/acceso', { role: 'org', pin: 'new-org-pin-1' })).status, 200);
    assert.equal((await second.post('/conferencias/rot/acceso', { role: 'observer', pin: 'new-access-pin' })).status, 200);
  } finally {
    await second.close();
  }
});
