// Los dos formatos de debate de competición que más se usan, con sus tiempos en segundos.
//   British Parliamentary: https://en.wikipedia.org/wiki/British_Parliamentary_Style
//   World Schools: https://www.speechanddebate.org/wp-content/uploads/WS-Norms-2024.docx
// abre y cierra: entre qué segundos se admiten puntos de información.
// orden: [papel, equipo, réplica]. Los nombres de cada papel y equipo están en textos.js.
export const FORMATOS = {
  bp: {
    discurso: 420, abre: 60, cierra: 360, preparacion: 900, notas: [50, 100],
    equipos: ['CAG', 'CAO', 'CBG', 'CBO'], puntos: [3, 2, 1, 0],
    orden: [['pm', 'CAG'], ['lo', 'CAO'], ['dpm', 'CAG'], ['dlo', 'CAO'], ['mg', 'CBG'], ['mo', 'CBO'], ['gw', 'CBG'], ['ow', 'CBO']]
  },
  ws: {
    discurso: 480, abre: 60, cierra: 420, preparacion: 3600, notas: [60, 80],
    equipos: ['P', 'O'],
    orden: [['p1', 'P'], ['o1', 'O'], ['p2', 'P'], ['o2', 'O'], ['p3', 'P'], ['o3', 'O'], ['ro', 'O', true], ['rp', 'P', true]]
  }
};
const REPLICA = 240;
export const PUNTO = 15; // lo que dura un punto de información

export const duracion = (formato, i) => FORMATOS[formato].orden[i][2] ? REPLICA : FORMATOS[formato].discurso;
// La réplica se puntúa sobre la mitad.
export const rango = (formato, i) => FORMATOS[formato].notas.map(n => FORMATOS[formato].orden[i][2] ? n / 2 : n);

// En qué momento del discurso se está, que decide si se admiten puntos.
export function momento(formato, i, segundos) {
  const { abre, cierra, orden } = FORMATOS[formato];
  if (segundos >= duracion(formato, i)) return 'fin';
  if (orden[i][2]) return 'replica';
  return segundos < abre ? 'inicio' : segundos < cierra ? 'abierto' : 'final';
}

// Los golpes de campana al pasar de un segundo a otro: uno al abrir y al cerrar los puntos, dos al acabar.
export function golpes(formato, i, antes, ahora) {
  const cruza = s => antes < s && ahora >= s;
  if (cruza(duracion(formato, i))) return 2;
  const { abre, cierra, orden } = FORMATOS[formato];
  return !orden[i][2] && (cruza(abre) || cruza(cierra)) ? 1 : 0;
}

export const reloj = segundos => `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`;

// Un equipo pasa a un puesto; quien lo tuviera se queda con el que deja libre.
export function colocar(formato, puestos, equipo, puesto) {
  const { equipos } = FORMATOS[formato];
  const otro = equipos.find(e => e !== equipo && puestos[e] === puesto);
  const nuevos = { ...puestos, [equipo]: puesto };
  if (otro) nuevos[otro] = puestos[equipo];
  const libres = equipos.filter(e => !nuevos[e]);
  if (libres.length === 1) nuevos[libres[0]] = equipos.map((_, k) => k + 1).find(k => !Object.values(nuevos).includes(k));
  return nuevos;
}

const vacia = nota => nota === undefined || nota === '';

// El fallo: estado 'ordenar' (cuántos equipos faltan), 'notas' (cuántas faltan o no valen), 'cruzado'
// (quien queda por delante no suma más) o 'listo'. Las notas son opcionales: o todas, o ninguna.
export function fallo(formato, puestos = {}, notas = {}) {
  const { equipos, orden, puntos } = FORMATOS[formato];
  const suma = Object.fromEntries(equipos.map(e => [e, orden.reduce((s, [, suyo], i) => s + (suyo === e ? Number(notas[i]) || 0 : 0), 0)]));
  const base = { suma };
  const sinPuesto = equipos.filter(e => !puestos[e]).length;
  if (sinPuesto) return { ...base, estado: 'ordenar', faltan: sinPuesto };
  const clasificacion = [...equipos].sort((a, b) => puestos[a] - puestos[b])
    .map((equipo, k) => ({ equipo, puesto: k + 1, puntos: puntos?.[k] }));
  if (orden.some((_, i) => !vacia(notas[i]))) {
    const malas = orden.filter((_, i) => { const [min, max] = rango(formato, i); return vacia(notas[i]) || !(notas[i] >= min && notas[i] <= max); }).length;
    if (malas) return { ...base, clasificacion, estado: 'notas', faltan: malas };
    if (clasificacion.some(({ equipo }, k) => k && suma[equipo] >= suma[clasificacion[k - 1].equipo])) return { ...base, clasificacion, estado: 'cruzado' };
  }
  return { ...base, clasificacion, estado: 'listo' };
}
