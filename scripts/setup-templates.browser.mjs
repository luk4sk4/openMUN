// Comienzo with no delegations: the ready-made committees are there, and one press loads one.
//
//   node scripts/setup-templates.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open({ width = 1440, height = 900, theme = 'dark', seed = {} } = {}) {
  const context = await app.browser.newContext({ viewport: { width, height }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(data => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, { openmun_legal_accepted_v1: 'true', ...seed,
    ...(theme === 'light' && { openmun_config: JSON.stringify({ accessibility: { themeMode: 'light' } }) }) });
  await page.goto(app.url + '/');
  await page.locator('.dashboard-tabs-scroll button').first().click();
  await page.locator('.committee-templates').waitFor();
  return { page, errors, close: () => context.close(),
    shot: name => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/online-y-comienzo-${name}-${width}-${theme}.png` }) };
}

for (const width of [1440, 375]) {
  for (const theme of ['dark', 'light']) {
    test(`one press loads a committee at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
      const { page, errors, shot, close } = await open({ width, height: width === 375 ? 812 : 900, theme });
      try {
        const templates = page.getByRole('list', { name: 'Elegir una plantilla' }).getByRole('button');
        await templates.first().waitFor();
        assert.equal(await templates.count(), 36);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
        assert.ok(await templates.evaluateAll(all => all.every(b => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().height >= 44)), 'whole and easy to press');
        assert.ok(await templates.last().evaluate(el => { // every template can be reached
          el.scrollIntoView({ block: 'center' });
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }));
        await page.getByRole('button', { name: 'Importar lista o Excel' }).evaluate(el => el.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(400);
        await shot('comienzo');
        await templates.filter({ hasText: 'Consejo de Seguridad (UNSC' }).click();
        await page.locator('.attendance-row').first().waitFor();
        assert.equal(await page.locator('.attendance-row').count(), 15);
        await page.locator('.dashboard-session-context, .dashboard-subheader, header').getByText('Consejo de Seguridad').first().waitFor();
        await page.waitForTimeout(400);
        await shot('comienzo-cargado');
        await page.reload();
        await page.locator('.attendance-row').first().waitFor();
        assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('openmun_paises')))).filter(p => p.veto).length, 5, 'saved, with the vetoes');
        assert.deepEqual(errors, []);
      } finally { await close(); }
    });
  }
}

for (const width of [1440, 375]) {
  test(`the type of committee narrows the list and tells what to know before loading, at ${width} px`, { timeout: 60_000 }, async () => {
    const { page, errors, shot, close } = await open({ width, height: width === 375 ? 812 : 900, theme: width === 375 ? 'light' : 'dark' });
    try {
      const templates = page.getByRole('list', { name: 'Elegir una plantilla' }).getByRole('button');
      const type = name => page.getByRole('group', { name: 'Tipo de plantilla' }).getByRole('button', { name });
      for (const [name, count] of [['ONU y organismos', 13], ['Parlamentos', 8], ['Históricas', 9], ['Fantasía', 6]]) {
        await type(name).click();
        assert.equal(await type(name).getAttribute('aria-pressed'), 'true');
        assert.equal(await templates.count(), count, name);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
        assert.ok(await templates.evaluateAll(all => all.every(b => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)), 'nothing is cut');
        await page.waitForTimeout(300);
        await shot(`tipo-${count}`);
      }
      await templates.filter({ hasText: 'Wizengamot' }).getByText(/^Plantilla no oficial/).waitFor();
      await type('Parlamentos').click();
      await templates.filter({ hasText: 'Congreso de los Diputados' }).getByText('Se vota por escaños: 350 votos').waitFor();
      // Argentina sat in the 1982 Council without a vote: it is loaded as an observer.
      await type('Históricas').click();
      await templates.filter({ hasText: 'Malvinas' }).click();
      await page.locator('.attendance-row').first().waitFor();
      assert.equal(await page.locator('.attendance-row').count(), 16);
      await page.locator('.attendance-row', { hasText: 'Argentina' }).getByText('Observador').waitFor();
      assert.equal(await page.locator('.attendance-observer').count(), 1);
      await shot('malvinas');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('a committee that already has a name keeps it, and the keyboard works', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open({ seed: { openmun_comite: 'Consejo Uno' } });
  try {
    await page.locator('.committee-templates button', { hasText: 'G20' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.attendance-row').first().waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('openmun_comite')), 'Consejo Uno');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('it is told in English too, and a list can still be imported', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open({ seed: { openmun_language: 'en' } });
  try {
    await page.getByRole('list', { name: 'Choose a template' }).getByRole('button', { name: /^Security Council \(UNSC.*15 delegations/ }).waitFor();
    await page.getByRole('button', { name: 'Import a list or Excel' }).click();
    await page.locator('dialog.country-import-dialog[open]').waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('Staff, who cannot change the list, is told to wait instead of being offered templates', { timeout: 60_000 }, async () => {
  const { page: organizer, close: closeOrganizer } = await open();
  const id = 'staff-' + Math.random().toString(36).slice(2, 8);
  await organizer.evaluate(async id => {
    const { default: service } = await import('/src/services/conferenceService.js');
    const { luaxAccess } = await import('/src/services/luaxAccess.js');
    await service.crearConferencia({ id, nombre: 'Staff', pin_admin: 'org-pin-123' });
    await service.verificarAdmin(id, 'org-pin-123');
    await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Uno', pin_mesa: '654321', datos_json: { nombreComite: 'Uno', comision: 'Uno', paises: [] } });
    await luaxAccess.configureParticipants(id + '-a', id, { staff: 'staff-pass-1' });
  }, id);
  const context = await app.browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'es-ES' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
    await page.goto(`${app.url}/?mode=join&room=${id}-a`);
    await page.locator('.join-role', { hasText: 'Staff' }).click();
    await page.locator('.join-page input[type="password"]').fill('staff-pass-1');
    await page.locator('.join-submit').click();
    await page.getByRole('button', { name: /^Sala/ }).first().click();
    await page.getByText('Aún no hay delegaciones').waitFor();
    assert.equal(await page.locator('.committee-templates').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { await context.close(); await closeOrganizer(); }
});

// The page in English: the committee and its countries too, also on the screens of the whole room.
test('with the page in English, a UN committee is loaded in English', { timeout: 60_000 }, async () => {
  const { page, errors, shot, close } = await open({ seed: { openmun_language: 'en' } });
  try {
    await page.locator('.committee-templates button', { hasText: 'Security Council (UNSC)' }).click();
    await page.locator('.attendance-row', { hasText: 'United Kingdom' }).waitFor();
    const { committee, names, vetoes } = await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('openmun_paises'));
      return { committee: localStorage.getItem('openmun_comite'), names: list.map(p => p.nombre), vetoes: list.filter(p => p.veto).length };
    });
    assert.match(committee, /Security Council/);
    assert.ok(names.includes('United States') && !names.includes('Estados Unidos'));
    assert.equal(vetoes, 5);
    await shot('en-ingles');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
