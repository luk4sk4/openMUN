// Sponsors and signatories of a draft resolution in real pages: one delegation uploads it, another
// signs from a phone and the Mesa sees the count move by itself, sets the minimum and approves.
//
//   node scripts/endorsements.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

const NAMES = ['Chile', 'España', 'Kenia', 'Francia', 'Italia', 'Japón', 'Perú', 'México', 'Egipto', 'República Democrática del Congo'];
const COUNTRIES = NAMES.map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Presente' }));
let app;
before(async () => { app = await startApp(); });

const errors = [];
const pages = [];
afterEach(async t => { if (!t.passed && process.env.SHOTS) for (const [i, page] of pages.entries()) await page.screenshot({ path: `${process.env.SHOTS}/fallo-${i}.png` }).catch(() => {}); });
after(() => app?.close());
async function open(width, height, { language = 'es', theme = 'dark' } = {}) {
  const context = await app.browser.newContext({ viewport: { width, height }, locale: language === 'es' ? 'es-ES' : 'en-GB' });
  const page = await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(30_000);
  context.on('weberror', error => errors.push(error.error().message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(values => { for (const [key, value] of Object.entries(values)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value); },
    { openmun_legal_accepted_v1: 'true', openmun_language: language, openmun_config: JSON.stringify({ accessibility: { themeMode: theme } }) });
  return page;
}
const fits = page => page.evaluate(() => {
  const outside = [...document.querySelectorAll('section[aria-labelledby^="docs-resolucion"] *')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); });
  return document.documentElement.scrollWidth <= innerWidth && !outside.length;
});
const shot = async (page, name) => {
  if (!process.env.SHOTS) return;
  await page.locator('section[aria-labelledby^="docs-resolucion"]').evaluate(el => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

const section = page => page.locator('section[aria-labelledby^="docs-resolucion"]');

// The Mesa, from the conference's page, with the committee's documents open.
async function enterAsChair(page, id) {
  await page.locator('.dashboard-tabs-scroll').waitFor();
  await page.evaluate(confId => window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId, mode: 'explore' } })), id);
  await page.getByRole('button', { name: 'Entrar como Mesa' }).first().click();
  await page.getByPlaceholder('PIN de la Mesa').fill('mesa-pin-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.locator('.dashboard-sidebar-toggle').last().click();
  await page.locator('.dashboard-sidebar button', { hasText: 'Documentos' }).click();
}

// A delegate in the room with its delegation, looking at the committee's documents.
async function delegate(room, country, width, options = {}) {
  const page = await open(width, width < 500 ? 812 : 900, options);
  const text = options.language === 'en' ? { role: 'Delega', tab: 'Documents' } : { role: 'Delega', tab: 'Documentos' };
  await page.goto(`${app.url}/?mode=join&room=${room}`);
  await page.locator('.join-role', { hasText: text.role }).click();
  await page.locator('.join-submit').click();
  await page.getByRole('button', { name: new RegExp(country) }).first().click();
  await page.locator('button[aria-pressed=true]', { hasText: country }).waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.room-status').waitFor();
  await page.getByRole('button', { name: text.tab }).first().click();
  await page.locator('section[aria-labelledby^="docs-resolucion"]').waitFor();
  return page;
}

