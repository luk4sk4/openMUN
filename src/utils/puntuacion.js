import { ANTES_DE_EMPEZAR, delegacionDe, HECHOS, puntuacionDeOtraVersion, puntuacionInicial } from '../../backend/luax/src/shared/puntuacion.mjs';
import { fechaRegistro, normalizarSesionesDebate, sesionDelRegistro } from './debateSessions.js';

// La nota de cada delegación, calculada al mostrarla: nada de esto se guarda (docs/PUNTUACION.md, 4 y 5).
//
//   nota(criterio, sesión) = media de quienes la han puntuado
//   rúbrica                = media ponderada de los criterios con nota (un hueco no es un 0)
//   participación          = media, en las sesiones con hechos, de min(10, 10 · puntos / objetivo)
//   final                  = (pesoRubrica · rúbrica + (100 − pesoRubrica) · participación) / 100
//
// Los discursos, mociones y enmiendas se leen de lo que la sala ya registra. Nunca se copian a las
// marcas: así no pueden contar dos veces ni quedarse atrás si una moción cambia de resultado.

const COBERTURA_MINIMA = 0.5;
const DISCREPANCIA = 2;

const clave = nombre => (typeof nombre === 'string' ? nombre.trim().toLocaleLowerCase('es') : '');
const lista = valor => (Array.isArray(valor) ? valor : []);
const media = valores => (valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null);
const suma = (items, valor) => items.reduce((total, item) => total + valor(item), 0);
// 7,155 se guarda como 7,15499999…: se redondea lo que se vería con doce cifras.
export const redondearNota = nota => (nota === null ? null : Math.round(Number((nota * 100).toPrecision(12))) / 100);

// Un elemento de dos listas con el mismo id es uno solo; manda la primera.
const unirPorId = (...listas) => {
  const vistos = new Set();
  return listas.flat().filter(item => item && typeof item === 'object' && (item.id == null || (!vistos.has(item.id) && vistos.add(item.id))));
};

// La sesión en la que cae un momento. Lo que pasa justo antes del primer reloj (una moción, un tick) es ya
// de la primera sesión: si no, partiría la participación en dos.
const sesionDe = (momento, sesiones) => sesiones.findLast(inicio => inicio <= momento)
  ?? (sesiones.length && momento >= sesiones[0] - ANTES_DE_EMPEZAR ? sesiones[0] : 0);

// Por qué un hecho no cuenta por sí solo: un orador al que se pasó sin hablar, o una moción borrada antes
// de votarse. Los registros antiguos sin tiempo cuentan.
const fueraDe = (auto, item) => auto === 'discurso' && item.tiempoHablado === 0 ? 'sinHablar'
  : auto === 'mocion' && item.estado === 'Retirada' ? 'retirada' : null;

// Lo que openMUN ya sabe de cada delegación: [{ auto, nombre, s, ref, fuera, item }].
export function hechosAutomaticos({ registroIntervenciones, historicoMociones, mociones, historicoEnmiendas, enmiendasSesion }, sesiones) {
  const hechos = [];
  const anotar = (auto, nombre, item) => {
    const s = sesionDelRegistro(item, sesiones);
    hechos.push({ auto, nombre: typeof nombre === 'string' ? nombre : '', s: s === 'SIN_SESION' ? sesionDe(fechaRegistro(item) ?? 0, sesiones) : s,
      fuera: fueraDe(auto, item), ref: item.id == null ? null : HECHOS[auto] + ':' + item.id, item });
  };
  for (const item of lista(registroIntervenciones)) if (item && typeof item === 'object') anotar('discurso', item.pais || item.orador, item);
  for (const item of unirPorId(lista(mociones), lista(historicoMociones))) {
    anotar('mocion', item.proponente || item.pais, item);
    if (/^aprobad[ao]$/i.test(item.estado)) anotar('mocionAprobada', item.proponente || item.pais, item);
  }
  for (const item of unirPorId(lista(enmiendasSesion?.enmiendas), lista(historicoEnmiendas))) {
    anotar('enmienda', item.paisProponente || item.proponente, item);
    if (/^(aceptad|aprobad)[ao]$/i.test(item.estado)) anotar('enmiendaAceptada', item.paisProponente || item.proponente, item);
  }
  return hechos;
}

