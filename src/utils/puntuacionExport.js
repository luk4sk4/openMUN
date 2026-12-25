import { normalizarPuntuacion } from '../../backend/luax/src/shared/puntuacion.mjs';
import { buildCsv } from './profileCodes.js';
import { nombreElemento, nombreEvaluador, proponerPremios } from './puntuacion.js';

// La puntuación para llevársela: una fila por delegación (CSV), un libro de Excel y los criterios solos,
// para usarlos en otro comité. Todo sale de calcularPuntuacion(), igual que en pantalla.
//
// opciones: { t, nombres = true, soloComentarios = false }
//   nombres: quién puso cada nota y comentario. soloComentarios: lo que se puede devolver a los
//   delegados, sin notas, puestos ni ticks.

const dosDecimales = nota => (nota === null || nota === undefined ? '' : Math.round(nota * 100) / 100);
const fecha = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 16);

export function textosDe(calculo, { t, nombres = true }) {
  const alias = new Map(calculo.evaluadores.map((e, i) => [e.id, t('scoring.export.evaluatorNumber', { n: i + 1 })]));
  const sesion = (s) => {
    const n = calculo.sesiones.indexOf(s);
    return n === -1 ? t('scoring.noSession') : t('scoring.sessionNumber', { n: n + 1 });
  };
  return {
    quien: id => (nombres ? nombreEvaluador(calculo, id, t) : alias.get(id) || t('scoring.chairWithoutName')),
    // Un comentario sin sesión es general, no uno al que le falte.
    origen: s => (s ? sesion(s) : t('scoring.generalComment')),
    sesion
  };
}

// Excel no admite más en una celda. Los comentarios enteros van en su propia hoja, uno por fila.
const MAX_CELDA = 32_000;
const recortado = (texto, t) => (texto.length > MAX_CELDA ? `${texto.slice(0, MAX_CELDA)}… ${t('scoring.export.trimmed')}` : texto);

const comentariosDe = (ficha, { quien, origen }, soloComentarios) => ficha.comentarios
  .map(({ a, s, texto }) => (soloComentarios ? texto : `${origen(s)}, ${quien(a)}: ${texto}`)).join('\n');

export function filasResumen(calculo, opciones) {
  const { t, soloComentarios = false } = opciones;
  const quien = textosDe(calculo, opciones);
  if (soloComentarios) {
    return [[t('scoring.export.delegation'), t('scoring.export.comments')],
      ...calculo.delegaciones.map(ficha => [ficha.nombre, comentariosDe(ficha, quien, true)])];
  }
  const puestos = new Map(calculo.clasificacion.map(c => [c.id, c.puesto + (c.empate ? '=' : '')]));
  const premios = new Map();
  for (const { id, decidido } of proponerPremios(calculo)) {
    if (decidido) premios.set(decidido, [...(premios.get(decidido) || []), nombreElemento('premios', calculo.premios.find(p => p.id === id), t)]);
  }
  const conHechos = calculo.tipos;
  return [
    [t('scoring.export.rank'), t('scoring.export.delegation'), t('scoring.export.final'), t('scoring.export.status'), t('scoring.export.rubric'),
      t('scoring.export.participation'), t('scoring.export.coverage'),
      ...calculo.criterios.map(c => `${nombreElemento('criterios', c, t)} (${t('scoring.export.weight', { n: c.p })})`),
      ...conHechos.flatMap(tipo => (tipo.auto ? [`${nombreElemento('tipos', tipo, t)} (${t('scoring.export.automatic')})`] : [])
        .concat(`${nombreElemento('tipos', tipo, t)} (${t('scoring.export.byHand')})`)),
      t('scoring.export.award'), t('scoring.export.comments')],
    ...calculo.delegaciones.map(ficha => [puestos.get(ficha.id) ?? '', ficha.nombre, ficha.final ?? '', t('scoring.status.' + ficha.estado),
      dosDecimales(ficha.rubrica), dosDecimales(ficha.participacion), `${ficha.criteriosConNota}/${ficha.criteriosQuePesan}`,
      ...ficha.criterios.map(c => dosDecimales(c.nota)),
      ...conHechos.flatMap((tipo, i) => (tipo.auto ? [ficha.tipos[i].automaticas] : []).concat(ficha.tipos[i].aMano)),
      (premios.get(ficha.id) || []).join(', '), comentariosDe(ficha, quien, false)])
  ];
}

export function puntuacionCSV(calculo, opciones) {
  const [cabecera, ...filas] = filasResumen(calculo, opciones);
  return buildCsv(cabecera, filas);
}

