const fsp = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const { Router } = require('express');
const { httpError, id, isGlobal } = require('../services/auth');
const { TYPES, GUIDE_LIMIT, delegationOf, listedName } = require('../services/documents');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const draftLimit = 10;
const STAFF = ['org', 'chair', 'secretariat'];

// Who may upload each kind (the committee scope is checked first: a committee session reaches only
// its own committee; the organization reaches every committee of its conference). A position paper
// sent by the organization or the committee's Mesa is its correction: it replaces the delegation's file.
// With recibido=1 it is the delegation's own paper, which reached the Mesa by another route.
const uploaders = {
  guia: { roles: STAFF, denied: 'Solo la organización y la Mesa y la Secretaría del comité pueden subir guías de estudio.' },
  posicion: { roles: ['delegate', ...STAFF],
    denied: 'Solo las delegaciones envían su documento de posición, y la Mesa o la organización su corrección.' },
  correccion: { roles: STAFF, denied: 'Solo la organización y la Mesa y la Secretaría del comité pueden subir correcciones.' },
  resolucion: { roles: ['delegate', 'chair', 'secretariat', 'org'],
    denied: 'Solo las delegaciones, la Mesa, la Secretaría y la organización pueden subir borradores de resolución.' },
  normas: { roles: ['org'], denied: 'Solo la organización sube las normas de la conferencia.' },
  normas_comite: { roles: ['org', 'chair'], denied: 'Solo la organización y la Mesa del comité pueden subir sus normas especiales.' }
};

// Columns a replacement writes (position paper, rules): a new file and a new version.
const replaced = `archivo=EXCLUDED.archivo, nombre_archivo=EXCLUDED.nombre_archivo, mime=EXCLUDED.mime,
  tamano=EXCLUDED.tamano, sha256=EXCLUDED.sha256, titulo=COALESCE(EXCLUDED.titulo, documentos.titulo),
  version=documentos.version+1, subido_por_rol=EXCLUDED.subido_por_rol, subido_por=EXCLUDED.subido_por,
  recibido=EXCLUDED.recibido,
  subido_en=now(), actualizado_en=now()`;
const inserted = 'conferencia_id,comite_id,tipo,pais,titulo,archivo,nombre_archivo,mime,tamano,sha256,estado,subido_por_rol,subido_por,publico,recibido';
// What a new upload of each kind replaces (guides and drafts are always added). A paper's new version
// waits for review again and keeps its visibility, last comment and feedback.
const conflicts = {
  posicion: `ON CONFLICT (comite_id, lower(pais)) WHERE tipo='posicion' DO UPDATE SET ${replaced}, estado='pendiente'`,
  normas_comite: `ON CONFLICT (comite_id) WHERE tipo='normas_comite' DO UPDATE SET ${replaced}`,
  normas: `ON CONFLICT (conferencia_id) WHERE tipo='normas' DO UPDATE SET ${replaced}`
};

// 'publico' in the query: 1/true or 0/false; null when absent.
function visibility(value) {
  if (value === undefined || value === '') return null;
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  throw httpError(400, 'Indica si el documento es público o privado.');
}

