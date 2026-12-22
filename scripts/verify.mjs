#!/usr/bin/env node
// The verification gate (npm run verify): lint, frontend tests, build and backend suite, side by
// side. Every part always runs to the end and prints its output in one block, so a failure in one
// never hides another. Exit code 0 only when all of them pass.
//
//   node scripts/verify.mjs                 everything
//   node scripts/verify.mjs lint test:web   only those parts
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PARTS = {
  lint: 'npm run lint',
  'test:web': 'npm run test:web',
  build: 'npm run build',
  backend: 'npm --prefix backend/luax test'
};

const asked = process.argv.slice(2);
const unknown = asked.filter(name => !PARTS[name]);
if (unknown.length) {
  console.error(`Unknown part: ${unknown.join(', ')}. Parts: ${Object.keys(PARTS).join(', ')}`);
  process.exit(2);
}

const run = name => new Promise(resolve => {
  const started = Date.now();
  const output = [];
  const child = spawn(PARTS[name], { cwd: root, shell: true });
  child.stdout.on('data', chunk => output.push(chunk));
  child.stderr.on('data', chunk => output.push(chunk));
  child.once('error', error => { output.push(Buffer.from(String(error))); resolve({ name, ok: false, seconds: 0 }); });
  child.once('close', code => {
    const seconds = Math.round((Date.now() - started) / 1000);
    process.stdout.write(`\n===== ${name} =====\n${Buffer.concat(output).toString()}`);
    resolve({ name, ok: code === 0, seconds });
  });
});

const results = await Promise.all((asked.length ? asked : Object.keys(PARTS)).map(run));
console.log('\n===== verify =====');
for (const { name, ok, seconds } of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${seconds} s)`);
process.exit(results.every(result => result.ok) ? 0 : 1);
