import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const almacen = new Map();
globalThis.localStorage = { getItem: k => almacen.get(k) ?? null, setItem: (k, v) => void almacen.set(k, String(v)), removeItem: k => void almacen.delete(k) };
const { apuntarCopia, esCopiaPropia, guardarCopia, olvidarCopias } = await import('./copiasNube.js');

// The server: a name already used is refused when the save is new only, as in backend/luax/src/services/cloud.js.
let nube;
let enviados;
const enviar = async (nombre, datos, { soloNuevo }) => {
  await new Promise(resolve => setTimeout(resolve, 5));
  enviados.push(datos);
  if (soloNuevo && nube.has(nombre)) throw Object.assign(new Error('ya existe'), { yaExiste: true });
  nube.set(nombre, datos);
  return { nombre };
};
const guardar = (nombre, datos, modo) => guardarCopia(nombre, datos, modo, enviar);
beforeEach(() => { olvidarCopias(); nube = new Map([['ajena', 'viernes']]); enviados = []; });

test('the automatic save creates its copy, goes on replacing it, and never touches another', async () => {
  await guardar('mía', 1, 'auto');
  await guardar('mía', 2, 'auto');
  await assert.rejects(guardar('ajena', 3, 'auto'), { yaExiste: true });
  await assert.rejects(guardar('ajena', 3, 'propia'), { yaExiste: true });
  assert.deepEqual([...nube], [['ajena', 'viernes'], ['mía', 2]]);
});

test('the save that follows one still on its way knows that the copy is its own', async () => {
  const primero = guardar('mía', 1, 'propia');
  await Promise.all([primero, guardar('mía', 2, 'auto')]);
  assert.equal(nube.get('mía'), 2);
});

test('without connection the automatic saves do not pile up: only the last one goes', async () => {
  const resultados = await Promise.all([1, 2, 3, 4].map(n => guardar('mía', n, 'auto')));
  assert.deepEqual([enviados, resultados.map(Boolean)], [[4], [false, false, false, true]]);
});

test('with another session on screen, a save still on its way does not hand over its copy', async () => {
  const enCamino = guardar('mía', 1, 'propia');
  await new Promise(resolve => setTimeout(resolve, 1));
  const enEspera = guardar('mía', 2, 'auto');
  olvidarCopias();
  await enCamino;
  assert.equal(await enEspera, null);
  assert.equal(esCopiaPropia('mía'), false);
  await assert.rejects(guardar('mía', 'otra sesión', 'auto'), { yaExiste: true });
  assert.equal(nube.get('mía'), 1);
});

test('a new copy replaces none, not even its own; what the chair accepts replacing is replaced and is its own', async () => {
  apuntarCopia('mía');
  nube.set('mía', 1);
  await assert.rejects(guardar('mía', 2, 'nueva'), { yaExiste: true });
  await guardar('ajena', 3, 'sustituir');
  await guardar('ajena', 4, 'auto');
  assert.deepEqual([...nube], [['ajena', 4], ['mía', 1]]);
});

test('the copy opened before this rule existed is still its own', async () => {
  localStorage.setItem('openmun_cloud_active_comite', 'ajena');
  await guardar('ajena', 5, 'auto');
  assert.equal(nube.get('ajena'), 5);
  olvidarCopias();
  await assert.rejects(guardar('ajena', 6, 'auto'), { yaExiste: true });
});

test('a save that fails does not stop the next ones', async () => {
  await assert.rejects(guardarCopia('mía', 1, 'auto', async () => { throw new Error('sin red'); }));
  assert.equal(esCopiaPropia('mía'), false);
  await guardar('mía', 2, 'auto');
  assert.equal(nube.get('mía'), 2);
});
