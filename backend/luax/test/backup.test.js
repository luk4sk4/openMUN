// The daily backup script (deploy/openmun-backup.sh) against a stand-in for `docker`, so every way
// it can fail runs anywhere. That a real copy restores is proved on LUAX with
// scripts/security/backup-drill.sh --copy (docs/COPIAS_DE_SEGURIDAD.md).
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');

const windows = process.platform === 'win32';
// On Windows a bare `bash` may be WSL's: use the one that comes with Git.
const bash = windows
  ? path.join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash.exe')
  : 'bash';
const script = path.join(__dirname, '../deploy/openmun-backup.sh');

const fakeDocker = `#!/usr/bin/env bash
case "$*" in
  *pg_dump*) [ "$FAKE" != dump-fails ] || { echo "connection refused" >&2; exit 1; }; echo "dump: $*" ;;
  *--list*) cat >/dev/null; [ "$FAKE" = empty-database ] || echo "3390; 0 16402 TABLE DATA public conferencias openmun_admin" ;;
  *pg_restore*) cat >/dev/null; [ "$FAKE" != cut-dump ] || { echo "could not read from input file: end of file" >&2; exit 1; } ;;
  *) echo "unexpected: docker $*" >&2; exit 1 ;;
esac
`;

// A copy's name: its UTC time without separators.
const nameOf = daysAgo => new Date(Date.now() - daysAgo * 86_400_000).toISOString().replace(/[-:]|\.\d+/g, '');
const conference = '0b9df1de-3f3c-4a55-9f7c-0d5a8ad0a001';

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openmun-backup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const [bin, documents, backups] = ['bin', 'documentos', 'daily'].map(name => path.join(root, name));
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'docker'), fakeDocker, { mode: 0o755 });
  if (windows) fs.writeFileSync(path.join(bin, 'flock'), '#!/bin/sh\n');
  fs.mkdirSync(path.join(documents, conference), { recursive: true });
  fs.mkdirSync(path.join(documents, '.tmp'));
  fs.writeFileSync(path.join(documents, conference, 'guide'), 'study guide');
  fs.writeFileSync(path.join(documents, '.tmp', 'upload-half'), 'half an upload');
  const run = (settings = {}, ...args) => new Promise((resolve, reject) => {
    const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, BACKUP_DIR: backups, DOCUMENTS_DIR: documents, MIN_FREE_MB: '1', ...settings };
    execFile(bash, [script, ...args], { env }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') reject(error);
      else resolve({ status: error ? error.code : 0, stdout, stderr });
    });
  });
  const copies = () => fs.readdirSync(backups).filter(name => /^\d{8}T\d{6}Z$/.test(name)).sort();
  // An older copy, as an earlier run would have left it.
  const addCopy = daysAgo => {
    const name = nameOf(daysAgo);
    const folder = path.join(backups, name, 'documentos', conference);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'guide'), 'study guide');
    return name;
  };
  return { documents, backups, run, copies, addCopy };
}

