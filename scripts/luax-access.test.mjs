import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLuaxAccess } from '../src/services/luaxAccess.js';

// Sign-in goes over HTTP; everything else is an rpc on the session's own gateway connection.
function fakeGateway(reply = () => ({})) {
  const calls = [];
  const closed = [];
  return {
    calls, closed,
    rpc: async (session, action, payload) => { calls.push({ token: session.token, action, payload }); return reply(action, payload, session); },
    close: token => closed.push(token),
    closeAll: () => closed.push('*'),
    channel: () => ({})
  };
}

test('LUAX keeps observer, organization and chair tokens separate and in scope', async () => {
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, options });
    const role = JSON.parse(options.body).role || 'chair';
    return Response.json({ token: role + '-token', expiresAt: 100, conferenceId: 'alpha',
      committeeId: role === 'chair' ? 'alpha-one' : null, role });
  };
  const gateway = fakeGateway();
  const client = createLuaxAccess('https://luax.test', fetch, () => 10, gateway);
  await client.accessConference('alpha', '0012');
  assert.equal(requests[0].options.headers.Authorization, undefined);
  assert.deepEqual(gateway.calls.at(-1), { token: 'observer-token', action: 'conference.summary', payload: undefined });
  await client.verifyOrganization('alpha', '0034');
  await client.verifyChair('alpha-one', '0056');
  await client.getCommittee('alpha-one', 'alpha');
  assert.equal(gateway.calls.at(-1).token, 'chair-token');
  await client.getCommittee('alpha-one', 'alpha', { organization: true });
  assert.equal(gateway.calls.at(-1).token, 'org-token');
  await client.updateCommittee('alpha-one', 'alpha', { nombre: 'Edited' });
  assert.deepEqual(gateway.calls.at(-1), { token: 'org-token', action: 'committee.update', payload: { comiteId: 'alpha-one', nombre: 'Edited' } });
  await assert.rejects(client.getSummary('beta'), { status: 401 });
  client.lockOrganization('alpha');
  assert.equal(client.hasOrganization('alpha'), false);
  assert.deepEqual(gateway.closed, ['org-token']);
  await client.getSummary('alpha');
  assert.equal(gateway.calls.at(-1).token, 'observer-token');
  client.clear();
  await assert.rejects(client.getCommittee('alpha-one', 'alpha'), { status: 401 });
});

test('LUAX rejects unscoped responses and drops invalid or expired sessions', async () => {
  let now = 10;
  let conferenceId = 'beta';
  let deny = false;
  const fetch = async (url, options) => {
    assert.equal(options.redirect, 'error');
    return Response.json({ token: 'org-token', expiresAt: 100, conferenceId, committeeId: null, role: 'org' });
  };
  const gateway = fakeGateway(() => {
    if (deny) throw Object.assign(new Error('Sesión no disponible'), { status: 401 });
    return { id: 'alpha' };
  });
  const client = createLuaxAccess('https://luax.test', fetch, () => now, gateway);
  await assert.rejects(client.verifyOrganization('alpha', '0034'));
  conferenceId = 'alpha';
  await client.verifyOrganization('alpha', '0034');
  assert.equal(client.hasOrganization('alpha'), true);
  deny = true;
  await assert.rejects(client.getSummary('alpha'), { status: 401 });
  assert.equal(client.hasOrganization('alpha'), false);
  deny = false;
  await client.verifyOrganization('alpha', '0034');
  now = 100;
  assert.equal(client.hasOrganization('alpha'), false);
});

test('a personal code signs in with the role, committee and delegation the server assigns', async () => {
  const fetch = async (url, options) => {
    assert.equal(url, 'https://luax.test/api/acceso');
    assert.deepEqual(JSON.parse(options.body), { codigo: 'ABCD-EFGH-JKMN' });
    return Response.json({ token: 'delegate-token', expiresAt: 100, conferenceId: 'alpha', committeeId: 'alpha-one',
      role: 'delegate', country: 'Chad', profileId: 'p1', userId: 'p1' });
  };
  const gateway = fakeGateway(() => ({ avisos: [] }));
  const client = createLuaxAccess('https://luax.test', fetch, () => 10, gateway);
  const session = await client.accessProfile('ABCD-EFGH-JKMN');
  assert.equal(session.country, 'Chad');
  assert.equal(client.socketSession('alpha-one', 'alpha', 'delegate').token, 'delegate-token');
  assert.equal(await client.accessParticipant('alpha-one', 'delegate', '', 'alpha'), session, 'no second sign-in with a profile');
  await client.getNotices('alpha', 'alpha-one');
  assert.equal(gateway.calls.at(-1).token, 'delegate-token');
});

test('a tab with a Mesa and a Staff session sends, reads and withdraws notices with the screen\'s role', async () => {
  // The Mesa opens Staff in another tab of its browser: that tab keeps both sessions.
  const fetch = async (url, options) => {
    const role = JSON.parse(options.body).role || 'chair';
    return Response.json({ token: role + '-token', expiresAt: 100, conferenceId: 'alpha', committeeId: 'alpha-one', role });
  };
  const gateway = fakeGateway(() => ({ avisos: [] }));
  const client = createLuaxAccess('https://luax.test', fetch, () => 10, gateway);
  await client.verifyChair('alpha-one', '0056');
  await client.accessParticipant('alpha-one', 'staff', 'secret', 'alpha');
  await client.createNotice('alpha', 'alpha-one', { comite_id: 'CHAIR_alpha-one', mensaje: 'Hi' }, 'staff');
  assert.equal(gateway.calls.at(-1).token, 'staff-token', 'a Staff notice is signed by Staff, not by the Mesa');
  await client.getNotices('alpha', 'alpha-one', false, 'staff');
  assert.equal(gateway.calls.at(-1).token, 'staff-token');
  await client.deactivateNotice('alpha', 'alpha-one', '7', 'staff');
  assert.equal(gateway.calls.at(-1).token, 'staff-token');
  await client.getNotices('alpha', 'alpha-one', false, 'mesa');
  assert.equal(gateway.calls.at(-1).token, 'chair-token');
  await client.getNotices('alpha', 'alpha-one', false, 'backroom');
  assert.equal(gateway.calls.at(-1).token, 'chair-token', 'without a session of that role, any of the committee');
});

