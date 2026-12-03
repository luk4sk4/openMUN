const test = require('node:test');
const assert = require('node:assert/strict');
const { databaseConfig } = require('../src/config/db');

const env = { DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'd' };

test('a sign-in burst waits for a database connection instead of failing early', () => {
  const config = databaseConfig(env);
  // The frontend gives up on an answer after 15 s (src/services/luaxGateway.js); 2 s failed
  // under 5,192 people signing in at once on LUAX.
  assert.ok(config.connectionTimeoutMillis > 2000);
  assert.ok(config.connectionTimeoutMillis < 15_000);
});
