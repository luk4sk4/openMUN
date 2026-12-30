// Database invariants of OpenMUN, checked read-only in one consistent snapshot.
//
//   node scripts/check-integrity.js [--env <path to .env>] [--hash]
//
// Reads the database settings and DOCUMENTS_DIR from .env the way server.js does (the release's own
// .env with --env), prints { violations, warnings } as JSON and exits 1 when there are violations.
// --hash also compares every document file with its stored SHA-256 (reads every file).
//
// Violations are states the server never produces and cannot work around: orphans, a record whose
// committee belongs to another conference, a document whose file is gone, a debate state the server
// would refuse to open, an old schema, a sequence behind its table. Warnings are states that heal on
// their own (data past retention, which cleanup removes hourly; files the hourly sweep removes).
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { schemaVersion } = require('../src/db/init');
const { publicState } = require('../src/services/committeeState');
const { chairOnlyState } = require('../src/realtime/live');
const { CHAIR_ONLY_KEYS } = require('../src/shared/debate.mjs');

const examples = 20;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tempPattern = /^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// The sweep deletes files untouched for an hour and runs hourly, so a file may wait up to two.
const sweepGrace = 2 * 60 * 60 * 1000;

// Child column → parent table, for every reference in the schema (src/db/*.sql). Some columns are
// nullable on purpose (a notice or a conference's own rules have no committee); `required` ones may not be null either.
const references = [
  { table: 'comites', column: 'conferencia_id', parent: 'conferencias', required: true },
  { table: 'resoluciones', column: 'comite_id', parent: 'comites', required: true },
  { table: 'notas_intervenciones', column: 'comite_id', parent: 'comites', required: true },
  { table: 'mensajes', column: 'conferencia_id', parent: 'conferencias', required: true },
  { table: 'mensajes', column: 'comite_id', parent: 'comites' },
  { table: 'checklist_staff', column: 'conferencia_id', parent: 'conferencias', required: true },
  { table: 'checklist_staff', column: 'comite_id', parent: 'comites' },
  { table: 'perfiles', column: 'conferencia_id', parent: 'conferencias', required: true },
  { table: 'perfiles', column: 'comite_id', parent: 'comites' },
  { table: 'sesiones', column: 'conferencia_id', parent: 'conferencias' },
  { table: 'sesiones', column: 'comite_id', parent: 'comites' },
  { table: 'sesiones', column: 'perfil_id', parent: 'perfiles' },
  { table: 'sesiones', column: 'cuenta_nube_id', parent: 'cuentas_nube' },
  { table: 'documentos', column: 'conferencia_id', parent: 'conferencias', required: true },
  { table: 'documentos', column: 'comite_id', parent: 'comites' },
  { table: 'comites_nube', column: 'cuenta_id', parent: 'cuentas_nube', required: true },
  { table: 'acciones_debate', column: 'comite_id', parent: 'comites', required: true }
];
// Tables whose rows name both a conference and one of its committees: they must agree.
const committeeScoped = ['mensajes', 'checklist_staff', 'perfiles', 'sesiones', 'documentos'];
const keyOf = { sesiones: 'token_hash', acciones_debate: 'revision' };

const retention = [
  { check: 'retention:conference', sql: `SELECT id FROM conferencias WHERE (COALESCE(ultimo_cambio, creado_en) AT TIME ZONE 'UTC')
    + INTERVAL '1 year' <= statement_timestamp() AT TIME ZONE 'UTC'` },
  { check: 'retention:message', sql: `SELECT id FROM mensajes WHERE (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month'
    <= statement_timestamp() AT TIME ZONE 'UTC'` },
  { check: 'retention:resolution-draft', sql: `SELECT id FROM documentos WHERE tipo='resolucion' AND estado='borrador'
    AND (actualizado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'` },
  { check: 'retention:cloud-save', sql: `SELECT id FROM comites_nube WHERE (actualizado_en AT TIME ZONE 'UTC') + INTERVAL '1 year'
    <= statement_timestamp() AT TIME ZONE 'UTC'` },
  { check: 'retention:cloud-account', sql: `SELECT id FROM cuentas_nube c WHERE (c.ultimo_cambio AT TIME ZONE 'UTC')
    + INTERVAL '1 year' <= statement_timestamp() AT TIME ZONE 'UTC' AND NOT EXISTS (SELECT 1 FROM comites_nube k WHERE k.cuenta_id=c.id)` },
  { check: 'expired-sessions', sql: 'SELECT token_hash AS id FROM sesiones WHERE expira_en <= statement_timestamp()' },
  // Acknowledged actions not yet in their committee's snapshot: normal for a few seconds while a room
  // is in use; after a crash, the next start applies them again and writes the snapshot.
  { check: 'debate-log-pending', table: 'acciones_debate', sql: `SELECT a.comite_id || ':' || a.revision AS id FROM acciones_debate a
    JOIN comites c ON c.id=a.comite_id WHERE a.revision > c.debate_revision ORDER BY a.comite_id, a.revision` }
];

