const { Pool } = require('pg');

function databaseConfig(env = process.env) {
  for (const name of ['DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!env[name]) throw new Error('Missing database setting: ' + name);
  }
  return {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 5433),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    max: 20,
    idleTimeoutMillis: 30_000,
    // How long a request may wait for one of the 20 connections. When thousands sign in at once
    // the queue can pass 2 s (a 5,192-person load test on LUAX got 500s that way, December 2026);
    // the app's client waits 15 s, so waiting up to 10 s answers late instead of failing.
    connectionTimeoutMillis: 10_000,
    statement_timeout: 5000
  };
}

module.exports = { databaseConfig, Pool };
