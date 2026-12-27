// The rules of a committee that is not a UN one: a parliament, a historical conference or a crisis of
// characters. They come with the template (src/plantillas/comites) and live in the public state as
// `camara`; a committee without them works as always.
//
// Nothing here is secret: the whole room receives it.

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const corto = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const entero = (value, max) => Number.isSafeInteger(value) && value > 0 && value <= max ? value : null;
const lista = (value, max) => Array.isArray(value) ? value.slice(0, max) : [];
const COLOR = /^#[0-9a-f]{6}$/i;

export const REGLAS_MAYORIA = Object.freeze(['mas_si_que_no', 'dos_tercios_emitidos', 'unanimidad_bloques']);
export const TIPOS_CAMARA = Object.freeze(['parlamento', 'personajes']);
// Out of the room by the story, not by attendance: neither votes, and the roll call does not bring them back.
export const SITUACIONES = Object.freeze(['detenido', 'fuera']);
export const fueraDeJuego = pais => SITUACIONES.includes(pais?.situacion);

const mayoria = value => {
  if (!isObject(value) || !corto(value.nombre)) return null;
  const votos = entero(value.votos, 1000);
  const regla = REGLAS_MAYORIA.includes(value.regla) ? value.regla : null;
  const base = votos && entero(value.base, 1000);
  return votos || regla ? { nombre: corto(value.nombre), ...(regla && { regla }), ...(votos && { votos }), ...(base && { base }) } : null;
};
const turno = value => {
  if (!isObject(value) || !corto(value.nombre)) return null;
  return { nombre: corto(value.nombre), segundos: entero(value.segundos, 7200) ?? 0, ...(corto(value.nota) && { nota: corto(value.nota) }) };
};

// The rules as they are stored, or null when there are none. It accepts what it returns.
export function normalizarCamara(value) {
  if (!isObject(value) || !TIPOS_CAMARA.includes(value.tipo)) return null;
  const textos = Object.fromEntries(['plantilla', 'unidad', 'desempate', 'decide', 'inicio'].map(clave => [clave, corto(value[clave])]).filter(([, texto]) => texto));
  const pareja = (origen, claves) => {
    const par = Object.fromEntries(claves.map(clave => [clave, corto(isObject(origen) ? origen[clave] : '', 40)]).filter(([, texto]) => texto));
    return Object.keys(par).length ? par : null;
  };
  const etiquetas = pareja(value.etiquetas, ['favor', 'contra']);
  const terminos = pareja(value.terminos, ['delegacion', 'mesa']);
  const partidos = lista(value.partidos, 20).filter(p => isObject(p) && corto(p.nombre) && entero(p.escanos, 1000))
    .map(p => ({ nombre: corto(p.nombre), siglas: corto(p.siglas, 12), color: COLOR.test(p.color) ? p.color : '', escanos: p.escanos }));
  const turnos = lista(value.turnos, 20).map(turno).filter(Boolean);
  return {
    tipo: value.tipo,
    disposicion: ['hemiciclo', 'enfrentada', 'circulo'].includes(value.disposicion) ? value.disposicion : 'hemiciclo',
    ...textos,
    // The seats its majorities were written for: see ajustarMayorias.
    ...(entero(value.escanos, 100_000) && { escanos: value.escanos }),
    mayorias: lista(value.mayorias, 6).map(mayoria).filter(Boolean),
    turnos,
    // The phase of the debate the committee is in, if the chair started one.
    fase: Number.isSafeInteger(value.fase) && value.fase >= 0 && value.fase < turnos.length ? value.fase : null,
    ...(value.sinAbstencion === true && { sinAbstencion: true }),
    ...(etiquetas && { etiquetas }),
    ...(terminos && { terminos }),
    ...(partidos.length && { partidos }),
    ...(corto(value.apertura, 2000) && { apertura: corto(value.apertura, 2000) })
  };
}

// What a majority of the chamber means for the vote (votacionSesion). 'relativa' is more votes for than
// against, which is how most chambers pass an ordinary law; a fixed number holds whoever is in the room.
export function ajustesDeMayoria({ regla, votos } = {}) {
  const tipoMayoria = regla === 'mas_si_que_no' ? 'relativa' : regla === 'dos_tercios_emitidos' ? '2/3' : regla === 'unanimidad_bloques' ? 'consensus' : 'simple';
  return { tipoMayoria, minimoFavor: votos ?? null };
}
export const mayoriaActiva = (camara, sesion) => (camara?.mayorias ?? []).findIndex(m => {
  const { tipoMayoria, minimoFavor } = ajustesDeMayoria(m);
  return tipoMayoria === (sesion?.tipoMayoria || 'simple') && minimoFavor === (sesion?.minimoFavor ?? null);
});

export const escanosDe = paises => (Array.isArray(paises) ? paises : []).reduce((total, p) => total + (p?.observador ? 0 : Number(p?.escanos) || 0), 0);

// «Absoluta: 176» is half plus one of 350 seats. If the chair changes the votes of each party, or one of
// them leaves the list, the number follows: half plus one stays half plus one, and any other majority
// keeps its share, rounded up. base: the number it was written with. A chamber without seats (the nine
// votes of the Security Council) keeps its numbers.
export function ajustarMayorias(camara, paises) {
  const total = escanosDe(paises);
  if (!camara?.escanos) return camara;
  let cambia = false;
  const mayorias = camara.mayorias.map(m => {
    if (!m.votos) return m;
    const { base: guardada, ...resto } = m;
    const base = guardada ?? m.votos;
    const votos = !total || total === camara.escanos ? base
      : base === Math.floor(camara.escanos / 2) + 1 ? Math.floor(total / 2) + 1
        : Math.min(total, Math.ceil(base * total / camara.escanos));
    if (votos === m.votos) return m;
    cambia = true;
    return { ...resto, votos, ...(votos !== base && { base }) };
  });
  return cambia ? { ...camara, mayorias } : camara;
}
