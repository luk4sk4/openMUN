const { httpError, isGlobal } = require('../../services/auth');
const { normalize, ENDORSEMENTS, presentIn, automaticMinimum, delegationsOf, delegationOf } = require('../../services/documents');
const { rooms } = require('../rooms');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reviewStates = { posicion: ['pendiente', 'revisado', 'aprobado'], resolucion: ['borrador', 'aprobada'] };
const unavailable = () => httpError(404, 'Documento no disponible.');
const STAFF = ['org', 'chair', 'secretariat'];

// Listing, review, visibility and deletion of documents (the files go up and down over HTTP, see
// src/routes/documents.js). Who sees what is decided in src/services/documents.js (canSee). Every
// committee list also carries the conference's rules (tipo 'normas', no committee), and those are
// reached and deleted through any committee of the conference.
function createDocumentHandlers({ io, db, live, documents }) {
  // A committee's documents go to its members and to the organization and conference-wide staff;
  // the conference's rules to everyone in the conference.
  documents.onChange = (conferenceId, committeeId) => io.to(committeeId == null ? rooms.conference(conferenceId)
    : [rooms.member(conferenceId, committeeId), rooms.global(conferenceId)])
    .emit('conf-event', { type: 'documents.changed', data: { comiteId: committeeId ?? null } });

  async function visible({ actor, payload, committeeId }) {
    if (typeof payload.id !== 'string' || !uuidPattern.test(payload.id)) throw unavailable();
    const row = (await db.query(`SELECT * FROM documentos WHERE id=$1 AND conferencia_id=$3
      AND (comite_id=$2 OR (tipo='normas' AND comite_id IS NULL))`, [payload.id, committeeId, actor.conferenceId])).rows[0];
    if (!row || !documents.canSee(actor, row)) throw unavailable();
    return row;
  }

  // The signatures a draft needs in this committee: the number the Mesa set, or the automatic one.
  async function minimumOf(committeeId) {
    const [stored, paises] = await Promise.all([
      db.query('SELECT minimo_avales FROM comites WHERE id=$1', [committeeId]), delegationsOf(db, live, committeeId)]);
    const fixed = stored.rows[0]?.minimo_avales ?? null;
    return { minimo: fixed ?? automaticMinimum(paises), automatico: fixed === null, presentes: presentIn(paises) };
  }

  return {
    async 'documents.list'({ actor, committeeId }) {
      const result = await db.query(`SELECT * FROM documentos WHERE conferencia_id=$2
          AND (comite_id=$1 OR (tipo='normas' AND comite_id IS NULL))
        ORDER BY subido_en,id`, [committeeId, actor.conferenceId]);
      const quota = STAFF.includes(actor.role) ? { usado: await documents.used(actor.conferenceId), total: documents.quota } : null;
      return { documentos: result.rows.filter(row => documents.canSee(actor, row)).map(documents.view),
        limites: { ...documents.limits }, cuota: quota,
        // Only for whoever reads the committee's resolutions (canSee).
        avales: actor.committeeId === committeeId || isGlobal(actor) ? await minimumOf(committeeId) : null };
    },

    // Position papers: state (pendiente, revisado, aprobado) and/or a comment for the delegation.
    // Resolutions: 'aprobada' approves this one and returns any other approved one to draft, in one
    // statement; 'borrador' withdraws the approval.
    async 'documents.review'(ctx) {
      const { actor, payload, committeeId } = ctx;
      const row = await visible(ctx);
      const states = reviewStates[row.tipo];
      if (!states) throw httpError(400, 'Solo se revisan los documentos de posición y las resoluciones.');
      const setState = payload.estado !== undefined;
      const setComment = payload.comentario !== undefined;
      if (!setState && !setComment) throw httpError(400, 'Indica el nuevo estado o un comentario.');
      if (setState && !states.includes(payload.estado)) throw httpError(400, 'Estado inválido para este documento.');
      let comment = null;
      if (setComment && payload.comentario !== null) {
        if (typeof payload.comentario !== 'string' || payload.comentario.includes('\0')) throw httpError(400, 'Comentario inválido.');
        if (payload.comentario.length > 4000) throw httpError(400, 'El comentario no puede tener más de 4000 caracteres.');
        comment = payload.comentario.trim() || null;
      }
      const updated = await documents.locked(actor.conferenceId, async () => {
        const result = row.tipo === 'resolucion' && payload.estado === 'aprobada'
          ? await db.query(`UPDATE documentos SET estado=CASE WHEN id=$2 THEN 'aprobada' ELSE 'borrador' END,
              comentario=CASE WHEN id=$2 AND $3::boolean THEN $4::text ELSE comentario END, actualizado_en=now()
            WHERE comite_id=$1 AND tipo='resolucion' AND (id=$2 OR estado='aprobada')
              AND EXISTS (SELECT 1 FROM documentos WHERE id=$2 AND comite_id=$1 AND tipo='resolucion')
            RETURNING *`, [committeeId, row.id, setComment, comment])
          : await db.query(`UPDATE documentos SET estado=COALESCE($3::text, estado),
              comentario=CASE WHEN $4::boolean THEN $5::text ELSE comentario END, actualizado_en=now()
            WHERE id=$1 AND comite_id=$2 RETURNING *`, [row.id, committeeId, setState ? payload.estado : null, setComment, comment]);
        return result.rows.find(item => item.id === row.id);
      });
      if (!updated) throw unavailable();
      documents.changed(actor.conferenceId, committeeId);
      return { documento: documents.view(updated) };
    },

    // A delegation sponsors ('patrocina') or signs ('firma') a draft resolution of its committee, or
    // withdraws (null). It is always the session's own delegation, whatever the request says. Each
    // signature changes only its own key in one statement, so simultaneous ones are all kept.
    async 'documents.endorse'(ctx) {
      const { actor, payload, committeeId } = ctx;
      const { tipo } = payload;
      if (tipo !== null && !ENDORSEMENTS.includes(tipo)) throw httpError(400, 'Indica si patrocinas, firmas o retiras tu firma.');
      const closed = () => httpError(409, 'Esta resolución ya está aprobada: no admite cambios en sus firmas.');
      // Again only when the row was rewritten meanwhile (its delegation was renamed, see moveDocuments).
      for (let attempt = 0; attempt < 3; attempt++) {
        const row = await visible(ctx);
        if (row.tipo !== 'resolucion') throw httpError(400, 'Solo se patrocinan o firman los borradores de resolución.');
        if (row.estado !== 'borrador') throw closed();
        if (!actor.country) throw httpError(409, 'Elige primero tu delegación para firmar un borrador de resolución.');
        const pais = await delegationOf(db, live, committeeId, actor);
        const key = normalize(pais);
        if (key === normalize(row.pais)) {
          if (tipo === 'patrocina') return { documento: documents.view(row) };
          throw httpError(409, 'Tu delegación subió este borrador: consta como patrocinadora y no puede retirarse.');
        }
        if ((row.avales[key]?.tipo ?? null) === tipo) return { documento: documents.view(row) };
        const updated = (await db.query(`UPDATE documentos SET actualizado_en=now(), avales=CASE WHEN $4::text IS NULL THEN avales - $3::text
              ELSE avales || jsonb_build_object($3::text, jsonb_build_object('pais', $5::text, 'tipo', $4::text)) END
            WHERE id=$1 AND comite_id=$2 AND estado='borrador' RETURNING *`, [row.id, committeeId, key, tipo, pais])).rows[0];
        if (!updated) continue;
        documents.changedGrouped(actor.conferenceId, committeeId);
        return { documento: documents.view(updated) };
      }
      throw unavailable();
    },

    // The signatures a draft needs to be presented: a whole number, or null for the automatic one. It
    // informs the room; the Mesa may approve a draft below it.
    async 'documents.threshold'({ actor, payload, committeeId }) {
      const { minimo } = payload;
      if (minimo !== null && !(Number.isInteger(minimo) && minimo >= 1 && minimo <= 200)) {
        throw httpError(400, 'El mínimo de firmas debe ser un número entero entre 1 y 200.');
      }
      await db.query('UPDATE comites SET minimo_avales=$2::smallint WHERE id=$1', [committeeId, minimo]);
      documents.changed(actor.conferenceId, committeeId);
      return { avales: await minimumOf(committeeId) };
    },

    // Public or private, for a study guide or a position paper ({ id, publico }), or for every
    // position paper of the committee at once ({ tipo: 'posicion', publico }). The organization and
    // the committee's Mesa decide (the policy table admits no one else).
    async 'documents.visibility'(ctx) {
      const { actor, payload, committeeId } = ctx;
      if (typeof payload.publico !== 'boolean') throw httpError(400, 'Indica si el documento es público o privado.');
      let result;
      if (payload.id === undefined && payload.tipo === 'posicion') {
        result = await db.query(`UPDATE documentos SET publico=$2, actualizado_en=now()
          WHERE comite_id=$1 AND tipo='posicion' AND publico<>$2 RETURNING *`, [committeeId, payload.publico]);
      } else {
        const row = await visible(ctx);
        if (row.tipo !== 'guia' && row.tipo !== 'posicion') {
          throw httpError(400, 'Solo las guías de estudio y los documentos de posición pueden ser públicos o privados.');
        }
        result = await db.query('UPDATE documentos SET publico=$3, actualizado_en=now() WHERE id=$1 AND comite_id=$2 RETURNING *',
          [row.id, committeeId, payload.publico]);
        if (!result.rows[0]) throw unavailable();
      }
      if (result.rows.length) documents.changed(actor.conferenceId, committeeId);
      return { cambiados: result.rows.length, documentos: result.rows.map(documents.view) };
    },

    // guia: organization or the committee's Mesa. normas_comite: organization or chair. normas:
    // organization. posicion: also its own delegation. resolucion: organization or Mesa, or the
    // delegation that uploaded it while it is still a draft.
    async 'documents.delete'(ctx) {
      const { actor, committeeId } = ctx;
      const row = await visible(ctx);
      const staff = STAFF.includes(actor.role);
      const own = actor.role === 'delegate' && actor.committeeId === committeeId && actor.country != null &&
        normalize(actor.country) === normalize(row.pais);
      if (row.tipo === 'resolucion' && !staff && own && row.subido_por_rol === 'delegate' && row.estado !== 'borrador') {
        throw httpError(403, 'Esta resolución está aprobada: solo la Mesa o la organización pueden borrarla.');
      }
      const allowed = {
        normas: actor.role === 'org',
        normas_comite: actor.role === 'org' || actor.role === 'chair',
        guia: staff,
        posicion: staff || own,
        resolucion: staff || (own && row.subido_por_rol === 'delegate')
      }[row.tipo];
      if (!allowed) throw httpError(403, 'No puedes borrar este documento.');
      const removed = await documents.locked(actor.conferenceId, () => db.query(`WITH removed AS (
          DELETE FROM documentos WHERE id=$1 AND ($2::boolean OR estado='borrador')
          RETURNING id,conferencia_id,archivo),
        touched AS (UPDATE conferencias SET ultimo_cambio=now() WHERE id IN (SELECT conferencia_id FROM removed))
        SELECT id,conferencia_id,archivo FROM removed`,
      [row.id, staff || row.tipo !== 'resolucion']));
      if (!removed.rows.length) {
        throw row.tipo === 'resolucion' && !staff
          ? httpError(403, 'Esta resolución está aprobada: solo la Mesa o la organización pueden borrarla.') : unavailable();
      }
      for (const item of removed.rows) await documents.remove(documents.fileOf(item.conferencia_id, item.archivo));
      documents.changed(actor.conferenceId, row.tipo === 'normas' ? null : committeeId);
      return {};
    }
  };
}

module.exports = { createDocumentHandlers };
