const { field, id, httpError, isGlobal } = require('../../services/auth');
const { rooms, senderRooms, isDesk, readersOf } = require('../rooms');

// Every notice of the conference, also those for one committee or one role in it (they replaced the
// old room announcements). Target codes:
//   GLOBAL (or none): the whole conference.        <committee id>: everyone in that committee.
//   SECRETARIA / ORGANIZACION: the organization.   STAFF_ALL, CHAIRS_ALL: that role in every committee.
//   CHAIR_<id>, STAFF_COMITE_<id>, SECRETARIA_COMITE_<id>, BACKROOM_<id>, DELEGADOS_<id>: that role
//   in one committee.
const committeeRoleCodes = Object.freeze({ CHAIR_: 'chair', STAFF_COMITE_: 'staff', SECRETARIA_COMITE_: 'secretariat',
  BACKROOM_: 'backroom', DELEGADOS_: 'delegate' });
const committeeRoleCode = /^(CHAIR_|STAFF_COMITE_|SECRETARIA_COMITE_|BACKROOM_|DELEGADOS_)(.+)$/;

function noticeTarget(value) {
  if (value == null || ['GLOBAL', 'ALL', 'TODOS'].includes(value)) return { committee: null, role: null, code: null };
  // Before any lookup: an object as a key is converted with its own toString, which may not be one.
  if (typeof value !== 'string') throw httpError(400, 'Destinatario inválido');
  const roles = { SECRETARIA: 'org', ORGANIZACION: 'org', STAFF_ALL: 'staff', CHAIRS_ALL: 'chair' };
  if (Object.hasOwn(roles, value)) return { committee: null, role: roles[value], code: value };
  const match = committeeRoleCode.exec(value);
  const committee = id((match?.[2] || value).toLowerCase());
  return { committee, role: match ? committeeRoleCodes[match[1]] : null, code: value };
}

// Who may read a conference notice. noticeRooms below must deliver to exactly these people.
function canReadNotice(actor, row) {
  if (actor?.conferenceId !== row.conferencia_id) return false;
  if (actor.role === 'org') return true;
  if (row.emisor_rol === actor.role && row.emisor_id === actor.userId) return true;
  const committee = !row.comite_id || row.comite_id === actor.committeeId || (isGlobal(actor) && actor.role === 'staff');
  return committee && (!row.destino_rol || readersOf(row.destino_rol).includes(actor.role));
}

function noticeRooms(row) {
  const c = row.conferencia_id;
  const names = [...senderRooms(c, row.emisor_rol, row.emisor_id), rooms.conferenceRole(c, 'org')];
  if (!row.comite_id) names.push(...(row.destino_rol ? readersOf(row.destino_rol).map(role => rooms.conferenceRole(c, role)) : [rooms.conference(c)]));
  else if (!row.destino_rol) names.push(rooms.member(c, row.comite_id), rooms.global(c));
  else {
    names.push(...readersOf(row.destino_rol).map(role => rooms.memberRole(c, row.comite_id, role)));
    if (row.destino_rol === 'staff') names.push(rooms.globalRole(c, 'staff'));
  }
  return names;
}

function noticeView(row) {
  return { id: row.id, conferencia_id: row.conferencia_id, comite_id: row.notice_target,
    emisor: row.emisor_rol === 'org' ? 'organizacion' : row.emisor_rol,
    tipo: row.tipo_aviso, mensaje: row.contenido, activo: row.estado === 'delivered', creado_en: row.creado_en };
}

const noticeId = value => {
  const text = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof text !== 'string' || !/^[1-9][0-9]{0,18}$/.test(text) || BigInt(text) > 9223372036854775807n) {
    throw httpError(400, 'Aviso inválido');
  }
  return text;
};

function createNoticeHandlers({ io, db }) {
  const emit = (row, type, data) => io.to(noticeRooms(row)).emit('conf-event', { type, data });

  // The organization and the sender may withdraw a notice; a committee's Mesa also those sent to its
  // committee (as it could with the old room announcements).
  async function modify({ actor, payload }, remove) {
    const result = await db.query(`${remove ? 'DELETE FROM mensajes' : "UPDATE mensajes SET estado='archived'"}
      WHERE id=$1 AND conferencia_id=$2 AND tipo_aviso IS NOT NULL AND tipo_aviso <> 'room_announcement'
      AND ($3='org' OR (emisor_rol=$3 AND emisor_id=$4) OR ($6 AND comite_id=$5)) RETURNING *`,
    [noticeId(payload.id), actor.conferenceId, actor.role, actor.userId, actor.committeeId || null, isDesk(actor.role)]);
    const row = result.rows[0];
    if (!row) throw httpError(404, 'Aviso no disponible');
    emit(row, 'notice.archived', { id: row.id, conferencia_id: row.conferencia_id });
    return {};
  }

  return {
    async 'notices.list'({ actor, payload }) {
      const result = await db.query(`SELECT * FROM mensajes WHERE conferencia_id=$1 AND tipo_aviso IS NOT NULL
        AND tipo_aviso <> 'room_announcement'
        AND (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' > statement_timestamp() AT TIME ZONE 'UTC'
        ORDER BY creado_en DESC,id DESC LIMIT 1000`, [actor.conferenceId]);
      const all = payload.todos === true;
      return { avisos: result.rows.filter(row => canReadNotice(actor, row) && (all || row.estado === 'delivered')).map(noticeView) };
    },

    async 'notices.create'({ actor, payload }) {
      const target = noticeTarget(payload.comite_id);
      if (target.committee && actor.committeeId && actor.committeeId !== target.committee && !isGlobal(actor)) {
        throw httpError(403, 'Acceso denegado');
      }
      const type = field(payload.tipo || 'info', 32);
      if (type === 'room_announcement') throw httpError(400, 'Tipo de aviso reservado');
      const content = field(payload.mensaje, 8000);
      if (target.committee) {
        const exists = await db.query('SELECT 1 FROM comites WHERE id=$1 AND conferencia_id=$2', [target.committee, actor.conferenceId]);
        if (!exists.rowCount) throw httpError(404, 'Comité no disponible');
      }
      const result = await db.query(`INSERT INTO mensajes(conferencia_id,comite_id,emisor_rol,emisor_id,
        destino_tipo,destino_rol,contenido,tipo_aviso,notice_target)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [actor.conferenceId, target.committee, actor.role, actor.userId, target.role ? 'role' : 'all', target.role, content, type, target.code]);
      const row = result.rows[0];
      emit(row, 'notice.created', noticeView(row));
      return { id: row.id, aviso: noticeView(row) };
    },

    'notices.archive': ctx => modify(ctx, false),
    'notices.delete': ctx => modify(ctx, true)
  };
}

module.exports = { createNoticeHandlers, noticeTarget, canReadNotice, noticeRooms, noticeView };
