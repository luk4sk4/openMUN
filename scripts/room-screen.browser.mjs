// What the room and the delegates see of the debate: the room screen (a second window for the
// projector) and the delegate's status line follow the Mesa's state and clock.
//
//   node scripts/room-screen.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

const COUNTRIES = ['Chile', 'España', 'Kenia'].map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Presente' }));
const speaker = pais => ({ id: `o-${pais.id}`, nombre: pais.nombre, bandera: '' });
let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open(viewport, data) {
  const context = await app.browser.newContext({ viewport, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  context.on('weberror', error => errors.push(error.error().message));
  await page.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }, { openmun_legal_accepted_v1: 'true', ...data });
  await page.goto(app.url + '/');
  return { context, page, errors, close: () => context.close() };
}
const openScreen = async page => {
  await page.locator('.dashboard-sidebar-toggle').last().click();
  await page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click();
};

test('the room screen shows the speaker, the clock and the vote, and closes with the page', { timeout: 60_000 }, async () => {
  const { context, page, errors, close } = await open({ width: 1440, height: 900 }, { openmun_paises: COUNTRIES,
    openmun_oradores: COUNTRIES.map(speaker), openmun_votacion: { asunto: 'Proyecto A/1', tipoVotacion: 'procedural', votos: { p0: 'favor', p1: 'contra' } } });
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    const opened = context.waitForEvent('page');
    await openScreen(page);
    const screen = await opened;
    screen.setDefaultTimeout(10_000);
    await screen.setViewportSize({ width: 1280, height: 720 });
    const shot = name => process.env.SHOTS && screen.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    await screen.locator('.room-screen-speaker', { hasText: 'Chile' }).waitFor();
    assert.deepEqual(await screen.locator('.room-screen-next li').allInnerTexts(), ['España', 'Kenia']);
    const clock = screen.locator('.room-screen-clock');
    assert.equal(await clock.innerText(), '01:00');
    assert.equal(await screen.getByText('En pausa').count(), 0, 'a turn nobody started is not paused');
    assert.ok(await clock.evaluate(el => parseFloat(getComputedStyle(el).fontSize)) > 200, 'readable from the back');

    await page.getByRole('button', { name: 'Iniciar' }).first().click();
    await clock.filter({ hasText: /00:5\d/ }).waitFor();
    await shot('debate');
    await page.locator('.dashboard-session-state', { hasText: 'Votando' }).click();
    await screen.locator('.room-screen-votes').waitFor();
    assert.deepEqual((await screen.locator('.room-screen-votes dd').allInnerTexts()).map(Number), [1, 1, 1], 'a procedural vote has no abstentions');
    await screen.getByText('Hacen falta 2 votos a favor').waitFor();
    await shot('vote');
    await page.locator('.dashboard-session-state', { hasText: 'Receso' }).click();
    await screen.locator('.room-screen-recess').waitFor();
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight));

    const closed = screen.waitForEvent('close');
    await page.reload();
    await closed;
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the room screen shows the crisis event sent to the whole room, never one for some delegations', { timeout: 60_000 }, async () => {
  const { context, page, errors, close } = await open({ width: 1440, height: 900 }, { openmun_paises: COUNTRIES, openmun_oradores: COUNTRIES.map(speaker),
    openmun_crisis_eventos: [{ id: 'privado', title: 'Mensaje reservado a Kenia', severity: 'ultima', topic: 'militar', scope: 'implicadas', countries: ['Kenia'], at: 480, status: 'activo' }],
    openmun_crisis_ajustes: { onAir: 'privado' } });
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Crisis' }).click();
    const opened = context.waitForEvent('page');
    await openScreen(page);
    const screen = await opened;
    screen.setDefaultTimeout(10_000);
    await screen.setViewportSize({ width: 1280, height: 720 });
    await screen.locator('.room-screen-speaker', { hasText: 'Chile' }).waitFor();
    assert.equal(await screen.getByText(/reservado/).count(), 0, 'an event for Kenya alone is not projected');
    await page.getByRole('button', { name: 'Nuevo suceso' }).first().click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByPlaceholder(/Qué ha pasado/).fill('Un ciclón corta el agua de la capital y deja a cuatro millones de personas sin suministro');
    await dialog.getByPlaceholder(/Hechos, plazos/).fill('El comité tiene veinte minutos para responder.');
    await dialog.getByRole('button', { name: 'Emitir ahora' }).click();
    const crisis = screen.locator('.room-screen-crisis');
    await crisis.getByText(/Un ciclón corta el agua/).waitFor();
    assert.match(await crisis.innerText(), /Última hora[^]*veinte minutos/);
    if (process.env.SHOTS) await screen.screenshot({ path: `${process.env.SHOTS}/crisis.png` });
    assert.ok(await screen.locator('.room-screen').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth), 'everything fits');
    assert.ok(await screen.locator('.room-screen-turn').evaluate(el => el.scrollHeight <= el.clientHeight), 'the clock is whole');
    await page.getByRole('button', { name: 'Quitar de pantalla' }).first().click();
    await crisis.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a missing piece of the page does not reload it while the room screen is open', { timeout: 60_000 }, async () => {
  const { context, page, close } = await open({ width: 1440, height: 900 }, { openmun_paises: COUNTRIES });
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    const opened = context.waitForEvent('page');
    await openScreen(page);
    const screen = await opened;
    await screen.locator('.room-screen').waitFor();
    // What a new version does to a page opened before it: its pieces are no longer on the server.
    await page.route(/components\/widgets\/\w*Crisis/, route => route.abort());
    let reloads = 0;
    page.on('load', () => { reloads++; });
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Crisis' }).click();
    await page.getByRole('region', { name: 'Notificaciones' }).getByText(/versión nueva|nueva versión/i).first().waitFor();
    await page.waitForTimeout(500); // the reload used to come 100 ms later
    assert.equal(reloads, 0);
    assert.equal(screen.isClosed(), false, 'the projector keeps its screen');
  } finally { await close(); }
});

