const { field, id, httpError } = require('../../services/auth');
const { rooms } = require('../rooms');

const committeeFilter = "($2::text IS NULL OR ($2::text = 'GLOBAL' AND comite_id IS NULL) OR comite_id = $2::text)";

function filter(value) {
  if (value == null || value === 'TODOS') return null;
  if (value === 'GLOBAL') return value;
  return id(value);
}

function taskId(value) {
  const text = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof text !== 'string' || !/^[1-9][0-9]{0,18}$/.test(text) || BigInt(text) > 9223372036854775807n) {
    throw httpError(400, 'Tarea inválida');
  }
  return text;
}

// Organization and conference-wide staff manage every task. Committee staff read conference-wide
// tasks and their committee's tasks, and change only their committee's tasks.
function createChecklistHandlers({ io, db }) {
  const limitOf = actor => actor.role === 'staff' ? actor.committeeId : null;
  const audience = (c, k) => k
    ? [rooms.conferenceRole(c, 'org'), rooms.memberRole(c, k, 'staff'), rooms.globalRole(c, 'staff')]
    : [rooms.conferenceRole(c, 'org'), rooms.conferenceRole(c, 'staff')];
  const changed = (actor, committee) => io.to(audience(actor.conferenceId, committee))
    .emit('conf-event', { type: 'checklist.changed', data: { comite_id: committee } });

  return {
    async 'checklist.list'({ actor, payload }) {
      const result = await db.query(`
        SELECT id,conferencia_id,comite_id,titulo,completado,asignado_a,creado_en
        FROM checklist_staff WHERE conferencia_id = $1 AND ${committeeFilter}
          AND ($3::text IS NULL OR comite_id=$3 OR comite_id IS NULL)
        ORDER BY completado IS TRUE, creado_en DESC, id DESC LIMIT 2000
      `, [actor.conferenceId, filter(payload.comite_id), limitOf(actor)]);
      return { checklist: result.rows };
    },

    async 'checklist.create'({ actor, payload }) {
      const committee = payload.comite_id == null ? null : id(payload.comite_id);
      const limit = limitOf(actor);
      if (limit && committee !== limit) throw httpError(403, 'Solo puede crear tareas de su comité');
      const title = field(payload.titulo, 255);
      const assignee = payload.asignado_a == null ? null : field(payload.asignado_a, 128);
      const result = await db.query(`
        INSERT INTO checklist_staff(conferencia_id,comite_id,titulo,asignado_a)
        SELECT id,$2::text,$3,$4 FROM conferencias WHERE id = $1
          AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM comites WHERE id = $2::text AND conferencia_id = $1))
        RETURNING id
      `, [actor.conferenceId, committee, title, assignee]);
      if (!result.rows[0]) throw httpError(404, 'Conferencia o comité no disponible');
      changed(actor, committee);
      return { id: result.rows[0].id };
    },

    async 'checklist.toggle'({ actor, payload }) {
      if (typeof payload.completado !== 'boolean') throw httpError(400, 'Estado de tarea inválido');
      const result = await db.query(`UPDATE checklist_staff SET completado = $3
        WHERE conferencia_id = $1 AND id = $2 AND ($4::text IS NULL OR comite_id=$4) RETURNING comite_id`,
      [actor.conferenceId, taskId(payload.id), payload.completado, limitOf(actor)]);
      if (!result.rows[0]) throw httpError(404, 'Tarea no disponible');
      changed(actor, result.rows[0].comite_id);
      return {};
    },

    async 'checklist.delete'({ actor, payload }) {
      const result = await db.query(`DELETE FROM checklist_staff
        WHERE conferencia_id = $1 AND id = $2 AND ($3::text IS NULL OR comite_id=$3) RETURNING comite_id`,
      [actor.conferenceId, taskId(payload.id), limitOf(actor)]);
      if (!result.rows[0]) throw httpError(404, 'Tarea no disponible');
      changed(actor, result.rows[0].comite_id);
      return {};
    },

    async 'checklist.clearDone'({ actor, payload }) {
      const scope = filter(payload.comite_id);
      const result = await db.query(`
        WITH deleted AS (
          DELETE FROM checklist_staff WHERE conferencia_id = $1 AND completado IS TRUE AND ${committeeFilter}
            AND ($3::text IS NULL OR comite_id=$3) RETURNING id
        ), touch AS (
          UPDATE conferencias SET ultimo_cambio = GREATEST(ultimo_cambio, statement_timestamp())
          WHERE id = $1 AND EXISTS (SELECT 1 FROM deleted)
        )
        SELECT count(*)::int AS eliminados FROM deleted
      `, [actor.conferenceId, scope, limitOf(actor)]);
      changed(actor, scope && scope !== 'GLOBAL' ? scope : null);
      return { eliminados: result.rows[0].eliminados };
    }
  };
}

module.exports = { createChecklistHandlers };
