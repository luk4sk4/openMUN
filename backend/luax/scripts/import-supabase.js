// Imports the cloud saves ("Guardar en la nube") from a Supabase export into the OpenMUN database:
// auth users → cuentas_nube (bcrypt hash kept; the first sign-in rewrites it as scrypt),
// public.conferences → account names, public.committees → comites_nube.
//
//   node scripts/import-supabase.js <export.json> [--since <ISO date>] [--exclude <email>]... [--dry-run]
//
// Run it from a release directory: it uses that release's .env database settings (the application
// role is enough). The export holds password hashes: keep it private (chmod 600) and delete it after.
// The export's shape and how to obtain it are in docs/MIGRACION_LUAX.md («Guardado en la nube»).
//
// Safe to repeat. Accounts already here are left as they are (their password may already be scrypt);
// a committee is written only when the export's copy is newer than the one here, so a second pass
// after the switch brings what old browsers still saved to Supabase without undoing newer saves made
// here. --since limits that second pass to committees changed since the given moment. Deletions
// made in Supabase after the first pass are not carried over.
//
// It prints counts only, never names, data or hashes.
const { readFileSync } = require('node:fs');
const path = require('node:path');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bcryptPattern = /^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$/;
const keyPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const domain = '@internal.app';

// Accepts the object itself, or what the Supabase SQL editor downloads: one row whose only column
// holds the object (as JSON or as text).
function readExport(value) {
  let data = value;
  if (Array.isArray(data) && data.length === 1 && data[0] && typeof data[0] === 'object') data = Object.values(data[0])[0];
  if (typeof data === 'string') data = JSON.parse(data);
  if (!data || typeof data !== 'object' || !['users', 'conferences', 'committees'].every(key => Array.isArray(data[key]))) {
    throw new Error('The export must hold the arrays users, conferences and committees');
  }
  return data;
}

function time(value, fallback) {
  if (value == null) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error('Invalid date in the export');
  return parsed.toISOString();
}

