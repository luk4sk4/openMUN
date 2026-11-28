const fsp = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const { Router } = require('express');
const { httpError, id, isGlobal } = require('../services/auth');
const { TYPES, normalize } = require('../services/documents');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const draftLimit = 10;

// Who may upload each kind (the committee scope is checked first: a committee session reaches only
// its own committee; the organization reaches every committee of its conference).
const uploaders = {
  guia: { roles: ['org', 'chair', 'secretariat'], denied: 'Solo la organización y la Mesa y la Secretaría del comité pueden subir la guía de estudio.' },
  posicion: { roles: ['delegate'], denied: 'Solo las delegaciones envían su documento de posición.' },
  correccion: { roles: ['org', 'chair', 'secretariat'], denied: 'Solo la organización y la Mesa y la Secretaría del comité pueden subir correcciones.' },
  resolucion: { roles: ['delegate', 'chair', 'secretariat', 'org'],
    denied: 'Solo las delegaciones, la Mesa, la Secretaría y la organización pueden subir borradores de resolución.' }
};

// Columns a replacement writes (guide, position paper, correction): a new file and a new version.
const replaced = `archivo=EXCLUDED.archivo, nombre_archivo=EXCLUDED.nombre_archivo, mime=EXCLUDED.mime,
  tamano=EXCLUDED.tamano, sha256=EXCLUDED.sha256, titulo=COALESCE(EXCLUDED.titulo, documentos.titulo),
  version=documentos.version+1, subido_por_rol=EXCLUDED.subido_por_rol, subido_por=EXCLUDED.subido_por,
  subido_en=now(), actualizado_en=now()`;
const inserted = 'conferencia_id,comite_id,tipo,pais,titulo,archivo,nombre_archivo,mime,tamano,sha256,estado,subido_por_rol,subido_por';

