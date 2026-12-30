// The built app as a visitor gets it: a light first load without the Word, PDF and Excel engines,
// one language file, and a page that still opens with no network.
//
//   node scripts/first-load.browser.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { after, before, test } from 'node:test';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { SEARCH_PAGES, SITE } from './support/search-pages.mjs';

const BUDGET_KB = 420; // JS and CSS, gzip. It takes 387 KB; it was 913 KB with the document engines and both languages.
const outDir = mkdtempSync(join(tmpdir(), 'openmun-build-'));
let server;
let browser;
let url;
before(async () => {
  // What visitors get. The shared runner's dev server leaves 'development' here, and React's
  // development build weighs 73 KB more.
  process.env.NODE_ENV = 'production';
  process.env.VITE_MAINTENANCE = 'false';
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true, reportCompressedSize: false } });
  server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
  url = server.resolvedUrls.local[0].replace('127.0.0.1', 'localhost');
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
  rmSync(outDir, { recursive: true, force: true });
});

test('the first load is light and brings one language', { timeout: 60_000 }, async () => {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-ES' });
  const page = await context.newPage();
  const files = new Map();
  page.on('response', async response => {
    const path = new URL(response.url()).pathname;
    if (/\.(js|css)$/.test(path)) files.set(path, response.body().then(body => gzipSync(body).length));
  });
  await page.goto(url);
  await page.locator('h1, .dashboard-tabs-scroll').first().waitFor();
  await page.waitForLoadState('networkidle');
  const names = [...files.keys()];
  assert.deepEqual(names.filter(name => /engine-/.test(name)), [], 'no document engine to open the page');
  assert.equal(names.filter(name => /\/(es|en)-/.test(name)).length, 1, 'one language');
  const kb = (await Promise.all(files.values())).reduce((a, b) => a + b, 0) / 1024;
  console.log(`first load: ${Math.round(kb)} KB gzip in ${names.length} files`);
  assert.ok(kb < BUDGET_KB, `${Math.round(kb)} KB is over the ${BUDGET_KB} KB budget`);
  await context.close();
});

test('changing the language downloads it, applies it and remembers it', { timeout: 60_000 }, async () => {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(url);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'es');
  await page.locator('select').filter({ has: page.locator('option[value="en"]') }).first().selectOption('en');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await context.close();
});

test('after one visit the page opens with no network', { timeout: 60_000 }, async () => {
  const context = await browser.newContext({ locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  // The ready-made committees are not in the first load, but they are kept for later.
  await page.locator('.dashboard-tabs-scroll button').first().click();
  await page.locator('.committee-templates button', { hasText: 'Congreso de los Diputados' }).waitFor();
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
  await page.locator('.timer-readout-digits').first().waitFor();
  await context.close();
});

test('the pages in the sitemap read as themselves without JavaScript, and open the app with it', { timeout: 60_000 }, async () => {
  const plain = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 375, height: 800 } });
  const app = await browser.newContext({ serviceWorkers: 'block', locale: 'es-ES' });
  await app.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
  const reader = await plain.newPage();
  const visitor = await app.newPage();
  const errors = [];
  visitor.on('pageerror', error => errors.push(error.message));
  for (const { path } of SEARCH_PAGES) {
    await reader.goto(url + path.slice(1));
    assert.equal(await reader.locator('link[rel="canonical"]').getAttribute('href'), SITE + path);
    assert.equal(await reader.locator('.om-pre h1').count(), 1);
    assert.ok(await reader.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} overflows at 375 px`);
    await visitor.goto(url + path.slice(1));
    await visitor.locator('.om-pre').waitFor({ state: 'detached' });
    await visitor.waitForFunction(href => document.querySelector('link[rel="canonical"]').href === href, SITE + path);
  }
  assert.deepEqual(errors, []);
  await plain.close();
  await app.close();
});
