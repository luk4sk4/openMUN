// The attendance roll call (Comienzo): it keeps its place when the chair looks at another tab or reloads,
// follows the delegation and not its number, goes back one when pressed wrong, and ends with the session.
//
//   node scripts/roll-call.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const NAMES = ['Argelia', 'Brasil', 'Chile', 'Dinamarca', 'Egipto', 'República Democrática del Congo'];
const COMMITTEE = { ...LOCAL, openmun_paises: NAMES.map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Ausente' })) };
const tab = (page, name) => page.locator('.dashboard-tabs-scroll button', { hasText: name }).first().click();
const call = page => page.locator('.roll-call');
const called = (page, name, turn) => call(page).filter({ hasText: name }).filter({ hasText: turn }).waitFor();
const mark = (page, status) => call(page).getByRole('button', { name: status, exact: true }).click();
const reload = async page => { await page.reload(); await page.waitForFunction(() => window.sesion?.()); await tab(page, 'Comienzo'); };

for (const width of [1440, 375]) {
  test(`at ${width} px the roll call keeps its place across tabs, reloads and a new delegation`, { timeout: 60_000 }, async () => {
    const { page, errors, close } = await openPerson(app, COMMITTEE, { viewport: { width, height: 900 } });
    try {
      await tab(page, 'Comienzo');
      await page.getByRole('button', { name: /Paso Nominal/ }).click();
      for (const status of ['Presente', 'Ausente', 'Presente y Votando']) await mark(page, status);
      await called(page, 'Dinamarca', 'Turno 4 de 6');
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/roll-call-${width}.png` });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const right = await page.getByRole('button', { name: 'Cerrar Paso Nominal' }).evaluate(b => b.getBoundingClientRect().right - b.parentElement.parentElement.getBoundingClientRect().right);
      assert.ok(right <= 1, `«Cerrar Paso Nominal» is ${Math.round(right)} px outside`);

      await tab(page, 'GSL');
      await tab(page, 'Comienzo');
      await called(page, 'Dinamarca', 'Turno 4 de 6');
      await reload(page);
      await called(page, 'Dinamarca', 'Turno 4 de 6');

      // Another delegation goes in before the one called: it is still Dinamarca's turn.
      await page.evaluate(() => window.sesion().agregarPais({ nombre: 'Bolivia' }));
      await called(page, 'Dinamarca', 'Turno 5 de 7');
      // The one called leaves while the chair is on another tab: the next one is called.
      await tab(page, 'GSL');
      await page.evaluate(() => window.sesion().eliminarPais('p3'));
      await tab(page, 'Comienzo');
      await called(page, 'Egipto', 'Turno 5 de 6');

      // Pressed wrong: back one, and mark it again.
      await mark(page, 'Presente');
      await call(page).getByRole('button', { name: 'Anterior' }).click();
      await called(page, 'Egipto', 'Presente');
      await mark(page, 'Ausente');
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/roll-call-long-${width}.png` });
      const { outside, overflow } = await call(page).evaluate(box => ({
        outside: [...box.querySelectorAll('button')].filter(b => b.getBoundingClientRect().right > box.getBoundingClientRect().right).length,
        overflow: document.documentElement.scrollWidth - innerWidth
      }));
      assert.deepEqual([outside, overflow <= 0], [0, true]);

      // After the last one it closes, and a reload does not open it again.
      await mark(page, 'Presente');
      await call(page).waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => window.sesion().paises.map(p => `${p.nombre[0]}:${p.estatus}`).join()),
        'A:Presente,B:Ausente,C:Presente y Votando,E:Ausente,R:Presente,B:Ausente');
      await reload(page);
      await page.getByRole('button', { name: 'Paso Nominal (Roll Call)' }).waitFor();
      assert.equal(await call(page).count(), 0);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('closing it starts over, and deleting the session forgets the place', { timeout: 60_000 }, async () => {
  const { page, errors, until, close } = await openPerson(app, COMMITTEE);
  const start = () => page.getByRole('button', { name: 'Paso Nominal (Roll Call)' }).click();
  try {
    await tab(page, 'Comienzo');
    await start();
    assert.equal(await call(page).getByRole('button', { name: 'Anterior' }).isDisabled(), true, 'there is nobody before the first one');
    await mark(page, 'Presente');
    await page.getByRole('button', { name: 'Cerrar Paso Nominal' }).click();
    await reload(page);
    await start();
    await called(page, 'Argelia', 'Turno 1 de 6');
    await mark(page, 'Presente');
    await called(page, 'Brasil', 'Turno 2 de 6');

    await tab(page, 'GSL');
    await page.evaluate(() => window.sesion().borrarDatosLocales());
    await until(() => window.sesion().paises.length === 0);
    await page.evaluate(countries => window.sesion().setPaises(countries), COMMITTEE.openmun_paises);
    await tab(page, 'Comienzo');
    await page.getByRole('button', { name: 'Paso Nominal (Roll Call)' }).waitFor();
    await reload(page);
    await page.getByRole('button', { name: 'Paso Nominal (Roll Call)' }).waitFor();
    assert.equal(await call(page).count(), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
