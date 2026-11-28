// The load test's leak check: a push that names another conference, or a committee outside the
// person's scope, is foreign. Events have the shape test/support/harness.js connect() records.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { foreignEvents } = require('./load/checks');

const delegate = { conferenceId: 'load-x-1', committeeIds: new Set(['k1-c01']) };
const wide = { conferenceId: 'load-x-1', committeeIds: new Set(['k1-c01', 'k1-c02']) };

test('pushes of the own conference and committee are not foreign', () => {
  const events = [
    { event: 'luax-state', data: { comiteId: 'k1-c01', revision: 4, from: 4, steps: [] } },
    { event: 'luax-message', data: { comiteId: 'k1-c01', type: 'NOTE_RECEIVED', payload: { id: 'n1' } } },
    { event: 'conf-event', data: { type: 'notice.created', data: { conferencia_id: 'load-x-1', comite_id: 'STAFF_COMITE_K1-C01' } } },
    { event: 'conf-event', data: { type: 'checklist.changed', data: { comite_id: 'k1-c01' } } },
    { event: 'conf-event', data: { type: 'checklist.changed', data: { comite_id: null } } },
    { event: 'conf-event', data: { type: 'profiles.changed', data: {} } }
  ];
  assert.deepEqual(foreignEvents(events, delegate), []);
});

test('a push for a committee of another conference is foreign', () => {
  const leak = { event: 'luax-message', data: { comiteId: 'k2-c01', type: 'NOTE_RECEIVED', payload: { id: 'n2' } } };
  const events = [{ event: 'luax-state', data: { comiteId: 'k1-c01', revision: 5 } }, leak];
  assert.deepEqual(foreignEvents(events, delegate), [leak]);
});

test('a push naming another conference is foreign for a conference-wide person', () => {
  const leak = { event: 'conf-event', data: { type: 'notice.created', data: { confId: 'load-x-2', comite_id: 'GLOBAL' } } };
  const events = [
    { event: 'luax-state', data: { comiteId: 'k1-c02', revision: 2 } },
    { event: 'conf-event', data: { type: 'notice.created', data: { conferencia_id: 'load-x-1', comite_id: 'GLOBAL' } } },
    leak
  ];
  assert.deepEqual(foreignEvents(events, wide), [leak]);
});

test('conferenciaId, conferencia_id and checklist committees are checked too', () => {
  const events = [
    { event: 'conf-event', data: { type: 'documents.changed', data: { conferenciaId: 'load-x-2' } } },
    { event: 'conf-event', data: { type: 'notice.archived', data: { conferencia_id: 'load-x-2' } } },
    { event: 'conf-event', data: { type: 'checklist.changed', data: { comite_id: 'k1-c02' } } }
  ];
  assert.equal(foreignEvents(events, delegate).length, 3);
  assert.equal(foreignEvents(events, wide).length, 2);
});
