const { test } = require('node:test');
const assert = require('node:assert/strict');
const { noticeTarget, canReadNotice, noticeRooms } = require('../src/realtime/handlers/notices');
const { identityRooms } = require('../src/realtime/rooms');
const { canReadNote, noteRooms, liveRooms } = require('../src/realtime/handlers/committee');

test('notice scope supports legacy role destinations without leaking across roles or conferences', () => {
  assert.deepEqual(noticeTarget('STAFF_COMITE_one'), { committee: 'one', role: 'staff', code: 'STAFF_COMITE_one' });
  assert.deepEqual(noticeTarget('SECRETARIA'), { committee: null, role: 'org', code: 'SECRETARIA' });
  // Every role of one committee (what room announcements used to reach).
  assert.deepEqual(noticeTarget('SECRETARIA_COMITE_one'), { committee: 'one', role: 'secretariat', code: 'SECRETARIA_COMITE_one' });
  assert.deepEqual(noticeTarget('BACKROOM_one'), { committee: 'one', role: 'backroom', code: 'BACKROOM_one' });
  assert.deepEqual(noticeTarget('DELEGADOS_one'), { committee: 'one', role: 'delegate', code: 'DELEGADOS_one' });
  assert.deepEqual(noticeTarget('CHAIR_one'), { committee: 'one', role: 'chair', code: 'CHAIR_one' });
  assert.throws(() => noticeTarget('../other'));
  const notice = { conferencia_id: 'conf', comite_id: 'one', destino_rol: 'staff', emisor_rol: 'org', emisor_id: 'org' };
  assert.equal(canReadNotice({ conferenceId: 'conf', committeeId: 'one', role: 'staff' }, notice), true);
  assert.equal(canReadNotice({ conferenceId: 'conf', committeeId: null, role: 'staff' }, notice), true, 'conference-wide staff');
  assert.equal(canReadNotice({ conferenceId: 'conf', committeeId: 'one', role: 'delegate' }, notice), false);
  assert.equal(canReadNotice({ conferenceId: 'other', role: 'org' }, notice), false);
  assert.equal(canReadNotice({ conferenceId: 'conf', committeeId: 'two', role: 'staff' }, notice), false);
  assert.equal(canReadNotice({ conferenceId: 'conf', committeeId: null, role: 'observer' }, notice), false);
});

test('notice rooms deliver to exactly the identities that may read the notice', () => {
  const identities = [];
  for (const role of ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'observer']) {
    for (const committeeId of [null, 'one', 'two']) {
      if (['org', 'observer'].includes(role) && committeeId) continue;
      if (!['org', 'staff', 'observer'].includes(role) && !committeeId) continue;
      identities.push({ conferenceId: 'conf', committeeId, role, userId: role + ':' + committeeId });
    }
  }
  identities.push({ conferenceId: 'other', committeeId: null, role: 'org', userId: 'org' });
  const targets = [null, 'CHAIRS_ALL', 'STAFF_ALL', 'SECRETARIA', 'STAFF_COMITE_one', 'CHAIR_two', 'one',
    'SECRETARIA_COMITE_one', 'BACKROOM_two', 'DELEGADOS_one'];
  for (const sender of identities.filter(identity => identity.conferenceId === 'conf' && ['org', 'staff', 'chair', 'secretariat'].includes(identity.role))) {
    for (const code of targets) {
      const target = noticeTarget(code);
      const row = { conferencia_id: 'conf', comite_id: target.committee, destino_rol: target.role,
        emisor_rol: sender.role, emisor_id: sender.userId };
      const delivered = new Set(noticeRooms(row));
      for (const reader of identities) {
        const reached = identityRooms(reader).some(room => delivered.has(room));
        assert.equal(reached, canReadNotice(reader, row), `${code} from ${sender.userId} to ${reader.role}:${reader.committeeId}@${reader.conferenceId}`);
      }
    }
  }
});

