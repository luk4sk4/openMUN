import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLuaxAccess } from '../src/services/luaxAccess.js';

// Sign-in goes over HTTP; everything else is an rpc on the session's own gateway connection.
function fakeGateway(reply = () => ({})) {
  const calls = [];
  const closed = [];
  const signedOut = []; // the server was told to end these
  return {
    calls, closed, signedOut,
    rpc: async (session, action, payload) => { calls.push({ token: session.token, action, payload }); return reply(action, payload, session); },
    close: token => closed.push(token),
    signOut: async session => { signedOut.push(session.token); closed.push(session.token); },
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
  await client.getCommittee('alpha-one', 'alpha');
  assert.equal(gateway.calls.at(-1).token, 'org-token');
  await client.verifyChair('alpha-one', '0056');
  await client.getCommittee('alpha-one', 'alpha');
  assert.equal(gateway.calls.at(-1).token, 'org-token', 'the organization first, whatever was opened last');
  client.enterScreen('alpha-one', 'chair');
  await client.getCommittee('alpha-one', 'alpha');
  assert.equal(gateway.calls.at(-1).token, 'chair-token', 'in the Mesa\'s room, the Mesa');
  await client.getCommittee('alpha-one', 'alpha', { organization: true });
  assert.equal(gateway.calls.at(-1).token, 'org-token');
  await client.updateCommittee('alpha-one', 'alpha', { nombre: 'Edited' });
  assert.deepEqual(gateway.calls.at(-1), { token: 'org-token', action: 'committee.update', payload: { comiteId: 'alpha-one', nombre: 'Edited' } });
  await assert.rejects(client.getSummary('beta'), { status: 401 });
  client.lockOrganization('alpha');
  assert.equal(client.hasOrganization('alpha'), false);
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(gateway.signedOut, ['org-token']);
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

// A tab with a server that knows one password per role, on a computer people take turns at.
function sharedLaptop(storage) {
  const gateway = fakeGateway((action, payload, session) => ({ action, token: session.token }));
  const requests = [];
  let issued = 0;
  const passwords = { staff: 'staff-pass', secretariat: 'sec-pass', backroom: 'back-pass', delegate: 'pin-123' };
  const fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body, authorization: options.headers.Authorization });
    const role = body.role || 'chair';
    if (role in passwords && body.password !== passwords[role] && !(role === 'delegate' && options.headers.Authorization)) {
      return Response.json({ error: 'Credencial inválida' }, { status: 401 });
    }
    const committeeId = ['org', 'observer'].includes(role) ? null : 'alpha-one';
    return Response.json({ token: role + '-' + ++issued, expiresAt: 100, conferenceId: 'alpha', committeeId, role });
  };
  return { gateway, requests, client: createLuaxAccess('https://luax.test', fetch, () => 10, gateway, storage) };
}
const memoryStorage = () => {
  const saved = new Map();
  return { saved, getItem: name => saved.get(name) ?? null, setItem: (name, value) => saved.set(name, value), removeItem: name => saved.delete(name) };
};

test('a typed password is always checked, even when the tab still holds a session of that role', async () => {
  const { client, gateway } = sharedLaptop();
  for (const role of ['staff', 'secretariat', 'backroom']) {
    const pass = { staff: 'staff-pass', secretariat: 'sec-pass', backroom: 'back-pass' }[role];
    const first = await client.accessParticipant('alpha-one', role, pass, 'alpha');
    await assert.rejects(client.accessParticipant('alpha-one', role, 'whatever', 'alpha'), { status: 401 }, role);
    assert.equal(client.socketSession('alpha-one', 'alpha', role), null, 'a wrong password does not leave the earlier session behind');
    assert.ok(gateway.closed.includes(first.token), 'its connection is closed');
    assert.notEqual((await client.accessParticipant('alpha-one', role, pass, 'alpha')).token, first.token);
  }
  // A conference session in the tab opens the room without the PIN, but never excuses a wrong one.
  await client.verifyOrganization('alpha', '0034');
  await assert.rejects(client.accessParticipant('alpha-one', 'delegate', 'wrong', 'alpha'), { status: 401 });
  assert.equal((await client.accessParticipant('alpha-one', 'delegate', '', 'alpha')).role, 'delegate');
});

