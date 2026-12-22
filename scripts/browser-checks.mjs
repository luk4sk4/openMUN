// Runs every check that needs Chromium (scripts/*.browser.mjs) against one shared app: starting
// the backend and Vite is most of the time and memory of each. Alone, a check starts its own:
//
//   npm run test:browser                          all of them
//   node scripts/browser-checks.mjs dialogs       those whose name contains "dialogs"
//   node scripts/dialogs.browser.mjs              one, with its own app
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { startApp } from './support/app.mjs';

const wanted = process.argv.slice(2);
const files = readdirSync('scripts').filter(f => f.endsWith('.browser.mjs') && (!wanted.length || wanted.some(w => f.includes(w))));
if (!files.length) { console.error(`No browser check matches: ${wanted.join(' ')}`); process.exit(1); }

const app = await startApp();
await app.browser.close();
const child = spawn(process.execPath, ['--test', '--test-concurrency=2', ...files.map(f => `scripts/${f}`)], {
  stdio: 'inherit',
  env: { ...process.env, OPENMUN_TEST_APP: app.url }
});
const code = await new Promise(resolve => child.once('exit', c => resolve(c ?? 1)));
await app.close();
process.exit(code);
