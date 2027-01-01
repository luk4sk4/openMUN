// Cloud saves ("Guardar en la nube"): a Mesa keeps copies of its committee session under a cloud
// account, a name and a password separate from any conference. Signing in is HTTP (src/routes/cloud.js);
// listing, loading, saving and deleting are gateway actions (src/realtime/handlers/cloud.js).
const bcrypt = require('bcryptjs');
const { field, httpError, hashSecret, matchesPin } = require('./auth');

// A saved session is the Mesa's whole committee (debate state, speech log, motions, notes). 1.5 MB
// keeps one save inside Socket.IO's 2 MB message limit with room for the envelope; the browser
// checks the same limit before sending. 100 saves per account bound what one account can store.
const limits = Object.freeze({ bytes: 1.5 * 1024 * 1024, committees: 100, password: { min: 8, max: 128 } });

const tooLarge = () => httpError(413,
  'Esta sesión ocupa más de 1,5 MB, el máximo de un guardado en la nube. Expórtala como archivo JSON para conservarla.');
const wrongPassword = () => httpError(401, 'Nombre de conferencia o contraseña incorrectos.');

// The account name reduced to [a-z0-9-], exactly as the Supabase accounts were named
// ("MUN Madrid 2026!" → "mun-madrid-2026"): imported accounts keep signing in with the same name.
function accountKey(name) {
  const key = name.toLowerCase().trim().normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return key || 'conferencia';
}

const accountName = value => field(value, 255);

// Passwords are used exactly as typed (Supabase did not trim them either).
function passwordInput(value) {
  if (typeof value !== 'string' || !value.length || value.length > limits.password.max || value.includes('\0')) {
    throw wrongPassword();
  }
  return value;
}

function newPassword(value) {
  const { min, max } = limits.password;
  if (typeof value !== 'string' || value.length < min || !value.trim()) {
    throw httpError(400, `La contraseña debe tener al menos ${min} caracteres.`);
  }
  if (value.length > max || value.includes('\0')) throw httpError(400, `La contraseña no puede tener más de ${max} caracteres.`);
  return value;
}

const bcryptHash = /^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$/;

async function register(db, name, password, pepper) {
  try {
    const result = await db.query(`INSERT INTO cuentas_nube(clave,nombre,password_hash) VALUES($1,$2,$3)
      RETURNING id,nombre`, [accountKey(name), name, await hashSecret(password, pepper)]);
    return result.rows[0];
  } catch (error) {
    if (error.code === '23505') throw httpError(409, 'Ya existe una cuenta de conferencia con ese nombre.');
    throw error;
  }
}

// An account imported from Supabase keeps its bcrypt hash until it signs in once; that sign-in
// replaces it with scrypt (unless another sign-in already did).
async function signIn(db, name, password, pepper) {
  const account = (await db.query('SELECT id,nombre,password_hash FROM cuentas_nube WHERE clave=$1',
    [accountKey(name)])).rows[0];
  if (!account) throw wrongPassword();
  if (bcryptHash.test(account.password_hash)) {
    if (!await bcrypt.compare(password, account.password_hash)) throw wrongPassword();
    await db.query('UPDATE cuentas_nube SET password_hash=$2 WHERE id=$1 AND password_hash=$3',
      [account.id, await hashSecret(password, pepper), account.password_hash]);
  } else if (!await matchesPin(password, account.password_hash, pepper)) {
    throw wrongPassword();
  }
  return { id: account.id, nombre: account.nombre };
}

const view = row => ({ id: row.id, nombre: row.nombre, tamano: row.tamano, actualizadoEn: row.actualizado_en });

async function list(db, accountId) {
  const result = await db.query(`SELECT id,nombre,tamano,actualizado_en FROM comites_nube WHERE cuenta_id=$1
    ORDER BY actualizado_en DESC, nombre LIMIT 1000`, [accountId]);
  return result.rows.map(view);
}

async function load(db, accountId, committeeId) {
  const row = (await db.query('SELECT id,nombre,tamano,actualizado_en,datos FROM comites_nube WHERE id=$1 AND cuenta_id=$2',
    [committeeId, accountId])).rows[0];
  if (!row) throw httpError(404, 'Ese comité ya no está guardado en la nube.');
  return { ...view(row), datos: row.datos };
}

// Saving under a name already used replaces that save; a new name needs a free place. With onlyNew, a name
// already used is refused and its save stays as it was: the browser asks for it while the copy is not its
// own. The query itself decides, so of two laptops saving at once only one creates it.
async function save(db, accountId, name, data, { onlyNew = false } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw httpError(400, 'Datos de la sesión inválidos.');
  const text = JSON.stringify(data);
  const bytes = Buffer.byteLength(text);
  if (bytes > limits.bytes) throw tooLarge();
  let row;
  try {
    row = (await db.query(`WITH saved AS (
        INSERT INTO comites_nube(cuenta_id,nombre,datos,tamano)
        SELECT $1::uuid,$2::text,$3::jsonb,$4::integer
        WHERE EXISTS (SELECT 1 FROM comites_nube WHERE cuenta_id=$1::uuid AND nombre=$2::text)
          OR (SELECT count(*) FROM comites_nube WHERE cuenta_id=$1::uuid) < $5::integer
        ON CONFLICT (cuenta_id,nombre) DO ${onlyNew ? 'NOTHING'
    : 'UPDATE SET datos=EXCLUDED.datos, tamano=EXCLUDED.tamano, actualizado_en=now()'}
        RETURNING id,nombre,tamano,actualizado_en),
      touched AS (UPDATE cuentas_nube SET ultimo_cambio=now() WHERE id=$1::uuid AND EXISTS (SELECT 1 FROM saved))
      SELECT * FROM saved`, [accountId, name, text, bytes, limits.committees])).rows[0];
  } catch (error) {
    // PostgreSQL cannot store the character U+0000 inside jsonb text.
    if (error.code === '22P05') throw httpError(400, 'La sesión contiene caracteres que no se pueden guardar.');
    throw error;
  }
  if (!row) {
    // The browser tells these two apart by their text (src/services/cloudService.js).
    if (onlyNew && (await db.query('SELECT 1 FROM comites_nube WHERE cuenta_id=$1 AND nombre=$2', [accountId, name])).rows.length) {
      throw httpError(409, 'Ya hay una copia guardada con ese nombre.');
    }
    throw httpError(409, `Esta cuenta ya tiene ${limits.committees} comités guardados, el máximo. Borra alguno para guardar otro.`);
  }
  return view(row);
}

async function remove(db, accountId, committeeId) {
  const result = await db.query(`WITH gone AS (DELETE FROM comites_nube WHERE id=$1 AND cuenta_id=$2 RETURNING id),
      touched AS (UPDATE cuentas_nube SET ultimo_cambio=now() WHERE id=$2 AND EXISTS (SELECT 1 FROM gone))
    SELECT count(*)::int AS deleted FROM gone`, [committeeId, accountId]);
  return { eliminado: result.rows[0].deleted > 0 };
}

module.exports = { limits, accountKey, accountName, passwordInput, newPassword, register, signIn, list, load, save, remove };
