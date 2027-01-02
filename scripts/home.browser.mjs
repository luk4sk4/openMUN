// The home page: entering a committee is what stands out, the flag trail comes and goes and can be stopped,
// the kinetic grid is behind it all, and a room code typed here reaches the join screen.
//
//   node scripts/home.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open(width, theme, { locale = 'es-ES', reducedMotion = 'no-preference', paises } = {}) {
  const context = await app.browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, locale, reducedMotion });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', r => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.addInitScript(([themeMode, lista]) => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode } }));
    if (lista) localStorage.setItem('openmun_paises', JSON.stringify(lista));
  }, [theme, paises]);
  await page.goto(app.url);
  await page.locator('.portada h1').waitFor({ timeout: 30_000 });
  const check = async name => {
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(scroll <= inner, `${name}: ${scroll} px in ${inner}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/home-${name}.png` });
  };
  return { page, errors, check, close: () => context.close() };
}
const size = locator => locator.evaluate(e => parseFloat(getComputedStyle(e).fontSize));
// How much of the grid's canvas is painted.
const painted = page => page.locator('canvas').first().evaluate(c => {
  const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
  return n;
});
const shown = page => page.locator('.portada-bandera').evaluateAll(all => all.filter(e => Number(getComputedStyle(e).opacity) > 0.5).length);

for (const [width, theme] of [[1440, 'dark'], [1440, 'light'], [1024, 'dark'], [768, 'light'], [375, 'dark'], [375, 'light']]) {
  test(`the home page at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, check, close } = await open(width, theme);
    try {
      // The chair's way in is the big one; learning and practising are links, not one more button of the same size.
      const chair = page.getByRole('button', { name: /^Iniciar Mesa/ }), learn = page.getByRole('button', { name: 'Aprende MUN/Debate' });
      assert.ok(await size(chair.locator('b')) > 1.5 * await size(learn));
      assert.ok((await chair.boundingBox()).height > 1.8 * (await learn.boundingBox()).height);
      if (width < 900) assert.ok((await chair.boundingBox()).y < (await learn.boundingBox()).y, 'on a phone, the committee goes first');
      else {
        const trail = await page.locator('.portada-rastra').boundingBox();
        assert.ok(trail.y > (await page.locator('.portada-bajada').boundingBox()).y && trail.y + trail.height <= (await learn.boundingBox()).y + 1, 'the trail fills the gap');
      }

      // The trail: flags appear, go, and others follow. Never on the orange button.
      await page.locator('.portada-bandera').first().waitFor({ state: 'attached' });
      await page.waitForFunction(() => [...document.querySelectorAll('.portada-bandera')].filter(e => getComputedStyle(e).opacity > 0.5).length >= 4);
      assert.equal(await page.locator('.portada-mesa .portada-bandera').count(), 0);
      await page.locator('.portada-bandera').first().evaluate(e => { e.dataset.primera = 'si'; });
      await check(`${width}-${theme}`);
      await page.waitForFunction(() => !document.querySelector('[data-primera]'));
      await page.waitForTimeout(1500);
      assert.ok(await shown(page) >= 1, 'the trail goes on');

      // Stopped, nothing moves; then it goes on.
      await page.locator('.portada-rastra').hover();
      await page.getByRole('button', { name: 'Parar las banderas' }).click();
      const where = () => page.locator('.portada-bandera').evaluateAll(all => all.map(e => getComputedStyle(e).transform + getComputedStyle(e).opacity).join());
      await page.waitForTimeout(150);
      const before = await where();
      await page.waitForTimeout(500);
      assert.equal(await where(), before);
      await page.getByRole('button', { name: 'Mover las banderas' }).click();
      await page.waitForFunction(old => [...document.querySelectorAll('.portada-bandera')].map(e => getComputedStyle(e).transform + getComputedStyle(e).opacity).join() !== old, before);

      // The kinetic grid covers the screen behind the page and follows the pointer.
      const grid = await page.locator('canvas').first().boundingBox();
      assert.ok(grid.width >= width - 20 && grid.height >= 800, `grid of ${grid.width} x ${grid.height}`);
      for (let i = 0; i < 12; i++) await page.mouse.move(width / 3 + i * 8, 300 + i * 4);
      assert.ok(await painted(page) > 1000, 'the grid is painted');
      await check(`${width}-${theme}-raton`);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('a typed room code reaches the join screen; without one it asks for it there', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open(1440, 'dark');
  try {
    await page.getByLabel('Unirse como Delegación').fill('mun-k7q2px');
    await page.keyboard.press('Enter');
    await page.locator('.join-room-input').waitFor();
    assert.equal(await page.locator('.join-room-input').inputValue(), 'MUN-K7Q2PX');
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.locator('.join-room-input').waitFor();
    assert.equal(await page.locator('.join-room-input').inputValue(), '', 'a code that was never joined is not remembered');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('every way out of the home page leads where it says', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open(375, 'light');
  const back = async () => { await page.goto(app.url); await page.locator('.portada h1').waitFor(); };
  try {
    await page.getByRole('button', { name: /^Crear Nueva Conferencia/ }).click();
    await page.getByRole('heading', { name: 'Crear Nueva Conferencia' }).first().waitFor();
    await back();
    await page.getByRole('button', { name: /^Unirse a una Conferencia/ }).click();
    await page.getByRole('heading', { name: 'Unirse a una Conferencia' }).first().waitFor();
    await back();
    await page.getByRole('button', { name: 'Academic/BP' }).click();
    await page.getByRole('heading', { name: 'Academic/BP' }).waitFor();
    await back();
    await page.getByRole('button', { name: '¿Cómo usar OpenMUN?' }).click();
    await page.getByRole('dialog').waitFor();
    await back();
    await page.getByRole('button', { name: /^Iniciar Mesa/ }).click();
    await page.locator('.portada').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('with a committee loaded the chair continues it; in English; still for those who ask for less motion', { timeout: 60_000 }, async () => {
  const { page, errors, check, close } = await open(1440, 'dark', { locale: 'en-US', reducedMotion: 'reduce', paises: [{ nombre: 'España', bandera: 'es' }, { nombre: 'Chile', bandera: 'cl' }] });
  try {
    await page.getByRole('button', { name: /^Continue chairing.*2 delegations/ }).waitFor();
    await page.getByRole('heading', { name: 'Run your MUN committee live' }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.portada-bandera').length >= 6);
    assert.equal(await shown(page), await page.locator('.portada-bandera').count(), 'all of them, still');
    assert.equal(await page.evaluate(() => document.querySelector('.portada-rastra').getAnimations({ subtree: true }).length), 0);
    await check('ingles-quieta');
    // The questions are searched in the language they are read in.
    await page.getByPlaceholder(/^Search FAQ/).fill('premium');
    await page.getByRole('button', { name: /Is it really 100% free/ }).waitFor();
    await page.getByRole('button', { name: /How do conferences work/ }).waitFor({ state: 'detached' });
    await page.getByPlaceholder(/^Search FAQ/).fill('zzz');
    await page.getByText(/No results found for/).waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
