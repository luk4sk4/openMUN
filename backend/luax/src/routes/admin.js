const { Router } = require('express');
const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { createLoginLimiter, httpError } = require('../services/auth');

const MIN_PASSWORD = 12;
const TOKEN_LIFETIME = 30 * 60 * 1000;
const MAX_TOKENS = 20;

// The server owner's panel (/admin in the web app). One password, ADMIN_PASSWORD in the backend
// .env; without it (or shorter than 12 characters) these routes do not exist. Signing in returns
// a token that lives 30 minutes in this process's memory only: a restart signs the owner out.
function adminRoutes(stats, { password, now = Date.now } = {}) {
  const router = Router();
  if ([...(password || '')].length < MIN_PASSWORD) return router;
  // Comparing digests keeps the comparison constant-time whatever the length typed.
  const expected = createHash('sha256').update(password).digest();
  // Few tries: 5 failures per address and 20 in total per minute.
  const limiter = createLoginLimiter({ now, perAddress: 5, perTarget: 5, perScope: 20 });
  const tokens = new Map();
  const digest = value => createHash('sha256').update(value).digest('hex');
  const bearer = req => /^Bearer (\S+)$/.exec(req.get('authorization') || '')?.[1];

  function authorized(req) {
    const token = bearer(req);
    const expiry = token && tokens.get(digest(token));
    if (!expiry || expiry <= now()) {
      if (token) tokens.delete(digest(token));
      throw httpError(401, 'Sesión de administración caducada');
    }
    return token;
  }

  router.post('/acceso', (req, res) => limiter.attempt(req.ip, 'admin', async () => {
    // Only text can match: String() of an object whose toString is not a function would throw.
    const typed = createHash('sha256').update(typeof req.body?.password === 'string' ? req.body.password : '').digest();
    if (!timingSafeEqual(typed, expected)) throw httpError(401, 'Contraseña incorrecta');
    for (const [key, expiry] of tokens) if (expiry <= now()) tokens.delete(key);
    if (tokens.size >= MAX_TOKENS) tokens.delete(tokens.keys().next().value);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = now() + TOKEN_LIFETIME;
    tokens.set(digest(token), expiresAt);
    res.set('Cache-Control', 'no-store').json({ token, expiresAt });
  }));

  router.get('/estado', async (req, res) => {
    authorized(req);
    res.set('Cache-Control', 'no-store').json(await stats.collect());
  });

  router.post('/salir', (req, res) => {
    const token = bearer(req);
    if (token) tokens.delete(digest(token));
    res.json({ ok: true });
  });

  return router;
}

module.exports = { adminRoutes, MIN_PASSWORD };
