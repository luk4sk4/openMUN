// The home page shows the languages without opening any menu, on a phone and on a computer, in both themes.
//
//   node scripts/language-toggle.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

for (const [width, height, theme] of [[1440, 900, 'dark'], [375, 812, 'light']]) {
  test(`the language is changed from the home page at ${width}px (${theme})`, { timeout: 60_000 }, async () => {
    const context = await app.browser.newContext({ viewport: { width, height }, locale: 'es-ES' });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.addInitScript(themeMode => {
      localStorage.setItem('openmun_legal_accepted_v1', 'true');
      localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode } }));
    }, theme);
    await page.goto(app.url + '/');

    const button = name => page.locator('.language-toggle').getByRole('button', { name, exact: true });
    const shot = async name => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png` }); };
    await button('English').waitFor();
    for (const name of ['Español', 'English']) {
      const box = await button(name).boundingBox();
      assert.ok(box.y + box.height <= height && box.x >= 0 && box.x + box.width <= width, `${name} is in view without scrolling`);
      assert.ok(box.height >= 44, `${name} is ${box.height}px high`);
    }
    assert.equal(await button('Español').getAttribute('aria-pressed'), 'true');
    await shot('es');

    await button('English').click();
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert.equal(await button('English').getAttribute('aria-pressed'), 'true');
    assert.equal(await button('Español').getAttribute('aria-pressed'), 'false');
    // Once the colour change ends, only the chosen language is marked.
    await page.waitForFunction(() => document.getAnimations().every(a => !a.effect?.target?.closest?.('.language-toggle')));
    const border = name => button(name).evaluate(e => getComputedStyle(e).borderTopColor);
    assert.equal(await border('Español'), 'rgba(0, 0, 0, 0)');
    assert.notEqual(await border('English'), 'rgba(0, 0, 0, 0)');
    await shot('en');

    await page.reload();
    await button('English').waitFor();
    assert.equal(await button('English').getAttribute('aria-pressed'), 'true', 'it is remembered');
    await button('Español').press('Enter');
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
    assert.deepEqual(errors, []);
    await context.close();
  });
}