function report() {
  const violations = [];
  const warnings = [];
  const add = (list, check, items, extra = {}) => {
    if (items.length) list.push({ check, detail: { count: items.length, examples: items.slice(0, examples), ...extra } });
  };
  return { violations, warnings, violation: (...args) => add(violations, ...args), warning: (...args) => add(warnings, ...args) };
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function checkSchema(q, out) {
  const versions = (await q('SELECT version FROM openmun_schema_versions ORDER BY version')).rows.map(row => Number(row.version));
  const expected = Array.from({ length: schemaVersion }, (_, i) => i + 1);
  if (versions.join() !== expected.join()) out.violation('schema-version', [{ found: versions, expected }]);
}

async function checkReferences(q, out, readable) {
  for (const { table, column, parent, required } of references) {
    if (!readable.has(table) || !readable.has(parent)) continue;
    const key = keyOf[table] ?? 'id';
    const rows = (await q(`SELECT c.${key} AS id, c.${column} AS value FROM ${table} c
      LEFT JOIN ${parent} p ON p.id = c.${column}
      WHERE ${required ? `c.${column} IS NULL OR ` : ''}(c.${column} IS NOT NULL AND p.id IS NULL)`)).rows;
    out.violation(`orphan:${table}.${column}`, rows);
  }
  for (const table of committeeScoped) {
    const key = keyOf[table] ?? 'id';
    const rows = (await q(`SELECT t.${key} AS id, t.conferencia_id AS "conferenceId", t.comite_id AS "committeeId",
      k.conferencia_id AS "committeeConference" FROM ${table} t JOIN comites k ON k.id = t.comite_id
      WHERE t.conferencia_id IS DISTINCT FROM k.conferencia_id
        ${table === 'sesiones' ? 'AND t.cuenta_nube_id IS NULL' : ''}`)).rows;
    out.violation(`conference-mismatch:${table}`, rows);
  }
  out.violation('conference-mismatch:sesiones.perfil_id', (await q(`SELECT s.token_hash AS id, s.conferencia_id AS "conferenceId",
    p.conferencia_id AS "profileConference" FROM sesiones s JOIN perfiles p ON p.id = s.perfil_id
    WHERE s.conferencia_id IS DISTINCT FROM p.conferencia_id`)).rows);
  out.violation('session-owner', (await q(`SELECT token_hash AS id FROM sesiones
    WHERE (conferencia_id IS NULL) = (cuenta_nube_id IS NULL)`)).rows);
}

// Every stored debate state must open the way the server opens it (src/realtime/live.js, storedState):
// a state it refuses keeps the committee closed.
async function checkDebateStates(q, out) {
  const unreadable = [];
  let after = '';
  for (;;) {
    const rows = (await q(`SELECT id, estado_debate, private_state,
      jsonb_build_object(${CHAIR_ONLY_KEYS.map(key => `'${key}',private_state->'${key}'`).join(',')}) AS chair_only
      FROM comites WHERE id > $1 ORDER BY id LIMIT 100`, [after])).rows;
    for (const row of rows) {
      const problems = [];
      const stored = row.estado_debate;
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)) problems.push('estado_debate is not an object');
      else if (stored.version === 2 && (!stored.state || typeof stored.state !== 'object' || Array.isArray(stored.state))) {
        problems.push('estado_debate.state is not an object');
      } else {
        try { publicState(stored.state || stored, { limit: false }); } catch (error) { problems.push('estado_debate: ' + error.message); }
      }
      if (!row.private_state || typeof row.private_state !== 'object' || Array.isArray(row.private_state)) {
        problems.push('private_state is not an object');
      } else {
        try { chairOnlyState(row.chair_only, { limit: false }); } catch (error) { problems.push('private_state: ' + error.message); }
      }
      if (problems.length) unreadable.push({ id: row.id, problems });
    }
    if (rows.length < 100) break;
    after = rows.at(-1).id;
  }
  out.violation('debate-state-unreadable', unreadable);
}

async function checkSequences(q, out, readable) {
  const columns = (await q(`SELECT table_name AS "table", column_name AS "column",
      pg_get_serial_sequence(quote_ident(table_name), column_name) AS sequence
    FROM information_schema.columns WHERE table_schema='public' AND column_default LIKE 'nextval(%'`)).rows;
  const behind = [];
  for (const { table, column, sequence } of columns) {
    if (!sequence || !readable.has(table)) continue;
    const [schema, name] = sequence.split('.');
    const max = (await q(`SELECT max(${column})::text AS max FROM ${table}`)).rows[0].max;
    // last_value is null when the sequence was never used (or this role may not read it).
    const seq = (await q('SELECT last_value::text AS last FROM pg_sequences WHERE schemaname=$1 AND sequencename=$2', [schema, name])).rows[0];
    if (max !== null && (seq?.last == null || BigInt(seq.last) < BigInt(max))) {
      behind.push({ sequence, lastValue: seq?.last ?? null, maxId: max, table });
    }
  }
  out.violation('sequence-behind', behind);
}

