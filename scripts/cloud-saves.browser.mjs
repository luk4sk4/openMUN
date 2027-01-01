// The cloud saves: the buttons of the window stay inside their card on a phone, and every change is saved.
//
//   node scripts/cloud-saves.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

test('the account buttons of the cloud saves window fit on a phone', { timeout: 60_000 }, async () => {
  const context = await app.browser.newContext({ viewport: { width: 375, height: 800 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  try {
    await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
    await page.goto(app.url + '/');
    await page.evaluate(async name => {
      const { registrarConferencia } = await import('/src/services/cloudService.js');
      await registrarConferencia(name, 'cloud-pass-1');
    }, 'Conferencia Internacional de Prueba ' + Math.random().toString(36).slice(2, 8));
    await page.reload();
    await page.locator('button[aria-controls]').first().click();
    await page.getByRole('button', { name: /Gestión de Sesión/ }).first().click();
    await page.getByRole('menuitem', { name: 'Explorar comités (' }).click();
    const button = page.getByRole('button', { name: 'Desconectar' });
    await button.waitFor();
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const { outside, page: overflow } = await button.evaluate(node => {
        const card = node.parentElement.parentElement.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return { outside: Math.round(Math.max(box.right - card.right, card.left - box.left)), page: document.documentElement.scrollWidth - innerWidth };
      });
      assert.ok(outside <= 0, `at ${width} px the button is ${outside} px outside its card`);
      assert.ok(overflow <= 0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cloud-${width}.png` });
    }
  } finally { await context.close(); }
});

test('the first change after opening the page is saved too', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const { page } = ana;
  const names = () => page.evaluate(async () => (await (await import('/src/services/cloudService.js')).listarComites()).map(row => row.name));
  try {
    await page.evaluate(async name => { await (await import('/src/services/cloudService.js')).registrarConferencia(name, 'cloud-pass-1'); }, 'Primer cambio ' + Math.random().toString(36).slice(2, 8));
    await page.reload();
    await page.waitForFunction(() => window.sesion?.()?.isCloudLinked);
    await page.waitForTimeout(3500);
    assert.deepEqual(await names(), [], 'opening the page saves nothing by itself');
    await page.evaluate(() => window.sesion().agregarPais({ nombre: 'Argelia' }));
    await ana.until(() => window.sesion().cloudSyncStatus === 'synced', null, { timeout: 8000 });
    assert.deepEqual(await names(), ['Consejo']);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
