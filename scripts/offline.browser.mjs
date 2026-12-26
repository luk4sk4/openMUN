// A chair without connection: what they do counts from the moment they did it, is sent in order when the
// connection is back, and survives reloading the page meanwhile.
//
//   node scripts/offline.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const code = () => 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
const waiting = person => person.page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('openmun__cola_puntuacion:')).length);
const speakers = person => live(person, 'room => (room.latestSessionState?.oradoresCola || []).map(o => o.nombre)');

test('cut, act, reload and come back: the room gets everything, once, at its time', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const seen = await openPerson(app, LOCAL);
  try {
    const room = code();
    await live(ana, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await seen.page.goto(`${app.url}/?mode=join&room=${room}`);
    await seen.page.locator('.join-role', { hasText: 'Delega' }).click();
    await seen.page.locator('.join-submit').click();
    await seen.page.getByRole('button', { name: /España/ }).first().waitFor();

    await ana.page.evaluate(() => window.sesion().controlarRelojDebate('start', { modo: 'GSL', segundosRestantes: 90, tiempoInicial: 90 }));
    await ana.until(() => window.sesion().relojDebateState.corriendo);
    await ana.page.waitForTimeout(1500);
    await ana.cut();
    await ana.page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await ana.page.getByText('Sin conexión con el servidor', { exact: false }).first().waitFor();
    await ana.page.waitForTimeout(300);
    assert.equal(await ana.page.locator('.toast-region').locator('[role="status"], [role="alert"]').filter({ hasText: /conexión/i }).count(), 1, 'one notice says it, not two');
    await ana.page.evaluate(() => {
      const s = window.sesion();
      s.controlarRelojDebate('pause', { modo: 'GSL' });
      for (const nombre of ['Kenia', 'Chile']) s.agregarOrador({ nombre });
    });
    const paused = await ana.page.evaluate(() => window.sesion().relojDebateState.segundosRestantes);
    assert.ok(paused >= 85 && paused < 90, String(paused));
    assert.equal(await waiting(ana), 4, 'the pause, its entry in the session times and the two speakers');
    assert.deepEqual(await speakers(seen), []);

    // Reloaded without connection: the committee is still there, with what was done.
    await ana.page.reload();
    await ana.until(() => window.sesion?.()?.oradoresCola.length === 2);
    await ana.page.evaluate(() => window.sesion().agregarOrador({ nombre: 'España' }));
    await ana.until(() => window.sesion().oradoresCola.length === 3);
    if (process.env.SHOTS) await ana.page.screenshot({ path: `${process.env.SHOTS}/offline.png` });

    // The network is back; nobody touches anything.
    ana.wire.cut = false;
    await ana.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await ana.until(() => !Object.keys(localStorage).some(key => key.startsWith('openmun__cola_puntuacion:')), null, { timeout: 60_000 });
    // The server answers the chair at once and sends the room its changes together, a moment later.
    for (let i = 0; i < 50 && (await speakers(seen)).length < 3; i++) await seen.page.waitForTimeout(100);
    assert.deepEqual(await speakers(seen), ['Kenia', 'Chile', 'España']);
    assert.deepEqual(await ana.page.evaluate(() => window.sesion().oradoresCola.map(o => o.nombre)), ['Kenia', 'Chile', 'España']);
    const clock = await live(seen, 'room => room.latestSessionState.relojDebateState');
    assert.deepEqual([clock.corriendo, Math.abs(clock.segundosRestantes - paused) <= 1], [false, true], JSON.stringify([clock, paused]));
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); await seen.close(); }
});
