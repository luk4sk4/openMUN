// A position paper that a delegation gave the chairs by email: the chair adds it from the committee's
// documents, it stays in the delegation's name, and nothing the delegation sent is overwritten unseen.
//
//   node scripts/received-papers.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { openPerson } from './support/person.mjs';

const COUNTRIES = ['Chile', 'España', 'República Democrática del Congo'].map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Presente' }));
const pdf = name => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.7\n%${name}\n`) });
const papers = page => page.locator('section[aria-labelledby^="docs-posicion"]');
const fits = page => papers(page).evaluate(section => document.documentElement.scrollWidth <= innerWidth &&
  [...section.querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return !r.width || (r.right <= innerWidth + 1 && r.left >= -1); }));
let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

for (const [width, themeMode] of [[1440, 'dark'], [375, 'light']]) {
  test(`the chair adds a paper received by email, at ${width} px`, { timeout: 90_000 }, async () => {
    const options = { openmun_legal_accepted_v1: 'true', openmun_config: { accessibility: { themeMode } } };
    const chair = await openPerson(app, options, { viewport: { width, height: 850 } });
    const spain = await openPerson(app, options, { viewport: { width: 375, height: 812 } });
    const shot = async (person, name) => {
      if (!process.env.SHOTS) return;
      await papers(person.page).evaluate(el => el.scrollIntoView({ block: 'start' }));
      await person.page.waitForTimeout(300);
      await person.page.screenshot({ path: `${process.env.SHOTS}/papers-${name}-${width}.png` });
    };
    try {
      const id = 'papers-' + Math.random().toString(36).slice(2, 8);
      const { page } = chair;
      await page.evaluate(async ({ id, countries }) => {
        const { default: service } = await import('/src/services/conferenceService.js');
        await service.crearConferencia({ id, nombre: 'Papers', pin_admin: 'org-pin-123' });
        await service.verificarAdmin(id, 'org-pin-123');
        await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Consejo Uno', pin_mesa: 'mesa-pin-123', datos_json: { nombreComite: 'Consejo Uno', paises: countries } });
      }, { id, countries: COUNTRIES });
      await page.evaluate(confId => window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId, mode: 'explore' } })), id);
      await page.getByRole('button', { name: 'Entrar como Mesa' }).first().click();
      await page.getByPlaceholder('PIN de la Mesa').fill('mesa-pin-123');
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await page.locator('.dashboard-sidebar-toggle').last().click();
      await page.locator('.dashboard-sidebar button', { hasText: 'Documentos' }).click();

      const add = name => papers(page).getByRole('button', { name: `Añadir el documento de ${name}` });
      const choose = async (button, file) => {
        const chooser = page.waitForEvent('filechooser');
        await button.click();
        await (await chooser).setFiles(file);
      };
      await papers(page).getByText('0 de 3 delegaciones').waitFor();
      await shot(chair, 'before');
      await choose(add('España'), { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('x') });
      await page.getByRole('alert').getByText(/PDF/).waitFor();
      await choose(add('España'), pdf('correo.pdf'));
      await page.getByText('Documento de España añadido en su nombre.').waitFor();
      await papers(page).getByText('1 de 3 delegaciones').waitFor();
      assert.equal(await add('España').count(), 0);

      // The delegation finds it as its own, and says who added it.
      const phone = spain.page;
      await phone.goto(`${app.url}/?mode=join&room=${id}-a`);
      await phone.locator('.join-role', { hasText: 'Delega' }).click();
      await phone.locator('.join-submit').click();
      await phone.getByRole('button', { name: /España/ }).first().click();
      await phone.keyboard.press('Enter');
      await phone.locator('.room-status').waitFor();
      await phone.getByRole('button', { name: 'Documentos' }).first().click();
      await papers(phone).getByText('correo.pdf').waitFor();
      await papers(phone).getByText('Añadido por la Mesa').waitFor();
      assert.ok(await fits(phone), 'phone');
      await shot(spain, 'delegate');

      // The chair opens the paper; a newer one arrives by email and replaces it.
      await papers(page).getByRole('button', { name: 'Revisar: España' }).click();
      await papers(page).getByText(/Añadido por la Mesa/).waitFor();
      await choose(papers(page).getByRole('button', { name: 'Sustituir por uno recibido: España' }), pdf('correo 2.pdf'));
      await papers(phone).getByText('correo 2.pdf').waitFor();
      await shot(chair, 'open');
      assert.ok(await fits(page), 'chair');

      // While the chair looks for the file, the delegation sends its own: it is kept.
      const chooser = page.waitForEvent('filechooser');
      await papers(page).getByRole('button', { name: 'Sustituir por uno recibido: España' }).click();
      const dialog = await chooser;
      await papers(phone).locator('input[type=file]').last().setInputFiles(pdf('propio.pdf'));
      await papers(phone).getByText('propio.pdf').waitFor();
      await papers(page).getByText(/propio\.pdf/).waitFor();
      await dialog.setFiles(pdf('correo 3.pdf'));
      await page.getByRole('alert').getByText(/acaba de cambiar/).waitFor();
      assert.equal(await papers(phone).getByText('Añadido por la Mesa').count(), 0);
      await papers(phone).getByText('propio.pdf').waitFor();
      assert.deepEqual([...chair.errors, ...spain.errors].filter(error => !/409/.test(error)), []);
    } finally { await chair.close(); await spain.close(); }
  });
}