test('a flag asked for without network appears when the network is back', { timeout: 60_000 }, async () => {
  const { context, page, errors, close } = await open({ width: 1440, height: 900 }, { openmun_paises: COUNTRIES, openmun_oradores: [speaker(COUNTRIES[0])] });
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    const add = page.locator('main').getByRole('button', { name: /^España/ }).last();
    await add.waitFor();
    await page.route('**/flags/**', route => route.abort());
    await context.setOffline(true);
    await add.click();
    const initials = page.locator('main .country-flag-badge', { hasText: 'ES' });
    await initials.first().waitFor();
    await page.unroute('**/flags/**');
    await context.setOffline(false);
    await initials.first().waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a blocked window is explained', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open({ width: 1440, height: 900 }, { openmun_paises: COUNTRIES });
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    await page.evaluate(() => { window.open = () => null; });
    await openScreen(page);
    await page.getByRole('region', { name: 'Notificaciones' }).getByText(/ha bloqueado la ventana/).waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a delegate sees who speaks and when their turn comes', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open({ width: 375, height: 812 }, {});
  try {
    const id = 'sala-' + Math.random().toString(36).slice(2, 8);
    const update = oradoresCola => page.evaluate(async ({ id, countries, oradoresCola }) => {
      const { default: service } = await import('/src/services/conferenceService.js');
      if (service.probado) return service.actualizarComite(id + '-a', { datos_json: { oradoresCola } }, id);
      service.probado = true;
      await service.crearConferencia({ id, nombre: 'Sala', pin_admin: 'org-pin-123' });
      await service.verificarAdmin(id, 'org-pin-123');
      await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Consejo Uno', datos_json: { nombreComite: 'Consejo Uno', paises: countries, oradoresCola } });
    }, { id, countries: COUNTRIES, oradoresCola });
    await update([speaker(COUNTRIES[0]), speaker(COUNTRIES[1]), speaker(COUNTRIES[2])]);

    const delegate = await (await app.browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'es-ES' })).newPage();
    delegate.setDefaultTimeout(10_000);
    await delegate.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
    await delegate.goto(`${app.url}/?mode=join&room=${id}-a`);
    await delegate.locator('.join-role', { hasText: 'Delega' }).click();
    await delegate.locator('.join-submit').click();
    await delegate.getByRole('button', { name: /Kenia/ }).click();
    await delegate.locator('button[aria-pressed=true]', { hasText: 'Kenia' }).waitFor();
    await delegate.keyboard.press('Enter');
    const status = delegate.locator('.room-status');
    await status.getByText('Hablan 2 antes que tú').waitFor();
    assert.match(await status.innerText(), /Chile/);
    await update([speaker(COUNTRIES[1]), speaker(COUNTRIES[2])]);
    await status.getByText('Hablas después').waitFor();
    await update([speaker(COUNTRIES[2])]);
    await status.getByText('Te toca: la Mesa te dará la palabra').waitFor(); // the clock has not started
    assert.ok(await delegate.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    for (const name of ['Proponer Moción', 'Levantar Punto']) {
      const button = delegate.getByRole('button', { name }).first();
      await button.click();
      await delegate.getByRole('dialog').waitFor();
      await delegate.keyboard.press('Escape');
      await delegate.getByRole('dialog').waitFor({ state: 'detached' });
      assert.ok(await button.evaluate(el => el === document.activeElement), `focus returns to «${name}»`);
    }
    assert.deepEqual(errors, []);
    if (process.env.SHOTS) await delegate.screenshot({ path: process.env.SHOTS + '/delegate.png' });
    await delegate.context().close();
  } finally { await close(); }
});
