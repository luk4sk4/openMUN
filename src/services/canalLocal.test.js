import assert from 'node:assert/strict';
import test from 'node:test';
import { reduceDebate } from '../../backend/luax/src/shared/debate.mjs';
import { crearCanalLocal } from './canalLocal.js';

// Un navegador de mentira: mensajes entre pestañas (copiados, como hace BroadcastChannel) y un candado.
// Los mensajes esperan hasta repartir(), para poder hacer dos cosas «a la vez».
function navegador() {
  const abiertas = new Set();
  const correo = [];
  const cola = [];
  let dueño = null;
  const dar = () => {
    if (dueño || !cola.length) return;
    dueño = cola.shift();
    dueño.trabajo().then(() => { dueño = null; dar(); });
  };
  const candados = {
    request: (_nombre, { signal }, trabajo) => new Promise((_, rechazar) => {
      const turno = { trabajo };
      cola.push(turno);
      signal.addEventListener('abort', () => {
        if (cola.includes(turno)) cola.splice(cola.indexOf(turno), 1);
        rechazar(new Error('aborted'));
      });
      queueMicrotask(dar);
    })
  };
  const abrir = () => {
    const puerto = { postMessage: m => { for (const otro of abiertas) if (otro !== puerto) correo.push([otro, structuredClone(m)]); }, close: () => abiertas.delete(puerto) };
    abiertas.add(puerto);
    return puerto;
  };
  const respira = () => new Promise(resolve => { setImmediate(resolve); });
  const repartir = async () => {
    await respira();
    while (correo.length) {
      const [puerto, data] = correo.shift();
      if (abiertas.has(puerto)) puerto.onmessage({ data });
      await respira();
    }
  };
  let n = 0;
  const pestaña = (estado = { paises: [], oradoresCola: [], puntuacion: null }) => {
    const canal = crearCanalLocal({ abrir, candados });
    const yo = { canal, estado: structuredClone(estado) };
    canal.conectar({ leer: () => yo.estado, mostrar: (nuevo) => { yo.estado = nuevo; } });
    yo.hacer = (type, payload) => {
      const accion = { type, payload, id: `a${++n}`, at: 1000 + n };
      const previo = yo.estado;
      yo.estado = reduceDebate(previo, accion);
      canal.accion(accion, previo, yo.estado);
    };
    yo.oradores = () => yo.estado.oradoresCola.map(o => o.nombre);
    return yo;
  };
  return { pestaña, repartir };
}
const orador = nombre => ['agregarOrador', { paisObj: { nombre } }];

test('lo que se hace en una pestaña aparece en la otra, en los dos sentidos', async () => {
  const { pestaña, repartir } = navegador();
  const [principal, privada] = [pestaña(), pestaña()];
  principal.canal.ponerModo('local');
  await repartir();
  privada.canal.ponerModo('local');
  await repartir();
  principal.hacer(...orador('Chile'));
  privada.hacer(...orador('Kenia'));
  await repartir();
  assert.equal(principal.oradores().length, 2);
  assert.deepEqual(privada.oradores(), principal.oradores());
});

test('dos cambios a la vez quedan en el mismo orden en las dos y se cuentan una vez', async () => {
  const { pestaña, repartir } = navegador();
  const [principal, privada] = [pestaña(), pestaña()];
  for (const p of [principal, privada]) p.canal.ponerModo('local');
  await repartir();
  for (const nombre of ['Chile', 'Perú', 'Kenia']) {
    privada.hacer(...orador(nombre));
    principal.hacer(...orador(nombre + ' 2'));
  }
  privada.hacer('puntuarMarca', { id: 'abcdef0123456789', d: 'Chile', t: 'poi', a: 'm0123456789ab', h: 1000 });
  await repartir();
  assert.deepEqual(privada.estado, principal.estado);
  assert.equal(principal.oradores().length, 6);
});

test('al cerrarse la que ordena sigue la otra, sin perder ni repetir lo que esperaba', async () => {
  const { pestaña, repartir } = navegador();
  const [principal, privada, otra] = [pestaña(), pestaña(), pestaña()];
  for (const p of [principal, privada, otra]) { p.canal.ponerModo('local'); await repartir(); }
  otra.hacer(...orador('Chile'));
  await repartir();
  otra.hacer(...orador('Kenia'));
  principal.canal.ponerModo('fuera'); // se cierra sin haber leído la última
  await repartir();
  privada.hacer(...orador('Perú'));
  await repartir();
  assert.deepEqual([...privada.oradores()].sort(), ['Chile', 'Kenia', 'Perú']);
  assert.deepEqual(otra.oradores(), privada.oradores());
});

test('una pestaña que llega tarde recibe el debate, y una sesión importada sustituye a la de todas', async () => {
  const { pestaña, repartir } = navegador();
  const principal = pestaña();
  principal.canal.ponerModo('local');
  await repartir();
  principal.hacer(...orador('Chile'));
  const privada = pestaña();
  privada.canal.ponerModo('local');
  await repartir();
  assert.deepEqual(privada.oradores(), ['Chile']);
  privada.estado = { paises: [], oradoresCola: [{ id: 'x', nombre: 'Japón' }], puntuacion: null };
  privada.canal.reemplazo(privada.estado);
  await repartir();
  assert.deepEqual(principal.oradores(), ['Japón']);
  principal.hacer(...orador('Chile'));
  await repartir();
  assert.deepEqual(privada.oradores(), principal.oradores());
});

test('en la sala el canal no lleva el debate: solo dice dónde está la Mesa y cuándo sale', async () => {
  const { pestaña, repartir } = navegador();
  const [principal, privada] = [pestaña(), pestaña()];
  const oido = [];
  privada.canal.escuchar({ sala: ({ cid, sesion }) => oido.push([cid, sesion.token]), local: () => oido.push('local') });
  principal.canal.ponerModo('sala', { cid: 'one', sesion: { token: 't' } });
  privada.canal.ponerModo('local'); // se abre con la Mesa ya en la sala
  await repartir();
  assert.deepEqual(oido, [['one', 't']]);
  privada.canal.ponerModo('sala', { cid: 'one', sesion: { token: 't' } });
  principal.hacer(...orador('Chile'));
  await repartir();
  assert.deepEqual(privada.oradores(), []);
  principal.canal.salirDeSala();
  await repartir();
  assert.deepEqual(oido.at(-1), 'local');
});

test('una pestaña que no es de la Mesa no recibe nada', async () => {
  const { pestaña, repartir } = navegador();
  const [principal, staff] = [pestaña(), pestaña()];
  principal.canal.ponerModo('local');
  staff.canal.ponerModo('fuera');
  await repartir();
  principal.hacer(...orador('Chile'));
  await repartir();
  assert.deepEqual(staff.oradores(), []);
});
