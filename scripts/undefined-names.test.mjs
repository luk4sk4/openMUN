// A name used and never defined (a state setter that was removed, a missing import) only fails when
// someone reaches that line. This finds it without running it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('no source file uses a name that is not defined', () => {
  const run = spawnSync(process.execPath, ['node_modules/oxlint/bin/oxlint', '-c', 'scripts/undefined-names.oxlintrc.json', '-f', 'json', 'src'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const { diagnostics, number_of_files } = JSON.parse(run.stdout);
  assert.ok(number_of_files > 100, 'the source was read');
  assert.deepEqual(diagnostics.map(d => `${d.filename}: ${d.message}`), []);
});
