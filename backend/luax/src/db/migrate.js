try { process.loadEnvFile(); } catch {}
const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool, databaseConfig } = require('../config/db');
const { hashPin } = require('../services/auth');

// upTo stops after that version (tests use it to build an older schema and then migrate it).
async function migrate(pool, { upTo = Infinity } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(485714004)');
    await client.query('CREATE TABLE IF NOT EXISTS openmun_schema_versions (version integer PRIMARY KEY)');
    const result = await client.query('SELECT version FROM openmun_schema_versions');
    const applied = new Set(result.rows.map(row => row.version));
    const due = version => !applied.has(version) && version <= upTo;
    if ([...applied].some(version => ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(version))) throw new Error('Unknown schema version');
    if (due(1)) {
      const sql = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO openmun_schema_versions VALUES (1)');
    }
    if (due(2)) {
      if (Buffer.byteLength(process.env.PIN_PEPPER || '') < 32) throw new Error('PIN_PEPPER must be at least 32 bytes');
      await client.query(`
        ALTER TABLE conferencias ALTER COLUMN pin_admin TYPE text, ALTER COLUMN pin_acceso TYPE text;
        ALTER TABLE comites ALTER COLUMN pin_mesa TYPE text;
        ALTER TABLE comites ADD COLUMN debate_revision bigint NOT NULL DEFAULT 0;
        ALTER TABLE mensajes ADD COLUMN tipo_aviso text, ADD COLUMN motivo_moderacion text;
      `);
      const conferences = await client.query('SELECT id, pin_admin, pin_acceso FROM conferencias');
      for (const row of conferences.rows) {
        await client.query('UPDATE conferencias SET pin_admin=$2, pin_acceso=$3 WHERE id=$1', [
          row.id, await hashPin(row.pin_admin), row.pin_acceso ? await hashPin(row.pin_acceso) : null
        ]);
      }
      const committees = await client.query('SELECT id, pin_mesa FROM comites WHERE pin_mesa IS NOT NULL');
      for (const row of committees.rows) {
        await client.query('UPDATE comites SET pin_mesa=$2 WHERE id=$1', [
          row.id, row.pin_mesa ? await hashPin(row.pin_mesa) : null
        ]);
      }
      await client.query(`
        ALTER TABLE conferencias ADD CHECK (pin_admin ~ '^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$'),
          ADD CHECK (pin_acceso ~ '^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$');
        ALTER TABLE comites ADD CHECK (pin_mesa ~ '^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$');
        INSERT INTO openmun_schema_versions VALUES (2);
      `);
    }
    if (due(3)) {
      await client.query(await fs.readFile(path.join(__dirname, 'retention.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (3)');
    }
    if (due(4)) {
      await client.query(await fs.readFile(path.join(__dirname, 'compatibility.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (4)');
    }
    if (due(5)) {
      await client.query(`
        ALTER TABLE mensajes ADD COLUMN backup_id uuid NOT NULL DEFAULT gen_random_uuid();
        CREATE UNIQUE INDEX mensajes_comite_backup_id ON mensajes(comite_id,backup_id) WHERE comite_id IS NOT NULL;
        CREATE INDEX mensajes_comite_historial ON mensajes(conferencia_id,comite_id,creado_en,id)
          WHERE comite_id IS NOT NULL AND (tipo_aviso IS NULL OR tipo_aviso='room_announcement');
        INSERT INTO openmun_schema_versions VALUES (5);
      `);
    }
    if (due(6)) {
      await client.query(await fs.readFile(path.join(__dirname, 'profiles.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (6)');
    }
    if (due(7)) {
      await client.query(await fs.readFile(path.join(__dirname, 'documents.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (7)');
    }
    if (due(8)) {
      await client.query(await fs.readFile(path.join(__dirname, 'cloud.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (8)');
    }
    if (due(9)) {
      await client.query(await fs.readFile(path.join(__dirname, 'debate-log.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (9)');
    }
    if (due(10)) {
      await client.query(await fs.readFile(path.join(__dirname, 'faculty.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (10)');
    }
    if (due(11)) {
      await client.query(await fs.readFile(path.join(__dirname, 'crisis.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (11)');
    }
    if (due(12)) {
      await client.query(await fs.readFile(path.join(__dirname, 'document-visibility.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (12)');
    }
    if (due(13)) {
      await client.query(await fs.readFile(path.join(__dirname, 'notices-index.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (13)');
    }
    if (due(14)) {
      await client.query(await fs.readFile(path.join(__dirname, 'foreign-key-indexes.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (14)');
    }
    if (due(15)) {
      await client.query(await fs.readFile(path.join(__dirname, 'endorsements.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (15)');
    }
    if (due(16)) {
      await client.query(await fs.readFile(path.join(__dirname, 'received-papers.sql'), 'utf8'));
      await client.query('INSERT INTO openmun_schema_versions VALUES (16)');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  const pool = new Pool(databaseConfig({ ...process.env,
    DB_USER: process.env.MIGRATION_DB_USER,
    DB_PASSWORD: process.env.MIGRATION_DB_PASSWORD
  }));
  migrate(pool).catch(error => {
    console.error('Database migration failed:', error.code || error.message);
    process.exitCode = 1;
  }).finally(() => pool.end());
}

module.exports = { migrate };
