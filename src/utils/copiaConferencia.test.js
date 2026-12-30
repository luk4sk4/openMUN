import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restaurarComites, comitesGuardadosVigentes, cambiosDelComite, losQueFaltan, claveAviso, claveTarea } from './copiaConferencia.js';

const fallo = status => Object.assign(new Error('no'), { status });
const comite = (id, extra) => ({ id, nombre: id.toUpperCase(), tipo_sesion: 'informal', topico_actual: 'Tema', datos: { paises: [] }, ...extra });

function servidor({ responde = {}, propios = [], reemplazar = true } = {}) {
  const llamadas = [];
  const llamar = (tipo, id, datos) => {
    llamadas.push([tipo, id, datos]);
    if (responde[tipo + ':' + id]) throw responde[tipo + ':' + id];
  };
  return {
    llamadas,
    propios,
    crear: async c => { llamar('crear', c.id, c); return { comiteId: c.id }; },
    actualizar: async (id, c) => llamar('actualizar', id, c),
    restaurarHistorial: async (id, mensajes) => llamar('historial', id, mensajes),
    confirmarReemplazo: async nombres => { llamadas.push(['pregunta', nombres]); return reemplazar; }
  };
}

test('only the committees the server accepted count as restored', async () => {
  const s = servidor({ responde: { 'crear:b': fallo(409), 'crear:c': fallo(400) } });
  const r = await restaurarComites([comite('a'), comite('b'), comite('c'), comite('d')], s);
  assert.deepEqual(r.restaurados.map(c => c.id), ['a', 'd']);
  assert.deepEqual(r.fallidos.map(f => [f.nombre, f.error.status]), [['B', 409], ['C', 400]]);
  assert.ok(!s.llamadas.some(([tipo]) => tipo === 'pregunta'), 'nothing to replace, nothing to ask');
});

test('a committee the conference already has is replaced only after asking, once for all of them', async () => {
  const si = servidor({ propios: ['A', 'b'] });
  const r = await restaurarComites([comite('a', { mensajes: [1] }), comite('b'), comite('c')], si);
  assert.deepEqual(si.llamadas.filter(([tipo]) => tipo === 'pregunta'), [['pregunta', ['A', 'B']]]);
  assert.deepEqual(si.llamadas.find(([tipo]) => tipo === 'actualizar').slice(1), ['a', { nombre: 'A', tipo_sesion: 'informal', topico_actual: 'Tema', datos_json: { paises: [] } }]);
  assert.deepEqual(r.restaurados.map(c => c.id), ['a', 'b', 'c']);

  const no = servidor({ propios: ['a'], reemplazar: false });
  const n = await restaurarComites([comite('a', { mensajes: [1] }), comite('c')], no);
  assert.deepEqual([n.conservados, n.restaurados.map(c => c.id), n.fallidos], [['A'], ['c'], []]);
  assert.ok(!no.llamadas.some(([, id]) => id === 'a'), 'neither its content nor its messages are touched');
});

test('the messages of a committee can fail on their own, and a lost session stops the rest', async () => {
  const r = await restaurarComites([comite('a', { mensajes: [1] })], servidor({ responde: { 'historial:a': fallo(400) } }));
  assert.deepEqual([r.restaurados.length, r.fallidos[0].soloHistorial], [1, true]);
  const s = servidor({ responde: { 'crear:b': fallo(401) } });
  const caida = await restaurarComites([comite('a'), comite('b'), comite('c')], s);
  assert.deepEqual([caida.restaurados.map(c => c.id), caida.fallidos.map(f => f.nombre)], [['a'], ['B', 'C']]);
  assert.ok(!s.llamadas.some(([, id]) => id === 'c'));
});

test('a committee saved in this browser that the server does not have is not listed', () => {
  const guardados = [{ id: 'A', nombre: 'A' }, { id: 'ghost', nombre: 'Ghost' }];
  assert.deepEqual(comitesGuardadosVigentes(guardados, [{ id: 'a' }], true).map(c => c.id), ['A']);
  assert.equal(comitesGuardadosVigentes(guardados, [], false).length, 2, 'until the server gives its list');
  assert.deepEqual(comitesGuardadosVigentes(null, [], true), []);
});

test('closing the committee editor saves only when something changed', () => {
  const inicial = { nombre: 'A', tipo_sesion: 'formal', datos: { paises: [1], agendaSesion: {} } };
  assert.equal(cambiosDelComite(inicial, structuredClone(inicial)), null);
  assert.deepEqual(cambiosDelComite(inicial, { ...inicial, datos: { paises: [1, 2], agendaSesion: {}, pin_mesa: undefined } }),
    { nombre: 'A', tipo_sesion: 'formal', pin_mesa: undefined, datos_json: { paises: [1, 2] } });
  assert.equal(cambiosDelComite(inicial, inicial, null).pin_mesa, null, 'removing the PIN is a change');
  assert.equal(cambiosDelComite(inicial, inicial, '123456').pin_mesa, '123456');
  assert.equal(cambiosDelComite(inicial, { ...inicial, tipo_sesion: 'informal' }).tipo_sesion, 'informal');
  assert.deepEqual(cambiosDelComite(null, inicial).datos_json, inicial.datos, 'without a starting point everything is sent');
  // The scores belong to the room: the copy the editor read when it opened never goes back.
  const leidas = { ...inicial, datos: { ...inicial.datos, puntuacion: { v: 1 }, historicoEnmiendas: [{ id: 'e' }], ajustesHistorico: { discursosExtra: { TODOS_1: 1 } } } };
  assert.deepEqual(cambiosDelComite(null, leidas).datos_json, inicial.datos);
  assert.equal(cambiosDelComite(inicial, leidas), null);
});

test('importing the same copy again adds no notice or task a second time', () => {
  const copia = [{ titulo: 'Agua ', comite_id: 'A' }, { text: 'Agua', comite_id: 'a', asignado_a: null }, { titulo: 'Agua', comite_id: null }];
  const servidor = [];
  for (const vuelta of [3, 0]) {
    const faltan = losQueFaltan(copia, servidor, claveTarea);
    assert.equal(faltan.length, vuelta, 'two equal tasks in the copy stay two');
    servidor.push(...faltan.map(({ titulo, text, comite_id }, id) => ({ id, titulo: (titulo || text).trim(), comite_id: comite_id?.toLowerCase() ?? null, completado: true })));
  }
  servidor.pop();
  assert.deepEqual(losQueFaltan(copia, servidor, claveTarea), [copia[2]], 'only the one that was deleted comes back');

  const aviso = { comite_id: null, mensaje: 'Comida a las 13:00' };
  assert.deepEqual(losQueFaltan([aviso], [{ ...aviso, id: 7, tipo: 'info', emisor: 'organizacion', activo: false }], claveAviso), [], 'nor a withdrawn notice');
  assert.equal(losQueFaltan([aviso], [{ ...aviso, tipo: 'urgente' }, { ...aviso, tipo: 'info', comite_id: 'CHAIR_a' }], claveAviso).length, 1);
});
