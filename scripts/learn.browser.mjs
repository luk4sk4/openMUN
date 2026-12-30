// /aprender: the guide to MUN and debate. Its two subjects, the addresses of each section, the quiz and the glossary.
//
//   node scripts/learn.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open(width, theme, path, locale = 'es-ES') {
  const context = await app.browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, locale });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', r => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.addInitScript(themeMode => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode } }));
  }, theme);
  await page.goto(app.url + path);
  const shot = async (name, fullPage = false) => {
    const wide = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(wide[0] <= wide[1], `${name}: ${wide[0]} px in ${wide[1]}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/aprender-${name}-${width}-${theme}.png`, fullPage, animations: 'disabled' });
  };
  return { page, errors, shot, close: () => context.close() };
}
const inView = locator => locator.evaluate(e => { const { top } = e.getBoundingClientRect(); return top >= -1 && top < innerHeight / 2; });

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`from the home page to the last question, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, shot, close } = await open(width, theme, '/');
    try {
      await page.getByRole('button', { name: /^Aprende MUN\/Debate/ }).click({ timeout: 30_000 });
      await page.getByRole('heading', { name: 'Qué es un MUN' }).waitFor({ timeout: 30_000 });
      assert.equal(new URL(page.url()).pathname, '/aprender');
      assert.match(await page.title(), /Aprende MUN y debate/);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://openmun.app/aprender');
      await shot('mun', true);

      await page.getByRole('navigation', { name: 'En esta página' }).getByRole('link', { name: 'Puntos y mociones' }).click();
      await page.waitForFunction(() => location.hash === '#mociones');
      assert.ok(await inView(page.getByRole('heading', { name: 'Puntos y mociones' })));
      await shot('mociones');

      // A wrong answer says why, cannot be changed and counts as wrong.
      const quiz = page.locator('.aprender-prueba');
      await quiz.getByRole('button', { name: 'Punto de orden' }).click();
      await quiz.getByText('No es esa.').waitFor();
      await quiz.getByRole('button', { name: /^Punto de privilegio personal/ }).click({ force: true });
      await quiz.scrollIntoViewIfNeeded();
      await shot('pregunta');
      for (const answer of ['Un caucus inmoderado', 'En el preámbulo', 'Se aprueba', 'No se aprueba', 'Duda parlamentaria', 'La postura de tu país']) {
        await quiz.getByRole('button', { name: 'Siguiente' }).click();
        await quiz.getByRole('button', { name: answer, exact: true }).click();
        await quiz.getByText('Correcto.').waitFor();
      }
      await quiz.getByRole('button', { name: 'Ver resultado' }).click();
      await quiz.getByText('Has acertado 6 de 7.').waitFor();
      await quiz.getByRole('button', { name: 'Repetir' }).click();
      await quiz.getByText('Pregunta 1 de 7').waitFor();

      const words = page.locator('.aprender dl > div');
      await page.getByRole('searchbox').fill('clausula');
      assert.equal(await words.count(), 2, 'accents do not matter');
      await page.getByRole('searchbox').fill('zzz');
      await page.getByText('No hay ninguna palabra así.').waitFor();

      await page.getByRole('button', { name: 'Debate', exact: true }).click();
      await page.getByRole('heading', { name: 'Construye un argumento' }).waitFor();
      assert.equal(await page.getByRole('searchbox').inputValue(), '');
      await shot('debate', true);
      await page.getByRole('link', { name: 'Abrir Academic/BP' }).click();
      await page.getByRole('heading', { name: 'Academic/BP' }).waitFor({ timeout: 30_000 });
      await page.getByRole('link', { name: /Aprende a debatir paso a paso/ }).click();
      await page.getByRole('heading', { name: 'Construye un argumento' }).waitFor();
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('an address leads to its section, in English too, and «Back» goes home', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open(1440, 'light', '/learn#refutar', 'en-GB');
  try {
    const heading = page.getByRole('heading', { name: 'Answer another argument' });
    await heading.waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => { const { top } = document.getElementById('refutar').getBoundingClientRect(); return top >= -1 && top < innerHeight / 2; });
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: /^Learn MUN\/Debate/ }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