// HTTP for documents: the file itself goes up and down here (Bearer session); listing, review,
// visibility and deletion go through the realtime gateway. Mounted before the JSON body parser: an
// upload's body is the raw file, streamed to disk. The conference's rules (tipo=normas) go up through
// any committee of the conference and belong to no committee.
function documentRoutes(db, sessions, documents, live) {
  const router = Router();
  const bearer = req => /^Bearer (\S+)$/.exec(req.get('authorization') || '')?.[1];
  const signedIn = req => {
    const actor = sessions.get(bearer(req));
    if (!actor) throw httpError(401, 'Tu sesión ya no es válida. Vuelve a entrar.');
    return actor;
  };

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
    let tipo = req.query.tipo;
    if (typeof tipo !== 'string' || !TYPES.includes(tipo)) throw httpError(400, 'Tipo de documento inválido.');
    if (!uploaders[tipo].roles.includes(actor.role)) throw httpError(403, uploaders[tipo].denied);
    if (tipo === 'correccion') tipo = 'posicion';
    // For a delegation's position paper, the Mesa or the organization sends its corrected file or, with
    // recibido=1, the paper the delegation gave them by email or by hand.
    const staffPaper = tipo === 'posicion' && actor.role !== 'delegate';
    const onBehalf = staffPaper && req.query.tipo === 'posicion' && req.query.recibido === '1';
    const correcting = staffPaper && !onBehalf;
    const kind = staffPaper ? 'correccion' : tipo;

    // The delegation: a delegate's own (never the one in the query), or the one a correction is for.
    let pais = null;
    if (actor.role === 'delegate') {
      if (!actor.country) {
        throw httpError(409, tipo === 'posicion' ? 'Elige primero tu delegación para enviar el documento de posición.'
          : 'Elige primero tu delegación para enviar un borrador de resolución.');
      }
      pais = await delegationOf(db, live, cid, actor);
    } else if (staffPaper) {
      const value = req.query.pais;
      if (typeof value !== 'string' || !value.trim() || value.length > 128) {
        throw httpError(400, onBehalf ? 'Indica de qué delegación es el documento.' : 'Indica a qué delegación corresponde la corrección.');
      }
      pais = value.trim();
      if (onBehalf) {
        pais = await listedName(db, live, cid, pais);
        if (!pais) throw httpError(409, 'Esa delegación no figura en este comité. Añádela a la lista y vuelve a subir su documento.');
      }
    }
    // The version whoever adds a received paper has on screen (0: none). The delegation may have sent
    // its own meanwhile, and a replaced file is gone: it is never overwritten without being seen.
    const seen = Number(req.query.version ?? 0);
    const titulo = title(req.query.titulo, tipo === 'resolucion');
    // A guide starts public unless the query says otherwise. Everything else starts private; a
    // paper's new version keeps the visibility the Mesa chose.
    const publico = tipo === 'guia' ? visibility(req.query.publico) ?? true : false;
    const limit = documents.limits[kind];
    const tooLarge = () => httpError(413, `El archivo pesa más de ${documents.sizeLabel(limit)}, el máximo para ` +
      `${documents.kind(kind)}. Reduce su tamaño (por ejemplo, exportándolo de nuevo a PDF) y vuelve a subirlo.`);
    const declared = Number(req.get('content-length'));
    if (declared > limit) throw tooLarge();

    // What this upload replaces, and the checks that depend on earlier documents. They run once
    // before receiving the file (to answer at once) and again, alone, right before storing it.
    async function previous() {
      const query = {
        posicion: [`SELECT id,archivo,tamano,version FROM documentos WHERE comite_id=$1 AND tipo='posicion' AND lower(pais)=lower($2::text)`, [cid, pais]],
        normas_comite: [`SELECT id,archivo,tamano FROM documentos WHERE comite_id=$1 AND tipo='normas_comite'`, [cid]],
        normas: [`SELECT id,archivo,tamano FROM documentos WHERE conferencia_id=$1 AND tipo='normas'`, [conference]]
      }[tipo];
      return query ? (await db.query(...query)).rows[0] ?? null : null;
    }
    async function check(size) {
      const old = await previous();
      if (correcting && !old) throw httpError(404, 'Esta delegación aún no ha enviado su documento de posición.');
      if (onBehalf && Number(old?.version ?? 0) !== seen) {
        throw httpError(409, 'El documento de esta delegación acaba de cambiar. Míralo antes de sustituirlo.');
      }
      if (tipo === 'resolucion') {
        const drafts = await db.query(`SELECT count(*)::int AS n FROM documentos WHERE comite_id=$1 AND tipo='resolucion' AND estado='borrador'`, [cid]);
        if (drafts.rows[0].n >= draftLimit) {
          throw httpError(409, `Este comité ya tiene ${draftLimit} borradores de resolución. Borra alguno antes de subir otro.`);
        }
      }
      if (tipo === 'guia') {
        const guides = await db.query(`SELECT count(*)::int AS n FROM documentos WHERE comite_id=$1 AND tipo='guia'`, [cid]);
        if (guides.rows[0].n >= GUIDE_LIMIT) {
          throw httpError(409, `Este comité ya tiene ${GUIDE_LIMIT} guías de estudio. Borra alguna antes de subir otra.`);
        }
      }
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
        : { guia: titulo || 'Guía de estudio', posicion: 'Posición ' + pais, resolucion: titulo,
          normas: 'Normas de la conferencia', normas_comite: 'Normas especiales' }[tipo];
      const file = { nombre: documents.cleanName(named, format), mime: documents.format(format).mime };
      ({ row, old } = await documents.locked(conference, async () => {
        const replacing = await check(received.size);
        const key = await documents.store(conference, received);
        try {
          let result;
          if (correcting) {
            // The corrected file becomes the paper's new version, reviewed; its comment stays.
            result = await db.query(`UPDATE documentos SET archivo=$3, nombre_archivo=$4, mime=$5, tamano=$6::bigint, sha256=$7,
                version=version+1, estado='revisado', subido_por_rol=$8, subido_por=$9, recibido=false, subido_en=now(), actualizado_en=now()
              WHERE comite_id=$1 AND tipo='posicion' AND lower(pais)=lower($2::text) RETURNING *`,
            [cid, pais, key, file.nombre, file.mime, received.size, received.sha256, actor.role, actor.userId]);
          } else {
            const estado = { posicion: 'pendiente', resolucion: 'borrador' }[tipo] ?? null;
            result = await db.query(`INSERT INTO documentos(${inserted})
              SELECT conferencia_id, CASE WHEN $3::text='normas' THEN NULL ELSE id END, $3::text, $4::text, $5::text, $6::text,
                $7::text, $8::text, $9::bigint, $10::text, $11::text, $12::text, $13::text, $14::boolean, $15::boolean
              FROM comites WHERE id=$2 AND conferencia_id=$1
              ${conflicts[tipo] ?? ''} RETURNING *`,
            [conference, cid, tipo, pais, titulo, key, file.nombre, file.mime, received.size, received.sha256, estado,
              actor.role, actor.userId, publico, onBehalf]);
          }
          if (!result.rows[0]) {
            throw correcting ? httpError(404, 'Esta delegación aún no ha enviado su documento de posición.')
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
    documents.changed(conference, tipo === 'normas' ? null : cid);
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
