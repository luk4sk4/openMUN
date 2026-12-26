// The chair's tabs on a phone (375 px): nothing overlaps or leaves the screen, the running clock
// comes before the lists, and the tab bar shows that it holds more.
//
//   node scripts/phone-layout.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

const COUNTRIES = ['Argelia', 'China', 'Estados Unidos', 'República Democrática del Congo'].map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '🏳️', estatus: i % 2 ? 'Presente y Votando' : 'Presente' }));
let app;
let page;
before(async () => {
  app = await startApp();
  page = await (await app.browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, locale: 'es-ES' })).newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(paises => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    localStorage.setItem('openmun_paises', JSON.stringify(paises));
    localStorage.setItem('openmun_oradores', JSON.stringify(paises.map(p => ({ id: 'o' + p.id, nombre: p.nombre, bandera: p.bandera }))));
  }, COUNTRIES);
  await page.goto(app.url + '/');
});
after(() => app?.close());
const openTab = async name => {
  await page.locator('.dashboard-tabs-scroll button', { hasText: name }).click();
  await page.waitForFunction(() => !document.querySelector('.skeleton-base'));
};

test('voting: the buttons are under the delegation, whole and easy to press', { timeout: 60_000 }, async () => {
  await openTab('Votación');
  const rows = page.locator('.vote-row');
  assert.equal(await rows.count(), COUNTRIES.length);
  for (const row of await rows.all()) {
    const [name, buttons] = await row.evaluate(el => [el.children[0], ...el.querySelectorAll('.vote-buttons > button')]
      .map(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, clipped: e.scrollWidth > e.clientWidth + 1 }; }))
      .then(([first, ...rest]) => [first, rest]);
    assert.equal(buttons.length, 5);
    for (const b of buttons) {
      assert.ok(b.top >= name.bottom - 1, 'a button covers the name');
      assert.ok(b.left >= 0 && b.right <= 375 && !b.clipped, 'a button leaves the screen');
      assert.ok(b.height >= 36, `a button is ${b.height}px high`);
    }
  }
  await rows.first().getByRole('button', { name: 'A Favor', exact: true }).click();
  assert.equal(await rows.first().getByRole('button', { name: 'A Favor', exact: true }).getAttribute('aria-pressed'), 'true');
});

test('GSL: the clock comes before the speakers list', { timeout: 60_000 }, async () => {
  await openTab('GSL');
  const top = id => page.locator(`[data-widget="${id}"]`).evaluate(e => e.getBoundingClientRect().top);
  assert.ok(await top('cronometro_principal') < await top('lista_oradores'));
});

test('the bars take a quarter of the screen, and only the tabs stay when the page goes down', { timeout: 60_000 }, async () => {
  await openTab('GSL');
  const bottom = selector => page.locator(selector).evaluate(e => e.getBoundingClientRect().bottom);
  assert.ok(await bottom('.dashboard-committee-context') <= 220, `the bars end at ${await bottom('.dashboard-committee-context')}`);
  await page.evaluate(() => window.scrollTo(0, 300));
  assert.ok(await bottom('.dashboard-committee-context') <= 0);
  assert.ok(await bottom('.dashboard-tabs-scroll') > 90, 'the tabs are still there');
  await page.evaluate(() => window.scrollTo(0, 0));
});

test('the tab bar says there is more, and no tab scrolls the page sideways', { timeout: 60_000 }, async () => {
  await openTab('Comienzo');
  const bar = page.locator('.dashboard-tabs-scroll');
  assert.equal(await bar.getAttribute('data-more'), 'end');
  for (const name of ['GSL', 'Debate', 'Votación', 'Enmiendas', 'Info', 'Crisis']) {
    await openTab(name);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, name);
  }
  assert.equal(await bar.getAttribute('data-more'), 'start');
});

test('while a tab loads, its placeholders fit the screen', { timeout: 60_000 }, async () => {
  const slow = await page.context().newPage();
  slow.setDefaultTimeout(10_000);
  await slow.goto(app.url + '/');
  await slow.locator('.dashboard-tabs-scroll button').first().waitFor();
  await slow.route(/components\/widgets\/(?!Widget)/, () => {}); // the widgets never arrive
  for (const name of ['GSL', 'Debate', 'Info']) {
    await slow.locator('.dashboard-tabs-scroll button', { hasText: name }).click();
    await slow.locator('.skeleton-base').first().waitFor();
    assert.ok(await slow.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, name);
  }
  await slow.close();
});
