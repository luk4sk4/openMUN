// Which faculty advisors each team has. Teams are compared as the server does (handlers/teams.js):
// "blue school" and "Blue School " are the same team.
export const claveEquipo = value => String(value ?? '').trim().toLocaleLowerCase('es');

// equipos: names seen in the committees. perfiles: the conference's faculty profiles. A team that only
// an advisor's profile names is listed too, or its access could not be removed here.
export function accesoPorEquipo(equipos, perfiles) {
  const filas = new Map();
  const fila = equipo => {
    const clave = claveEquipo(equipo);
    if (clave && !filas.has(clave)) filas.set(clave, { equipo: String(equipo).trim(), asesores: [] });
    return filas.get(clave);
  };
  equipos.forEach(fila);
  for (const perfil of perfiles) if (perfil.rol === 'faculty' && !perfil.revocado) fila(perfil.equipo)?.asesores.push(perfil);
  return [...filas.values()].sort((a, b) => a.equipo.localeCompare(b.equipo, 'es'));
}

// The name of a new advisor's profile; the organization can change it in Profiles. 128: the server's limit.
export function nombreAsesor({ equipo, asesores }) {
  const usados = new Set(asesores.map(perfil => perfil.nombre));
  for (let n = 1; ; n++) {
    const final = n === 1 ? '' : ' ' + n;
    const nombre = ('Faculty ' + equipo).slice(0, 128 - final.length) + final;
    if (!usados.has(nombre)) return nombre;
  }
}
