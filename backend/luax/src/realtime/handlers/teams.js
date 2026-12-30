const { field, httpError } = require('../../services/auth');
const { chairState } = require('../../services/committeeState');

const normalize = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : '';
const list = value => Array.isArray(value) ? value : [];
// Written out on purpose: the scoring of the delegations is never even read here.
const logs = ['registroIntervenciones', 'historicoMociones'];
const countryFields = ['id', 'nombre', 'bandera', 'flag', 'estatus', 'veto', 'tieneVeto', 'delegado'];

// Team performance (the Faculty Advisor view). A delegation belongs to a team when its profile
// names one, or else when the committee's country list does (the organization's country import).
// A faculty session always sees its own profile's team, read on every request so a team change
// applies at once; the organization may ask for one team or, with none, for every delegation.
// Only the delegations of that team and the speeches, motions and amendments they made leave the
// server: never notes, settings or other delegations.
function createTeamHandlers({ db, live }) {
  async function facultyTeam(actor) {
    const row = (await db.query(`SELECT equipo FROM perfiles WHERE id=$1 AND conferencia_id=$2 AND rol='faculty'
      AND revocado_en IS NULL`, [actor.profileId, actor.conferenceId])).rows[0];
    if (!row?.equipo) throw httpError(403, 'Acceso denegado');
    return row.equipo;
  }

  return {
    async 'teams.performance'({ actor, payload }) {
      const team = actor.role === 'faculty' ? await facultyTeam(actor)
        : payload.equipo == null || payload.equipo === '' ? null : field(payload.equipo, 128);
      const wanted = team && normalize(team);
      // Only the parts of each state this view reads, so a large conference stays a small read.
      const [committees, profiles] = await Promise.all([
        db.query(`SELECT id,nombre,
          jsonb_build_object('paises',private_state->'paises') AS backup,
          jsonb_build_object('paises',estado_debate->'state'->'paises','mociones',estado_debate->'state'->'mociones',
            'enmiendasSesion',estado_debate->'state'->'enmiendasSesion') AS public_state,
          jsonb_build_object(${logs.map(key => `'${key}',private_state->'${key}'`).join(',')}) AS chair_only
          FROM comites WHERE conferencia_id=$1 ORDER BY nombre,id`, [actor.conferenceId]),
        db.query(`SELECT comite_id,pais,nombre,equipo FROM perfiles WHERE conferencia_id=$1 AND rol='delegate'
          AND revocado_en IS NULL AND comite_id IS NOT NULL AND pais IS NOT NULL`, [actor.conferenceId])
      ]);
      const byCountry = new Map(profiles.rows.map(row => [row.comite_id + '\n' + normalize(row.pais), row]));
      const result = [];
      for (const row of committees.rows) {
        const cached = live.peek(row.id);
        const strip = value => Object.fromEntries(Object.entries(value || {}).filter(([, item]) => item != null));
        const state = { ...chairState(strip(row.backup), cached ? cached.state : strip(row.public_state)),
          ...strip(row.chair_only),
          ...Object.fromEntries(logs.filter(key => cached?.private[key]).map(key => [key, cached.private[key]])) };
        const members = [];
        for (const country of list(state.paises)) {
          const name = typeof country === 'string' ? country : country?.nombre;
          if (!normalize(name)) continue;
          const profile = byCountry.get(row.id + '\n' + normalize(name));
          const equipo = (profile?.equipo || (typeof country === 'object' && typeof country.equipo === 'string' ? country.equipo : '')).trim();
          if (wanted ? normalize(equipo) !== wanted : false) continue;
          const view = typeof country === 'object'
            ? Object.fromEntries(countryFields.filter(key => country[key] !== undefined).map(key => [key, country[key]]))
            : { nombre: name };
          members.push({ ...view, nombre: name, equipo: equipo || null, ...(profile && { delegado: profile.nombre }) });
        }
        if (!members.length) continue;
        const names = new Set(members.map(member => normalize(member.nombre)));
        const by = (...keys) => item => keys.some(key => names.has(normalize(item?.[key])));
        result.push({ id: row.id, nombre: row.nombre, datos_json: {
          paises: members,
          registroIntervenciones: list(state.registroIntervenciones).filter(by('pais', 'orador')),
          historicoMociones: list(state.historicoMociones).filter(by('proponente')),
          mociones: list(state.mociones).filter(by('proponente')),
          enmiendasSesion: { enmiendas: list(state.enmiendasSesion?.enmiendas).filter(by('paisProponente', 'proponente')) }
        } });
      }
      return { equipo: team, comites: result };
    }
  };
}

module.exports = { createTeamHandlers };