test('leaving a room signs that role out of the tab; reloading it does not', async () => {
  const storage = memoryStorage();
  const { client, gateway } = sharedLaptop(storage);
  const staff = await client.accessParticipant('alpha-one', 'staff', 'staff-pass', 'alpha');
  client.enterScreen('alpha-one', 'staff');
  await client.verifyChair('alpha-one', '0056');

  const reloaded = sharedLaptop(storage);
  assert.equal((await reloaded.client.accessParticipant('alpha-one', 'staff', '', 'alpha')).token, staff.token, 'F5 keeps the session');
  assert.equal(reloaded.requests.length, 0);

  let released;
  client.leaveScreen('alpha-one', 'staff', 'alpha', { until: new Promise(resolve => { released = resolve; }) });
  assert.equal(client.socketSession('alpha-one', 'alpha', 'staff'), null, 'forgotten at once');
  assert.deepEqual(Object.keys(JSON.parse(storage.saved.get('openmun_luax_perfiles'))), ['chair:alpha-one'], 'only that role leaves');
  assert.deepEqual(gateway.closed, [], 'the connection waits for the delegation to be released');
  released();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(gateway.signedOut, [staff.token], 'and the server ends it: a copied token opens nothing');
  await assert.rejects(client.accessParticipant('alpha-one', 'staff', '', 'alpha'), { status: 401 }, 'the next person needs the password');
});

test('a Staff member of the whole conference keeps that session when going back to it', async () => {
  const fetch = async () => Response.json({ token: 'staff-token', expiresAt: 100, conferenceId: 'alpha', committeeId: null, role: 'staff' });
  const client = createLuaxAccess('https://luax.test', fetch, () => 10, fakeGateway());
  await client.accessProfile('STAF-FSTA-FFST');
  assert.equal((await client.accessParticipant('alpha-one', 'staff', '', 'alpha')).token, 'staff-token');
  client.leaveScreen('alpha-one', 'staff', 'alpha', { keepConference: true });
  assert.equal(client.hasConferenceStaff('alpha'), true);
  client.leaveScreen('alpha-one', 'staff', 'alpha');
  assert.equal(client.hasConferenceStaff('alpha'), false);
});

test('the role that asks about a committee does not depend on the order the sessions were opened in', async () => {
  const { client, gateway } = sharedLaptop();
  const asks = async () => { await client.getCommittee('alpha-one', 'alpha'); return gateway.calls.at(-1).token.split('-')[0]; };
  await client.accessParticipant('alpha-one', 'delegate', 'pin-123', 'alpha');
  assert.equal(await asks(), 'delegate');
  await client.accessParticipant('alpha-one', 'staff', 'staff-pass', 'alpha');
  assert.equal(await asks(), 'staff');
  await client.verifyChair('alpha-one', '0056');
  assert.equal(await asks(), 'chair');
  await client.verifyOrganization('alpha', '0034');
  assert.equal(await asks(), 'org', 'a backup of the conference is never read with a delegation\'s rights');
  client.enterScreen('alpha-one', 'delegate');
  assert.equal(await asks(), 'delegate', 'inside a room, its own role');
  client.leaveScreen('alpha-one', 'delegate', 'alpha');
  assert.equal(await asks(), 'org');
});

test('someone who entered with a committee password can read the names of the committees', async () => {
  const fetch = async (url, options) => Response.json({ token: 'staff-token', expiresAt: 100, conferenceId: 'alpha',
    committeeId: 'alpha-one', role: JSON.parse(options.body).role });
  const gateway = fakeGateway(() => ({ comites: [{ id: 'alpha-one', nombre: 'One' }] }));
  const client = createLuaxAccess('https://luax.test', fetch, () => 10, gateway);
  await client.accessParticipant('alpha-one', 'staff', 'password', 'alpha');
  assert.equal((await client.getSummary('alpha')).comites[0].nombre, 'One');
  assert.equal(gateway.calls.at(-1).token, 'staff-token');
  await assert.rejects(client.getSummary('beta'), { status: 401 });
});