// Las hojas del libro: [[nombre, filas]].
export function hojasDelLibro(calculo, opciones) {
  const { t, soloComentarios = false } = opciones;
  const resumen = [t('scoring.export.summary'), filasResumen(calculo, opciones)];
  if (soloComentarios) {
    // Uno por fila cuando juntos no caben en una celda.
    const [cabecera, ...filas] = resumen[1];
    return [[resumen[0], [cabecera, ...filas.flatMap((fila, i) => (fila[1].length <= MAX_CELDA ? [fila]
      : calculo.delegaciones[i].comentarios.map(({ texto }) => [fila[0], texto])))]]];
  }
  const { quien, sesion, origen } = textosDe(calculo, opciones);
  const criterio = new Map(calculo.criterios.map(c => [c.id, nombreElemento('criterios', c, t)]));
  const tipo = new Map(calculo.tipos.map(x => [x.id, nombreElemento('tipos', x, t)]));
  const deTodas = [...calculo.delegaciones, ...calculo.eliminadas];
  const nombre = ficha => ficha.nombre ?? t('scoring.removedDelegation');
  return [
    [resumen[0], resumen[1].map((fila, i) => (i ? [...fila.slice(0, -1), recortado(fila.at(-1), t)] : fila))],
    [t('scoring.export.scores'), [
      [t('scoring.export.delegation'), t('scoring.export.session'), t('scoring.export.criterion'), t('scoring.export.evaluator'), t('scoring.export.score')],
      ...deTodas.flatMap(ficha => ficha.criterios.flatMap(c => c.sesiones.flatMap(({ s, notas }) =>
        notas.map(({ a, nota }) => [nombre(ficha), sesion(s), criterio.get(c.id), quien(a), nota]))))
    ]],
    [t('scoring.export.ticks'), [
      [t('scoring.export.delegation'), t('scoring.export.session'), t('scoring.export.type'), t('scoring.export.origin'), t('scoring.export.time'),
        t('scoring.export.evaluator'), t('scoring.export.reason')],
      ...deTodas.flatMap(ficha => [
        ...ficha.hechos.filter(h => h.tipo).map(h => [nombre(ficha), sesion(h.s), tipo.get(h.tipo),
          t(h.descarte ? 'scoring.export.discarded' : h.fuera ? 'scoring.facts.' + h.fuera : 'scoring.export.automatic'), h.item.fecha ? String(h.item.fecha) : '', '', '']),
        ...ficha.marcas.filter(m => !m.x).map(m => [nombre(ficha), sesion(m.s), tipo.get(m.t) ?? m.t, t('scoring.export.byHand'), fecha(m.h), quien(m.a), m.m || ''])
      ])
    ]],
    [t('scoring.export.comments'), [
      [t('scoring.export.delegation'), t('scoring.export.session'), t('scoring.export.evaluator'), t('scoring.export.comments')],
      ...deTodas.flatMap(ficha => ficha.comentarios.map(({ a, s, texto }) => [nombre(ficha), origen(s), quien(a), texto]))
    ]],
    [t('scoring.export.criteria'), [
      [t('scoring.export.criterion'), t('scoring.export.weightColumn'), t('scoring.export.description')],
      ...calculo.criterios.map(c => [criterio.get(c.id), c.p, c.d || '']),
      [],
      [t('scoring.export.type'), t('scoring.export.points'), t('scoring.export.cap')],
      ...calculo.tipos.map(x => [tipo.get(x.id), x.p, x.tope || t('scoring.export.noCap')]),
      [],
      [t('scoring.export.rubricWeight'), calculo.ajustes.pesoRubrica],
      [t('scoring.export.participationWeight'), 100 - calculo.ajustes.pesoRubrica],
      [t('scoring.export.target'), calculo.ajustes.objetivo]
    ]]
  ];
}

// El libro de Excel, como ArrayBuffer. Cada texto es una celda de texto: ninguna se ejecuta como fórmula.
export async function puntuacionExcel(calculo, opciones) {
  const modulo = await import('xlsx');
  const XLSX = modulo.utils ? modulo : modulo.default;
  const libro = XLSX.utils.book_new();
  for (const [nombre, filas] of hojasDelLibro(calculo, opciones)) {
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  }
  return XLSX.write(libro, { type: 'array', bookType: 'xlsx' });
}

// ── La misma rúbrica en otro comité ──────────────────────────────────────────────────────────
const TIPO_ARCHIVO = 'openmun_criterios';

// Solo los criterios y ticks activos, sin notas, ticks ni nombres de nadie.
export function criteriosParaCompartir(calculo) {
  const { pesoRubrica, objetivo, ciego } = calculo.ajustes;
  return { tipo: TIPO_ARCHIVO, v: 1, ajustes: { pesoRubrica, objetivo, ciego }, criterios: calculo.criterios,
    tipos: calculo.tipos.map(({ auto: _auto, ...tipo }) => tipo) };
}

// Un archivo de criterios como plantilla para aplicarPlantillaPuntuacion, o null si no lo es.
export function leerCriterios(texto) {
  let archivo;
  try { archivo = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch { return null; }
  if (archivo?.tipo !== TIPO_ARCHIVO || archivo.v !== 1 || !Array.isArray(archivo.criterios)) return null;
  const leido = normalizarPuntuacion({ ajustes: archivo.ajustes, criterios: archivo.criterios, tipos: archivo.tipos });
  if (!leido.criterios.length) return null;
  const { pesoRubrica, objetivo, ciego } = leido.ajustes;
  return {
    // Los campos que faltan también cuentan: si allí un criterio no tiene descripción, aquí tampoco.
    criterios: leido.criterios.map(({ id, n = null, p, d = null, u = false }) => ({ id, n, p, d, u })),
    ...(Array.isArray(archivo.tipos) && { tipos: leido.tipos.map(({ id, n = null, p, tope }) => ({ id, n, p, tope })) }),
    ajustes: { pesoRubrica, objetivo, ciego }
  };
}
