// The chair's timers in a real page: they show the committee's one clock, so an order counts once,
// a reload keeps the time and each speaker is logged with the time they really had.
//
//   node scripts/debate-timers.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

const COUNTRIES = ['Chile', 'España', 'Kenia'].map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '🏳️', estado: 'presente' }));
const speaker = pais => ({ id: `o-${pais.id}`, nombre: pais.nombre, bandera: pais.bandera });
let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

// A Local committee with three speakers in each list, on the given tab, with the page's clock in our hands.
async function chair(tab, extra = {}) {
  const context = await app.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install();
  await page.addInitScript(data => {
    if (localStorage.getItem('openmun_paises')) return; // a reload keeps what the page stored
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }, { openmun_legal_accepted_v1: 'true', openmun_paises: COUNTRIES, openmun_oradores: COUNTRIES.map(speaker), ...extra });
  await page.goto(app.url + '/');
  await openTab(page, tab);
  return { page, errors, close: () => context.close() };
}
async function openTab(page, tab) {
  await page.locator('.dashboard-tabs-scroll button', { hasText: tab }).click();
  await page.locator('.timer-readout-digits').first().waitFor();
}
const shows = async (page, text) => {
  const digits = page.locator('.timer-readout-digits').first();
  await assert.doesNotReject(digits.filter({ hasText: text }).waitFor({ timeout: 5000 }), `the timer shows ${text}`)
    .catch(async error => { throw new Error(`${error.message}; it shows ${await digits.innerText()}`); });
};
const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const press = (page, key) => page.evaluate(k => { document.activeElement?.blur(); window.dispatchEvent(new KeyboardEvent('keydown', k)); }, key);
const SPACE = { code: 'Space', key: ' ' };

test('general speakers list: seconds are added once, a reload keeps the clock and the log is right', { timeout: 90_000 }, async () => {
  const { page, errors, close } = await chair('GSL');
  try {
    await shows(page, '01:00');
    await press(page, SPACE);
    await page.clock.runFor(10_000);
    await shows(page, '00:50');
    await page.getByRole('button', { name: '15s' }).click();
    await shows(page, '01:05');
    // The page's clock moves on its own during a reload, so the time gone is read from the page.
    const now = () => page.evaluate(() => Date.now());
    const read = async () => (await page.locator('.timer-readout-digits').first().innerText()).trim().split(':').reduce((m, s) => m * 60 + Number(s));
    const [left, at] = [await read(), await now()];
    await page.reload();
    await openTab(page, 'GSL');
    const gone = (await now() - at) / 1000;
    const spoken = 10 + gone;
    assert.ok(Math.abs(left - await read() - gone) <= 1.5, `${gone} s later the clock went from ${left} to ${await read()}`);
    await press(page, { key: 'n' });
    await shows(page, '01:00');
    const [entry] = await stored(page, 'openmun_intervenciones');
    assert.equal(entry.pais || entry.orador, 'Chile');
    assert.equal(entry.tiempoAsignado, 75);
    assert.ok(Math.abs(entry.tiempoHablado - spoken) <= 2, `spoke ${spoken} s, logged ${entry.tiempoHablado}`);
    await press(page, { key: 'r' });
    await shows(page, '01:00');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('yielding to a delegation gives it only the time that was left', { timeout: 90_000 }, async () => {
  const { page, errors, close } = await chair('GSL');
  try {
    await press(page, SPACE);
    await page.clock.runFor(20_000);
    await shows(page, '00:40');
    await page.getByTitle(/Ceder/).first().click();
    await page.getByRole('button', { name: /Seleccionar delegación/ }).click();
    await page.getByRole('button', { name: 'Kenia' }).last().click();
    await page.clock.runFor(30_000);
    await shows(page, '00:10');
    await press(page, { key: 'n' });
    await shows(page, '01:00');
    const log = (await stored(page, 'openmun_intervenciones')).map(i => [i.pais || i.orador, i.tiempoHablado]);
    assert.deepEqual(log.map(([name]) => name).sort(), ['Chile', 'Kenia']);
    for (const [name, seconds] of log) assert.ok(Math.abs(seconds - { Chile: 20, Kenia: 30 }[name]) <= 1, `${name}: ${seconds}`);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('caucus: speaker and total time run together and do not touch the general list', { timeout: 90_000 }, async () => {
  const { page, errors, close } = await chair('Debate', { openmun_oradores_caucus: COUNTRIES.map(speaker),
    openmun_caucus: { activo: true, tipo: 'Caucus Moderado', tema: 'Agua', proponente: 'Chile', tiempoTotal: 600, tiempoOrador: 45 } });
  try {
    await shows(page, '00:45');
    await press(page, SPACE);
    await page.clock.runFor(15_000);
    await shows(page, '00:30');
    await page.getByText('09:45').first().waitFor({ timeout: 5000 });
    await press(page, { key: 'n' });
    await shows(page, '00:45');
    await openTab(page, 'GSL');
    await shows(page, '01:00');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