// HTTP for committee documents: the file itself goes up and down here (Bearer session); listing,
// review and deletion go through the realtime gateway. Mounted before the JSON body parser: an
// upload's body is the raw file, streamed to disk.
function documentRoutes(db, sessions, documents, live) {
  const router = Router();
  const bearer = req => /^Bearer (\S+)$/.exec(req.get('authorization') || '')?.[1];
  const signedIn = req => {
    const actor = sessions.get(bearer(req));
    if (!actor) throw httpError(401, 'Tu sesión ya no es válida. Vuelve a entrar.');
    return actor;
  };

  // The session's delegation as the committee lists it, with the same check the vote path uses:
  // a document stored under a renamed or removed delegation would reach nobody.
  async function delegationOf(cid, actor) {
    const entry = live?.peek(cid);
    let paises = entry?.state?.paises;
    if (!entry) {
      paises = (await db.query(`SELECT COALESCE(estado_debate->'state'->'paises', estado_debate->'paises') AS paises
        FROM comites WHERE id=$1`, [cid])).rows[0]?.paises;
    }
    const wanted = normalize(actor.country);
    const found = Array.isArray(paises) ? paises.find(pais => normalize(pais?.nombre) === wanted) : null;
    if (typeof found?.nombre !== 'string') {
      throw httpError(409, actor.profileId
        ? 'Tu delegación ya no está en la lista del comité. Pide a la organización que actualice tu perfil.'
        : 'Tu delegación ya no está en la lista del comité. Vuelve a elegirla.');
    }
    return found.nombre;
  }

  function title(value, required) {
    if (value === undefined || value === '') {
      if (required) throw httpError(400, 'Escribe un título para el borrador de resolución (máximo 200 caracteres).');
      return null;
    }
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 200 || /[\u0000-\u001f\u007f]/.test(value)) {
      throw httpError(400, 'El título debe tener entre 1 y 200 caracteres.');
    }
    return value.trim();
  }

  router.post('/comites/:id/documentos', async (req, res) => {
    const actor = signedIn(req);
    const cid = id(req.params.id);
    const committee = (await db.query('SELECT id,conferencia_id FROM comites WHERE id=$1', [cid])).rows[0];
    if (!committee) throw httpError(404, 'Comité no encontrado');
    const conference = committee.conferencia_id;
    if (conference !== actor.conferenceId || (actor.committeeId !== cid && !isGlobal(actor))) {
      throw httpError(403, 'No tienes acceso a este comité.');
    }
    documents.budget(sessions.digestOf(bearer(req)));
    const tipo = req.query.tipo;
    if (typeof tipo !== 'string' || !TYPES.includes(tipo)) throw httpError(400, 'Tipo de documento inválido.');
    if (!uploaders[tipo].roles.includes(actor.role)) throw httpError(403, uploaders[tipo].denied);

    // The delegation: a delegate's own (never the one in the query), or the one a correction is for.
    let pais = null;
    if (actor.role === 'delegate') {
      if (!actor.country) {
        throw httpError(409, tipo === 'posicion' ? 'Elige primero tu delegación para enviar el documento de posición.'
          : 'Elige primero tu delegación para enviar un borrador de resolución.');
      }
      pais = await delegationOf(cid, actor);
    } else if (tipo === 'correccion') {
      const value = req.query.pais;
      if (typeof value !== 'string' || !value.trim() || value.length > 128) {
        throw httpError(400, 'Indica a qué delegación corresponde la corrección.');
      }
      pais = value.trim();
    }
    const titulo = title(req.query.titulo, tipo === 'resolucion');
    const limit = documents.limits[tipo];
    const tooLarge = () => httpError(413, `El archivo pesa más de ${documents.sizeLabel(limit)}, el máximo para ` +
      `${documents.kind(tipo)}. Reduce su tamaño (por ejemplo, exportándolo de nuevo a PDF) y vuelve a subirlo.`);
    const declared = Number(req.get('content-length'));
    if (declared > limit) throw tooLarge();

    // What this upload replaces, and the checks that depend on earlier documents. They run once
    // before receiving the file (to answer at once) and again, alone, right before storing it.
    async function previous() {
      if (tipo === 'resolucion') return null;
      const result = await db.query(`SELECT id,archivo,tamano FROM documentos WHERE comite_id=$1 AND tipo=$2
        AND ($3::text IS NULL OR lower(pais)=lower($3::text))`, [cid, tipo, pais]);
      return result.rows[0] ?? null;
    }
    async function check(size) {
      if (tipo === 'correccion') {
        const paper = await db.query(`SELECT 1 FROM documentos WHERE comite_id=$1 AND tipo='posicion' AND lower(pais)=lower($2)`, [cid, pais]);
        if (!paper.rows.length) throw httpError(404, 'Esta delegación aún no ha enviado su documento de posición.');
      }
      if (tipo === 'resolucion') {
        const drafts = await db.query(`SELECT count(*)::int AS n FROM documentos WHERE comite_id=$1 AND tipo='resolucion' AND estado='borrador'`, [cid]);
        if (drafts.rows[0].n >= draftLimit) {
          throw httpError(409, `Este comité ya tiene ${draftLimit} borradores de resolución. Borra alguno antes de subir otro.`);
        }
      }
      const old = await previous();
      await documents.checkSpace(conference, size, Number(old?.tamano ?? 0));
      return old;
    }
    await check(Number.isFinite(declared) ? declared : 0);

    const received = await documents.receive(req, limit, tooLarge);
    let row;
    let old;
    try {
      const format = await documents.detect(received.file, req.query.nombre);
      if (!format) throw httpError(415, 'Solo se admiten PDF, Word (.docx, .doc) u OpenDocument (.odt).');
      // Without a usable name the file is named after what it is.
      const named = typeof req.query.nombre === 'string' && req.query.nombre.trim() ? req.query.nombre
        : { guia: 'Guía de estudio', posicion: 'Posición ' + pais, correccion: 'Corrección ' + pais, resolucion: titulo }[tipo];
      const file = { nombre: documents.cleanName(named, format), mime: documents.format(format).mime };
      ({ row, old } = await documents.locked(conference, async () => {
        const replacing = await check(received.size);
        const key = await documents.store(conference, received);
        const values = [cid, pais, titulo, key, file.nombre, file.mime, received.size, received.sha256, actor.role, actor.userId];
        try {
          let result;
          if (tipo === 'correccion') {
            // The paper is marked reviewed in the same statement that stores its correction.
            result = await db.query(`WITH paper AS (
                UPDATE documentos SET estado='revisado', actualizado_en=now()
                WHERE comite_id=$1 AND tipo='posicion' AND lower(pais)=lower($2::text) RETURNING conferencia_id,comite_id,pais)
              INSERT INTO documentos(${inserted})
              SELECT conferencia_id,comite_id,'correccion',pais,$3::text,$4::text,$5::text,$6::text,$7::bigint,$8::text,NULL,$9::text,$10::text FROM paper
              ON CONFLICT (comite_id, lower(pais)) WHERE tipo='correccion' DO UPDATE SET ${replaced}
              RETURNING *`, values);
          } else {
            const estado = { guia: null, posicion: 'pendiente', resolucion: 'borrador' }[tipo];
            const conflict = {
              guia: `ON CONFLICT (comite_id) WHERE tipo='guia' DO UPDATE SET ${replaced}`,
              // A new version waits for review again; the last comment and correction stay visible.
              posicion: `ON CONFLICT (comite_id, lower(pais)) WHERE tipo='posicion' DO UPDATE SET ${replaced}, estado='pendiente'`,
              resolucion: ''
            }[tipo];
            result = await db.query(`INSERT INTO documentos(${inserted})
              SELECT conferencia_id,id,$11::text,$2::text,$3::text,$4::text,$5::text,$6::text,$7::bigint,$8::text,$12::text,$9::text,$10::text
              FROM comites WHERE id=$1
              ${conflict} RETURNING *`, [...values, tipo, estado]);
          }
          if (!result.rows[0]) {
            throw tipo === 'correccion' ? httpError(404, 'Esta delegación aún no ha enviado su documento de posición.')
              : httpError(404, 'Comité no encontrado');
          }
          return { row: result.rows[0], old: replacing };
        } catch (error) {
          await documents.remove(documents.fileOf(conference, key));
          throw error;
        }
      }));
    } finally {
      // Still there when the file was refused or the database failed before it was moved.
      await documents.remove(received.file);
    }
    if (old && old.archivo !== row.archivo) await documents.remove(documents.fileOf(conference, old.archivo));
    documents.changed(conference, cid);
    res.status(201).set('Cache-Control', 'no-store').json({ documento: documents.view(row) });
  });

  router.get('/documentos/:id', async (req, res) => {
    const actor = signedIn(req);
    const unavailable = () => httpError(404, 'Documento no disponible.');
    if (!uuidPattern.test(req.params.id)) throw unavailable();
    const row = (await db.query('SELECT * FROM documentos WHERE id=$1', [req.params.id])).rows[0];
    if (!row || !documents.canSee(actor, row)) throw unavailable();
    let handle;
    try {
      handle = await fsp.open(documents.fileOf(row.conferencia_id, row.archivo), 'r');
    } catch (error) {
      if (error.code === 'ENOENT') throw httpError(404, 'El archivo de este documento ya no está en el servidor. Pide que lo vuelvan a subir.');
      throw error;
    }
    let stream;
    try {
      const { size } = await handle.stat();
      res.set({
        'Content-Type': row.mime,
        'Content-Length': String(size),
        'Content-Disposition': documents.contentDisposition(row.nombre_archivo),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Expose-Headers': 'Content-Disposition'
      });
      stream = handle.createReadStream();
    } catch (error) {
      await handle.close();
      throw error;
    }
    try {
      await pipeline(stream, res);
    } catch (error) {
      // The person closed the download half-way: nothing to answer.
      if (!res.headersSent) throw error;
    }
  });

  return router;
}

module.exports = { documentRoutes };
