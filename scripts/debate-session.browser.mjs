// Opening a debate session by hand from the history: it asks first, what comes next counts in the new
// session, the other chair gets it, and the clock does not ask again after a long break.
//
//   node scripts/debate-session.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const HOUR = 3600_000;
const BREAK = { ...LOCAL, openmun_agenda: { ...LOCAL.openmun_agenda, sesionesDebate: [Date.now() - 3 * HOUR], ultimaActividadDebate: Date.now() - 2 * HOUR } };
const sessions = person => person.page.evaluate(() => window.sesion().agendaSesion.sesionesDebate.length);
const running = person => person.page.evaluate(() => window.sesion().relojDebateState.corriendo);
const asked = person => person.page.getByText('¿ES ESTO UNA NUEVA SESIÓN?');
const shot = async (person, name) => {
  if (!process.env.SHOTS) return;
  await person.page.waitForTimeout(400); // the dialog and the toast fade in
  await person.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const openHistory = person => person.page.locator('.dashboard-tabs-scroll button', { hasText: 'Info' }).click();
async function newSession(person, number) {
  await person.page.getByRole('button', { name: 'Nueva sesión', exact: true }).click();
  const question = person.page.getByRole('dialog', { name: `¿Empezar la sesión ${number}?` });
  await question.waitFor();
  return question;
}

for (const width of [1440, 375]) test(`the button asks, opens the session and what follows counts in it, ${width} px`, { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL, { viewport: { width, height: 812 } });
  try {
    await openHistory(ana);
    let question = await newSession(ana, 2);
    await shot(ana, `nueva-sesion-${width}`);
    await question.getByRole('button', { name: 'Cancelar' }).click();
    await question.waitFor({ state: 'detached' });
    assert.equal(await sessions(ana), 1, 'cancelling changes nothing');

    question = await newSession(ana, 2);
    await question.getByRole('button', { name: 'Empezar sesión' }).click();
    await ana.page.getByText('Sesión 2 empezada').waitFor();
    assert.equal(await sessions(ana), 2);
    await shot(ana, `sesion-abierta-${width}`);

    // A speech from now on is in session 2; the earlier one stays in session 1.
    await ana.page.evaluate(() => window.sesion().registrarIntervencion('Kenia', 60, 45, 0));
    const filter = ana.page.locator('label', { hasText: 'FILTRAR POR SESIÓN' }).locator('select');
    const speechesIn = async index => {
      await filter.selectOption({ index });
      return ana.page.evaluate(() => [...document.querySelectorAll('tbody tr')].filter(row => /\b0m (30|45)s/.test(row.innerText)).map(row => row.innerText.match(/Chile|España|Kenia/)?.[0]));
    };
    assert.deepEqual(await speechesIn(1), ['Chile']);
    assert.deepEqual(await speechesIn(2), ['Kenia']);
    assert.ok(await ana.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('after a long break the clock asks, unless the session was already opened by hand', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, BREAK);
  const bea = await openPerson(app, BREAK);
  try {
    await ana.page.evaluate(() => window.sesion().controlarRelojDebate('start', { modo: 'GSL' }));
    await asked(ana).waitFor();
    assert.equal(await running(ana), false);

    await openHistory(bea);
    await (await newSession(bea, 2)).getByRole('button', { name: 'Empezar sesión' }).click();
    await bea.page.evaluate(() => window.sesion().controlarRelojDebate('start', { modo: 'GSL' }));
    await bea.until(() => window.sesion().relojDebateState.corriendo);
    assert.equal(await asked(bea).isVisible(), false);
    assert.equal(await sessions(bea), 2);
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});

test('in a room the other chair gets the new session', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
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
    const has = n => window.sesion?.()?.agendaSesion?.sesionesDebate?.length === n;
    await bea.until(has, 1);
    await openHistory(ana);
    await (await newSession(ana, 2)).getByRole('button', { name: 'Empezar sesión' }).click();
    await bea.until(has, 2);
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});
