const { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { createBatcher } = require('./batch');

const derive = promisify(scrypt);
const sessionLifetime = 8 * 60 * 60 * 1000;
// A cloud account stays signed in on its device for 30 days after its last use, as it did with
// Supabase: a Mesa's laptop keeps saving without asking for the password every morning.
const cloudSessionLifetime = 30 * 24 * 60 * 60 * 1000;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const idPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const codeAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// public: the message is written for the person using the app and may be shown as is.
function httpError(status, message) {
  return Object.assign(new Error(message), { status, public: true });
}

function id(value) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw httpError(400, 'Identificador inválido');
  return value;
}

function uuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw httpError(400, 'Identificador inválido');
  return value;
}

function field(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) {
    throw httpError(400, 'Campo de texto inválido');
  }
  return value.trim();
}

// Nesting a request may carry. Real requests stay far below it (a committee's state is refused past
// 24 levels, see committeeState.js); deeper input makes JSON.stringify overflow the stack, so it is
// refused before any handler reads it. Checked without recursion, for the same reason.
const maxDepth = 64;
function withinDepth(value, limit = maxDepth) {
  const pending = [[value, 0]];
  while (pending.length) {
    const [item, depth] = pending.pop();
    if (!item || typeof item !== 'object') continue;
    if (depth >= limit) return false;
    for (const child of Array.isArray(item) ? item : Object.values(item)) {
      if (child && typeof child === 'object') pending.push([child, depth + 1]);
    }
  }
  return true;
}

function pinInput(value) {
  return field(value, 64);
}

// Minimum length of a new shared PIN. A chair PIN opens one committee; the organization PIN opens
// the whole conference. PINs stored before these rules keep working whatever their length.
const pinRules = Object.freeze({
  chair: { min: 6, name: 'El PIN de Mesa' },
  org: { min: 8, name: 'El PIN de organización' }
});

// Validates a PIN someone is setting now and returns it ready for hashPin.
function newPin(value, kind) {
  const { min, name } = pinRules[kind];
  const pin = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof pin !== 'string' || pin.trim().length < min) throw httpError(400, `${name} debe tener al menos ${min} caracteres`);
  if (pin.length > 64) throw httpError(400, `${name} no puede tener más de 64 caracteres`);
  return pinInput(pin);
}

function pinMaterial(pin, pepper) {
  return createHmac('sha256', pepper).update(pin).digest();
}

// Any secret (PIN or cloud account password) as 'scrypt:<salt>:<hash>' of its peppered HMAC.
async function hashSecret(secret, pepper = process.env.PIN_PEPPER) {
  const salt = randomBytes(16);
  const hash = await derive(pinMaterial(secret, pepper), salt, 32);
  return 'scrypt:' + salt.toString('hex') + ':' + hash.toString('hex');
}

async function hashPin(pin, pepper = process.env.PIN_PEPPER) {
  return hashSecret(pinInput(pin), pepper);
}

// A venue of hundreds of people shares a handful of PINs. Remembering a verified PIN avoids
// running scrypt once per person; only successes are kept, so the cache never helps a guesser.
const verified = new Map();
const verifiedLimit = 2000;
const verifiedLifetime = 10 * 60 * 1000;

async function matchesPin(pin, verifier, pepper = process.env.PIN_PEPPER) {
  const match = /^scrypt:([0-9a-f]{32}):([0-9a-f]{64})$/.exec(verifier);
  if (!match) return false;
  const key = createHmac('sha256', pepper).update(verifier + '\n' + pin).digest('hex');
  const cached = verified.get(key);
  if (cached && cached > Date.now()) return true;
  const hash = await derive(pinMaterial(pin, pepper), Buffer.from(match[1], 'hex'), 32);
  const valid = timingSafeEqual(hash, Buffer.from(match[2], 'hex'));
  if (valid) {
    if (verified.size >= verifiedLimit) verified.delete(verified.keys().next().value);
    verified.set(key, Date.now() + verifiedLifetime);
  }
  return valid;
}

// Profile codes: 12 Crockford base32 characters (60 bits), shown once as XXXX-XXXX-XXXX.
function generateCode() {
  const bytes = randomBytes(12);
  let code = '';
  for (const byte of bytes) code += codeAlphabet[byte & 31];
  return code.slice(0, 4) + '-' + code.slice(4, 8) + '-' + code.slice(8);
}

