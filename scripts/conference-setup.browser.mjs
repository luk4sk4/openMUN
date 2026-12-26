// An organizer sets a conference up from nothing: creates it, adds committees one by one without losing
// a PIN, and imports one sheet that brings the committees, their lists and the people. Then a chair enters.
//
//   node scripts/conference-setup.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const SHEET = `rol,nombre,comite,pais,equipo
mesa,Luis Gil,Organización Mundial de la Salud,,
delegado,Ana Pérez,Organización Mundial de la Salud,Reino Unido,Colegio Azul
delegado,Eva Ruiz,Organización Mundial de la Salud,Kenia,Colegio Rojo
delegado,Teo Vidal,Consejo de Seguridad,Francia,Colegio Azul
delegado,Sol Mora,Consejo de Seguridad,Chile,Colegio Rojo`;

async function person(viewport) {
  const context = await app.browser.newContext({ viewport, locale: 'es-ES', permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const fits = async where => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll: ' + where);
  const shot = name => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/setup-${name}-${viewport.width}.png`, fullPage: true });
  return { page, errors, fits, shot, close: () => context.close() };
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
  test(`from nothing to a chair in the room, at ${viewport.width} px`, { timeout: 100_000 }, async () => {
    const org = await person(viewport);
    const chair = await person(viewport);
    const { page } = org;
    try {
      const id = 'mun' + Math.random().toString(36).slice(2, 8);
      await page.goto(app.url + '/create-conference');
      await page.locator('#conf-name-input').fill('MUN de prueba');
      await page.locator('#conf-id-input').fill(id);
      for (const field of await page.locator('form input[type=password]').all()) await field.fill('org-pin-12345');
      await page.locator('form button[type=submit]').click();
      // The short link it gives opens the conference on another device, and leaving it does not come back.
      const link = `${new URL(app.url).host}/conf/${id}`;
      await page.getByText(link, { exact: true }).waitFor();
      await org.fits('created');
      await org.shot('created');
      await chair.page.goto('http://' + link);
      await chair.page.getByRole('heading', { name: 'Comités de la Conferencia' }).waitFor();
      await chair.page.reload();
      await chair.page.getByRole('heading', { name: 'Comités de la Conferencia' }).waitFor();
      await page.getByRole('button', { name: 'Ir al Panel de Organización' }).click();
      // The panel opens (it stayed behind the page that had just created the conference).
      const name = page.getByPlaceholder('Nombre del nuevo comité');
      await name.waitFor();
      assert.equal(new URL(page.url()).pathname, '/');

      // Two committees, one after the other: both PINs stay.
      for (const committee of ['Consejo de Seguridad', 'ACNUR']) {
        await name.fill(committee);
        await page.getByRole('button', { name: 'Crear Comité' }).click();
        await page.locator('.perfiles-code-row', { hasText: committee }).waitFor();
      }
      assert.equal(await page.locator('.perfiles-code-row').count(), 2);
      await page.getByText(`${id}-consejo-seguridad`).first().waitFor();
      await org.fits('committees');
      await org.shot('pins');

      // One sheet: a committee that does not exist and delegations missing from the list of another.
      await page.getByRole('button', { name: /Perfiles/ }).first().click();
      const importer = page.locator('.perfiles-textarea');
      if (!await importer.isVisible()) await page.getByText('Importar', { exact: false }).first().click();
      await importer.fill(SHEET);
      await page.getByRole('button', { name: 'Revisar filas' }).click();
      const committees = page.getByLabel('Crear 1 comité que no existe todavía');
      assert.equal(await committees.isChecked(), false, 'with committees already there it may be a typo: it asks');
      await committees.check();
      await page.getByLabel('Añadir 2 delegaciones a la lista de su comité').waitFor();
      await org.fits('import');
      await org.shot('import');
      await page.getByRole('button', { name: 'Importar perfiles (5)' }).click();
      await page.getByText('Perfiles importados: 5').waitFor();
      await page.locator('.perfiles-code-row', { hasText: `${id}-oms` }).waitFor();
      await org.shot('imported');

      const lists = await page.evaluate(async id => {
        const { luaxAccess } = await import('/src/services/luaxAccess.js');
        const read = async committee => (await luaxAccess.getCommittee(committee, id, { organization: true })).datos_json.paises.map(p => [p.nombre, p.bandera]);
        return [await read(id + '-oms'), await read(id + '-consejo-seguridad')];
      }, id);
      assert.deepEqual(lists, [[['Reino Unido', 'gb'], ['Kenia', 'ke']], [['Francia', 'fr'], ['Chile', 'cl']]]);

      // The chair gets a message with everything, on another computer.
      await page.locator('.perfiles-code-row', { hasText: `${id}-oms` }).getByRole('button').click();
      const text = await page.evaluate(() => navigator.clipboard.readText());
      const pin = /PIN de Mesa: (\d{6})/.exec(text)[1];
      await chair.page.goto(/https?:\S+/.exec(text)[0]);
      await chair.page.locator('input[type=password]').first().fill(pin);
      await chair.page.locator('.join-submit').click();
      await chair.page.getByText('Reino Unido').first().waitFor();
      await chair.shot('chair');
      assert.deepEqual([...org.errors, ...chair.errors], []);
    } finally { await org.close(); await chair.close(); }
  });
}