test('committee note rooms deliver to exactly the members that may read the note', () => {
  const members = [];
  for (const role of ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate']) {
    for (const country of role === 'delegate' ? ['España', 'Perú', null] : [null]) {
      members.push({ conferenceId: 'conf', committeeId: role === 'org' ? null : 'one', role, userId: role + ':' + country, country });
    }
  }
  members.push({ conferenceId: 'conf', committeeId: null, role: 'staff', userId: 'global-staff', country: null });
  const targets = [['all', null, null], ['role', 'chair', null], ['role', 'secretariat', null], ['role', 'staff', null], ['role', 'backroom', null],
    ['direct', 'delegate', 'españa'], ['direct', 'delegate', 'perú']];
  for (const sender of members.filter(member => member.role !== 'org')) {
    for (const estado of ['pending_approval', 'delivered', 'rejected']) {
      for (const [destino_tipo, destino_rol, destino_id] of targets) {
        const row = { emisor_rol: sender.role, emisor_id: sender.userId, estado, destino_tipo, destino_rol, destino_id };
        const delivered = new Set(noteRooms('conf', 'one', row));
        for (const reader of members) {
          const reached = [...identityRooms(reader), ...liveRooms('one', reader)].some(room => delivered.has(room));
          assert.equal(reached, canReadNote(reader, row), `${estado} ${destino_tipo}:${destino_rol}:${destino_id} from ${sender.userId} to ${reader.userId}`);
        }
      }
    }
  }
});

test('the Mesa and «Mesa privada» are one desk: what goes to either reaches both, and nobody else', () => {
  const readers = row => ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate'].filter(role =>
    canReadNote({ role, userId: 'reader', country: 'Perú' }, { estado: 'delivered', emisor_rol: 'delegate', emisor_id: 'other', ...row }));
  for (const destino_rol of ['chair', 'secretariat']) {
    assert.deepEqual(readers({ destino_tipo: 'role', destino_rol }), ['chair', 'secretariat']);
    assert.deepEqual(readers({ destino_tipo: 'role', destino_rol, estado: 'pending_approval' }), ['staff'], 'not before Staff approves it');
  }
  assert.deepEqual(readers({ emisor_rol: 'chair', destino_tipo: 'direct', destino_rol: 'delegate', destino_id: 'españa' }),
    ['chair', 'secretariat'], 'an answer of the Mesa shows on both screens');
  assert.deepEqual(readers({ destino_tipo: 'role', destino_rol: 'backroom' }), ['backroom']);
  const notice = code => ({ conferencia_id: 'conf', comite_id: noticeTarget(code).committee, destino_rol: noticeTarget(code).role, emisor_rol: 'org', emisor_id: 'org' });
  const privada = committeeId => ({ conferenceId: 'conf', committeeId, role: 'secretariat', userId: 's' });
  for (const code of ['CHAIR_one', 'SECRETARIA_COMITE_one', 'CHAIRS_ALL', 'GLOBAL']) assert.equal(canReadNotice(privada('one'), notice(code)), true, code);
  for (const code of ['CHAIR_two', 'STAFF_ALL', 'SECRETARIA']) assert.equal(canReadNotice(privada('one'), notice(code)), false, code);
});

// Migration 13: reading a conference's notices goes through their own index, not every note.
test('notices are read through their own index', async () => {
  require('./support/harness');
  const { createTestDatabase } = require('./support/database');
  const db = await createTestDatabase();
  try {
    const index = (await db.query(`SELECT indexdef FROM pg_indexes WHERE indexname='mensajes_avisos'`)).rows[0];
    assert.match(index?.indexdef ?? '', /\(conferencia_id, creado_en DESC, id DESC\) WHERE \(tipo_aviso IS NOT NULL\)/);
    await db.query('SET enable_seqscan = off');
    const plan = (await db.query(`EXPLAIN SELECT * FROM mensajes WHERE conferencia_id='c' AND tipo_aviso IS NOT NULL
      AND tipo_aviso <> 'room_announcement' ORDER BY creado_en DESC,id DESC LIMIT 1000`)).rows.map(row => row['QUERY PLAN']).join('\n');
    assert.match(plan, /mensajes_avisos/);
  } finally {
    await db.end();
  }
});
