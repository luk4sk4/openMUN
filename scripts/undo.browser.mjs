// Undo for the chairs: Ctrl+Z, the button and the palette take back the last action, in Local and in a
// room with two chairs, without losing what the other one did since.
//
//   node scripts/undo.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const QUEUE = { ...LOCAL, openmun_oradores: ['Chile', 'España'].map((nombre, i) => ({ id: 'o' + i, nombre, bandera: '' })) };
const queue = person => person.page.evaluate(() => window.sesion().oradoresCola.map(o => o.nombre));
const queueIs = (person, names) => person.until(value => window.sesion?.()?.oradoresCola.map(o => o.nombre).join() === value, names.join());
const gsl = person => person.page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
const away = person => person.page.evaluate(() => document.activeElement?.blur());

test('Local: a speaker passed by mistake comes back with their clock running, and can be passed again', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, QUEUE);
  try {
    await gsl(ana);
    const undo = ana.page.locator('.dashboard-undo');
    assert.ok(await undo.isDisabled(), 'nothing to undo yet');
    await ana.page.getByRole('button', { name: 'Iniciar' }).first().click();
    await ana.until(() => window.sesion().relojDebateState.corriendo);
    await ana.page.waitForTimeout(1200);
    await away(ana);
    await ana.page.keyboard.press('n');
    await queueIs(ana, ['España']);
    assert.match(await undo.getAttribute('aria-label'), /siguiente orador \(Chile\)/);
    await ana.page.keyboard.press('Control+z');
    await queueIs(ana, ['Chile', 'España']);
    const after = await ana.page.evaluate(() => ({ clock: window.sesion().relojDebateState, speeches: window.sesion().registroIntervenciones.length }));
    assert.equal(after.clock.corriendo, true);
    assert.equal(after.speeches, 1, 'only the speech that was there before');
    await ana.page.getByText('siguiente orador (Chile)').first().waitFor();
    await ana.page.keyboard.press('Control+Shift+z');
    await queueIs(ana, ['España']);

    // In a text field Ctrl+Z is the browser's own, and does not touch the debate.
    await ana.page.getByPlaceholder('Añadir país a la cola...').fill('Ken');
    await ana.page.keyboard.press('Control+z');
    assert.deepEqual(await queue(ana), ['España']);
    await ana.page.keyboard.press('Escape');

    // From the palette.
    await ana.page.keyboard.press('Control+k');
    await ana.page.keyboard.type('Deshacer');
    await ana.page.keyboard.press('Enter');
    await queueIs(ana, ['Chile', 'España']);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('a room with two chairs: undoing keeps what the other one did since, and tells when it is too late', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, QUEUE);
  const bea = await openPerson(app);
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    const { chairPin, conferenceId } = await live(ana, `async (room, access, roomId) => {
      const keys = new Promise(resolve => { const stop = room.subscribe((event, data) => { if (event === 'quick_room') { stop(); resolve(data); } }); });
      await room.enterAsChair({ roomId });
      return keys;
    }`, room);
    await live(bea, `async (room, access, { cid, pin, conferenceId }) => {
      await access.verifyChair(cid, pin);
      localStorage.setItem('openmun_current_conf_id', conferenceId);
      localStorage.setItem('openmun_current_comite_id', cid);
      await room.enterAsChair({ roomId: cid });
    }`, { cid: room.toLowerCase(), pin: chairPin, conferenceId });
    await Promise.all([gsl(ana), gsl(bea)]);
    await queueIs(bea, ['Chile', 'España']);

    await ana.page.evaluate(() => window.sesion().vaciarOradoresGSL());
    await queueIs(bea, []);
    await bea.page.evaluate(() => window.sesion().agregarOrador({ nombre: 'Kenia' }));
    await queueIs(ana, ['Kenia']);
    await away(ana);
    await ana.page.keyboard.press('Control+z');
    await Promise.all([ana, bea].map(person => queueIs(person, ['Chile', 'España', 'Kenia'])));
    assert.ok(await bea.page.locator('.dashboard-undo').isEnabled(), 'each chair undoes its own');

    // Bea changes the same attendance again: Ana's undo leaves hers and says so.
    await ana.page.evaluate(() => window.sesion().cambiarEstatusPais('p2', 'Ausente'));
    await bea.until(() => window.sesion().paises.find(p => p.id === 'p2').estatus === 'Ausente');
    await bea.page.evaluate(() => window.sesion().cambiarEstatusPais('p2', 'Presente y Votando'));
    await ana.until(() => window.sesion().paises.find(p => p.id === 'p2').estatus === 'Presente y Votando');
    await ana.page.locator('.dashboard-undo').click();
    await ana.page.getByText('Alguien lo cambió después').waitFor();
    assert.equal(await bea.page.evaluate(() => window.sesion().paises.find(p => p.id === 'p2').estatus), 'Presente y Votando');
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});
