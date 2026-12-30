import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORMATOS } from './formatos.js';
import { archivoDe, borradorFormato, discursoNuevo, equipoNuevo, erroresFormato, formatoDe, leerArchivo, totalSegundos } from './borrador.js';
import { TEXTOS } from './textos.js';

test('opening a format and saving it untouched changes nothing, in either language', () => {
  for (const textos of Object.values(TEXTOS)) for (const [clave, r] of Object.entries(FORMATOS)) {
    const b = borradorFormato(r, textos);
    assert.deepEqual([erroresFormato(b), formatoDe(b, textos)], [[], r], clave);
  }
});

test('a renamed speech keeps its name; the others follow the language', () => {
  const b = borradorFormato(FORMATOS.bp, TEXTOS.es);
  b.orden[0].nombre = 'Apertura';
  b.orden[1].tarea = '';
  const r = formatoDe(b, TEXTOS.es);
  assert.deepEqual([r.orden[0].nombre, r.orden[1].tarea, r.orden[2].nombre, r.equipos[0].nombre], ['Apertura', '', undefined, undefined]);
  assert.equal(borradorFormato(r, TEXTOS.en).orden[2].nombre, 'Deputy Prime Minister');
});

test('each mistake says where it is', () => {
  const b = borradorFormato(FORMATOS.ws, TEXTOS.es);
  const con = cambios => erroresFormato({ ...b, ...cambios }, { propio: true }).map(e => `${e.seccion}.${e.error}`);
  assert.deepEqual(con({}), ['general.errorNombre']);
  assert.deepEqual(con({ nombre: 'x', abre: 'nada', punto: '2', min: '80', max: '60' }), ['general.errorTiempo', 'general.errorPunto', 'general.errorNotas']);
  assert.deepEqual(con({ nombre: 'x', orden: [] }), ['discursos.errorSinDiscursos']);
  assert.deepEqual(con({ nombre: 'x', equipos: b.equipos.slice(0, 1).concat(equipoNuevo()), orden: b.orden.slice(0, 2).map(d => ({ ...d, tiempo: '0' })) }), ['equipos.errorNombre', 'discursos.errorTiempo', 'discursos.errorTiempo', 'discursos.errorEquipo']);
  assert.deepEqual(con({ nombre: 'x', reparte: true, puntos: ['3', 'uno'] }), ['equipos.errorPuntos']);
});

test('a new speech goes to the next team with the time of the last one', () => {
  const b = borradorFormato(FORMATOS.bp, TEXTOS.es);
  const nuevo = discursoNuevo(b);
  assert.deepEqual([nuevo.equipo, nuevo.tiempo], ['CAG', '7:00']);
  assert.equal(totalSegundos(b), 56 * 60);
});

test('a file comes back whole, and anything else is refused', () => {
  assert.deepEqual(leerArchivo(archivoDe('Mío', FORMATOS.ac)), { nombre: 'Mío', reglas: FORMATOS.ac });
  for (const malo of ['', '{}', 'null', '{"formato":"openmun-debate","nombre":"x","reglas":{}}', archivoDe(' ', FORMATOS.ac)]) assert.equal(leerArchivo(malo), null, malo);
});
