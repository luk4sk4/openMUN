// Scoring the delegations in a real page (docs/PUNTUACION.md): what a chair scores in Local survives a
// reload and goes to the room when it opens; two chairs score at once; a cut loses nothing; and a
// person who is not a chair receives none of it. It drives the session itself (useSession), so it
// holds whatever the panel looks like.
//
//   node scripts/scoring.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const open = data => openPerson(app, data);
const marks = p => Object.keys(p?.marcas ?? {}).length;
const sameScoring = async (a, b) => {
  for (let i = 0; i < 100; i++) {
    if (JSON.stringify(await a.scoring()) === JSON.stringify(await b.scoring()) && await live(a, 'room => room.luaxScoring.length') === 0) return;
    await new Promise(resolve => { setTimeout(resolve, 100); });
  }
  assert.deepEqual(await a.scoring(), await b.scoring());
};

test('in Local: scoring, undoing and naming survive a reload, and deleting the session removes them', { timeout: 90_000 }, async () => {
  const ana = await open(LOCAL);
  try {
    assert.equal(await ana.scoring(), null, 'nothing is written until somebody scores');
    const { ok, id } = await ana.score('puntuarMarca', 'p0', 'poi');
    assert.equal(ok, true);
    await ana.score('puntuarMarca', 'p1', 'roi');
    assert.deepEqual(await ana.score('quitarMarca', id), { ok: true });
    await ana.score('nombrarEvaluador', 'Ana');
    await ana.score('puntuarNota', 'p0', 0, 'ora', 8.5);
    assert.deepEqual(await ana.score('puntuarNota', 'nope', 0, 'ora', 8), { ok: false, motivo: 'delegacion' });
    const scored = await ana.scoring();
    assert.equal(marks(scored), 1);
    assert.equal(scored.evaluadores[0].n, 'Ana');
    await ana.page.waitForFunction(() => JSON.parse(localStorage.getItem('openmun_puntuacion'))?.evaluadores?.length);
    await ana.page.reload();
    await ana.until(() => window.sesion?.()?.puntuacion);
    assert.deepEqual(await ana.scoring(), scored);
    assert.equal(await ana.page.evaluate(() => window.sesion().puntuador.evaluador.n), 'Ana');

    // Another person on the same computer has their own sheet.
    await ana.score('usarAsiento');
    await ana.until(() => window.sesion().puntuador.evaluador.n === '');
    await ana.score('puntuarNota', 'p0', 0, 'ora', 6);
    assert.equal(Object.keys((await ana.scoring()).hojas).length, 2);

    // A backup saves it, a backup made before scoring empties it, and the saved one brings it back.
    const backup = await ana.page.evaluate(() => window.sesion().generarSnapshotSesion());
    assert.equal(marks(backup.puntuacion), 1);
    const old = { version: '2.0', tipo: 'openmun_full_backup', comision: 'Viejo', paises: COUNTRIES };
    assert.equal(await ana.page.evaluate(copy => window.sesion().cargarSesionJSON(copy), old), true);
    await ana.until(() => window.sesion().puntuacion === null);
    await ana.page.evaluate(copy => window.sesion().cargarSesionJSON(copy), backup);
    await ana.until(() => window.sesion().puntuacion);
    assert.deepEqual(await ana.scoring(), backup.puntuacion);

    await ana.page.evaluate(() => window.sesion().borrarDatosLocales());
    await ana.until(() => window.sesion().puntuacion === null);
    assert.equal(await ana.page.evaluate(() => localStorage.getItem('openmun__asiento_puntuacion')), null);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('in Local: ticks as quick as a hand can give them all stay', { timeout: 60_000 }, async () => {
  const ana = await open(LOCAL);
  try {
    // Spread over the moments between a change and its drawing, where one used to be lost.
    await ana.page.evaluate(async () => {
      for (let i = 0; i < 200; i++) {
        window.sesion().puntuador.puntuarMarca('p0', 'poi');
        const until = performance.now() + (i % 12) / 2;
        await new Promise(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = resolve; port2.postMessage(0); });
        while (performance.now() < until);
      }
    });
    assert.equal(marks(await ana.scoring()), 200);
  } finally { await ana.close(); }
});

test('Online: the room keeps what was scored in Local, two chairs end equal after a cut, and nobody else gets it', { timeout: 120_000 }, async () => {
  const ana = await open(LOCAL);
  const bea = await open();
  const others = [];
  try {
    await ana.score('nombrarEvaluador', 'Ana');
    await ana.score('puntuarNota', 'p0', 0, 'ora', 8);
    await ana.score('anotarHoja', 'p0', 0, { comentario: 'zz-private-comment' });
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    const { chairPin, conferenceId } = await live(ana, `async (room, access, roomId) => {
      const keys = new Promise(resolve => { const stop = room.subscribe((event, data) => { if (event === 'quick_room') { stop(); resolve(data); } }); });
      await room.enterAsChair({ roomId, passwords: { secretariat: 'secret-pass-1', staff: 'staff-pass-1', backroom: 'backroom-pass-1' } });
      return keys;
    }`, room);
    await live(bea, `async (room, access, { cid, pin, conferenceId }) => {
      await access.verifyChair(cid, pin);
      localStorage.setItem('openmun_current_conf_id', conferenceId);
      localStorage.setItem('openmun_current_comite_id', cid);
      await room.enterAsChair({ roomId: cid });
    }`, { cid: room.toLowerCase(), pin: chairPin, conferenceId });
    await bea.until(() => window.sesion().puntuacion?.evaluadores?.length === 1);
    const facts = await bea.page.evaluate(() => [window.sesion().registroIntervenciones.length, window.sesion().historicoMociones.length]);
    assert.deepEqual(facts, [1, 1], 'the speeches and motions of Local count in the room too');

    // Everybody else in the room, listening from before the next scores.
    for (const [role, password] of [['staff', 'staff-pass-1'], ['backroom', 'backroom-pass-1'], ['delegate', undefined]]) {
      const other = await open();
      others.push([role, other]);
      await live(other, `(room, access, options) => room.join(options).then(() => true)`, { roomId: room, role, password });
    }

    // «Mesa privada» on another device (role `secretariat`): the chairs' second screen has the scoring.
    const privada = await open();
    others.push(['secretariat', privada]);
    await privada.page.goto(new URL(privada.page.url()).origin + `/?mode=join&role=secretariat&room=${room}`);
    await privada.page.locator('input[id$="-pass"]').fill('secret-pass-1');
    await privada.page.locator('.join-submit').click();
    await privada.page.locator('.mesa-debate .pt-panel').waitFor();
    others.pop();
    await privada.until(() => window.sesion().puntuacion?.evaluadores?.length === 1);

    // Ana goes on without connection while Bea scores the same delegation.
    await ana.cut();
    await ana.page.evaluate(() => {
      const { puntuador } = window.sesion();
      for (let i = 0; i < 40; i++) puntuador.puntuarMarca('p1', 'poi');
      const { id } = puntuador.puntuarMarca('p2', 'amon', { motivo: 'zz-private-reason' });
      puntuador.puntuarNota('p1', 0, 'dip', 5);
      puntuador.puntuarNota('p1', 0, 'dip', 9);
      puntuador.quitarMarca(id);
    });
    for (let i = 0; i < 10; i++) await bea.score('puntuarMarca', 'p1', 'roi');
    await bea.score('puntuarNota', 'p1', 0, 'dip', 4);
    assert.equal(marks(await ana.scoring()), 40, 'what she did offline stays on her screen');
    ana.wire.cut = false;
    await bea.until(() => Object.keys(window.sesion().puntuacion.marcas).length === 50, null, { timeout: 60_000 });
    await sameScoring(ana, bea);
    const both = Object.values((await bea.scoring()).hojas).filter(h => h.d === 'p1').map(h => h.s[0].v[0][1]).sort();
    assert.deepEqual(both, [4, 9]);

    // Many ticks in a row: more than one connection may send per second, and none is lost. They go one by
    // one, each with its answer, so how long it takes depends on the machine: only the result is checked.
    await ana.page.evaluate(() => { for (let i = 0; i < 90; i++) window.sesion().puntuador.puntuarMarca('p2', 'poi'); });
    await bea.until(() => Object.keys(window.sesion().puntuacion.marcas).length === 140, null, { timeout: 60_000 });
    await sameScoring(ana, bea);

    await privada.until(() => Object.keys(window.sesion().puntuacion.marcas).length === 140);
    await sameScoring(bea, privada);
    assert.deepEqual(await privada.score('puntuarMarca', 'p0', 'roi').then(({ ok }) => ok), true);
    await bea.until(() => Object.keys(window.sesion().puntuacion.marcas).length === 141);
    assert.ok(['null', null].includes(await privada.page.evaluate(() => localStorage.getItem('openmun_puntuacion'))), 'that browser keeps no copy');
    assert.deepEqual(privada.errors, []);
    await privada.close();

    // Closed by one, refused for the other.
    await bea.score('ajustarPuntuacion', { cerrada: true });
    await ana.until(() => window.sesion().puntuacion.ajustes.cerrada);
    assert.deepEqual(await ana.score('puntuarMarca', 'p0', 'poi'), { ok: false, motivo: 'cerrada' });
    await ana.score('ajustarPuntuacion', { cerrada: null });
    await bea.until(() => !window.sesion().puntuacion.ajustes.cerrada);
    // Sent before knowing it was closed: the server refuses it and the screen goes back.
    await ana.page.evaluate(() => {
      window.sesion().puntuador.ajustarPuntuacion({ cerrada: true });
      window.dispatchEvent(new CustomEvent('openmun_session_action', { detail: { action: 'puntuarMarca', id: 'late',
        payload: { id: 'f'.repeat(16), d: 'p0', t: 'poi', a: 'm' + '0'.repeat(12) } } }));
    });
    await sameScoring(ana, bea);
    assert.equal(marks(await bea.scoring()), 141);

    for (const [role, other] of others) {
      for (const secret of ['puntuacion', 'zz-private', 'historicoEnmiendas', 'ajustesHistorico', 'evaluador']) {
        assert.ok(!other.wire.received.includes(secret), `${role} received ${secret}`);
      }
      assert.ok(other.wire.received.includes('Kenia'), `${role} did receive the committee`);
      assert.equal(await other.scoring(), null, role);
      assert.deepEqual(await other.score('puntuarMarca', 'p0', 'poi'), { ok: false, motivo: 'permiso' }, role);
      assert.deepEqual(other.errors, [], role);
    }
    assert.ok(bea.wire.received.includes('zz-private-comment'));
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally {
    for (const person of [ana, bea, ...others.map(([, other]) => other)]) await person.close();
  }
});

// ── What the server does not have yet ──
const openRoom = (person, room) => live(person, `async (room, access, roomId) => {
  const keys = new Promise(resolve => { const stop = room.subscribe((event, data) => { if (event === 'quick_room') { stop(); resolve(data); } }); });
  await room.enterAsChair({ roomId, passwords: { secretariat: 'secret-pass-1', staff: 'staff-pass-1', backroom: 'backroom-pass-1' } });
  return keys;
}`, room);
const enter = (person, cid, { chairPin, conferenceId }) => live(person, `async (room, access, { cid, pin, conferenceId }) => {
  room.destroy();
  await access.verifyChair(cid, pin);
  localStorage.setItem('openmun_current_conf_id', conferenceId);
  localStorage.setItem('openmun_current_comite_id', cid);
  await room.enterAsChair({ roomId: cid });
}`, { cid, pin: chairPin, conferenceId });
const newRoom = () => 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
const queued = person => person.page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('openmun__cola_puntuacion:')).length);

test('what is scored in Local after leaving a room, or before reloading without connection, reaches the other chairs', { timeout: 120_000 }, async () => {
  const [ana, bea] = [await open(LOCAL), await open()];
  try {
    const code = newRoom();
    const keys = await openRoom(ana, code);
    await enter(bea, code.toLowerCase(), keys);
    // Back in Local (the switch, the session that ended: both leave the room like this).
    await live(ana, 'room => room.destroy()');
    await ana.score('puntuarNota', 'p0', 0, 'ora', 7);
    await ana.score('puntuarMarca', 'p1', 'poi');
    assert.equal(await queued(ana), 2);
    await ana.page.reload();
    await ana.until(() => window.sesion?.()?.puntuacion);
    await ana.score('puntuarMarca', 'p1', 'poi');
    await bea.score('puntuarMarca', 'p2', 'roi');
    await enter(ana, code.toLowerCase(), keys);
    await bea.until(() => Object.keys(window.sesion().puntuacion.marcas).length === 3);
    await sameScoring(ana, bea);
    assert.equal(Object.values((await bea.scoring()).hojas)[0].s[0].v[0][1], 7);
    assert.equal(await queued(ana), 0);

    // Without connection, and the page reloaded before it comes back.
    await ana.cut();
    await ana.score('puntuarNota', 'p2', 0, 'dip', 9);
    assert.equal(await queued(ana), 1);
    ana.wire.cut = false; // the page goes away before it notices
    await ana.page.reload();
    await ana.until(() => window.sesion?.()?.puntuacion);
    await enter(ana, code.toLowerCase(), keys);
    await bea.until(() => Object.keys(window.sesion().puntuacion.hojas).length === 2);
    await sameScoring(ana, bea);
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});

test('what waits for one committee never shows or counts in another with the same delegations', { timeout: 120_000 }, async () => {
  const [ana, bea] = [await open(LOCAL), await open(LOCAL)];
  try {
    const [a, b] = [newRoom(), newRoom()];
    const [keysA, keysB] = [await openRoom(ana, a), await openRoom(bea, b)];
    await ana.cut();
    await ana.score('puntuarMarca', 'p0', 'poi');
    ana.wire.cut = false;
    await enter(ana, b.toLowerCase(), keysB);
    await bea.score('puntuarMarca', 'p1', 'roi');
    await ana.until(() => Object.keys(window.sesion().puntuacion?.marcas ?? {}).length);
    await sameScoring(ana, bea);
    assert.deepEqual(Object.values((await ana.scoring()).marcas).map(m => m.d), ['p1']);
    assert.equal(await queued(ana), 1, 'it waits for its own committee');
    // Another session loaded in Local is not that committee either.
    await live(ana, 'room => room.destroy()');
    await ana.page.evaluate(copy => window.sesion().cargarSesionJSON(copy), { version: '2.0', tipo: 'openmun_full_backup', comision: 'Otro', paises: COUNTRIES });
    await ana.until(() => window.sesion().nombreComite === 'Otro');
    await ana.score('puntuarMarca', 'p2', 'poi');
    assert.equal(await queued(ana), 1);
    await enter(ana, a.toLowerCase(), keysA);
    await ana.until(() => Object.values(window.sesion().puntuacion?.marcas ?? {})[0]?.d === 'p0');
    await sameScoring(ana, ana);
    assert.equal(marks(await ana.scoring()), 1);
    assert.equal(await queued(ana), 0);
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});

test('the tabs of one browser: two of the Mesa share the scoring in Local, and one of Staff has none of it', { timeout: 120_000 }, async () => {
  const ana = await open(LOCAL);
  try {
    const url = new URL(ana.page.url()).origin;
    const second = await ana.page.context().newPage();
    const read = "(" + (() => {
      const root = document.getElementById('root');
      const stack = [root?.[Object.keys(root).find(key => key.startsWith('__reactContainer$'))]?.stateNode?.current];
      while (stack.length) {
        const fiber = stack.pop();
        if (!fiber) continue;
        if (fiber.memoizedProps?.value?.puntuador) return fiber.memoizedProps.value;
        stack.push(fiber.sibling, fiber.child);
      }
      return null;
    }) + ")()";
    await second.goto(url);
    await second.waitForFunction(read + ' !== null');
    await ana.score('puntuarMarca', 'p0', 'poi');
    await second.waitForFunction(read + ".puntuacion !== null");
    await second.evaluate(read + ".puntuador.puntuarMarca('p1', 'roi')");
    await ana.until(() => Object.keys(window.sesion().puntuacion?.marcas ?? {}).length === 2);
    await second.close();

    await openRoom(ana, newRoom());
    const staff = await ana.page.context().newPage();
    await staff.goto(url + '/?mode=staff&local=true');
    await staff.waitForFunction(read + '?.paises.length === 3');
    await staff.waitForTimeout(500);
    assert.deepEqual(await staff.evaluate(`[${read}.puntuacion, ${read}.historicoEnmiendas]`), [null, []]);
    assert.equal(marks(await ana.scoring()), 2);
    assert.equal(await ana.page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('openmun_puntuacion')).marcas).length), 2, 'nor does it write over it');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