async function importSupabase(db, source, { since = null, exclude = [], dryRun = false, now = new Date().toISOString() } = {}) {
  const data = readExport(source);
  const sinceTime = since ? time(since) : null;
  const skipped = new Set(exclude.map(email => String(email).toLowerCase()));
  const names = new Map(data.conferences.map(row => [String(row.id), row.name]));
  const report = {
    cuentas: { nuevas: 0, yaEstaban: 0, conflictos: 0, omitidas: 0 },
    comites: { nuevos: 0, actualizados: 0, sinCambios: 0, anteriores: 0, omitidos: 0 }
  };

  const accounts = [];
  for (const user of data.users) {
    const email = String(user?.email || '').toLowerCase();
    const key = email.endsWith(domain) ? email.slice(0, -domain.length) : '';
    if (skipped.has(email) || user?.deleted_at || !uuidPattern.test(String(user?.id)) || !keyPattern.test(key) ||
        key.length > 255 || !bcryptPattern.test(String(user?.encrypted_password))) {
      report.cuentas.omitidas++;
      continue;
    }
    const name = typeof names.get(String(user.id)) === 'string' && names.get(String(user.id)).trim()
      ? names.get(String(user.id)).trim().slice(0, 255) : key;
    accounts.push({ id: String(user.id).toLowerCase(), key, name, hash: user.encrypted_password,
      created: time(user.created_at, now) });
  }

  // Each account's latest committee change, so a retention rule counts from it and not from the import.
  const latest = new Map();
  for (const row of data.committees) {
    const account = String(row?.conference_id || '').toLowerCase();
    const changed = time(row?.updated_at, null);
    if (changed && (!latest.has(account) || latest.get(account) < changed)) latest.set(account, changed);
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const owners = new Map();
    for (const account of accounts) {
      const last = [account.created, latest.get(account.id)].filter(Boolean).sort().at(-1);
      const inserted = await client.query(`INSERT INTO cuentas_nube(id,clave,nombre,password_hash,creado_en,ultimo_cambio)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
      [account.id, account.key, account.name, account.hash, account.created, last]);
      if (inserted.rowCount) {
        report.cuentas.nuevas++;
        owners.set(account.id, account.id);
        continue;
      }
      const existing = (await client.query('SELECT id FROM cuentas_nube WHERE id=$1', [account.id])).rows[0];
      if (existing) {
        report.cuentas.yaEstaban++;
        owners.set(account.id, account.id);
        if (latest.get(account.id)) {
          await client.query('UPDATE cuentas_nube SET ultimo_cambio=GREATEST(ultimo_cambio,$2) WHERE id=$1', [account.id, latest.get(account.id)]);
        }
      } else {
        // The same name was registered here with another account: leave both as they are.
        report.cuentas.conflictos++;
      }
    }

    for (const row of data.committees) {
      const owner = owners.get(String(row?.conference_id || '').toLowerCase());
      const name = typeof row?.name === 'string' ? row.name.trim().slice(0, 255) : '';
      const changed = time(row?.updated_at, now);
      if (!owner || !name || !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
        report.comites.omitidos++;
        continue;
      }
      if (sinceTime && changed < sinceTime) {
        report.comites.anteriores++;
        continue;
      }
      const text = JSON.stringify(row.data);
      const id = uuidPattern.test(String(row.id)) ? String(row.id).toLowerCase() : null;
      await client.query('SAVEPOINT committee');
      try {
        const result = await client.query(`INSERT INTO comites_nube(id,cuenta_id,nombre,datos,tamano,actualizado_en)
          VALUES(COALESCE($1::uuid, gen_random_uuid()),$2,$3,$4::jsonb,$5,$6)
          ON CONFLICT (cuenta_id,nombre) DO UPDATE SET datos=EXCLUDED.datos, tamano=EXCLUDED.tamano, actualizado_en=EXCLUDED.actualizado_en
          WHERE comites_nube.actualizado_en < EXCLUDED.actualizado_en
          RETURNING (xmax = 0) AS inserted`, [id, owner, name, text, Buffer.byteLength(text), changed]);
        await client.query('RELEASE SAVEPOINT committee');
        if (!result.rowCount) report.comites.sinCambios++;
        else if (result.rows[0].inserted) report.comites.nuevos++;
        else report.comites.actualizados++;
      } catch (error) {
        // A character PostgreSQL cannot keep in jsonb (U+0000), or an id already used by another save.
        if (!['22P05', '23505'].includes(error.code)) throw error;
        await client.query('ROLLBACK TO SAVEPOINT committee');
        report.comites.omitidos++;
      }
    }
    await client.query(dryRun ? 'ROLLBACK' : 'COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return report;
}

function parseArguments(argv) {
  const options = { file: null, since: null, exclude: [], dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--since') options.since = argv[++i];
    else if (arg === '--exclude') options.exclude.push(argv[++i]);
    else if (arg === '--dry-run') options.dryRun = true;
    else if (!arg.startsWith('--') && !options.file) options.file = arg;
    else throw new Error('Unknown argument: ' + arg);
  }
  if (!options.file) throw new Error('Usage: node scripts/import-supabase.js <export.json> [--since <ISO date>] [--exclude <email>]... [--dry-run]');
  if (options.since) time(options.since);
  return options;
}

if (require.main === module) {
  try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch {}
  const { Pool, databaseConfig } = require('../src/config/db');
  const { checkReadiness } = require('../src/db/init');
  let pool;
  (async () => {
    const options = parseArguments(process.argv.slice(2));
    const source = JSON.parse(readFileSync(options.file, 'utf8'));
    pool = new Pool({ ...databaseConfig(), statement_timeout: 60_000 });
    await checkReadiness(pool);
    const report = await importSupabase(pool, source, options);
    console.log(JSON.stringify({ ...report, prueba: options.dryRun }, null, 2));
  })().catch(error => {
    console.error('Supabase import failed:', error.code || error.message);
    process.exitCode = 1;
  }).finally(() => pool?.end());
}

module.exports = { importSupabase, readExport, parseArguments };
