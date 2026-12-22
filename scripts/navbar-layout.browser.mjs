// The chair's top bar at every common width: the committee tabs must never run under the
// Local | Online switch and the buttons beside it, and the page must not scroll sideways.
//
//   node scripts/navbar-layout.browser.mjs
//
// Starts the development backend (in-memory database) and Vite on free ports, opens a committee
// tab in Chromium and measures the bar in Local, then Online («Online · Sin conferencia · 1», the
// widest state), each with and without the widgets toggle.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const WIDTHS = [375, 768, 1024, 1280, 1366, 1440, 1536, 1600, 1920];

const freePort = () => new Promise((resolve, reject) => {
  const probe = createNetServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

const [apiPort, webPort] = [await freePort(), await freePort()];
const backend = spawn(process.execPath, ['backend/luax/scripts/dev.js'], {
  env: { ...process.env, PORT: String(apiPort), ALLOWED_ORIGINS: `http://localhost:${webPort},http://127.0.0.1:${webPort}` },
  stdio: ['ignore', 'pipe', 'inherit']
});
await new Promise((resolve, reject) => {
  backend.once('exit', code => reject(new Error(`Development backend exited with code ${code}`)));
  backend.stdout.on('data', chunk => { if (String(chunk).includes('development backend on')) resolve(); });
});

process.env.VITE_MAINTENANCE = 'false';
process.env.VITE_LUAX_API_URL = `http://127.0.0.1:${apiPort}`;
const server = await createServer({ server: { port: webPort, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const failures = [];

const measure = (page) => page.evaluate(() => {
  const tabs = document.querySelector('.dashboard-tabs-scroll').getBoundingClientRect();
  const right = document.querySelector('.dashboard-toolbar-right').getBoundingClientRect();
  const sw = document.querySelector('.dashboard-mode-switch');
  return {
    // On phones the tabs drop to their own row; side by side they must not meet.
    overlap: tabs.bottom > right.top && tabs.top < right.bottom ? Math.round(tabs.right - right.left) : 0,
    clipped: [sw, ...sw.querySelectorAll('button')].some(el => el.scrollWidth > el.clientWidth + 1),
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
      if (m.clipped) failures.push(`${label}: the Local | Online switch is clipped`);
      if (m.offScreen > 0) failures.push(`${label}: the right-hand controls leave the screen by ${m.offScreen}px`);
      if (m.sideScroll > 0) failures.push(`${label}: the page scrolls sideways by ${m.sideScroll}px`);
    }
  }
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } });
  await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
  await page.goto(`http://localhost:${webPort}/`);
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
  // The tab's loading skeletons are measured out: only the finished bar counts.
  await page.waitForFunction(() => !document.querySelector('.skeleton-base'));
  await checkWidths(page, 'Local');

  await page.locator('.dashboard-mode-option', { hasText: 'Online' }).click();
  await page.locator('.dashboard-mode-count').waitFor({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  await checkWidths(page, 'Online');

  assert.deepEqual(failures, [], failures.join('\n'));
  console.log(`Navbar layout: tabs and Local | Online switch fit at ${WIDTHS.join(', ')} px, Local and Online, with and without widgets`);
} finally {
  await browser.close();
  await server.close();
  backend.kill();
}
