try { process.loadEnvFile(); } catch {}
const { Pool, databaseConfig } = require('../config/db');
const { hashPin, id, newPin } = require('../services/auth');
const { checkReadiness } = require('./init');

const updates = {
  admin: 'UPDATE conferencias SET pin_admin=$2 WHERE id=$1',
  access: 'UPDATE conferencias SET pin_acceso=$2 WHERE id=$1',
  chair: 'UPDATE comites SET pin_mesa=$2 WHERE id=$1'
};

// Sessions opened with the old shared PIN stop working with it: sessions live in PostgreSQL and
// survive a restart, so they are deleted in the same transaction. Profile sessions are kept.
const revocations = {
  admin: "DELETE FROM sesiones WHERE conferencia_id=$1 AND rol='org' AND perfil_id IS NULL",
  access: "DELETE FROM sesiones WHERE conferencia_id=$1 AND rol IN ('observer','delegate') AND perfil_id IS NULL",
  chair: "DELETE FROM sesiones WHERE comite_id=$1 AND rol='chair' AND perfil_id IS NULL"
};

// Returns how many sessions were closed.
async function rotatePins(db, entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('Expected an array of credential changes');
  const changes = new Set();
  let closed = 0;
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(485714004)');
    await checkReadiness(client);
    for (const entry of entries) {
      const { target, pin } = entry;
      const key = id(entry.id);
      if (!Object.hasOwn(updates, target) || changes.has(target + ':' + key)) {
        throw new Error('Invalid or duplicate credential change');
      }
      changes.add(target + ':' + key);
      const rule = { admin: 'org', chair: 'chair' }[target];
      const verifier = pin === null && target !== 'admin' ? null : await hashPin(rule ? newPin(pin, rule) : pin);
      if (!(await client.query(updates[target], [key, verifier])).rowCount) throw new Error('Credential target not found');
      closed += (await client.query(revocations[target], [key])).rowCount;
    }
    await client.query('COMMIT');
    return closed;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  async function main() {
    if (process.stdin.isTTY) throw new Error('Provide credential changes via private standard input');
    if (Buffer.byteLength(process.env.PIN_PEPPER || '') < 32) throw new Error('PIN_PEPPER must be at least 32 bytes');
    let input = '';
    for await (const chunk of process.stdin) {
      input += chunk;
      if (input.length > 1_000_000) throw new Error('Credential change list too large');
    }
    const db = new Pool(databaseConfig({ ...process.env,
      DB_USER: process.env.MIGRATION_DB_USER,
      DB_PASSWORD: process.env.MIGRATION_DB_PASSWORD
    }));
    try {
      const closed = await rotatePins(db, JSON.parse(input));
      console.log('Credential rotation committed; sessions closed:', closed);
    } finally {
      await db.end();
    }
  }
  main().catch(error => {
    // Validation messages (e.g. a PIN that is too short) never contain the PIN itself.
    console.error('Credential rotation failed:', error.public ? error.message : error.code || error.name);
    process.exitCode = 1;
  });
}

module.exports = { rotatePins };
