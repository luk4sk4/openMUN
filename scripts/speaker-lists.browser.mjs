// The speakers lists as a chair fills them: searching and pressing Enter adds, never removes; everything
// can be done with the keyboard; an absent delegation is marked; emptying a list asks first.
//
//   node scripts/speaker-lists.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const tab = (person, name) => person.page.locator('.dashboard-tabs-scroll button', { hasText: name }).first().click();
const queue = person => person.page.evaluate(() => window.sesion().oradoresCola.map(o => o.nombre));

test('searching a country and pressing Enter adds it, and never takes it off the list', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  try {
    await tab(ana, 'GSL');
    const search = ana.page.locator('.anadir-paises-search-input').first();
    await search.fill('chi');
    await search.press('Enter');
    await ana.until(() => window.sesion().oradoresCola.length === 1);
    assert.equal(await search.inputValue(), '', 'ready for the next one');
    await search.press('Enter');
    await search.fill('chile');
    await search.press('Enter');
    await ana.page.getByText('Chile ya está en la lista, en el puesto 1.').waitFor();
    assert.deepEqual(await queue(ana), ['Chile'], 'an empty search adds nobody, and Chile stays');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('the lists work with the keyboard alone, mark who was absent and ask before emptying', { timeout: 60_000 }, async () => {
  const [chile, spain, kenya] = COUNTRIES;
  const ana = await openPerson(app, { ...LOCAL, openmun_paises: [chile, { ...spain, estatus: 'Ausente' }, kenya] });
  const { page } = ana;
  try {
    await tab(ana, 'GSL');
    const add = page.getByPlaceholder('Añadir país a la cola...');
    await add.fill('ken');
    await add.press('Enter');
    await ana.until(() => window.sesion().oradoresCola.length === 1);
    await add.fill('esp');
    await page.locator('.anadir-a-lista-opciones').getByText('Ausente').waitFor();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.getByText('España consta como ausente en el pase de lista.', { exact: false }).waitFor();
    const card = page.locator('.anadir-paises-container [role=button]', { hasText: 'Chile' });
    await card.focus();
    await page.keyboard.press('Space');
    await ana.until(() => window.sesion().oradoresCola.length === 3);
    assert.deepEqual(await queue(ana), ['Kenia', 'España', 'Chile']);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lists-gsl.png` });

    // Nobody is speaking until the clock starts.
    assert.equal(await page.getByText('HABLANDO').count(), 0);
    await page.getByText('LE TOCA').waitFor();
    await page.evaluate(() => window.sesion().controlarRelojDebate('start', { modo: 'GSL' }));
    await page.getByText('HABLANDO').waitFor();

    for (const button of await page.getByRole('button', { name: 'Eliminar todos' }).all()) {
      await button.click();
      await page.getByRole('button', { name: 'Cancelar' }).click();
      assert.equal((await queue(ana)).length, 3, 'nothing is lost without a yes');
    }
    await page.getByRole('button', { name: 'Eliminar todos' }).first().click();
    await page.getByRole('button', { name: 'Vaciar la lista' }).click();
    await ana.until(() => window.sesion().oradoresCola.length === 0);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
