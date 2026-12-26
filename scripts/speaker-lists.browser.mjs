// The speakers lists as a chair fills them: searching and pressing Enter adds, never removes; everything
// can be done with the keyboard; an absent delegation is marked; emptying a list asks first.
//
//   node scripts/speaker-lists.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, openPerson } from './support/person.mjs';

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