function normalizeCode(value) {
  if (typeof value !== 'string' || value.length > 64) throw httpError(400, 'Código inválido');
  const code = value.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== 12 || [...code].some(char => !codeAlphabet.includes(char))) throw httpError(400, 'Código inválido');
  return code;
}

function codeDigest(value, pepper = process.env.PIN_PEPPER) {
  return createHmac('sha256', pepper).update('profile:' + normalizeCode(value)).digest('hex');
}

const digestOf = token => createHash('sha256').update(token).digest('hex');

function identityOf(value, expiresAt) {
  return Object.freeze({
    conferenceId: value.conferenceId,
    committeeId: value.committeeId ?? null,
    role: value.role,
    userId: value.userId,
    profileId: value.profileId ?? null,
    country: value.country ?? null,
    name: value.name ?? null,
    // Cloud sessions (role 'cloud') belong to a cloud account and to no conference.
    accountId: value.accountId ?? null,
    expiresAt
  });
}

function matchesFilter(entry, filter) {
  for (const [key, expected] of Object.entries(filter)) {
    if (expected === undefined) continue;
    const actual = entry[key];
    if (Array.isArray(expected) ? !expected.includes(actual) : actual !== expected) return false;
  }
  return true;
}

// Sessions a full store may close: anonymous observers and PIN delegates (no profile), which open
// again in seconds with the shared PIN and which anyone can mint when a conference has no access
// PIN. Organization, chairs, staff, secretariat, backroom and profiles are never evicted.
const evictable = entry => !entry.profileId && (entry.role === 'observer' || entry.role === 'delegate');

