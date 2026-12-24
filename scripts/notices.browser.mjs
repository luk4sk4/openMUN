// Notices in a real page: they leave on time whatever else changes on the page, wait while someone
// reads them, and stay clear of the tabs on a phone. Local mode never says a session expired.
//
//   node scripts/notices.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open(width = 1440, seed = {}) {
  const context = await app.browser.newContext({ viewport: { width, height: 812 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(data => { for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v); },
    { openmun_legal_accepted_v1: 'true', openmun_paises: JSON.stringify([{ id: 'a', nombre: 'Chile', estatus: 'Presente' }]), ...seed });
  await page.goto(app.url + '/');
  return { page, close: () => context.close() };
}

test('a notice leaves on time while the page keeps changing, and waits under the pointer', { timeout: 60_000 }, async () => {
  const { page, close } = await open();
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    await page.locator('.timer-readout-digits').first().waitFor();
    await page.keyboard.press('Space'); // the running clock draws the page every second
    await page.locator('.dashboard-mode-option', { hasText: 'Online' }).click();
    await page.getByRole('button', { name: 'Crear y pasar a Online' }).click();
    const notice = page.locator('.toast-region [role="status"]').first();
    await notice.waitFor();
    await notice.hover();
    await page.waitForTimeout(6000);
    assert.equal(await notice.isVisible(), true, 'it waits while someone reads it');
    await page.mouse.move(5, 700);
    await notice.waitFor({ state: 'detached', timeout: 9000 });
  } finally { await close(); }
});

test('on a phone a notice does not cover the tabs', { timeout: 60_000 }, async () => {
  const { page, close } = await open(375);
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    await page.locator('.dashboard-mode-option', { hasText: 'Online' }).click();
    await page.getByRole('button', { name: 'Crear y pasar a Online' }).click();
    const notice = page.locator('.toast-region [role="status"]').first();
    await notice.waitFor();
    const [tabs, box] = [await page.locator('.dashboard-tabs-scroll').boundingBox(), await notice.boundingBox()];
    assert.ok(box.y > tabs.y + tabs.height, `the notice starts at ${box.y}, the tabs end at ${tabs.y + tabs.height}`);
    assert.ok(box.x >= 0 && box.x + box.width <= 375);
  } finally { await close(); }
});

test('Local mode with the committee of an old room open does not say the session expired', { timeout: 60_000 }, async () => {
  const { page, close } = await open(1440, { openmun_current_comite_id: 'old-room', openmun_current_conf_id: 'old-conf' });
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: /Enmiendas/i }).click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    assert.equal(await page.getByText(/caducad|Sesión no disponible/i).count(), 0);
  } finally { await close(); }
});
