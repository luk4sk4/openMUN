const { field, id, uuid, httpError, generateCode, codeDigest } = require('../../services/auth');
const { rooms } = require('../rooms');

const profileRoles = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'faculty'];
const maxImport = 1000;

// A faculty advisor belongs to no committee and always names a team; only delegations and faculty
// carry a team, and only delegations a country.
function profileInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'Perfil inválido');
  const rol = value.rol;
  if (!profileRoles.includes(rol)) throw httpError(400, 'Rol inválido');
  const nombre = field(value.nombre, 128);
  const comiteId = value.comiteId == null || value.comiteId === '' ? null : id(value.comiteId);
  const pais = value.pais == null || value.pais === '' ? null : field(value.pais, 128);
  const equipo = value.equipo == null || value.equipo === '' ? null : field(value.equipo, 128);
  if (rol === 'org' && comiteId) throw httpError(400, 'La organización no pertenece a un comité');
  if (rol === 'faculty' && comiteId) throw httpError(400, 'El faculty no pertenece a un comité');
  if (!['org', 'staff', 'faculty'].includes(rol) && !comiteId) throw httpError(400, 'Este rol necesita un comité');
  if (rol !== 'delegate' && pais) throw httpError(400, 'Solo las delegaciones tienen país');
  if (!['delegate', 'faculty'].includes(rol) && equipo) throw httpError(400, 'Solo las delegaciones y el faculty tienen equipo');
  if (rol === 'faculty' && !equipo) throw httpError(400, 'El faculty necesita un equipo');
  return { rol, nombre, comite_id: comiteId, pais, equipo };
}

function profileView(row) {
  return { id: row.id, rol: row.rol, nombre: row.nombre, comiteId: row.comite_id, pais: row.pais,
    equipo: row.equipo ?? null, revocado: Boolean(row.revocado_en), creadoEn: row.creado_en };
}

function createProfileHandlers({ io, db, sessions, live, pepper }) {
  const changed = actor => io.to(rooms.conferenceRole(actor.conferenceId, 'org'))
    .emit('conf-event', { type: 'profiles.changed', data: {} });

  async function requireCommittees(actor, inputs) {
    const wanted = [...new Set(inputs.map(input => input.comite_id).filter(Boolean))];
    if (!wanted.length) return;
    const result = await db.query('SELECT id FROM comites WHERE conferencia_id=$1 AND id = ANY($2::text[])', [actor.conferenceId, wanted]);
    if (result.rows.length !== wanted.length) throw httpError(400, 'Comité no disponible');
  }

  async function insert(actor, inputs) {
    await requireCommittees(actor, inputs);
    const codes = new Map();
    const rows = inputs.map(input => {
      const code = generateCode();
      const digest = codeDigest(code, pepper);
      codes.set(digest, code);
      return { ...input, codigo_hmac: digest };
    });
    const result = await db.query(`INSERT INTO perfiles(conferencia_id,comite_id,rol,nombre,pais,equipo,codigo_hmac)
      SELECT $1,p.comite_id,p.rol,p.nombre,p.pais,p.equipo,p.codigo_hmac
      FROM jsonb_to_recordset($2::jsonb) AS p(comite_id text,rol text,nombre text,pais text,equipo text,codigo_hmac text)
      RETURNING *`, [actor.conferenceId, JSON.stringify(rows)]);
    await live.refreshProfiles(new Set(inputs.map(input => input.comite_id)));
    changed(actor);
    return result.rows.map(row => ({ ...profileView(row), codigo: codes.get(row.codigo_hmac) }));
  }

  async function current(actor, profileId) {
    const row = (await db.query('SELECT * FROM perfiles WHERE id=$1 AND conferencia_id=$2', [uuid(profileId), actor.conferenceId])).rows[0];
    if (!row) throw httpError(404, 'Perfil no disponible');
    return row;
  }

  return {
    async 'profiles.list'({ actor, payload }) {
      const committee = payload.comiteId == null ? null : id(payload.comiteId);
      const result = await db.query(`SELECT * FROM perfiles WHERE conferencia_id=$1 AND ($2::text IS NULL OR comite_id=$2)
        ORDER BY comite_id NULLS FIRST, rol, nombre LIMIT 10000`, [actor.conferenceId, committee]);
      return { perfiles: result.rows.map(profileView) };
    },

    async 'profiles.create'({ actor, payload }) {
      const [perfil] = await insert(actor, [profileInput(payload)]);
      return { perfil };
    },

    async 'profiles.import'({ actor, payload }) {
      if (!Array.isArray(payload.perfiles) || !payload.perfiles.length || payload.perfiles.length > maxImport) {
        throw httpError(400, 'Importe entre 1 y ' + maxImport + ' perfiles por lote');
      }
      return { perfiles: await insert(actor, payload.perfiles.map(profileInput)) };
    },

    // Changing role, committee or delegation signs the person out so the new scope applies at once.
    // A team change does not: the team view reads the profile's team on every request.
    async 'profiles.update'({ actor, payload }) {
      const before = await current(actor, payload.id);
      const next = profileInput({
        rol: payload.rol ?? before.rol,
        nombre: payload.nombre ?? before.nombre,
        comiteId: payload.comiteId !== undefined ? payload.comiteId : before.comite_id,
        pais: payload.pais !== undefined ? payload.pais : before.pais,
        equipo: payload.equipo !== undefined ? payload.equipo : before.equipo
      });
      await requireCommittees(actor, [next]);
      const row = (await db.query(`UPDATE perfiles SET rol=$3,nombre=$4,comite_id=$5,pais=$6,equipo=$7
        WHERE id=$1 AND conferencia_id=$2 RETURNING *`, [before.id, actor.conferenceId, next.rol, next.nombre, next.comite_id, next.pais,
        next.equipo])).rows[0];
      if (before.rol !== row.rol || before.comite_id !== row.comite_id || before.pais !== row.pais) {
        await sessions.revoke({ profileId: row.id });
      }
      await live.refreshProfiles(new Set([before.comite_id, row.comite_id]));
      changed(actor);
      return { perfil: profileView(row) };
    },

    async 'profiles.revoke'({ actor, payload }) {
      const row = (await db.query(`UPDATE perfiles SET revocado_en=COALESCE(revocado_en, now())
        WHERE id=$1 AND conferencia_id=$2 RETURNING *`, [uuid(payload.id), actor.conferenceId])).rows[0];
      if (!row) throw httpError(404, 'Perfil no disponible');
      await sessions.revoke({ profileId: row.id });
      await live.refreshProfiles([row.comite_id]);
      changed(actor);
      return { perfil: profileView(row) };
    },

    // Issue a new code (the old one stops working) and reactivate a revoked profile.
    async 'profiles.rotate'({ actor, payload }) {
      const code = generateCode();
      const row = (await db.query(`UPDATE perfiles SET codigo_hmac=$3, revocado_en=NULL
        WHERE id=$1 AND conferencia_id=$2 RETURNING *`, [uuid(payload.id), actor.conferenceId, codeDigest(code, pepper)])).rows[0];
      if (!row) throw httpError(404, 'Perfil no disponible');
      await sessions.revoke({ profileId: row.id });
      await live.refreshProfiles([row.comite_id]);
      changed(actor);
      return { perfil: { ...profileView(row), codigo: code } };
    }
  };
}

module.exports = { createProfileHandlers, profileInput, profileView };