// Sessions are written to PostgreSQL and served from memory. A restart reloads them, so people
// stay signed in; revocation deletes both copies and tells the gateway to drop live sockets.
// connected(): the digests with a live socket (from the gateway), so eviction spares people in use.
function createSessionStore(db, { now = Date.now, lifetime = sessionLifetime, cloudLifetime = cloudSessionLifetime,
  limit = 60_000, connected = () => new Set() } = {}) {
  const lifetimeOf = entry => entry.role === 'cloud' ? cloudLifetime : lifetime;
  const entries = new Map();
  const revokeListeners = new Set();
  const batch = Math.max(1, Math.ceil(limit / 100));
  // A venue signing in at once shares INSERT statements instead of one commit per person.
  const store = createBatcher(async rows => {
    await db.query(`INSERT INTO sesiones(token_hash,conferencia_id,comite_id,perfil_id,rol,usuario_id,pais,nombre,expira_en,cuenta_nube_id)
      SELECT token_hash,conferencia_id,comite_id,perfil_id,rol,usuario_id,pais,nombre,expira_en,cuenta_nube_id
      FROM jsonb_to_recordset($1::jsonb) AS s(token_hash text,conferencia_id text,comite_id text,perfil_id uuid,
        rol text,usuario_id text,pais text,nombre text,expira_en timestamptz,cuenta_nube_id uuid)`, [JSON.stringify(rows)]);
    return rows.map(() => true);
  });
  const renewals = createBatcher(async rows => {
    await db.query(`UPDATE sesiones s SET expira_en=v.expira_en
      FROM jsonb_to_recordset($1::jsonb) AS v(token_hash text, expira_en timestamptz) WHERE s.token_hash=v.token_hash`,
    [JSON.stringify(rows)]);
    return rows.map(() => true);
  });

  function byDigest(digest) {
    const entry = entries.get(digest);
    if (!entry) return undefined;
    if (entry.expiresAt <= now()) {
      entries.delete(digest);
      return undefined;
    }
    return entry;
  }

  function pruneMemory() {
    const time = now();
    for (const [digest, entry] of entries) if (entry.expiresAt <= time) entries.delete(digest);
  }

  // Deletes sessions from memory at once, closes their sockets and removes their rows.
  async function remove(digests) {
    if (!digests.length) return 0;
    for (const digest of digests) entries.delete(digest);
    for (const listener of revokeListeners) listener(digests);
    await db.query('DELETE FROM sesiones WHERE token_hash = ANY($1::text[])', [digests]);
    return digests.length;
  }

  // A full store makes room by closing the evictable sessions renewed longest ago, those without a
  // live socket first (sign-ins minted in a flood never connect). At least `needed` go; up to
  // `batch` unconnected ones go at once, so a flood does not rescan the store on every sign-in.
  async function makeRoom(needed) {
    const live = connected();
    const idle = [];
    const busy = [];
    for (const [digest, entry] of entries) {
      if (evictable(entry)) (live.has(digest) ? busy : idle).push([digest, entry.expiresAt]);
    }
    const oldest = list => list.sort((a, b) => a[1] - b[1]).map(([digest]) => digest);
    const chosen = oldest(idle).slice(0, Math.max(needed, batch));
    if (chosen.length < needed) chosen.push(...oldest(busy).slice(0, needed - chosen.length));
    if (chosen.length) console.warn('Session store full: closed ' + chosen.length + ' anonymous sessions');
    return remove(chosen);
  }

  return {
    digestOf,
    byDigest,
    lifetime,
    lifetimeOf,
    // A session in use stays open: a connected device renews it once half its lifetime has
    // passed, so a venue that signed in together is not cut off together eight hours later. A
    // session nobody uses expires its lifetime (lifetimeOf) after its last renewal.
    async renew(digest) {
      const entry = byDigest(digest);
      if (!entry) return undefined;
      if (entry.expiresAt - now() > lifetimeOf(entry) / 2) return entry;
      const expiresAt = now() + lifetimeOf(entry);
      await renewals.add({ token_hash: digest, expira_en: new Date(expiresAt).toISOString() });
      // Revoked meanwhile: its row is gone and it stays gone.
      const latest = entries.get(digest);
      if (!latest) return undefined;
      const next = identityOf(latest, Math.max(latest.expiresAt, expiresAt));
      entries.set(digest, next);
      return next;
    },
    get(token) {
      if (typeof token !== 'string' || !tokenPattern.test(token)) return undefined;
      return byDigest(digestOf(token));
    },
    async load() {
      const result = await db.query(`SELECT token_hash,conferencia_id,comite_id,perfil_id,rol,usuario_id,pais,nombre,expira_en,cuenta_nube_id
        FROM sesiones WHERE expira_en > statement_timestamp() ORDER BY expira_en`);
      for (const row of result.rows) {
        entries.set(row.token_hash, identityOf({ conferenceId: row.conferencia_id, committeeId: row.comite_id,
          role: row.rol, userId: row.usuario_id, profileId: row.perfil_id, country: row.pais, name: row.nombre,
          accountId: row.cuenta_nube_id },
        new Date(row.expira_en).getTime()));
      }
      // The same ceiling as at runtime: a restart never brings back more than `limit` sessions
      // when anonymous ones can make room.
      if (entries.size > limit) await makeRoom(entries.size - limit);
      return entries.size;
    },
    async issue(identity) {
      if (entries.size >= limit) pruneMemory();
      if (entries.size >= limit) await makeRoom(entries.size - limit + 1);
      if (entries.size >= limit) {
        throw httpError(503, 'El servidor ha alcanzado el máximo de sesiones abiertas. Inténtalo de nuevo en unos minutos.');
      }
      const token = randomBytes(32).toString('base64url');
      const digest = digestOf(token);
      const entry = identityOf(identity, now() + lifetimeOf(identity));
      await store.add({ token_hash: digest, conferencia_id: entry.conferenceId, comite_id: entry.committeeId,
        perfil_id: entry.profileId, rol: entry.role, usuario_id: entry.userId, pais: entry.country, nombre: entry.name,
        expira_en: new Date(entry.expiresAt).toISOString(), cuenta_nube_id: entry.accountId });
      entries.set(digest, entry);
      return { token, expiresAt: entry.expiresAt, digest };
    },
    async setCountry(digest, country) {
      const entry = byDigest(digest);
      if (!entry) throw httpError(401, 'Sesión no disponible');
      await db.query('UPDATE sesiones SET pais=$2 WHERE token_hash=$1', [digest, country]);
      const next = identityOf({ ...entry, country }, entry.expiresAt);
      if (entries.has(digest)) entries.set(digest, next);
      return next;
    },
    // The delegates of one committee: [digest, session].
    delegatesOf(committeeId) {
      return [...entries].filter(([digest, entry]) => entry.role === 'delegate' && entry.committeeId === committeeId && byDigest(digest));
    },
    // filter keys: conferenceId, committeeId, role, userId, profileId. undefined matches anything,
    // null matches only null, and an array matches any of its values.
    async revoke(filter) {
      const matched = [];
      for (const [digest, entry] of entries) if (matchesFilter(entry, filter)) matched.push(digest);
      return remove(matched);
    },
    // Ends one session (signing out): its row goes and its sockets close.
    async end(digest) {
      return entries.has(digest) ? remove([digest]) : 0;
    },
    onRevoke(listener) {
      revokeListeners.add(listener);
      return () => revokeListeners.delete(listener);
    },
    async prune() {
      pruneMemory();
      const result = await db.query('DELETE FROM sesiones WHERE expira_en <= statement_timestamp()');
      return result.rowCount;
    },
    get size() {
      return entries.size;
    }
  };
}

