// Every dialog of the chair's panel with the keyboard only: focus goes in, Tab stays in, Escape
// closes the one on top, and focus returns to the button that opened it.
//
//   node scripts/dialogs.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
let page;
const errors = [];
before(async () => {
  app = await startApp();
  page = await (await app.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' })).newPage();
  page.setDefaultTimeout(10_000);
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    localStorage.setItem('openmun_paises', JSON.stringify([{ id: 'p1', nombre: 'Francia', bandera: '🇫🇷', estatus: 'Presente' }]));
  });
  await page.goto(app.url + '/');
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
  await page.waitForFunction(() => !document.querySelector('.skeleton-base'));
});
after(() => app?.close());

const dialogs = () => page.locator('[role="dialog"][aria-modal="true"]');
const inside = () => page.evaluate(() => [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1)?.contains(document.activeElement));

// Opens with the keyboard, goes round with Tab, closes with Escape.
async function walk(open, opener) {
  await open();
  await dialogs().first().waitFor();
  await page.waitForTimeout(80); // some dialogs move focus to their search field right after opening
  assert.ok(await inside(), 'focus did not enter the dialog');
  assert.ok(await dialogs().first().evaluate(el => Boolean(el.getAttribute('aria-label') || document.getElementById(el.getAttribute('aria-labelledby'))?.textContent)), 'the dialog has no name');
  for (const key of ['Shift+Tab', 'Tab', 'Tab', 'Tab']) {
    await page.keyboard.press(key);
    assert.ok(await inside(), `${key} left the dialog`);
  }
  const total = await dialogs().first().locator('button, input, select, textarea, a[href]').count();
  for (let i = 0; i < Math.min(total + 2, 60); i++) await page.keyboard.press('Tab');
  assert.ok(await inside(), 'Tab left the dialog');
  await page.keyboard.press('Escape');
  await dialogs().first().waitFor({ state: 'detached' });
  if (opener) assert.ok(await opener.evaluate(el => el === document.activeElement), 'focus did not return');
}

const menu = () => page.locator('.dashboard-sidebar-toggle').last();
const fromMenu = name => async () => {
  await menu().focus();
  await page.keyboard.press('Enter');
  const button = page.locator('.dashboard-sidebar button', { hasText: name }).first();
  await button.focus();
  await page.keyboard.press('Enter');
};

test('command palette', { timeout: 60_000 }, async () => {
  await menu().focus();
  await walk(() => page.keyboard.press('Control+k'), menu());
});
test('add a delegation', { timeout: 60_000 }, async () => {
  await menu().focus();
  await walk(() => page.keyboard.press('a'), menu());
});
for (const name of ['Online', 'Mensajería', 'Documentos']) {
  test(`menu: ${name}`, { timeout: 60_000 }, async () => {
    await walk(fromMenu(name), menu());
    await page.waitForTimeout(250); // the panel slides away
    assert.ok(await page.locator('.dashboard-sidebar').evaluate(el => el.getBoundingClientRect().left >= innerWidth - 8), 'the menu stayed on screen');
  });
}
test('appearance and accessibility', { timeout: 60_000 }, () => walk(async () => {
  await menu().click();
  await page.locator('.dashboard-utilities button').last().press('Enter');
}));

test('every button and field uses the font of the page', async () => {
  const other = await page.evaluate(() => {
    const own = getComputedStyle(document.body).fontFamily;
    return [...document.querySelectorAll('button, select, textarea, input')].filter(el => {
      const font = getComputedStyle(el).fontFamily;
      return font !== own && !/mono/i.test(font);
    }).map(el => el.innerText || el.placeholder || el.className);
  });
  assert.deepEqual(other, []);
});

test('no errors in the console', () => assert.deepEqual(errors, []));
