// /debates: a competitive debate with no room and no account. The clock and its bell, the points of
// information, what is kept after a reload, and the decision.
//
//   node scripts/debates.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open(width, theme, path = '/debates', locale = 'es-ES') {
  const context = await app.browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, locale });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', r => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.clock.install();
  await page.addInitScript(value => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    if (!localStorage.getItem('openmun_config')) localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode: value } }));
  }, theme);
  await page.goto(app.url + path);
  const shot = async name => {
    const wide = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(wide[0] <= wide[1], `${name}: ${wide[0]} px in ${wide[1]}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/debates-${name}-${width}-${theme}.png`, fullPage: true, animations: 'disabled' });
  };
  return { context, page, errors, shot, close: () => context.close() };
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const clock = page => page.getByRole('timer');

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`a British Parliamentary debate from the motion to the decision, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, shot, close } = await open(width, theme);
    try {
      await page.getByRole('heading', { name: 'Primer ministro' }).waitFor({ timeout: 30_000 }); // Vite builds the page the first time
      assert.match(await page.title(), /British Parliamentary/);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://openmun.app/debates');
      const menu = await page.locator('.dashboard-toolbar-right').boundingBox();
      assert.ok(menu.x + menu.width > width - 40, 'the menu button sits at the right edge, with nothing in the middle of the bar');
      await shot('vacio');
      await button(page, 'Proponer una moción').click();
      assert.match(await page.getByLabel('Moción').inputValue(), /^Esta casa /);

      // The first minute is protected; then a point lasts 15 seconds and is counted.
      const point = page.getByRole('button', { name: /^Punto de información/ });
      await button(page, 'Empezar').click();
      assert.ok(await point.isDisabled());
      await page.clock.fastForward(70_000);
      await page.getByText('Se admiten puntos de información').waitFor();
      assert.equal(await clock(page).innerText(), '1:10');
      await point.click();
      await page.getByText(/^Punto en curso: 1[45] s$/).waitFor();
      assert.ok(await point.isDisabled());
      await shot('punto');
      await page.clock.fastForward(16_000);
      await button(page, 'Punto de información (1)').waitFor();

      // Paused it stays; a reload keeps the time, the motion and the speech.
      await button(page, 'Pausar').click();
      const stopped = await clock(page).innerText();
      await page.clock.fastForward(30_000);
      assert.equal(await clock(page).innerText(), stopped);
      await page.reload();
      assert.equal(await clock(page).innerText(), stopped);
      assert.match(await page.getByLabel('Moción').inputValue(), /^Esta casa /);
      await button(page, 'Seguir').click();
      await page.clock.fastForward(400_000);
      await page.getByText('Tiempo cumplido').waitFor();
      await shot('fin');
      await button(page, 'Siguiente').click();
      await page.getByRole('heading', { name: 'Líder de la Oposición' }).waitFor();
      assert.equal(await clock(page).innerText(), '0:00');

      // The decision: places first, marks optional, and never an order the totals deny.
      const verdict = page.locator('.debates-veredicto [role="status"]');
      const team = name => page.getByRole('group', { name, exact: true });
      const place = (name, n) => page.getByRole('group', { name: `Puesto: ${name}` }).getByRole('button', { name: n }).click();
      assert.equal(await verdict.innerText(), 'Equipos por ordenar: 4');
      await place('Cámara baja, Oposición', '1.º');
      await place('Cámara alta, Gobierno', '2.º');
      await place('Cámara alta, Oposición', '3.º');
      assert.match(await verdict.innerText(), /^Gana Cámara baja, Oposición/);
      assert.match(await verdict.innerText(), /Puntos: .*Cámara baja, Gobierno 0$/);
      await team('Cámara alta, Gobierno').getByLabel('Primer ministro', { exact: true }).fill('150');
      assert.equal(await verdict.innerText(), 'Notas que faltan o se salen del rango: 8');
      const marks = { 'Cámara baja, Oposición': 78, 'Cámara alta, Gobierno': 80, 'Cámara alta, Oposición': 74, 'Cámara baja, Gobierno': 72 };
      for (const [name, mark] of Object.entries(marks)) for (const input of await team(name).locator('input').all()) await input.fill(String(mark));
      assert.match(await verdict.innerText(), /^El orden no cuadra/);
      await place('Cámara alta, Gobierno', '1.º'); // swaps with the one that had it
      assert.match(await verdict.innerText(), /^Gana Cámara alta, Gobierno/);
      await shot('fallo');

      await button(page, 'Empezar otro debate').click();
      await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: 'Empezar otro debate' }).click();
      await page.getByRole('heading', { name: 'Primer ministro' }).waitFor();
      assert.equal(await verdict.innerText(), 'Equipos por ordenar: 4');
      assert.match(await page.getByLabel('Moción').inputValue(), /^Esta casa /);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('World Schools: preparation, a reply without points, and each format keeps its own debate', { timeout: 60_000 }, async () => {
  const { page, errors, shot, close } = await open(1440, 'light');
  try {
    await button(page, 'Empezar').click();
    await page.clock.fastForward(20_000);
    await button(page, 'World Schools').click();
    assert.equal(await clock(page).innerText(), '0:00');
    await button(page, 'Preparar 60 min').click();
    await page.clock.fastForward(60_000);
    await page.getByRole('button', { name: /^Preparación: 59:/ }).waitFor();
    await page.clock.fastForward(3_545_000);
    await page.getByText('La preparación ha terminado.').waitFor();
    await page.locator('.debates-orden button').nth(6).click();
    await page.getByText('En la réplica no hay puntos de información').waitFor();
    await shot('replica');
    await page.getByRole('group', { name: 'Puesto: Oposición' }).getByRole('button', { name: 'Gana' }).click();
    await page.getByText('Gana Oposición', { exact: true }).waitFor();
    await button(page, 'British Parliamentary').click();
    assert.equal(await clock(page).innerText(), '0:20', 'it stopped when the other format opened');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the home page leads to it, «Volver» comes back, and it reads in English', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open(1440, 'dark', '/', 'en-GB');
  try {
    await page.getByRole('button', { name: /Learn to debate/ }).click();
    await page.getByRole('heading', { name: 'Prime Minister' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/debates');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: /Learn to debate/ }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
