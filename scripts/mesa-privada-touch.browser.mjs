// «Mesa privada» on the chairs' own tablet or phone, in both positions: it is entered from the QR code, every
// control can be pressed with a finger, the clock stays in view while scoring, the screen does not turn off
// and the room is still there after a reload or after the device was left aside.
//
//   node scripts/mesa-privada-touch.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

const COUNTRIES = ['Chile', 'España', 'Kenia', 'República Democrática del Congo', 'Estados Unidos', 'Francia', 'China', 'India', 'Brasil']
  .map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Presente' }));
const DEVICES = { 'phone': [375, 667], 'phone on its side': [812, 375], 'tablet': [768, 1024], 'bigger tablet': [820, 1180], 'tablet on its side': [1024, 768] };

let app;
let ana;
let password;
let link;
before(async () => {
  app = await startApp();
  ana = await openPerson(app, { ...LOCAL, openmun_paises: COUNTRIES, openmun_oradores: COUNTRIES.slice(0, 7).map(p => ({ id: `o-${p.id}`, nombre: p.nombre, bandera: '' })) });
  await ana.page.locator('.dashboard-mode-option', { hasText: 'Online' }).click();
  await ana.page.getByRole('button', { name: 'Crear y pasar a Online' }).click();
  await ana.until(() => localStorage.getItem('openmun_secret_pass') && localStorage.getItem('openmun_current_conf_id'));
  await ana.page.waitForFunction(async () => (await import('/src/services/liveRoom.js')).default.connected);
  password = await ana.page.evaluate(() => localStorage.getItem('openmun_secret_pass'));
  link = `${app.url}/?room=${encodeURIComponent(await live(ana, 'room => room.roomId'))}&role=secretariat`;
});
after(async () => { await ana?.close(); await app?.close(); });

async function enter([width, height]) {
  const context = await app.browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.errors = [];
  page.sockets = 0;
  page.on('pageerror', error => page.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') page.errors.push(message.text()); });
  page.on('websocket', socket => { if (socket.url().includes('socket.io')) page.sockets++; });
  await page.addInitScript(() => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    window.locks = [];
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      const lock = { released: false, release: async () => { lock.released = true; } };
      window.locks.push(lock);
      return lock;
    } } });
  });
  await page.goto(link);
  assert.equal(await page.locator('.join-role', { hasText: 'Mesa privada' }).getAttribute('aria-checked'), 'true', 'the code already chooses the role');
  assert.deepEqual(await problems(page), [], 'the page it enters from');
  await page.locator('.join-page input[type="password"]').fill(password);
  await page.locator('.join-submit').tap();
  await page.locator('.mesa-debate').waitFor();
  return page;
}
const tab = (page, name) => page.locator('.dashboard-tabs-scroll button', { hasText: name });
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name.replaceAll(' ', '-')}.png` });
const box = locator => locator.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });

// What a finger cannot press, a field that makes iOS zoom, or a page that scrolls sideways.
const problems = page => page.evaluate(() => {
  const found = [];
  const name = e => (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.className).trim().slice(0, 40);
  for (const e of document.querySelectorAll(':is(.join-page, .secretariat-shell) :is(button, input, select, textarea, [role="button"])')) {
    const r = e.getBoundingClientRect();
    const field = e.matches('input, select, textarea') && !e.matches('[type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"]');
    if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden' || e.matches('[type="checkbox"], [type="radio"], [type="file"], [type="range"]')) continue;
    if (r.height < 39.5 || r.width < 37.5) found.push(`${name(e)}: ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (field && parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`${name(e)}: letters of ${getComputedStyle(e).fontSize}`);
  }
  if (document.documentElement.scrollWidth > innerWidth) found.push('scrolls sideways');
  return [...new Set(found)];
});