test('a draft gathers signatures live, from a phone to the Mesa', { timeout: 240_000 }, async t => {
  const id = 'avales-' + Math.random().toString(36).slice(2, 8);
  const room = id + '-a';
  const mesa = await open(1440, 900);
  await mesa.goto(app.url + '/');
  await mesa.evaluate(async ({ id, room, countries }) => {
    const { default: service } = await import('/src/services/conferenceService.js');
    await service.crearConferencia({ id, nombre: 'Avales', pin_admin: 'org-pin-123' });
    await service.verificarAdmin(id, 'org-pin-123');
    await service.crearOActualizarComite(id, { id: room, nombre: 'Consejo Uno', pin_mesa: 'mesa-pin-123', datos_json: { nombreComite: 'Consejo Uno', comision: 'Consejo Uno', paises: countries } });
  }, { id, room, countries: COUNTRIES });
  await enterAsChair(mesa, id);
  await section(mesa).getByText('Mínimo para presentar un borrador: 2.').waitFor();

  const author = await delegate(room, 'Chile', 1440);
  await section(author).getByLabel('Título del borrador').fill('DR 1.1 Control de armas');
  await section(author).locator('input[type=file]').setInputFiles({ name: 'dr.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n%draft\n') });
  const row = (page, name = 'DR 1.1 Control de armas') => page.getByRole('group', { name });
  await row(author).getByText('Tu delegación subió este borrador').waitFor();
  assert.equal(await row(author).getByRole('button', { name: 'Firmar' }).count(), 0, 'its author cannot withdraw or sign');
  await row(mesa).getByText('1 de 2 firmas').waitFor();
  assert.equal(await row(mesa).getByText('Lista para presentar').count(), 0);

  // Signed with the keyboard on a phone; the Mesa sees it without touching anything.
  const phone = await delegate(room, 'España', 375);
  const sign = row(phone).getByRole('button', { name: 'Firmar', exact: true });
  await shot(phone, 'avales-resoluciones-delegado-375-oscuro-antes');
  await sign.focus();
  await phone.keyboard.press('Enter');
  const pressed = Date.now();
  await row(mesa).getByText('2 de 2 firmas').waitFor({ timeout: 10_000 });
  t.diagnostic(`the Mesa saw the signature after ${Date.now() - pressed} ms`);
  await row(mesa).getByText('Lista para presentar').waitFor();
  await row(phone).locator('button[aria-pressed=true]', { hasText: 'Firmar' }).waitFor();
  assert.ok(await sign.evaluate(el => el === document.activeElement), 'the focus stays on the button');
  await row(phone).getByRole('button', { name: '2 de 2 firmas' }).click();
  assert.deepEqual(await row(phone).locator('li').allInnerTexts(), ['Chile', 'España']);
  for (const button of await row(phone).getByRole('button', { name: /Patrocinar|Firmar|Retirar/ }).all()) {
    assert.ok((await button.boundingBox()).height >= 40, 'easy to press');
  }
  assert.ok(await fits(phone), 'phone');
  await shot(phone, 'avales-resoluciones-delegado-375-oscuro');
  await row(mesa).getByRole('button', { name: '2 de 2 firmas' }).click();
  await shot(mesa, 'avales-resoluciones-mesa-1440-oscuro');
  assert.ok(await fits(mesa), 'Mesa');

  // The longest name, in English and in the light theme.
  const english = await delegate(room, 'Congo', 375, { language: 'en', theme: 'light' });
  await row(english).getByRole('button', { name: 'Sponsor', exact: true }).click();
  await row(english).getByRole('button', { name: '3 signatures (minimum 2)' }).click();
  await row(english).getByText('Ready to present').waitFor();
  assert.ok(await fits(english), 'English');
  await shot(english, 'avales-resoluciones-delegado-375-claro-en');

  await english.setViewportSize({ width: 1440, height: 900 });
  assert.ok(await fits(english), 'English, wide');
  await shot(english, 'avales-resoluciones-delegado-1440-claro-en');

  // A second Mesa on a phone, in the light theme.
  const mesaPhone = await open(375, 812, { theme: 'light' });
  await mesaPhone.goto(app.url + '/');
  await enterAsChair(mesaPhone, id);
  await row(mesaPhone).getByText('3 firmas (mínimo 2)').waitFor();
  assert.ok(await fits(mesaPhone), 'Mesa on a phone');
  await shot(mesaPhone, 'avales-resoluciones-mesa-375-claro');
  await mesaPhone.context().close();

  // Changing one's mind: the button that was pressed goes away and the focus stays in the row.
  await row(phone).getByRole('button', { name: 'Patrocinar', exact: true }).click();
  await row(phone).locator('button[aria-pressed=true]', { hasText: 'Patrocinar' }).waitFor();
  await row(phone).getByRole('button', { name: 'Retirar' }).click();
  await row(phone).getByRole('button', { name: 'Retirar' }).waitFor({ state: 'detached' });
  assert.ok(await sign.evaluate(el => el === document.activeElement));
  await row(mesa).getByText('2 de 2 firmas').waitFor();

  // The Mesa sets another minimum; approving below it asks first and is still possible.
  await section(mesa).getByLabel('Otro mínimo').fill('5');
  await mesa.keyboard.press('Enter');
  await row(phone).getByText('2 de 5 firmas').waitFor();
  assert.equal(await row(phone).getByText('Lista para presentar').count(), 0);
  await row(mesa).getByRole('button', { name: 'Aprobar' }).click();
  await mesa.getByText('tiene 2 de las 5 firmas necesarias').waitFor();
  if (process.env.SHOTS) await mesa.screenshot({ path: `${process.env.SHOTS}/avales-resoluciones-mesa-aprobar-bajo-minimo.png` });
  await mesa.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await section(mesa).getByRole('button', { name: 'Volver al automático' }).click();
  await row(phone).getByText('2 de 2 firmas').waitFor();
  await section(mesa).getByLabel('Otro mínimo').fill('5');
  await section(mesa).getByRole('button', { name: 'Fijar mínimo' }).click();
  await row(mesa).getByText('2 de 5 firmas').waitFor();
  await row(mesa).getByRole('button', { name: 'Aprobar' }).click();
  await mesa.getByRole('button', { name: 'Aprobar igualmente' }).click();
  await row(phone).getByText('Aprobada').waitFor();
  assert.equal(await row(phone).getByRole('button', { name: /Patrocinar|Firmar|Retirar/ }).count(), 0, 'closed once approved');

  // Before the roll call nobody is present: the automatic minimum is not known yet, so one signature,
  // its author's, does not make a draft ready.
  await section(mesa).getByRole('button', { name: 'Volver al automático' }).click();
  await mesa.evaluate(async ({ room, countries }) => {
    const { default: service } = await import('/src/services/conferenceService.js');
    await service.actualizarComite(room, { datos_json: { nombreComite: 'Consejo Uno', comision: 'Consejo Uno', paises: countries } });
  }, { room, countries: COUNTRIES.map(pais => ({ ...pais, estatus: 'Ausente' })) });
  await section(author).getByText('un borrador necesita 1 firma,').waitFor();
  await section(author).getByLabel('Título del borrador').fill('DR 1.2');
  await section(author).locator('input[type=file]').setInputFiles({ name: 'dr2.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n%draft\n') });
  await row(author, 'DR 1.2').getByText('1 de 1 firma').waitFor();
  assert.equal(await row(author, 'DR 1.2').getByText('Lista para presentar').count(), 0);

  assert.deepEqual(errors, []);
  for (const page of [mesa, author, phone, english]) await page.context().close();
});
