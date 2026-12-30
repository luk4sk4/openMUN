import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comiteAnterior, dejarComite, guardar, recuperarComiteAnterior } from './almacen.js';

const almacen = (inicial = {}, sitio = Infinity) => {
  const datos = new Map(Object.entries(inicial));
  const ocupado = () => [...datos].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { datos, getItem: k => datos.get(k) ?? null, removeItem: k => datos.delete(k),
    setItem: (k, v) => { if (ocupado() + k.length + v.length > sitio) throw new Error('QuotaExceededError'); datos.set(k, String(v)); } };
};
const consejo = { openmun_comite: 'Consejo', openmun_paises: '[{"id":"es","nombre":"España"}]', openmun_intervenciones: '[{"id":1}]', openmun_historico_votaciones: '[{"id":"v"}]' };

test('going into another committee puts away the one prepared here, and it can be brought back', () => {
  const a = almacen({ ...consejo, openmun_last_room_id: 'MUN-VIEJA' });
  assert.equal(dejarComite('disec', a), true);
  assert.equal(a.getItem('openmun_paises'), null, 'the new committee starts clean');
  assert.equal(comiteAnterior(a).nombre, 'Consejo');

  a.setItem('openmun_comite', 'DISEC');
  a.setItem('openmun_paises', '[{"id":"fr"}]');
  assert.equal(recuperarComiteAnterior(a), true);
  for (const [clave, valor] of Object.entries(consejo)) assert.equal(a.getItem(clave), valor, clave);
  assert.equal(comiteAnterior(a).nombre, 'DISEC', 'the one that was here is not lost either');
});

test('a committee never taken online is put away too', () => {
  const a = almacen(consejo);
  assert.equal(dejarComite('disec', a), true);
  assert.equal(comiteAnterior(a).nombre, 'Consejo');
});

test('nothing is touched when it is the same committee, whatever the capitals', () => {
  const a = almacen({ ...consejo, openmun_current_comite_id: 'mun-abc' });
  assert.equal(dejarComite('MUN-ABC', a), false);
  assert.equal(a.getItem('openmun_paises'), consejo.openmun_paises);
});

test('a committee that is live in its room, or seen as a delegation, leaves no copy: it is not this browser\'s', () => {
  for (const extra of [{ openmun_current_comite_id: 'viva', openmun_sala_en_vivo: 'viva' }, { openmun_last_room_id: 'x', openmun_user_role: 'delegate' }]) {
    const a = almacen({ ...consejo, ...extra });
    assert.equal(dejarComite('disec', a), true);
    assert.equal(comiteAnterior(a), null);
  }
});

test('a full browser does not throw, and the copy fits in the room the committee leaves', () => {
  const lleno = almacen({ ...consejo, openmun_last_room_id: 'otra' }, 420);
  assert.equal(guardar('openmun_notes', 'x'.repeat(500), lleno), false);
  dejarComite('disec', lleno);
  assert.equal(comiteAnterior(lleno)?.nombre, 'Consejo');
});
