// A country written in any way (acronym, official name, the other language, with typos) gets its flag
// and its veto when a list is pasted, and any search finds it.
//
//   node scripts/country-names.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const PASTED = {
  'UK': 'gb', 'United States of America': 'us', 'Fracia': 'fr', 'P.R. China': 'cn', 'Federación Rusa': 'ru',
  'Korea, Republic of': 'kr', 'Democratic People\'s Republic of Korea': 'kp', 'Congo (DRC)': 'cd', 'Philipines': 'ph',
  'Alemnaia': 'de', 'KSA': 'sa', 'Ukraine': 'ua', 'Cruz Roja': 'un'
};

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`names written in any way at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const context = await app.browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, locale: 'es-ES' });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const shot = name => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/paises-${name}-${width}-${theme}.png` });
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('openmun_paises') || '[]'));
    try {
      await page.addInitScript(theme => {
        localStorage.setItem('openmun_legal_accepted_v1', 'true');
        if (theme === 'light') localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode: 'light' } }));
      }, theme);
      await page.goto(app.url + '/');
      await page.locator('.dashboard-tabs-scroll button').first().click();
      await page.getByRole('button', { name: 'Importar lista o Excel' }).click();
      const dialog = page.locator('dialog.country-import-dialog[open]');

      // A pasted list
      await dialog.getByRole('button', { name: /Pegar/ }).first().click();
      await dialog.locator('textarea').fill(Object.keys(PASTED).join('\n'));
      await dialog.locator('textarea').locator('xpath=../following-sibling::button').click();
      await dialog.getByPlaceholder(/Filtrar/).waitFor();
      const flags = await dialog.locator('img[src*="/flags/"]').evaluateAll(all => all.map(img => img.getAttribute('src').match(/(\w+)\.svg/)[1]));
      assert.deepEqual(flags, Object.values(PASTED));
      await shot('vista-previa');
      await dialog.getByPlaceholder(/Filtrar/).fill('Reino Unido');
      assert.equal(await dialog.locator('img[src*="/flags/"]').count(), 1);
      await dialog.getByPlaceholder(/Filtrar/).fill('');
      await dialog.getByRole('button', { name: /Reemplazar/ }).first().click();
      await page.waitForFunction(n => JSON.parse(localStorage.getItem('openmun_paises') || '[]').length === n, Object.keys(PASTED).length);
      assert.deepEqual((await saved()).filter(p => p.veto).map(p => p.bandera).sort(), ['cn', 'fr', 'gb', 'ru', 'us']);

      // One by one: the proposal is written properly, and the same country under another name is noticed
      await dialog.getByRole('button', { name: '1 País' }).click();
      const name = dialog.getByPlaceholder(/Nombre del país/);
      await name.fill('Untied Kindgom');
      await dialog.getByText('Reino Unido', { exact: true }).first().click();
      assert.equal(await name.inputValue(), 'Reino Unido');
      await shot('individual');
      await name.press('Enter');
      await page.getByText('"UK" ya existe en la sesión').waitFor();
      await shot('repetido');
      await page.keyboard.press('Escape'); // closes the question, not the importer behind it
      await page.getByText('ya existe en la sesión').waitFor({ state: 'detached' });
      assert.ok(await dialog.isVisible());
      await name.press('Enter');
      await page.getByRole('button', { name: 'Cancelar' }).last().click();
      await page.getByText('ya existe en la sesión').waitFor({ state: 'detached' });
      assert.equal((await saved()).length, Object.keys(PASTED).length);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}
