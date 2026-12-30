const { Router } = require('express');
const { randomUUID, timingSafeEqual } = require('node:crypto');
const { registerCommitteeHistory } = require('./committeeHistory');
const { registerCloudSignIn } = require('./cloud');
const { createLoginLimiter, field, id, httpError, hashPin, matchesPin, pinInput, newPin, requireScope, codeDigest } = require('../services/auth');
const { importedState, publicState } = require('../services/committeeState');

// HTTP exists only to sign in (each route returns a session token for the realtime gateway) and
// to move committee history backups as files. Everything else goes through the socket gateway.
// Cloud accounts (saved copies of a Mesa's session) sign in here too: routes/cloud.js.
function routes(db, sessions, { bootstrapToken, pepper, live, signInLimits }) {
  const router = Router();
  const limiter = createLoginLimiter(signInLimits);
  const session = req => sessions.get(/^Bearer (\S+)$/.exec(req.get('authorization') || '')?.[1]);
  async function issue(res, identity, status = 200, extra = {}) {
    const { token, expiresAt } = await sessions.issue(identity);
    res.status(status).set('Cache-Control', 'no-store').json({ token, expiresAt, ...identity, ...extra });
  }
  const denied = () => httpError(401, 'Credencial inválida');
  const profileOnly = () => httpError(403, 'Esta conferencia solo admite códigos de perfil');

  router.post('/conferencias', async (req, res) => {
    limiter.check(req.ip, 'bootstrap');
    limiter.fail(req.ip, 'bootstrap');
    const provided = Buffer.from(req.get('authorization')?.slice(7) || '');
    const expected = Buffer.from(bootstrapToken);
    if (!req.get('authorization')?.startsWith('Bearer ') ||
        provided.length !== expected.length || !timingSafeEqual(provided, expected)) throw denied();
    const body = req.body || {};
    const conferenceId = id(body.id);
    const name = field(body.nombre, 255);
    const email = body.email_admin == null ? null : field(body.email_admin, 255);
    const admin = await hashPin(newPin(body.pin_admin, 'org'), pepper);
    const access = body.pin_acceso == null ? null : await hashPin(body.pin_acceso, pepper);
    await db.query('INSERT INTO conferencias(id,nombre,pin_admin,pin_acceso,email_admin) VALUES($1,$2,$3,$4,$5)',
      [conferenceId, name, admin, access, email]);
    res.status(201).json({ ok: true, id: conferenceId });
  });

  // Self-service registration: every attempt counts against the address, successful or not, in
  // its own budget (failed PINs of the same venue do not use it up).
  //
  // A quick room sends its only committee in `comite` ({ id, nombre, pin_mesa?, datos_json? }, the
  // fields of committee.create): conference and committee are created in one statement, so a
  // failure never leaves an empty conference behind. The response adds `comiteId`.
  router.post('/conferencias/registro', async (req, res) => {
    limiter.register(req.ip);
    const body = req.body || {};
    const cid = id(body.id);
    const name = field(body.nombre, 255);
    const email = body.email_admin ? field(body.email_admin, 255) : null;
    const room = body.comite == null ? null : body.comite;
    if (room !== null && (typeof room !== 'object' || Array.isArray(room))) throw httpError(400, 'Datos de la sala inválidos');
    const roomId = room && id(room.id);
    const roomName = room && field(room.nombre, 255);
    const roomState = room && importedState(room.datos_json || {});
    // The browser sent its clock as it stood on leaving: it goes on from here, in the server's time.
    if (roomState?.relojDebateState) roomState.relojDebateState.timestamp = Date.now();
    const admin = await hashPin(newPin(body.pin_admin, 'org'), pepper);
    const access = body.pin_acceso ? await hashPin(body.pin_acceso, pepper) : null;
    const chairPin = room?.pin_mesa == null ? null : await hashPin(newPin(room.pin_mesa, 'chair'), pepper);
    const conference = [cid, name, admin, access, email];
    try {
      if (!room) {
        await db.query('INSERT INTO conferencias(id,nombre,pin_admin,pin_acceso,email_admin) VALUES($1,$2,$3,$4,$5)', conference);
      } else {
        await db.query(`WITH conference AS (
            INSERT INTO conferencias(id,nombre,pin_admin,pin_acceso,email_admin) VALUES($1,$2,$3,$4,$5) RETURNING id)
          INSERT INTO comites(id,conferencia_id,nombre,pin_mesa,private_state,estado_debate,debate_revision,tipo_sesion)
          SELECT $6::text, id, $7::text, $8::text, $9::jsonb, $10::jsonb, 1, $11::text FROM conference`,
        [...conference, roomId, roomName, chairPin, JSON.stringify(roomState),
          JSON.stringify({ version: 2, state: publicState(roomState, { limit: false }) }), field(roomState.tipoSesion || 'formal', 32)]);
      }
    } catch (error) {
      if (error.code === '23505') throw httpError(409, room ? 'Ese código de sala ya está en uso' : 'Ese código de conferencia ya está en uso');
      throw error;
    }
    await issue(res, { conferenceId: cid, committeeId: null, role: 'org', userId: 'org' }, 201, room ? { comiteId: roomId } : {});
  });

  // Individual profile code: role, committee and delegation come from the profile. Codes cannot be
  // guessed, so failures are limited per address only and never block anyone else's code.
  router.post('/acceso', (req, res) => limiter.attemptCode(req.ip, async () => {
    const digest = codeDigest(req.body?.codigo, pepper);
    const row = (await db.query(`SELECT id,conferencia_id,comite_id,rol,nombre,pais FROM perfiles
      WHERE codigo_hmac=$1 AND revocado_en IS NULL`, [digest])).rows[0];
    if (!row) throw denied();
    await issue(res, { conferenceId: row.conferencia_id, committeeId: row.comite_id, role: row.rol, userId: row.id,
      profileId: row.id, country: row.pais, name: row.nombre });
  }));

  router.post('/conferencias/:id/acceso', (req, res) => {
    const conferenceId = id(req.params.id);
    const role = req.body?.role ?? 'observer';
    if (role !== 'org' && role !== 'observer') throw httpError(400, 'Rol inválido');
    return limiter.attempt(req.ip, conferenceId + ':' + role, async () => {
      const pin = req.body?.pin == null ? '' : pinInput(req.body.pin);
      const row = (await db.query('SELECT pin_admin,pin_acceso,solo_perfiles FROM conferencias WHERE id=$1', [conferenceId])).rows[0];
      if (row?.solo_perfiles && role === 'observer') throw profileOnly();
      const verifier = role === 'org' ? row?.pin_admin : row?.pin_acceso;
      const valid = verifier ? await matchesPin(pin, verifier, pepper) : row && role === 'observer';
      if (!valid) throw denied();
      await issue(res, { conferenceId, role, userId: role, committeeId: null });
    });
  });

  router.post('/comites/:id/acceso', (req, res) => {
    const cid = id(req.params.id);
    return limiter.attempt(req.ip, cid + ':chair', async () => {
      const pin = pinInput(req.body?.pin);
      const row = (await db.query(`SELECT c.conferencia_id,c.pin_mesa,f.solo_perfiles FROM comites c
        JOIN conferencias f ON f.id=c.conferencia_id WHERE c.id=$1`, [cid])).rows[0];
      if (row?.solo_perfiles) throw profileOnly();
      if (!row?.pin_mesa || !await matchesPin(pin, row.pin_mesa, pepper)) throw denied();
      await issue(res, { conferenceId: row.conferencia_id, committeeId: cid, role: 'chair', userId: 'chair:' + cid });
    });
  });

  router.post('/comites/:id/participantes', (req, res) => {
    const cid = id(req.params.id);
    const role = req.body?.role;
    if (!['delegate', 'staff', 'backroom', 'secretariat'].includes(role)) throw httpError(400, 'Rol inválido');
    return limiter.attempt(req.ip, cid + ':' + role, async () => {
      const row = (await db.query(`SELECT c.conferencia_id,c.role_credentials,f.pin_acceso,f.solo_perfiles
        FROM comites c JOIN conferencias f ON f.id=c.conferencia_id WHERE c.id=$1`, [cid])).rows[0];
      if (!row) throw denied();
      if (row.solo_perfiles) throw profileOnly();
      const verifier = role === 'delegate' ? row.pin_acceso : row.role_credentials[role];
      const access = session(req);
      const conferenceAccess = role === 'delegate' && access?.conferenceId === row.conferencia_id;
      if (!conferenceAccess) {
        const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
        // Nothing typed is not a failed attempt: a room full of people scanning the QR would lock itself out.
        if (verifier && !password) throw httpError(400, role === 'delegate' ? 'Esta conferencia pide un PIN de acceso' : 'Falta la contraseña de este rol');
        if (verifier ? password.length > 64 || !await matchesPin(password, verifier, pepper) : role !== 'delegate') throw denied();
      }
      await issue(res, { conferenceId: row.conferencia_id, committeeId: cid, role, userId: randomUUID() });
    });
  });

  const authorized = async (req, cid, roles) => {
    const identity = session(req);
    if (!identity) throw httpError(401, 'Sesión inválida');
    const row = (await db.query('SELECT id,conferencia_id FROM comites WHERE id=$1', [id(cid)])).rows[0];
    if (!row) throw httpError(404, 'Comité no encontrado');
    requireScope(identity, row.conferencia_id, row.id, roles);
    return { identity, row };
  };
  registerCommitteeHistory(router, db, authorized, cid => live?.reloadMessages(cid));
  registerCloudSignIn(router, db, sessions, limiter, pepper);

  return router;
}

module.exports = { routes };