// estado: el de useSession() (paises, puntuacion, registroIntervenciones, historicoMociones, mociones,
// historicoEnmiendas, enmiendasSesion, agendaSesion). Devuelve:
//   delegaciones   una ficha por delegación del comité, en el orden de la lista
//   clasificacion  las que tienen nota suficiente, de mejor a peor, con su puesto y si empatan
//   eliminadas     fichas de delegaciones puntuadas que ya no están en la lista
//   avisos         nombresRepetidos: sus hechos no se asignan a ninguna; sinDelegacion: nombres de los
//                  registros que no están en la lista
//   sinPesos       la rúbrica cuenta, pero ningún criterio tiene peso
// Si la puntuación es de una versión más nueva de openMUN, devuelve { otraVersion: true } y todo vacío.
export function calcularPuntuacion(estado) {
  const otraVersion = puntuacionDeOtraVersion(estado.puntuacion);
  const p = (!otraVersion && estado.puntuacion) || puntuacionInicial();
  const { ajustes } = p;
  const sesiones = normalizarSesionesDebate(estado.agendaSesion?.sesionesDebate);
  const criterios = p.criterios.filter(c => !c.x);
  const tipos = p.tipos.filter(t => !t.x);
  const tipoPorId = new Map(tipos.map(t => [t.id, t]));
  const tipoPorHecho = new Map(tipos.filter(t => t.auto).map(t => [t.auto, t]));

  // ── A quién pertenece cada cosa ──
  const datos = new Map(); // id → { pais, hechos, marcas, hojas }
  const paraDe = (id, pais = null) => {
    if (!datos.has(id)) datos.set(id, { pais, hechos: [], marcas: [], hojas: [] });
    return datos.get(id);
  };
  const porNombre = new Map(); // nombre → id, o null si lo tienen dos
  const repetidos = new Map();
  const paises = otraVersion ? [] : lista(estado.paises).filter(pais => delegacionDe(pais) !== null);
  for (const pais of paises) {
    const id = delegacionDe(pais);
    if (datos.has(id)) continue;
    paraDe(id, pais);
    const nombre = clave(pais.nombre);
    if (!porNombre.has(nombre)) porNombre.set(nombre, id);
    else {
      porNombre.set(nombre, null);
      repetidos.set(nombre, pais.nombre);
    }
  }
  const marcas = Object.entries(p.marcas).map(([id, marca]) => ({ id, ...marca,
    s: sesionDe(marca.h, sesiones) })).sort((a, b) => b.h - a.h || (a.id < b.id ? -1 : 1));
  const descartes = new Map(marcas.filter(m => m.x).map(m => [m.x, m.id]));
  for (const marca of marcas) paraDe(marca.d).marcas.push(marca);
  for (const hoja of Object.values(p.hojas)) paraDe(hoja.d).hojas.push(hoja);

  // Una sesión cuenta para la participación si en ella pasó algo que puntúa, lo hiciera quien lo hiciera.
  const activas = new Set();
  const sinDelegacion = new Map();
  for (const hecho of hechosAutomaticos(estado, sesiones)) {
    const tipo = tipoPorHecho.get(hecho.auto);
    const descarte = hecho.ref !== null && descartes.get(hecho.ref);
    if (tipo?.p && !descarte && !hecho.fuera) activas.add(hecho.s);
    const id = porNombre.get(clave(hecho.nombre));
    if (id) paraDe(id).hechos.push({ ...hecho, tipo: tipo?.id ?? null, descarte: descarte || null });
    else if (id === undefined && hecho.nombre) sinDelegacion.set(clave(hecho.nombre), hecho.nombre.trim());
  }
  for (const marca of marcas) if (!marca.x && tipoPorId.get(marca.t)?.p) activas.add(marca.s);

  // ── La ficha de cada una ──
  const pesoTotal = suma(criterios, c => c.p);
  const nombresDeBajas = new Map(lista(p.bajas).map(baja => [baja.d, baja.n]));
  const ficha = ([id, { pais, hechos, marcas: suyas, hojas }]) => {
    const partes = hojas.flatMap(hoja => hoja.s.map(parte => ({ ...parte, a: hoja.a })));
    const ausencias = new Set(partes.filter(parte => parte.f).map(parte => parte.s));

    const porCriterio = criterios.map((criterio) => {
      const enSesion = new Map();
      const unica = new Map(); // evaluador → { s, nota }
      for (const { s, v, a } of partes) {
        const nota = v.find(([c]) => c === criterio.id)?.[1];
        if (nota === undefined) continue;
        if (!criterio.u) enSesion.set(s, [...(enSesion.get(s) || []), { a, nota }]);
        // De nota única: la suya, o la última que puso por sesión antes de que el criterio lo fuera.
        else if (!unica.has(a) || s === 0 || (unica.get(a).s !== 0 && s > unica.get(a).s)) unica.set(a, { s, nota });
      }
      if (unica.size) enSesion.set(0, [...unica].map(([a, { nota }]) => ({ a, nota })));
      const detalle = [...enSesion].sort(([a], [b]) => a - b).map(([s, notas]) => {
        const valores = notas.map(n => n.nota);
        return { s, notas, nota: media(valores), discrepancia: Math.max(...valores) - Math.min(...valores) >= DISCREPANCIA };
      });
      return { id: criterio.id, peso: criterio.p, nota: media(detalle.map(d => d.nota)), sesiones: detalle };
    });
    const conNota = porCriterio.filter(c => c.nota !== null && c.peso > 0);
    const pesoConNota = suma(conNota, c => c.peso);
    const rubrica = pesoConNota ? suma(conNota, c => c.peso * c.nota) / pesoConNota : null;
    const cobertura = pesoTotal ? pesoConNota / pesoTotal : 0;

    // Cuántas veces cada tipo, por sesión, y cuántas puntúan.
    const cuentas = new Map(); // tipo → sesión → { automaticas, aMano, descartadas }
    const contar = (t, s, campo) => {
      if (!tipoPorId.has(t)) return;
      const suyo = cuentas.get(t) || cuentas.set(t, new Map()).get(t);
      const cuenta = suyo.get(s) || suyo.set(s, { automaticas: 0, aMano: 0, descartadas: 0 }).get(s);
      cuenta[campo]++;
    };
    for (const hecho of hechos) if (!hecho.fuera) contar(hecho.tipo, hecho.s, hecho.descarte ? 'descartadas' : 'automaticas');
    for (const marca of suyas) if (!marca.x) contar(marca.t, marca.s, 'aMano');
    const puntosPorSesion = new Map();
    const porTipo = tipos.map((tipo) => {
      const total = { id: tipo.id, puntosPorVez: tipo.p, tope: tipo.tope, automaticas: 0, aMano: 0, descartadas: 0, puntuan: 0, puntos: 0, sesiones: [] };
      for (const [s, cuenta] of [...(cuentas.get(tipo.id) || [])].sort(([a], [b]) => a - b)) {
        const veces = cuenta.automaticas + cuenta.aMano;
        // Lo que resta no tiene tope: la cuarta amonestación también cuenta.
        const puntuan = tipo.tope > 0 && tipo.p > 0 ? Math.min(veces, tipo.tope) : veces;
        const puntos = puntuan * tipo.p;
        puntosPorSesion.set(s, (puntosPorSesion.get(s) || 0) + puntos);
        total.sesiones.push({ s, ...cuenta, puntuan, puntos });
        for (const campo of ['automaticas', 'aMano', 'descartadas']) total[campo] += cuenta[campo];
        total.puntuan += puntuan;
        total.puntos += puntos;
      }
      return total;
    });
    const participacionPorSesion = [...activas].sort((a, b) => a - b).map((s) => {
      const puntos = puntosPorSesion.get(s) || 0;
      return { s, puntos, ausente: ausencias.has(s), nota: Math.min(10, Math.max(0, 10 * puntos / ajustes.objetivo)) };
    });
    const participacion = media(participacionPorSesion.filter(parte => !parte.ausente).map(parte => parte.nota));

    let final;
    let estadoNota;
    if (ajustes.pesoRubrica === 0) {
      final = participacion;
      estadoNota = final === null ? 'sinEvaluar' : 'completa';
    } else if (rubrica === null) {
      final = null;
      estadoNota = 'sinEvaluar';
    } else {
      final = participacion === null ? rubrica : (ajustes.pesoRubrica * rubrica + (100 - ajustes.pesoRubrica) * participacion) / 100;
      estadoNota = cobertura < COBERTURA_MINIMA ? 'provisional' : cobertura < 1 ? 'incompleta' : 'completa';
    }
    return {
      id, pais, nombre: pais?.nombre ?? nombresDeBajas.get(id) ?? null,
      final: redondearNota(final), estado: estadoNota, clasifica: ['completa', 'incompleta'].includes(estadoNota),
      rubrica, participacion, cobertura,
      criterios: porCriterio, criteriosConNota: conNota.length, criteriosQuePesan: criterios.filter(c => c.p > 0).length,
      tipos: porTipo, sesiones: participacionPorSesion,
      evaluadores: [...new Set(partes.filter(parte => parte.v.length).map(parte => parte.a))],
      discrepancias: porCriterio.flatMap(c => c.sesiones.filter(d => d.discrepancia).map(d => ({ criterio: c.id, s: d.s, notas: d.notas }))),
      comentarios: partes.filter(parte => parte.c).map(({ a, s, c }) => ({ a, s, texto: c })).sort((x, y) => x.s - y.s),
      hechos, marcas: suyas
    };
  };
  const fichas = [...datos].map(ficha);
  const delegaciones = fichas.filter(f => f.pais);
  return {
    otraVersion, ajustes, sesiones, delegaciones,
    // Con todos los pesos a 0 no hay nota que calcular, por muchas que se pongan.
    sinPesos: ajustes.pesoRubrica > 0 && pesoTotal === 0,
    criterios, tipos, premios: p.premios.filter(premio => !premio.x), evaluadores: p.evaluadores,
    clasificacion: clasificar(delegaciones),
    eliminadas: otraVersion ? [] : fichas.filter(f => !f.pais),
    avisos: { nombresRepetidos: [...repetidos.values()], sinDelegacion: [...sinDelegacion.values()] }
  };
}