// Sign-in attempts are counted per minute, and only failures count: hundreds of people behind one
// venue NAT sign in at the same moment, and nobody is locked out because someone else typed wrong.
//
// Shared PINs (scope: one conference role or one committee role):
// - one address may fail `perTarget` times on one scope and `perAddress` times across scopes;
// - once a scope collects `perScope` failures, only the addresses that failed on it are refused,
//   so guesses spread over many addresses slow down while everyone else keeps entering.
// Profile codes carry 60 random bits and cannot be guessed, so they are limited per address only
// (`perCode`). Self-service registration has its own per-address budget (`perRegistration`) where
// every attempt counts, successful or not.
//
// The address is Express's req.ip. Behind Nginx it is the real client only with
// TRUST_LOCAL_PROXY=true (see README); otherwise every request seems to come from 127.0.0.1.
function createLoginLimiter({ now = Date.now, perAddress = 120, perTarget = 30, perScope = 60, perCode = 120,
  perRegistration = 30, keys = 100_000 } = {}) {
  let deadline = 0;
  const counts = new Map();
  const roll = () => {
    const time = now();
    if (time >= deadline) {
      counts.clear();
      deadline = time + 60_000;
    }
  };
  const count = key => counts.get(key) ?? 0;
  // A full table stops counting new keys instead of growing without bound.
  const add = key => {
    if (!counts.has(key) && counts.size >= keys) return;
    counts.set(key, count(key) + 1);
  };
  const tooMany = () => httpError(429, 'Demasiados intentos fallidos desde esta red. Espera un minuto y vuelve a intentarlo.');
  const target = (ip, scope) => 'target:' + ip + '\n' + scope;
  const limiter = {
    check(ip, scope) {
      roll();
      const own = count(target(ip, scope));
      if (count('ip:' + ip) >= perAddress || own >= perTarget || (own > 0 && count('scope:' + scope) >= perScope)) throw tooMany();
    },
    fail(ip, scope) {
      roll();
      add('ip:' + ip);
      add(target(ip, scope));
      add('scope:' + scope);
    },
    async attempt(ip, scope, operation) {
      limiter.check(ip, scope);
      try {
        return await operation();
      } catch (error) {
        if (error.status === 401) limiter.fail(ip, scope);
        throw error;
      }
    },
    // Personal profile codes: per address only.
    async attemptCode(ip, operation) {
      roll();
      if (count('code:' + ip) >= perCode) throw tooMany();
      try {
        return await operation();
      } catch (error) {
        if (error.status === 401) add('code:' + ip);
        throw error;
      }
    },
    // Creating a conference: every attempt counts against the address.
    register(ip) {
      roll();
      if (count('register:' + ip) >= perRegistration) {
        throw httpError(429, 'Demasiados intentos de crear conferencias desde esta red. Espera un minuto y vuelve a intentarlo.');
      }
      add('register:' + ip);
    },
    // Keys counted in the current minute (never more than `keys`).
    get size() {
      roll();
      return counts.size;
    }
  };
  return limiter;
}

// Organization and conference-wide staff have no committee and may enter every committee.
function isGlobal(identity) {
  return identity?.committeeId == null && (identity?.role === 'org' || identity?.role === 'staff');
}

function requireScope(identity, conferenceId, committeeId, roles) {
  if (!identity) throw httpError(401, 'Sesión inválida');
  if (identity.conferenceId !== conferenceId ||
      (committeeId && identity.committeeId !== committeeId && !isGlobal(identity)) ||
      (roles && !roles.includes(identity.role))) {
    throw httpError(403, 'Acceso denegado');
  }
  return identity;
}

module.exports = {
  createSessionStore, createLoginLimiter, field, id, uuid, httpError, withinDepth, hashPin, hashSecret, matchesPin, pinInput, newPin, pinRules, requireScope,
  isGlobal, generateCode, normalizeCode, codeDigest, digestOf, tokenPattern
};
