const { httpError } = require('../../services/auth');
const { normalize } = require('../../services/documents');
const { rooms } = require('../rooms');

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reviewStates = { posicion: ['pendiente', 'revisado', 'aprobado'], resolucion: ['borrador', 'aprobada'] };
const unavailable = () => httpError(404, 'Documento no disponible.');

// Listing, review and deletion of committee documents (the files go up and down over HTTP, see
// src/routes/documents.js). Who sees what is decided in src/services/documents.js (canSee).
function createDocumentHandlers({ io, db, documents }) {
  // The committee's audience, as for 'committees.changed': its members, conference-wide staff and
  // the organization, and observers (who may read its study guide).
  documents.onChange = (conferenceId, committeeId) => io.to([rooms.member(conferenceId, committeeId), rooms.global(conferenceId),
    rooms.conferenceRole(conferenceId, 'observer')]).emit('conf-event', { type: 'documents.changed', data: { comiteId: committeeId } });

  async function visible({ actor, payload, committeeId }) {
    if (typeof payload.id !== 'string' || !uuidPattern.test(payload.id)) throw unavailable();
    const row = (await db.query('SELECT * FROM documentos WHERE id=$1 AND comite_id=$2', [payload.id, committeeId])).rows[0];
    if (!row || !documents.canSee(actor, row)) throw unavailable();
    return row;
  }

  return {
    async 'documents.list'({ actor, committeeId }) {
      const filter = documents.visibleFilter(actor, committeeId);
      const result = await db.query(`SELECT * FROM documentos WHERE comite_id=$1 AND conferencia_id=$2 AND (tipo='guia'
          OR (tipo='resolucion' AND $3::boolean)
          OR (tipo IN ('posicion','correccion') AND ($4::boolean OR lower(pais)=lower($5::text))))
        ORDER BY subido_en,id`, [committeeId, actor.conferenceId, filter.resolutions, filter.papers, filter.country]);
      const quota = actor.role === 'org' || actor.role === 'chair' || actor.role === 'secretariat'
        ? { usado: await documents.used(actor.conferenceId), total: documents.quota } : null;
      return { documentos: result.rows.filter(row => documents.canSee(actor, row)).map(documents.view),
        limites: { ...documents.limits }, cuota: quota };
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

    // guia and correccion: organization or the committee's Mesa. posicion: also its own delegation,
    // and its correction goes with it. resolucion: organization or Mesa, or the delegation that
    // uploaded it while it is still a draft.
    async 'documents.delete'(ctx) {
      const { actor, committeeId } = ctx;
      const row = await visible(ctx);
      const staff = actor.role === 'org' || actor.role === 'chair' || actor.role === 'secretariat';
      const own = actor.role === 'delegate' && actor.committeeId === committeeId && actor.country != null &&
        normalize(actor.country) === normalize(row.pais);
      if (row.tipo === 'resolucion' && !staff && own && row.subido_por_rol === 'delegate' && row.estado !== 'borrador') {
        throw httpError(403, 'Esta resolución está aprobada: solo la Mesa o la organización pueden borrarla.');
      }
      const allowed = staff || (own && (row.tipo === 'posicion' || (row.tipo === 'resolucion' && row.subido_por_rol === 'delegate')));
      if (!allowed) throw httpError(403, 'No puedes borrar este documento.');
      const removed = await documents.locked(actor.conferenceId, () => db.query(`WITH removed AS (
          DELETE FROM documentos WHERE comite_id=$1
            AND (id=$2 OR ($3::boolean AND tipo='correccion' AND lower(pais)=lower($4::text)))
            AND ($5::boolean OR estado='borrador')
          RETURNING id,conferencia_id,archivo),
        touched AS (UPDATE conferencias SET ultimo_cambio=now() WHERE id IN (SELECT conferencia_id FROM removed))
        SELECT id,conferencia_id,archivo FROM removed`,
      [committeeId, row.id, row.tipo === 'posicion', row.pais, staff || row.tipo !== 'resolucion']));
      if (!removed.rows.some(item => item.id === row.id)) {
        throw row.tipo === 'resolucion' && !staff
          ? httpError(403, 'Esta resolución está aprobada: solo la Mesa o la organización pueden borrarla.') : unavailable();
      }
      for (const item of removed.rows) await documents.remove(documents.fileOf(item.conferencia_id, item.archivo));
      documents.changed(actor.conferenceId, committeeId);
      return {};
    }
  };
}

module.exports = { createDocumentHandlers };
