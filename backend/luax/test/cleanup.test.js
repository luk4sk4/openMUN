// The hourly retention cleanup (src/db/cleanup.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { env } = require('./support/harness');
const { hashPin } = require('../src/services/auth');
const { createTestDatabase } = require('./support/database');
const { cleanup } = require('../src/db/cleanup');

test('a cleanup step that fails is reported and does not stop the others', { timeout: 60_000 }, async t => {
  const db = await createTestDatabase();
  const logged = [];
  t.mock.method(console, 'error', (...parts) => logged.push(parts.join(' ')));
  try {
    const old = "now() - interval '1 year' - interval '1 day'";
    await db.query(`INSERT INTO conferencias(id,nombre,pin_admin,ultimo_cambio) VALUES('old','Old',$1,${old}),('new','New',$1,now())`,
      [await hashPin('org-pin-12', env.PIN_PEPPER)]);
    const query = (sql, params) => /DELETE FROM (mensajes|documentos)/.test(sql)
      ? Promise.reject(Object.assign(new Error('refused'), { code: '42501' })) : db.query(sql, params);
    const result = await cleanup({ query });
    assert.equal(result.conferences, 1, 'the steps after the failed one still run');
    assert.deepEqual(result.failed, ['messages', 'drafts']);
    assert.deepEqual((await db.query('SELECT id FROM conferencias')).rows, [{ id: 'new' }]);
    assert.equal(logged.length, 2);
    assert.match(logged[0], /messages.*42501/);
    assert.equal('failed' in await cleanup(db), false);
  } finally {
    await db.end();
  }
});
