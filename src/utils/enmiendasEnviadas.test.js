import assert from 'node:assert/strict';
import test from 'node:test';
import { guardarEnviadas, leerEnviadas, marcarDescartadas } from './enmiendasEnviadas.js';

const almacen = () => { const datos = new Map(); return { getItem: k => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: k => datos.delete(k) }; };

test('what a delegation proposed is kept per room and country, and a broken copy is an empty list', () => {
  const caja = almacen();
  guardarEnviadas('CS', 'Francia', [{ id: 'a' }], caja);
  assert.deepEqual(leerEnviadas('CS', 'Francia', caja), [{ id: 'a' }]);
  assert.deepEqual([leerEnviadas('CS', 'China', caja), leerEnviadas('', 'Francia', caja)], [[], []]);
  caja.setItem('openmun_mis_enmiendas_CS_Francia', '{');
  assert.deepEqual(leerEnviadas('CS', 'Francia', caja), []);
});

test('the amendment the chair left out is marked, and nothing else changes', () => {
  const enviadas = [{ id: 'a', textoPropuesto: 'potable' }, { id: 'b', textoPropuesto: '', textoOriginal: 'limpia' }];
  assert.equal(marcarDescartadas(enviadas, [{ speechType: 'MOTION', outcome: 'reject', tema: 'potable' }]), enviadas);
  assert.deepEqual(marcarDescartadas(enviadas, [{ speechType: 'AMENDMENT', outcome: 'reject', tema: 'limpia' }]).map(p => Boolean(p.descartada)), [false, true]);
});
