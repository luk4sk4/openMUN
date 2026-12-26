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
    await page.getByRole('dialog').getByRole('button', { name: 'Kenia' }).click();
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

test('choosing whom to yield to costs no time, and yielding to questions is seen', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await chair('GSL');
  try {
    await press(page, SPACE);
    await page.clock.runFor(20_000);
    const yieldTo = () => page.getByTitle(/Ceder/).first().click();
    await yieldTo();
    await page.clock.runFor(15_000);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await shows(page, '00:40');
    await page.clock.runFor(5_000);
    await shows(page, '00:35'); // it was running: cancelling leaves it as it was
    await yieldTo();
    await page.getByRole('button', { name: 'A Preguntas del Pleno' }).click();
    await page.getByText('Responde preguntas del pleno').waitFor();
    await page.clock.runFor(5_000);
    await shows(page, '00:35'); // stopped while the question is asked
    await press(page, { key: 'n' });
    assert.equal(await page.getByText('Responde preguntas del pleno').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('an exact time is set when it is finished, and never beyond an hour', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await chair('GSL');
  try {
    const exact = page.getByLabel(/Exacto/);
    await exact.fill('150');
    await shows(page, '01:00');
    await exact.press('Enter');
    await shows(page, '02:30');
    await exact.fill('999999');
    await exact.press('Enter');
    await shows(page, '60:00');
    assert.equal(await exact.inputValue(), '3600');
    await exact.fill('');
    await exact.blur();
    assert.equal(await exact.inputValue(), '3600', 'left empty it goes back to what it was');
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

test('an unmoderated caucus counts its total everywhere, rings once and can be extended or ended', { timeout: 90_000 }, async () => {
  const caucus = { activo: true, tipo: 'Caucus No Moderado', tema: 'Borradores', proponente: 'Chile', tiempoTotal: 20, tiempoOrador: 0 };
  const { page, errors, close } = await chair('Debate', { openmun_caucus: caucus,
    openmun_reloj_debate: { modo: 'CAUCUS', corriendo: false, tiempoTotalSeg: 20, tiempoTotalInicial: 20, tiempoOradorSeg: 60, limiteOradorSeg: 60, timestamp: 1 } });
  try {
    // Each stroke of the bell is three tones.
    await page.evaluate(() => { window.tones = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...args) { window.tones++; return start.apply(this, args); }; });
    const strokes = () => page.evaluate(() => window.tones / 3);
    await shows(page, '00:20');
    const opened = page.context().waitForEvent('page');
    await page.locator('.dashboard-sidebar-toggle').last().click();
    await page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click();
    const screen = await opened;
    screen.setDefaultTimeout(10_000);
    await screen.setViewportSize({ width: 1280, height: 720 });
    const room = screen.locator('.room-screen-clock');
    assert.equal(await room.innerText(), '00:20', 'the projector counts the same time');
    assert.equal(await screen.locator('.room-screen-next, .room-screen-empty').count(), 0, 'nobody is waited for');
    await page.keyboard.press('Escape');

    // A clicked button keeps the focus: Space is still the clock's.
    await page.getByRole('button', { name: '+1m' }).last().click();
    await page.getByRole('button', { name: '-1m' }).last().click();
    await page.keyboard.press('Space');
    await page.clock.runFor(8_000);
    await shows(page, '00:12');
    assert.equal(await strokes(), 0);
    await page.clock.runFor(4_000);
    assert.equal(await strokes(), 1, 'ten seconds left');
    await page.clock.runFor(10_000);
    assert.equal(await strokes(), 3, 'and time is up');
    await room.filter({ hasText: '00:00' }).waitFor();
    await screen.getByText('Tiempo agotado').waitFor();
    if (process.env.SHOTS) { await page.screenshot({ path: `${process.env.SHOTS}/caucus-up.png` }); await screen.screenshot({ path: `${process.env.SHOTS}/caucus-up-room.png` }); }

    await page.getByRole('button', { name: 'Ampliar 5 min' }).click();
    await shows(page, /0[45]:/);
    await page.getByRole('switch', { name: 'Campana de los cronómetros' }).click();
    await page.clock.runFor(310_000);
    assert.equal(await strokes(), 3, 'muted');
    await page.getByRole('button', { name: 'Terminar caucus' }).click();
    await screen.getByText('Lista general de oradores').waitFor();
    assert.equal((await stored(page, 'openmun_caucus')).activo, false);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the digits of a long overtime fit in the projector', { timeout: 60_000 }, async () => {
  const { page, close } = await chair('GSL', { openmun_reloj_debate: { modo: 'GSL', corriendo: false, segundosRestantes: -754, tiempoInicial: 60, timestamp: 1 } });
  try {
    const opened = page.context().waitForEvent('page');
    await page.locator('.dashboard-sidebar-toggle').last().click();
    await page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click();
    const screen = await opened;
    for (const [width, height] of [[1280, 720], [1024, 768], [1920, 1080]]) {
      await screen.setViewportSize({ width, height });
      const [digits, queue] = [await screen.locator('.room-screen-clock').evaluate(el => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect().right; }),
        await screen.locator('.room-screen-next').evaluate(el => el.getBoundingClientRect().left)];
      assert.ok(digits <= queue, `${width}: the clock ends at ${Math.round(digits)}, the queue starts at ${Math.round(queue)}`);
    }
  } finally { await close(); }
});

test('a clock that runs stays in sight from another tab, and leads back to its timer', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await chair('GSL');
  try {
    const chip = page.locator('.dashboard-reloj');
    await press(page, SPACE);
    await page.clock.runFor(2_000);
    assert.equal(await chip.count(), 0, 'its own timer is on screen');
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Debate' }).click();
    await chip.waitFor();
    await page.clock.runFor(63_000);
    assert.match(await chip.innerText(), /Chile\s*-00:0\d/);
    assert.match(await chip.getAttribute('class'), /is-over/);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/timer-chip.png` });
    await chip.click();
    await page.locator('.dashboard-tabs-scroll button[aria-current="page"]', { hasText: 'GSL' }).waitFor();
    assert.equal(await chip.count(), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a caucus that ended leaves neither its topic nor its kind on the timer', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await chair('Debate', { openmun_caucus: { activo: false, tipo: 'Tour de Table', tema: 'Pozos del Sahel', tiempoTotal: 300, tiempoOrador: 30 } });
  try {
    await page.getByText('Sin tema asignado').first().waitFor();
    assert.equal(await page.getByText('Pozos del Sahel').count(), 0);
    assert.equal(await page.locator('.timer-readout-digits').first().isVisible(), true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a caucus without turns shows no speakers list to fill', { timeout: 60_000 }, async () => {
  const caucus = tipo => ({ activo: true, tipo, tema: 'Agua', tiempoTotal: 600, tiempoOrador: tipo === 'Caucus Moderado' ? 60 : 0, timestampActivacion: 1 });
  const [free, moderated] = await Promise.all(['Caucus No Moderado', 'Caucus Moderado'].map(tipo => chair('Debate', { openmun_caucus: caucus(tipo) })));
  try {
    await free.page.getByText('Sin turnos de palabra').first().waitFor();
    assert.equal(await free.page.locator('.anadir-paises-search-input').count(), 0);
    assert.equal(await free.page.getByText('Sin oradores en debate').count(), 0);
    await moderated.page.locator('.anadir-paises-search-input').first().waitFor();
    assert.equal(await moderated.page.getByText('Sin turnos de palabra').count(), 0);
    if (process.env.SHOTS) await free.page.screenshot({ path: `${process.env.SHOTS}/caucus-free.png` });
    assert.deepEqual([...free.errors, ...moderated.errors], []);
  } finally { await Promise.all([free.close(), moderated.close()]); }
});