// Se compara la nota que se ve, con dos decimales: iguales es empate (1, 2=, 2=, 4). Entre empatadas, el
// orden alfabético es solo para mostrarlas.
function clasificar(fichas) {
  const orden = fichas.filter(f => f.clasifica).sort((a, b) => b.final - a.final || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  return orden.map(({ id, nombre, final }) => ({ id, nombre, final,
    puesto: orden.findIndex(otra => otra.final === final) + 1, empate: orden.filter(otra => otra.final === final).length > 1 }));
}

// Qué propone la clasificación para cada premio. La Mesa decide: aquí no se concede nada ni se desempata.
// Devuelve por premio { id, decidido, propuesta, empate, coincide, eliminada }:
//   decidido   undefined: sin decidir; '': desierto; si no, el id de la delegación
//   propuesta  id, o null si nadie llega o si hay empate; empate: los ids entre los que decidir
//   coincide   false cuando lo decidido ya no es lo que saldría ahora
export function proponerPremios(calculo) {
  const { premios, clasificacion, delegaciones } = calculo;
  const generales = premios.filter(premio => !premio.c);
  const fichas = new Map(delegaciones.map(f => [f.id, f]));
  const elegir = (candidatas, nota, puesto) => {
    const quien = candidatas[puesto];
    if (!quien) return { propuesta: null, empate: [] };
    const iguales = candidatas.filter(c => nota(c) === nota(quien)).map(c => c.id);
    return iguales.length > 1 ? { propuesta: null, empate: iguales } : { propuesta: quien.id, empate: [] };
  };
  return premios.map((premio) => {
    let resultado;
    if (premio.c) {
      const nota = c => redondearNota(fichas.get(c.id).criterios.find(k => k.id === premio.c)?.nota ?? null);
      resultado = elegir(clasificacion.filter(c => nota(c) !== null).sort((a, b) => nota(b) - nota(a)), nota, 0);
    } else {
      // Quien ya tiene otro premio general no se propone otra vez; uno desierto no gasta puesto.
      const otros = generales.filter(otro => otro !== premio);
      const premiadas = new Set(otros.map(otro => otro.d).filter(Boolean));
      const antes = generales.slice(0, generales.indexOf(premio)).filter(otro => otro.d === undefined).length;
      resultado = elegir(clasificacion.filter(c => !premiadas.has(c.id)), c => c.final, antes);
    }
    const concedido = Boolean(premio.d);
    return { id: premio.id, decidido: premio.d, ...resultado,
      coincide: !concedido || premio.d === resultado.propuesta || resultado.empate.includes(premio.d),
      eliminada: concedido && !fichas.has(premio.d) };
  });
}

// Las delegaciones que esta persona aún no ha puntuado, en general o en una sesión.
export function pendientesDe(calculo, evaluador, sesion) {
  return calculo.delegaciones.filter(ficha => !ficha.criterios.some(criterio => criterio.sesiones.some(({ s, notas }) =>
    (sesion === undefined || s === sesion) && notas.some(n => n.a === evaluador))));
}

// El último tick de esta persona (para «Deshacer»), o null.
export function ultimaMarcaDe(puntuacion, evaluador) {
  let ultima = null;
  for (const [id, marca] of Object.entries(puntuacion?.marcas || {})) {
    if (marca.a === evaluador && (!ultima || marca.h >= ultima.h)) ultima = { id, ...marca };
  }
  return ultima;
}

// El nombre de un criterio, tipo o premio: el que le puso la Mesa o el de serie, traducido.
const TEXTOS = { criterios: 'scoring.criteria.', tipos: 'scoring.types.', premios: 'scoring.awards.' };
export const nombreElemento = (listaDe, item, t) => item.n || t(TEXTOS[listaDe] + item.id);
export const nombreEvaluador = (calculo, id, t) => calculo.evaluadores.find(e => e.id === id)?.n || t('scoring.chairWithoutName');

// Las notas de Puntuación, una por criterio, con la forma de las del orador: así la media del Histórico
// cuenta todo lo que puso la Mesa. La nota única de un criterio (el position paper) va con la primera sesión.
export function notasDeLaRubrica({ puntuacion, paises, sesiones, t }) {
  const criterios = new Map((puntuacion?.criterios || []).filter(c => !c.x).map(c => [c.id, c]));
  const nombres = new Map((paises || []).map(p => [delegacionDe(p), p.nombre]));
  const autores = new Map((puntuacion?.evaluadores || []).map(e => [e.id, e.n]));
  const inicio = Math.min(...(sesiones || []).map(Number).filter(Boolean), Date.now());
  return Object.values(puntuacion?.hojas || {}).filter(hoja => nombres.has(hoja.d)).flatMap(hoja => hoja.s.flatMap(({ s, v }) =>
    v.filter(([criterio]) => criterios.has(criterio)).map(([criterio, nota]) => ({
      rubrica: true, id: ['r', hoja.d, hoja.a, s, criterio].join('_'), pais: nombres.get(hoja.d), nota, texto: '',
      modalidad: t('scoring.ui.title'), tema: nombreElemento('criterios', criterios.get(criterio), t),
      autor: autores.get(hoja.a) || t('scoring.chairWithoutName'), fecha: new Date(s || inicio).toISOString(), timestamp: s || inicio
    }))));
}
