import test from 'node:test';
import assert from 'node:assert/strict';
import { leerPlantilla, leerPropias } from './propias.js';

test('a template of one\'s own comes back as it was saved, ready to start again', () => {
  const plantilla = leerPlantilla({ nombre: 'Câmara', reglas: { tipo: 'parlamento', mayorias: [{ nombre: 'Absoluta', votos: 257 }], turnos: [{ nombre: 'A', segundos: 60 }], fase: 0 }, temas: ['Reforma', 3],
    paises: [{ nombre: 'PL', siglas: 'PL', color: '#112233', escanos: 99, bandera: 'br', habilidades: [{ texto: 'Veta', usos: 2, gastados: 2 }], recursos: { oro: 3, 'mala clave': 1 } }, { nombre: 'Observa', observador: true, poderes: 'Bula', poderUsado: true }] });
  assert.deepEqual(plantilla.paises, [{ nombre: 'PL', bandera: 'br', veto: false, escanos: 99, color: '#112233', siglas: 'PL', habilidades: [{ texto: 'Veta', usos: 2, gastados: 0 }], recursos: { oro: 3 } },
    { nombre: 'Observa', bandera: 'un', veto: false, sin_voto: true, habilidades: [{ texto: 'Bula', usos: 1, gastados: 0 }] }]);
  assert.deepEqual([plantilla.grupo, plantilla.reglas.fase, plantilla.temas], ['propias', null, ['Reforma']]);
  assert.deepEqual(leerPlantilla(plantilla), plantilla);
});

test('a file that is not a template, or carries something else, is not believed', () => {
  for (const nada of [null, 'x', [], {}, { nombre: 'A' }, { nombre: 'A', paises: [] }, { nombre: '', paises: [{ nombre: 'B' }] }, { nombre: 'A', paises: [{}, null, 3] }]) assert.equal(leerPlantilla(nada), null);
  const rara = leerPlantilla({ id: '../../x', nombre: 'A'.repeat(500), html: '<b>', paises: [{ nombre: 'B', bandera: 'https://espia.example/x.png', color: 'red', escanos: -4, siglas: 7 }, { nombre: 'b' }] });
  assert.match(rara.id, /^propia_/);
  assert.deepEqual([rara.nombre.length, 'html' in rara, rara.paises], [120, false, [{ nombre: 'B', bandera: 'un', veto: false }]]);
  assert.deepEqual(leerPropias({ getItem: () => '{roto' }), []);
  assert.deepEqual(leerPropias({ getItem: () => JSON.stringify([null, { nombre: 'X', paises: [{ nombre: 'Y' }] }]) }).map(p => p.nombre), ['X']);
});
