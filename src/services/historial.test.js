import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearHistorial } from './historial.js';
import { reduceDebate, RELOJ_INICIAL } from '../../backend/luax/src/shared/debate.mjs';

// A chair's tab, as SessionContext uses it.
function mesa() {
  const historial = crearHistorial();
  let n = 0;
  const yo = {
    historial,
    estado: { paises: [], oradoresCola: ['Francia', 'Chile'].map((nombre, i) => ({ id: 'o' + i, nombre })), registroIntervenciones: [],
      relojDebateState: { ...RELOJ_INICIAL, corriendo: true, timestamp: 1 } },
    aplicar(type, payload = {}) {
      const accion = { type, payload, id: 'a' + ++n, at: 20_000 + n };
      const previo = yo.estado;
      const siguiente = reduceDebate(previo, accion);
      yo.estado = siguiente;
      return { accion, previo, siguiente };
    },
    hacer(type, payload) { const { accion, previo, siguiente } = yo.aplicar(type, payload); historial.apuntar(accion, previo, siguiente); },
    deshacer: () => historial.deshacer(payload => yo.aplicar('deshacer', payload)),
    rehacer: () => historial.rehacer(payload => yo.aplicar('deshacer', payload)),
    cola: () => yo.estado.oradoresCola.map(o => o.nombre)
  };
  return yo;
}
const pausa = () => new Promise(resolve => setTimeout(resolve, 2));

test('one gesture comes back whole, and can be redone', async () => {
  const m = mesa();
  m.hacer('pasarSiguienteOrador', { modo: 'GSL', oradorId: 'o0' });
  m.hacer('controlarRelojDebate', { comando: 'next_speaker', payload: { modo: 'GSL' } });
  await pausa();
  assert.deepEqual([m.historial.leer().deshacer.tipo, m.historial.leer().deshacer.nombre], ['pasarSiguienteOrador', 'Francia']);
  assert.equal(m.deshacer().hecho, true);
  assert.deepEqual(m.cola(), ['Francia', 'Chile']);
  assert.equal(m.estado.relojDebateState.corriendo, true);
  assert.equal(m.historial.leer().deshacer, null);
  assert.equal(m.rehacer().hecho, true);
  assert.deepEqual([m.cola(), m.estado.relojDebateState.corriendo], [['Chile'], false]);
  m.deshacer();
  assert.deepEqual(m.cola(), ['Francia', 'Chile'], 'and undone once more');
});

test('the clock alone leaves nothing to undo; something new forgets what was undone', async () => {
  const m = mesa();
  m.hacer('controlarRelojDebate', { comando: 'stop', payload: { modo: 'GSL' } });
  await pausa();
  assert.equal(m.deshacer(), null);
  m.hacer('vaciarOradoresGSL');
  await pausa();
  m.deshacer();
  assert.ok(m.historial.leer().rehacer);
  m.hacer('agregarOrador', { paisObj: { nombre: 'Kenia' } });
  await pausa();
  assert.equal(m.rehacer(), null);
  m.historial.vaciar();
  assert.equal(m.deshacer(), null);
});

test('what somebody changed again since is said, not forced', async () => {
  const m = mesa();
  m.estado = { ...m.estado, paises: [{ id: 'p', nombre: 'Francia', estatus: 'Ausente' }] };
  m.hacer('cambiarEstatusPais', { id: 'p', nuevoEstatus: 'Presente' });
  await pausa();
  m.aplicar('cambiarEstatusPais', { id: 'p', nuevoEstatus: 'Presente y Votando' });
  assert.deepEqual(m.deshacer(), { tipo: 'cambiarEstatusPais', nombre: 'Francia', hecho: false });
  assert.equal(m.estado.paises[0].estatus, 'Presente y Votando');
});