for (const [device, size] of Object.entries(DEVICES)) {
  test(`${device}: every tab can be used with a finger`, { timeout: 90_000 }, async () => {
    const page = await enter(size);
    try {
      assert.equal(await page.evaluate(() => scrollY), 0, 'it opens at the top, not where the entry form was');
      for (const name of ['Debate', 'Puntuación', 'Solicitudes', 'Mensajes', 'Votación', 'Comité']) {
        await tab(page, name).tap();
        await page.locator('[aria-current="page"]', { hasText: name }).waitFor();
        const parts = page.locator('main > .secretariat-inbox-tabs button');
        for (let i = 0; i < Math.max(1, await parts.count()); i++) {
          if (await parts.count()) await parts.nth(i).tap();
          await page.waitForTimeout(150);
          assert.deepEqual(await problems(page), [], `${name}, part ${i + 1}`);
          // A finger gets no tooltip: a vote with reservations says so in words.
          const reservations = page.locator('.vote-rights-label').first();
          if (await reservations.isVisible()) assert.ok(await reservations.evaluate(e => e.getBoundingClientRect().width) > 20, 'only an icon');
        }
      }
      // A finger near the right edge does not bring the menu out; its button does.
      const menu = page.locator('.dashboard-sidebar');
      await page.touchscreen.tap(size[0] - 3, size[1] - 40);
      await page.waitForTimeout(300);
      assert.equal(await menu.isVisible(), false, 'the menu came out by itself');
      await page.locator('.dashboard-sidebar-toggle').tap();
      await menu.getByRole('button', { name: 'Crisis' }).tap();
      await page.locator('.mesa-crisis .crisis-root').waitFor();
      assert.deepEqual(await problems(page), [], 'Crisis');
      assert.deepEqual(page.errors, []);
    } finally { await page.context().close(); }
  });

  test(`${device}: the clock and the last thing done stay in view while scoring`, { timeout: 60_000 }, async () => {
    const page = await enter(size);
    try {
      const parts = page.locator('.mesa-debate-partes button');
      const one = await parts.first().isVisible(); // one thing at a time, on a phone
      assert.equal(one, device.startsWith('phone'));
      await shot(page, `${device}-speakers`);
      if (one) await parts.nth(1).tap();
      const clock = page.locator('.secretariat-debate-timer-bar');
      // Nothing of the clock on top of something else.
      const pieces = await clock.evaluate(e => [...e.querySelectorAll('button, [role="timer"], .secretariat-timer-speaker-name')]
        .map(x => { const r = x.getBoundingClientRect(); return { is: x.innerText || x.ariaLabel, l: r.left, r: r.right, t: r.top, b: r.bottom }; }).filter(x => x.r > x.l));
      for (const a of pieces) for (const b of pieces) if (a !== b) assert.ok(a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1, `«${a.is}» and «${b.is}» overlap`);

      await page.waitForTimeout(1500); // a tap right after the speaker changes is not counted, on purpose
      await page.locator('.pt-tick', { hasText: 'POI hecho' }).tap();
      await page.locator('.pt-panel-pie button', { hasText: 'Deshacer' }).waitFor();
      const last = page.locator('.mesa-debate textarea').last();
      await last.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await shot(page, `${device}-scoring`);
      const [timer, footer] = [await box(clock), await box(page.locator('.pt-panel-pie'))];
      assert.ok(timer.top >= -1 && timer.bottom <= size[1], `the clock is at ${timer.top}`);
      assert.ok(footer.top > timer.bottom && footer.bottom <= size[1] + 1, `the footer is at ${footer.top}-${footer.bottom}`);
      await page.locator('.pt-panel-pie button', { hasText: 'Deshacer' }).tap();
      await page.locator('.pt-panel-pie button', { hasText: 'Deshacer' }).waitFor({ state: 'detached' });
      assert.deepEqual(page.errors, []);
    } finally { await page.context().close(); }
  });
}

test('the screen stays on, and the room is there after a reload and after leaving the device aside', { timeout: 60_000 }, async () => {
  const page = await enter(DEVICES.tablet);
  try {
    const awake = () => page.evaluate(() => window.locks.filter(lock => !lock.released).length);
    assert.equal(await awake(), 1, 'the screen can turn off');
    // The system takes it back when the page is hidden: it is asked for again on return.
    await page.evaluate(() => { window.locks.forEach(lock => { lock.released = true; }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => window.locks.some(lock => !lock.released));

    await page.reload();
    await tab(page, 'Solicitudes').waitFor();
    // Hours later: the last ping is overdue, so the connection is made again at once.
    const before = page.sockets;
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 600_000;
      document.dispatchEvent(new Event('visibilitychange'));
      setTimeout(() => { Date.now = now; }, 50);
    });
    await page.waitForTimeout(3000);
    assert.equal(page.sockets, before + 1, 'it kept a dead connection');
    await ana.page.evaluate(() => window.sesion().removerOrador('o-p6'));
    await page.locator('.mesa-cola li', { hasText: 'China' }).waitFor({ state: 'detached' });
    // A look at another app for a moment does not touch a good connection.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(1500);
    assert.equal(page.sockets, before + 1);

    await page.locator('.dashboard-back-btn').tap();
    await page.getByRole('button', { name: /Modo Mesa/ }).first().tap();
    await page.waitForFunction(() => window.locks.every(lock => lock.released));
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});

test('the Mesa shows the code for its tablet, without the password in it', { timeout: 60_000 }, async () => {
  const section = ana.page.locator('.live-section', { has: ana.page.locator('#live-private-title') });
  if (!await section.isVisible()) await ana.page.evaluate(() => window.dispatchEvent(new CustomEvent('openmun_open_live_room')));
  await section.getByText('En una tablet o un móvil').first().waitFor();
  await section.locator('.live-qr svg').waitFor();
  await section.scrollIntoViewIfNeeded();
  await shot(ana.page, 'qr');
  assert.ok(!link.includes(password));
  await section.getByRole('button', { name: 'Ver la contraseña' }).click();
  await ana.page.waitForFunction(p => [...document.querySelectorAll('[role="dialog"] input')].some(i => i.type === 'text' && i.value === p), password);
  assert.deepEqual(ana.errors, []);
});

test('the zoomed map follows the finger', { timeout: 60_000 }, async () => {
  const page = await enter(DEVICES.tablet);
  try {
    await tab(page, 'Votación').tap();
    await page.locator('main > .secretariat-inbox-tabs button', { hasText: 'Mapa' }).tap();
    const map = page.locator('svg:has(> g[transform^="translate("])');
    for (let i = 0; i < 3; i++) await page.locator('button[title="Acercar"], button[title*="oom"]').first().tap();
    const moved = () => map.locator('> g[transform^="translate("]').first().getAttribute('transform');
    const before = await moved();
    assert.doesNotMatch(before, /scale\(1\)/, 'it is not zoomed');
    await map.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await map.boundingBox();
    const from = { x: x + width / 2, y: y + Math.min(height, 400) / 2 };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, dx) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from.x + dx, y: from.y + dx / 2 }] });
    await touch('touchStart', 0);
    for (const dx of [20, 50, 90]) await touch('touchMove', dx);
    await touch('touchEnd');
    await page.waitForFunction(was => document.querySelector('svg > g[transform^="translate("]').getAttribute('transform') !== was, before);
    assert.match(await moved(), /translate\(90(\.\d+)?, 45/);
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});
