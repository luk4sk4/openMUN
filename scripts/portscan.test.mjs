// The port scan behind scripts/security/scan-surface.sh (scripts/security/portscan.mjs).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { test } from 'node:test';

const listen = async port => {
  const server = net.createServer(socket => socket.destroy());
  server.listen(port, '127.0.0.1');
  return Promise.race([once(server, 'listening').then(() => server), once(server, 'error').then(() => null)]);
};

// 1,000 connections at once lose packets on a home line: on 2026-12-29 port 443 answered curl and the
// scan called it closed.
test('a known port that does not answer during the sweep is tried again after it', { timeout: 20_000 }, async t => {
  let port;
  for (const candidate of [8443, 8080, 3007, 3005]) {
    const free = await listen(candidate);
    if (free) { free.close(); await once(free, 'close'); port = candidate; break; }
  }
  if (!port) return t.skip('every known port is in use on this computer');
  const scan = new Promise((resolve, reject) => execFile(process.execPath, ['scripts/security/portscan.mjs', '127.0.0.1', `${port}-${port}`],
    { env: { ...process.env, SCAN_TIMEOUT_MS: '100' } }, (error, stdout) => error ? reject(error) : resolve(stdout.trim())));
  await new Promise(resolve => setTimeout(resolve, 1500));
  const server = await listen(port);
  try { assert.equal(await scan, String(port)); } finally { server.close(); }
});
