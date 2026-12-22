// The list of conference notices after a lost connection and after a failed request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = new EventTarget();
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', documentElement: {} });
const { default: conferenceService } = await import('../src/services/conferenceService.js');
const { suscribirAvisos, olvidarAvisos } = await import('../src/services/avisos.js');
const { connectAnnouncing } = await import('../src/services/luaxAccess.js');
const settle = () => new Promise(resolve => { setTimeout(resolve, 5); });

test('a gateway connection that comes back says so, and the first one does not', () => {
  const socket = new EventEmitter();
  let back = 0;
  connectAnnouncing(() => socket, () => { back++; })('https://luax.test', {});
  socket.emit('connect');
  assert.equal(back, 0);
  socket.emit('disconnect', 'transport close');
  socket.emit('connect');
  assert.equal(back, 1);
});

test('a notice sent while the connection was down appears when it comes back', async () => {
  olvidarAvisos();
  let stored = [{ id: 1, conferencia_id: 'c' }];
  conferenceService.obtenerAvisos = async () => ({ avisos: stored });
  let shown;
  const stop = suscribirAvisos({ conferenciaId: 'c' }, state => { shown = state; });
  await settle();
  assert.deepEqual(shown.avisos.map(notice => notice.id), [1]);
  stored = [{ id: 2, conferencia_id: 'c' }, ...stored];
  window.dispatchEvent(new CustomEvent('openmun_conexion_recuperada'));
  await settle();
  assert.deepEqual(shown.avisos.map(notice => notice.id), [2, 1]);
  stop();
});

test('a failed request is an error, not an empty list, and is asked again', async () => {
  olvidarAvisos();
  let fail = true, requests = 0;
  conferenceService.obtenerAvisos = async () => { requests++; if (fail) throw Object.assign(new Error('x'), { status: 503 }); return { avisos: [{ id: 7 }] }; };
  let shown;
  suscribirAvisos({ conferenciaId: 'c' }, state => { shown = state; })();
  await settle();
  const stop = suscribirAvisos({ conferenciaId: 'c' }, state => { shown = state; });
  await settle();
  assert.deepEqual([shown.error?.status, shown.cargando, requests], [503, false, 2], 'the next screen asks again');
  fail = false;
  window.dispatchEvent(new CustomEvent('openmun_sesion_abierta', { detail: { conferenceId: 'other' } }));
  await settle();
  assert.equal(requests, 2);
  window.dispatchEvent(new CustomEvent('openmun_sesion_abierta', { detail: { conferenceId: 'c' } }));
  await settle();
  assert.deepEqual([shown.error, shown.avisos.length], [null, 1]);
  stop();
});
