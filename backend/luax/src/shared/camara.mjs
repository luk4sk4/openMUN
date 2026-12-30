// The rules of a committee that is not a UN one: a parliament, a historical conference or a crisis of
// characters. They come with a template (src/plantillas/comites) or the chair writes them (configurarCamara
// in debate.mjs), and live in the public state as `camara`; a committee without them works as always.
//
// Nothing here is secret: the whole room receives it.

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const corto = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const entero = (value, max) => Number.isSafeInteger(value) && value > 0 && value <= max ? value : null;
const lista = (value, max) => Array.isArray(value) ? value.slice(0, max) : [];
const COLOR = /^#[0-9a-f]{6}$/i;
const BANDERA = /^[a-z]{2}(-[a-z]{2,4})?$/;
const CLAVE = /^[a-z0-9_-]{1,40}$/i;
// The largest number of votes a majority can ask for: the National People's Congress of China has 2,980 seats.
export const MAX_MINIMO = 100_000;
// Named things with an id of their own, without repeating it.
const conId = (value, max, extra = () => ({})) => {
  const vistos = new Set();
  return lista(value, max).filter(x => isObject(x) && CLAVE.test(x.id) && corto(x.nombre, 40) && !vistos.has(x.id) && vistos.add(x.id))
    .map(x => ({ id: x.id, nombre: corto(x.nombre, 40), ...extra(x) }));
};

export const REGLAS_MAYORIA = Object.freeze(['mas_si_que_no', 'mitad_presentes', 'dos_tercios_emitidos', 'unanimidad_bloques']);
// A share of all the votes of the chamber, present or not. The majority keeps which one it is (parte): from its
// number alone nobody can tell three fifths of five from half plus one.
export const PARTES = Object.freeze({ mitad: total => Math.floor(total / 2) + 1, tres_quintos: total => Math.ceil(total * 3 / 5), dos_tercios: total => Math.ceil(total * 2 / 3), tres_cuartos: total => Math.ceil(total * 3 / 4) });
export const TIPOS_CAMARA = Object.freeze(['parlamento', 'personajes']);
export const DISPOSICIONES = Object.freeze(['hemiciclo', 'enfrentada', 'circulo', 'aula']);
// A committee may have both: a parliament whose members have powers, or a crisis that votes by seats.
export const esParlamento = camara => camara?.tipo === 'parlamento' || (camara?.tipo === 'personajes' && camara.ambas === true);
export const tienePersonajes = camara => camara?.tipo === 'personajes' || (camara?.tipo === 'parlamento' && camara.ambas === true);

// Out of the room by the story, not by attendance: neither votes, and the roll call does not bring them back.
export const SITUACIONES = Object.freeze(['detenido', 'fuera']);
// What can happen to a character: these two, or the ones the chair writes (camara.situaciones: id, nombre and
// whether that person still votes). The delegation keeps the answer (sinVotar), so whoever counts votes does
// not need the rules.
export const situacionesDe = camara => camara?.situaciones ?? SITUACIONES.map(id => ({ id, vota: false }));
export const fueraDeJuego = pais => typeof pais?.sinVotar === 'boolean' ? pais.sinVotar : SITUACIONES.includes(pais?.situacion);

// What a character can do, and how many times (usos: 0 is no limit). The templates bring one power as a text
// (poderes, poderUsado), which is one of a single use.
export const MAX_HABILIDADES = 8;
export function habilidadesDe(pais) {
  if (Array.isArray(pais?.habilidades)) {
    return lista(pais.habilidades, MAX_HABILIDADES).filter(h => isObject(h) && corto(h.texto, 400)).map(h => {
      const usos = entero(h.usos, 99) ?? 0;
      return { texto: corto(h.texto, 400), usos, gastados: Math.min(entero(h.gastados, 99) ?? 0, usos) };
    });
  }
  return corto(pais?.poderes, 400) ? [{ texto: corto(pais.poderes, 400), usos: 1, gastados: pais.poderUsado ? 1 : 0 }] : [];
}
// The counters of a character (armies, gold, health…), by the id of each resource of the committee.
export const MAX_RECURSO = 99_999;
export const cantidad = value => Number.isSafeInteger(value) ? Math.max(-MAX_RECURSO, Math.min(MAX_RECURSO, value)) : 0;

const mayoria = value => {
  if (!isObject(value) || !corto(value.nombre)) return null;
  const votos = entero(value.votos, MAX_MINIMO);
  const regla = REGLAS_MAYORIA.includes(value.regla) ? value.regla : null;
  const parte = !regla && votos && typeof value.parte === 'string' && Object.hasOwn(PARTES, value.parte) ? value.parte : null;
  // fija: the chair wrote that number, and it stays whatever the seats do.
  const fija = !parte && votos && value.fija === true;
  const base = !parte && !fija && votos && entero(value.base, MAX_MINIMO);
  return votos || regla ? { nombre: corto(value.nombre), ...(regla && { regla }), ...(parte && { parte }), ...(votos && { votos }), ...(fija && { fija }), ...(base && { base }) } : null;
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
  // The countries that elect the chamber and how many seats each sends. The parties vote, not them.
  const miembros = lista(value.miembros, 250).filter(m => isObject(m) && corto(m.nombre) && entero(m.escanos, 1000))
    .map(m => ({ nombre: corto(m.nombre), bandera: BANDERA.test(m.bandera) ? m.bandera : 'un', escanos: m.escanos }));
  const turnos = lista(value.turnos, 20).map(turno).filter(Boolean);
  const situaciones = conId(value.situaciones, 8, x => ({ vota: x.vota === true }));
  const recursos = conId(value.recursos, 6);
  return {
    tipo: value.tipo,
    ...(value.ambas === true && { ambas: true }),
    disposicion: DISPOSICIONES.includes(value.disposicion) ? value.disposicion : 'hemiciclo',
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
    ...(miembros.length && { miembros }),
    // Without a list of its own it uses the usual ones; an empty one means nobody is ever out of play.
    ...(Array.isArray(value.situaciones) && { situaciones }),
    ...(recursos.length && { recursos }),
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

// Every vote there is: a delegation without seats has one.
export const votosTotales = paises => (Array.isArray(paises) ? paises : []).reduce((total, p) => total + (!p || p.observador ? 0 : Number(p.escanos) || 1), 0);

// A majority that says which share it is follows every vote, and one the chair fixed never moves. The rest come
// from a template with only their number:
// «Absoluta: 176» is half plus one of 350 seats. If the chair changes the votes of each party, or one of
// them leaves the list, the number follows: half plus one stays half plus one, and any other majority
// keeps its share, rounded up. base: the number it was written with. A chamber without seats (the nine
// votes of the Security Council) keeps its numbers.
export function ajustarMayorias(camara, paises) {
  const total = escanosDe(paises);
  if (!camara?.mayorias) return camara;
  const todos = votosTotales(paises);
  let cambia = false;
  const mayorias = camara.mayorias.map(m => {
    if (m.parte) {
      const votos = todos ? Math.min(MAX_MINIMO, PARTES[m.parte](todos)) : m.votos;
      if (votos === m.votos) return m;
      cambia = true;
      return { ...m, votos };
    }
    if (!m.votos || m.fija || !camara.escanos) return m;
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
