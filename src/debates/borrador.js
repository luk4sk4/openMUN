// El formato mientras se edita: cada casilla guarda lo que la persona ha escrito, y solo al guardar se convierte
// en reglas. Un nombre igual al de siempre no se apunta: así cambia con el idioma.
import { LIMITES, leerTiempo, normalizarFormato, reloj } from './formatos.js';

let cuenta = 0;
const clave = letra => `${letra}${Date.now().toString(36)}${(cuenta++).toString(36)}`;
const dentro = (n, [min, max]) => n !== null && n >= min && n <= max;
const numero = texto => (/^-?\d+$/.test(String(texto).trim()) ? Number(texto) : null);

export const nombreEquipo = (textos, e) => e.nombre || textos.equipos[e.id] || e.id;
export const nombreDiscurso = (textos, d) => d.nombre || textos.papeles[d.papel]?.[0] || '';
export const tareaDiscurso = (textos, d) => d.tarea ?? textos.papeles[d.papel]?.[1] ?? '';

export const borradorFormato = (r, textos, nombre = '') => ({
  nombre, preparacion: reloj(r.preparacion), abre: reloj(r.abre), final: reloj(r.final), punto: String(r.punto), nombrePunto: r.nombrePunto || '',
  min: String(r.notas[0]), max: String(r.notas[1]), reparte: Boolean(r.puntos), puntos: r.equipos.map((_, k) => String(r.puntos?.[k] ?? r.equipos.length - 1 - k)),
  equipos: r.equipos.map(e => ({ id: e.id, nombre: nombreEquipo(textos, e) })),
  orden: r.orden.map(d => ({ clave: clave('d'), papel: d.papel, equipo: d.equipo, tiempo: reloj(d.segundos), puntos: d.puntos, mitad: d.mitad, nombre: nombreDiscurso(textos, d), tarea: tareaDiscurso(textos, d) }))
});

export const equipoNuevo = () => ({ id: clave('e'), nombre: '' });
/** Otro discurso al final, del equipo al que le tocaría y con el tiempo del último. */
export function discursoNuevo(b) {
  const ultimo = b.orden.at(-1);
  const k = b.equipos.findIndex(e => e.id === ultimo?.equipo);
  return { clave: clave('d'), equipo: b.equipos[(k + 1) % b.equipos.length].id, tiempo: ultimo?.tiempo || '5:00', puntos: ultimo?.puntos ?? true, mitad: false, nombre: '', tarea: '' };
}

/** Lo que falta o no vale: [{ seccion, clave, error }]. `propio`: el formato necesita un nombre. */
export function erroresFormato(b, { propio = false } = {}) {
  const errores = [];
  const falla = (mal, seccion, clave, error) => { if (mal) errores.push({ seccion, clave, error }); };
  falla(propio && !b.nombre.trim(), 'general', 'nombre', 'errorNombre');
  falla(!dentro(leerTiempo(b.preparacion), LIMITES.preparacion), 'general', 'preparacion', 'errorTiempo');
  for (const c of ['abre', 'final']) falla(!dentro(leerTiempo(b[c]), LIMITES.protegido), 'general', c, 'errorTiempo');
  falla(!dentro(numero(b.punto), LIMITES.punto), 'general', 'punto', 'errorPunto');
  const [min, max] = [numero(b.min), numero(b.max)];
  falla(!dentro(min, LIMITES.nota) || !dentro(max, LIMITES.nota) || min >= max, 'general', 'notas', 'errorNotas');
  for (const e of b.equipos) falla(!e.nombre.trim(), 'equipos', e.id, 'errorNombre');
  if (b.reparte) b.equipos.forEach((_, k) => falla(!dentro(numero(b.puntos[k] ?? '0'), LIMITES.puntos), 'equipos', 'puntos', 'errorPuntos'));
  const ids = new Set(b.equipos.map(e => e.id));
  falla(!b.orden.length, 'discursos', 'orden', 'errorSinDiscursos');
  for (const d of b.orden) {
    falla(!d.nombre.trim(), 'discursos', d.clave, 'errorNombre');
    falla(!dentro(leerTiempo(d.tiempo), LIMITES.segundos), 'discursos', d.clave, 'errorTiempo');
    falla(!ids.has(d.equipo), 'discursos', d.clave, 'errorEquipo');
  }
  return errores;
}

export const formatoDe = (b, textos) => normalizarFormato({
  preparacion: leerTiempo(b.preparacion), abre: leerTiempo(b.abre), final: leerTiempo(b.final), punto: numero(b.punto), nombrePunto: b.nombrePunto,
  notas: [numero(b.min), numero(b.max)], ...(b.reparte && { puntos: b.equipos.map((_, k) => numero(b.puntos[k] ?? '0')) }),
  equipos: b.equipos.map(e => ({ id: e.id, ...(e.nombre.trim() !== textos.equipos[e.id] && { nombre: e.nombre }) })),
  orden: b.orden.map(d => {
    const [nombre, tarea] = textos.papeles[d.papel] || [];
    return { papel: d.papel, equipo: d.equipo, segundos: leerTiempo(d.tiempo), puntos: d.puntos, mitad: d.mitad, ...(d.nombre.trim() !== nombre && { nombre: d.nombre }), ...(d.tarea.trim() !== (tarea ?? '') && { tarea: d.tarea }) };
  })
});

/** Los segundos que dura el debate entero, sin la preparación. */
export const totalSegundos = b => b.orden.reduce((s, d) => s + (leerTiempo(d.tiempo) || 0), 0);

export const archivoDe = (nombre, reglas) => JSON.stringify({ formato: 'openmun-debate', nombre, reglas }, null, 2);
/** El formato de un archivo descargado de aquí: { nombre, reglas }, o null si no lo es. */
export function leerArchivo(texto) {
  try {
    const { formato, nombre, reglas } = JSON.parse(texto);
    const limpias = formato === 'openmun-debate' ? normalizarFormato(reglas) : null;
    return limpias && typeof nombre === 'string' && nombre.trim() ? { nombre: nombre.trim().slice(0, 60), reglas: limpias } : null;
  } catch { return null; }
}