// Each document row has its file (with its size, and hash with --hash); each file has its row.
async function checkDocuments(q, out, documentsDir, { hash = false, now = Date.now() } = {}) {
  const rows = (await q('SELECT id, conferencia_id, archivo, tamano, sha256 FROM documentos ORDER BY conferencia_id, archivo')).rows;
  if (!documentsDir) {
    if (rows.length) out.warning('documents-not-checked', [{ reason: 'DOCUMENTS_DIR is not set', rows: rows.length }]);
    return;
  }
  const missing = [];
  const wrong = [];
  const known = new Map();
  for (const row of rows) {
    known.set(row.conferencia_id + '/' + row.archivo, row);
    const file = path.join(documentsDir, row.conferencia_id, row.archivo);
    try {
      const stats = await fs.stat(file);
      if (stats.size !== Number(row.tamano)) wrong.push({ id: row.id, file: row.conferencia_id + '/' + row.archivo, size: stats.size, stored: Number(row.tamano) });
      else if (hash && await sha256(file) !== row.sha256) wrong.push({ id: row.id, file: row.conferencia_id + '/' + row.archivo, problem: 'sha256' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.push({ id: row.id, file: row.conferencia_id + '/' + row.archivo });
    }
  }
  out.violation('document-file-missing', missing);
  out.violation('document-file-differs', wrong);

  const stale = [];
  const recent = [];
  const temp = [];
  let folders = [];
  try {
    folders = await fs.readdir(documentsDir, { withFileTypes: true });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  for (const folder of folders) {
    if (!folder.isDirectory()) continue;
    const dir = path.join(documentsDir, folder.name);
    for (const name of await fs.readdir(dir)) {
      const stats = await fs.stat(path.join(dir, name)).catch(() => null);
      if (!stats?.isFile()) continue;
      const age = now - stats.mtimeMs;
      if (folder.name === '.tmp') {
        if (tempPattern.test(name) && age > sweepGrace) temp.push({ file: '.tmp/' + name, minutes: Math.round(age / 60000) });
        continue;
      }
      if (!uuidPattern.test(name) || known.has(folder.name + '/' + name)) continue;
      (age > sweepGrace ? stale : recent).push({ file: folder.name + '/' + name, minutes: Math.round(age / 60000) });
    }
  }
  out.violation('document-file-orphan', stale);
  out.warning('document-file-awaiting-sweep', recent);
  out.warning('upload-temp-files', temp);
}

async function checkIntegrity(db, { documentsDir, hash = false, now } = {}) {
  const out = report();
  // One snapshot for every check, and no write can happen through it.
  const client = db.connect ? await db.connect() : db;
  const q = (sql, params) => client.query(sql, params);
  try {
    await q('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // The application role cannot read every table (the unused legacy resoluciones): checks that
    // need one it cannot read are skipped and the table is listed as a warning.
    const tables = (await q("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(row => row.tablename);
    const readable = new Set();
    for (const table of tables) {
      const { ok } = (await q("SELECT has_table_privilege(current_user, 'public.' || quote_ident($1), 'SELECT') AS ok", [table])).rows[0];
      if (ok) readable.add(table);
    }
    out.warning('not-readable', tables.filter(table => !readable.has(table)));
    await checkSchema(q, out);
    await checkReferences(q, out, readable);
    await checkDebateStates(q, out);
    await checkSequences(q, out, readable);
    await checkDocuments(q, out, documentsDir, { hash, now });
    for (const { check, sql, table } of retention) {
      if (!table || readable.has(table)) out.warning(check, (await q(sql)).rows.map(row => row.id));
    }
    const counts = {};
    for (const table of ['conferencias', 'comites', 'perfiles', 'sesiones', 'mensajes', 'checklist_staff', 'notas_intervenciones',
      'resoluciones', 'documentos', 'cuentas_nube', 'comites_nube', 'acciones_debate'].filter(name => readable.has(name))) {
      counts[table] = Number((await q(`SELECT count(*)::text AS n FROM ${table}`)).rows[0].n);
    }
    return { violations: out.violations, warnings: out.warnings, counts };
  } finally {
    await q('ROLLBACK').catch(() => {});
    client.release?.();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const envAt = args.indexOf('--env');
  try { process.loadEnvFile(envAt >= 0 ? args[envAt + 1] : undefined); } catch {}
  const { Pool, databaseConfig } = require('../src/config/db');
  const db = new Pool({ ...databaseConfig(), max: 1, statement_timeout: 120_000 });
  checkIntegrity(db, { documentsDir: process.env.DOCUMENTS_DIR, hash: args.includes('--hash') }).then(result => {
    console.log(JSON.stringify({ database: process.env.DB_NAME, ...result }, null, 2));
    process.exitCode = result.violations.length ? 1 : 0;
  }).catch(error => {
    console.error('Integrity check failed to run:', error.code || error.message);
    process.exitCode = 2;
  }).finally(() => db.end());
}

module.exports = { checkIntegrity, references };