describe('daily backup', { concurrency: 4 }, () => {
  test('a copy holds the dump and the finished documents, readable only by their owner', async t => {
    const { backups, run, copies } = setup(t);
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    const [name] = copies();
    const copy = path.join(backups, name);
    assert.deepEqual(fs.readdirSync(copy).sort(), ['SHA256SUMS', 'documentos', 'openmun.dump']);
    assert.match(fs.readFileSync(path.join(copy, 'openmun.dump'), 'utf8'), /pg_dump -U openmun_admin -d openmun -Fc/);
    assert.match(fs.readFileSync(path.join(copy, 'SHA256SUMS'), 'utf8'), /^[0-9a-f]{64} .openmun\.dump\n$/);
    assert.deepEqual(fs.readdirSync(path.join(copy, 'documentos')), [conference], 'unfinished uploads stay out');
    assert.equal(fs.readFileSync(path.join(copy, 'documentos', conference, 'guide'), 'utf8'), 'study guide');
    if (windows) return; // NTFS has no such modes.
    const mode = (...parts) => (fs.statSync(path.join(copy, ...parts)).mode & 0o777).toString(8);
    for (const file of ['openmun.dump', 'SHA256SUMS', `documentos/${conference}/guide`]) assert.equal(mode(file), '600', file);
    for (const folder of ['', 'documentos', `documentos/${conference}`]) assert.equal(mode(folder), '700', folder || 'the copy');
  });

  test('a document the previous copy has takes no extra space, and never shares the live file', async t => {
    const { documents, backups, run, copies, addCopy } = setup(t);
    const previous = addCopy(1);
    fs.writeFileSync(path.join(documents, conference, 'paper'), 'position paper');
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /2 documents \(1 new\)/);
    const inode = file => fs.statSync(file, { bigint: true }).ino;
    const inCopy = (copy, file) => path.join(backups, copy, 'documentos', conference, file);
    const latest = copies().at(-1);
    assert.equal(inode(inCopy(latest, 'guide')), inode(inCopy(previous, 'guide')));
    for (const file of ['guide', 'paper']) assert.notEqual(inode(inCopy(latest, file)), inode(path.join(documents, conference, file)));
  });

  const failures = [
    ['the dump fails', { FAKE: 'dump-fails' }, /dumping database openmun/],
    ['the dump has its data cut off', { FAKE: 'cut-dump' }, /checking that the dump can be read/],
    ['the dump has no conferences table', { FAKE: 'empty-database' }, /checking that the dump can be read/],
    ['the documents folder is gone', { DOCUMENTS_DIR: '/nowhere/documentos' }, /reading the documents in \/nowhere/],
    ['the disk is nearly full', { MIN_FREE_MB: '999999999' }, /checking free disk space/]
  ];
  for (const [name, settings, reason] of failures) {
    test(`when ${name} the run fails in sight and deletes nothing`, async t => {
      const { backups, run, copies, addCopy } = setup(t);
      // Ten copies, all past retention: only a good run may delete any.
      const old = Array.from({ length: 10 }, (_, day) => addCopy(50 - day));
      const failed = await run(settings);
      assert.equal(failed.status, 1);
      assert.match(failed.stderr, reason);
      assert.deepEqual(copies(), old);
      assert.deepEqual(fs.readdirSync(backups).filter(entry => entry.startsWith('.partial')), []);
      assert.match(fs.readFileSync(path.join(backups, 'FAILED.txt'), 'utf8'), reason);
      const status = await run({}, '--status');
      assert.equal(status.status, 1);
      assert.match(status.stdout, reason);
      // The next good run clears the warning.
      assert.equal((await run()).status, 0);
      assert.equal((await run({}, '--status')).status, 0);
    });
  }

  test('retention deletes copies past 30 days, keeps the newest seven and touches nothing else', async t => {
    const { backups, run, copies, addCopy } = setup(t);
    const [, , recent] = [addCopy(45), addCopy(31), addCopy(29)];
    const others = Array.from({ length: 6 }, (_, day) => addCopy(20 - day));
    fs.mkdirSync(path.join(backups, 'cutover-production.KnJrLkyY'));
    fs.writeFileSync(path.join(backups, 'pre-final.dump'), 'made by hand');
    assert.equal((await run()).status, 0);
    assert.deepEqual(copies().slice(0, -1), [recent, ...others]);
    assert.ok(fs.existsSync(path.join(backups, 'cutover-production.KnJrLkyY')));
    assert.ok(fs.existsSync(path.join(backups, 'pre-final.dump')));

    const few = setup(t);
    const stale = [60, 50, 40].map(few.addCopy);
    assert.equal((await few.run()).status, 0);
    assert.deepEqual(few.copies().slice(0, -1), stale, 'after weeks of failures the old copies are still worth keeping');
  });

  test('--status fails when there is no copy or the last one is old', async t => {
    const { run, addCopy } = setup(t);
    const status = () => run({}, '--status');
    const none = await status();
    assert.equal(none.status, 1);
    assert.match(none.stdout, /there is no copy/);
    addCopy(2);
    const old = await status();
    assert.equal(old.status, 1);
    assert.match(old.stdout, /the last copy is old/);
    addCopy(1);
    assert.equal((await status()).status, 0);
  });
});
