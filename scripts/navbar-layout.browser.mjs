// The chair's top bar at every common width: the committee tabs must never run under the
// Local | Online switch and the buttons beside it, and the page must not scroll sideways.
//
//   node scripts/navbar-layout.browser.mjs
//
// Opens a committee tab in Chromium and measures the bar in Local, then Online («Online · Conferencia propia · 1», the
// widest state), each with and without the widgets toggle, and with the dyslexia font, whose letters are wider.
import assert from 'node:assert/strict';
import { startApp } from './support/app.mjs';

const WIDTHS = [375, 768, 1024, 1280, 1366, 1440, 1536, 1600, 1920];

const app = await startApp();
const failures = [];

const measure = (page) => page.evaluate(() => {
  const tabs = document.querySelector('.dashboard-tabs-scroll').getBoundingClientRect();
  const right = document.querySelector('.dashboard-toolbar-right').getBoundingClientRect();
  const sw = document.querySelector('.dashboard-mode-switch');
  return {
    // On phones the tabs drop to their own row; side by side they must not meet.
    overlap: tabs.bottom > right.top && tabs.top < right.bottom ? Math.round(tabs.right - right.left) : 0,
    // From 1440 px the seven tabs fit whole, whatever the name of the conference.
    cut: innerWidth >= 1440 && !document.querySelector('.dashboard-modulation[aria-checked=true]') ? (el => el.scrollWidth - el.clientWidth)(document.querySelector('.dashboard-tabs-scroll')) : 0,
    clipped: [sw, ...sw.querySelectorAll('button')].some(el => el.scrollWidth > el.clientWidth + 1),
    // The bar of the committee ends in «Puntuar» and «Pantalla completa»: nothing may leave it by the right.
    barCut: innerWidth >= 1024 ? (el => el.scrollWidth - el.clientWidth)(document.querySelector('.dashboard-committee-context')) : 0,
    offScreen: Math.round(right.right - document.documentElement.clientWidth),
    sideScroll: document.documentElement.scrollWidth - window.innerWidth
  };
});

async function checkWidths(page, state) {
  for (const modular of [false, true]) {
    const toggle = page.locator('.dashboard-modulation');
    // A toast («Comité online») may sit over the toggle; the click goes to the toggle itself.
    if ((await toggle.getAttribute('aria-checked')) !== String(modular)) await toggle.dispatchEvent('click');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      const m = await measure(page);
      const label = `${state}, ${width}px${modular ? ', widgets' : ''}`;
      if (m.overlap > 0) failures.push(`${label}: the tabs run ${m.overlap}px under the Local | Online switch`);
      if (m.cut > 1) failures.push(`${label}: the tabs are cut by ${m.cut}px`);
      if (m.barCut > 1) failures.push(`${label}: the bar of the committee is cut by ${m.barCut}px`);
      if (m.clipped) failures.push(`${label}: the Local | Online switch is clipped`);
      if (m.offScreen > 0) failures.push(`${label}: the right-hand controls leave the screen by ${m.offScreen}px`);
      if (m.sideScroll > 0) failures.push(`${label}: the page scrolls sideways by ${m.sideScroll}px`);
    }
  }
}

try {
  const page = await app.browser.newPage({ viewport: { width: 1440, height: 800 }, locale: 'es-ES' });
  await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
  await page.goto(app.url + '/');
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
  // The tab's loading skeletons are measured out: only the finished bar counts.
  await page.waitForFunction(() => !document.querySelector('.skeleton-base'));
  await checkWidths(page, 'Local');

  await page.locator('.dashboard-mode-option', { hasText: 'Online' }).click();
  await page.getByRole('button', { name: 'Crear y pasar a Online' }).click();
  await page.locator('.dashboard-mode-count').waitFor({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  await checkWidths(page, 'Online');
  await page.evaluate(() => { document.querySelector('.dashboard-mode-detail').textContent = '· Conferencia «Modelo de Naciones Unidas de Madrid»'; });
  await checkWidths(page, 'Online in a conference');

  await page.evaluate(() => {
    localStorage.setItem('openmun_config', JSON.stringify({ ...JSON.parse(localStorage.getItem('openmun_config')), accessibility: { ...JSON.parse(localStorage.getItem('openmun_config')).accessibility, dyslexiaMode: true } }));
  });
  await page.reload();
  await page.locator('html.dyslexia-mode').waitFor();
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
  await page.waitForFunction(() => !document.querySelector('.skeleton-base'));
  await page.evaluate(() => {
    document.querySelector('.dashboard-committee-name > span').textContent = 'Consejo de Seguridad';
    document.querySelector('.dashboard-agenda > span').textContent = 'El agua como causa de conflicto';
    return document.fonts.ready;
  });
  await checkWidths(page, 'Dyslexia font');

  assert.deepEqual(failures, [], failures.join('\n'));
  console.log(`Navbar layout: tabs and Local | Online switch fit at ${WIDTHS.join(', ')} px, Local and Online, with and without widgets`);
} finally {
  await app.close();
}
