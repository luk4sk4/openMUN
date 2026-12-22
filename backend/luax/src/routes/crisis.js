const express = require('express');
const { Router } = express;
const { httpError, id, isGlobal } = require('../services/auth');
const { LIMITS } = require('../shared/crisis.mjs');
const { MANAGERS } = require('../realtime/crisis');
const { removeUnusedCrisisImages } = require('../db/cleanup');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The image's real type from its first bytes; the Content-Type a browser sends is not trusted.
function imageType(data) {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.length >= 12 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Images of crisis events (the picture the news screen shows next to an event). The browser shrinks
// them before sending (src/components/crisis/images.js); they live in PostgreSQL with their committee
// (table crisis_imagenes) and are read with the session, never from a third party.
// Mounted before the JSON parser: the body is the image itself.
function crisisRoutes(db, sessions, crisis) {
  const router = Router();
  const bearer = req => /^Bearer (\S+)$/.exec(req.get('authorization') || '')?.[1];
  const signedIn = req => {
    const actor = sessions.get(bearer(req));
    if (!actor) throw httpError(401, 'Tu sesión ya no es válida. Vuelve a entrar.');
    return actor;
  };
  async function committeeOf(actor, cid) {
    const row = (await db.query('SELECT id,conferencia_id FROM comites WHERE id=$1', [cid])).rows[0];
    if (!row) throw httpError(404, 'Comité no encontrado');
    if (row.conferencia_id !== actor.conferenceId || (actor.committeeId !== cid && !isGlobal(actor))) {
      throw httpError(403, 'No tienes acceso a este comité.');
    }
    return row;
  }
  const tooLarge = () => httpError(413, `La imagen pesa más de ${LIMITS.imageBytes / 1024 / 1024} MB. Elige una más pequeña.`);

  router.post('/comites/:id/crisis/imagenes',
    (req, res, next) => {
      const declared = Number(req.get('content-length'));
      if (declared > LIMITS.imageBytes) return next(tooLarge());
      next();
    },
    express.raw({ type: () => true, limit: LIMITS.imageBytes }),
    async (req, res) => {
      const actor = signedIn(req);
      const cid = id(req.params.id);
      await committeeOf(actor, cid);
      if (!MANAGERS.includes(actor.role)) throw httpError(403, 'Solo la Mesa, la Secretaría, el Backroom y la organización suben imágenes de la crisis.');
      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!data.length) throw httpError(400, 'Elige una imagen.');
      const mime = imageType(data);
      if (!mime) throw httpError(415, 'Solo se admiten imágenes JPEG, PNG o WebP.');
      const insert = () => db.query(`INSERT INTO crisis_imagenes(comite_id,mime,datos)
        SELECT $1::text,$2::text,$3::bytea WHERE (SELECT count(*) FROM crisis_imagenes WHERE comite_id=$1::text) < $4::int
        RETURNING id`, [cid, mime, data, LIMITS.images]);
      let result = await insert();
      // Full: the ones nobody published make room now instead of waiting for the hourly cleanup.
      if (!result.rowCount && await removeUnusedCrisisImages(db, { committeeId: cid, keep: crisis().imagesInUse(cid) })) {
        result = await insert();
      }
      if (!result.rowCount) {
        throw httpError(409, `Este comité ya tiene ${LIMITS.images} imágenes de crisis. Borra sucesos con imagen que ya no necesites.`);
      }
      res.status(201).set('Cache-Control', 'no-store').json({ id: result.rows[0].id, mime, size: data.length });
    });

  router.get('/crisis/imagenes/:image', async (req, res) => {
    const actor = signedIn(req);
    const unavailable = () => httpError(404, 'Imagen no disponible.');
    if (!uuidPattern.test(req.params.image)) throw unavailable();
    const row = (await db.query('SELECT comite_id,mime,datos FROM crisis_imagenes WHERE id=$1', [req.params.image])).rows[0];
    if (!row) throw unavailable();
    try {
      await committeeOf(actor, row.comite_id);
    } catch {
      throw unavailable();
    }
    if (!await crisis().canSeeImage(row.comite_id, actor, req.params.image)) throw unavailable();
    res.set({ 'Content-Type': row.mime, 'Content-Length': String(row.datos.length), 'Cache-Control': 'private, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff' }).end(row.datos);
  });

  return router;
}

module.exports = { crisisRoutes, imageType };