test('organization profiles manage people and a conference-wide staff profile reaches the checklist', async () => {
  const fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.codigo) return Response.json({ token: 'staff-token', expiresAt: 100, conferenceId: 'alpha', committeeId: null, role: 'staff' });
    return Response.json({ token: 'org-token', expiresAt: 100, conferenceId: 'alpha', committeeId: null, role: 'org' });
  };
  const gateway = fakeGateway(action => action === 'profiles.import' ? { perfiles: [{ id: 'p1', codigo: 'AAAA-BBBB-CCCC' }] } : {});
  const client = createLuaxAccess('https://luax.test', fetch, () => 10, gateway);
  await client.accessProfile('STAF-FSTA-FFST');
  await client.getChecklist('alpha');
  assert.deepEqual(gateway.calls.at(-1), { token: 'staff-token', action: 'checklist.list', payload: {} });
  await assert.rejects(client.listProfiles('alpha'), { status: 401 }, 'only the organization manages profiles');
  await client.verifyOrganization('alpha', '0034');
  const imported = await client.importProfiles('alpha', [{ rol: 'delegate', nombre: 'A', comiteId: 'one', pais: 'Chad' }]);
  assert.equal(imported.perfiles[0].codigo, 'AAAA-BBBB-CCCC');
  await client.setProfileOnly('alpha', true);
  assert.deepEqual(gateway.calls.at(-1), { token: 'org-token', action: 'conference.update', payload: { solo_perfiles: true } });
});

test('sessions survive a reload of the same tab, take renewals and drop revocations', async () => {
  const saved = new Map();
  const storage = { getItem: name => saved.get(name) ?? null, setItem: (name, value) => saved.set(name, value), removeItem: name => saved.delete(name) };
  const fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.codigo) return Response.json({ token: 'profile-token', expiresAt: 100, conferenceId: 'alpha', committeeId: 'alpha-one',
      role: 'delegate', country: 'Chad', profileId: 'p1', userId: 'p1' });
    return Response.json({ token: 'org-token', expiresAt: 100, conferenceId: 'alpha', committeeId: null, role: 'org' });
  };
  let deny = false;
  const gateway = fakeGateway(() => {
    if (deny) throw Object.assign(new Error('Sesión no disponible'), { status: 401 });
    return {};
  });
  const before = createLuaxAccess('https://luax.test', fetch, () => 10, gateway, storage);
  await before.accessProfile('ABCD-EFGH-JKMN');
  await before.verifyOrganization('alpha', '0034');

  const reloaded = createLuaxAccess('https://luax.test', fetch, () => 10, gateway, storage);
  assert.equal(reloaded.socketSession('alpha-one', 'alpha', 'delegate').country, 'Chad');
  assert.equal(reloaded.hasOrganization('alpha'), true, 'a PIN session is kept too: F5 does not sign the organization out');

  // The server renews a connected session; the new expiry is stored. A revoked session is forgotten.
  const listeners = [];
  const live = { ...fakeGateway(), onSession: listener => listeners.push(listener) };
  const watched = createLuaxAccess('https://luax.test', fetch, () => 10, live, storage);
  const stored = () => JSON.parse(saved.get('openmun_luax_perfiles'));
  const orgSession = watched.socketSession('alpha', 'alpha', 'org');
  orgSession.expiresAt = 500;
  for (const listener of listeners) listener('renewed', orgSession);
  assert.equal(stored()['org:alpha'].expiresAt, 500);
  for (const listener of listeners) listener('revoked', { token: 'org-token' });
  assert.equal(watched.hasOrganization('alpha'), false);
  assert.equal(stored()['org:alpha'], undefined);
  assert.equal(stored()['delegate:alpha-one'].country, 'Chad');

  assert.equal(createLuaxAccess('https://luax.test', fetch, () => 100, gateway, storage).socketSession('alpha-one', 'alpha', 'delegate'), null,
    'an expired session is not restored');
  saved.set('openmun_luax_perfiles', JSON.stringify({ 'chair:alpha-one': { token: 't', expiresAt: 100, conferenceId: 'alpha',
    committeeId: 'alpha-one', role: 'delegate', profileId: 'p1' } }));
  assert.equal(createLuaxAccess('https://luax.test', fetch, () => 10, gateway, storage).hasChair('alpha-one'), false,
    'a stored session must sit under its own role and committee');

  await reloaded.accessProfile('ABCD-EFGH-JKMN');
  deny = true;
  await assert.rejects(reloaded.getNotices('alpha'), { status: 401 }); // without a committee: the organization's session
  assert.equal(JSON.parse(saved.get('openmun_luax_perfiles') || '{}')['org:alpha'], undefined, 'a session the server refuses is forgotten');
  deny = false;
  await reloaded.accessProfile('ABCD-EFGH-JKMN');
  reloaded.clear();
  assert.equal(saved.has('openmun_luax_perfiles'), false, 'signing out empties the tab');
});
