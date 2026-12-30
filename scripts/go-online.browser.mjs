// Going Online from the chair's panel: a committee without a conference asks before creating one,
// whatever this browser remembers of other conferences, and a chair whose session ended goes back
// into their own conference instead.
//
//   node scripts/go-online.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const COUNTRIES = ['Chile', 'España', 'Kenia'].map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Presente' }));
const QUESTION = '¿Quieres crear una conferencia para pasar a Online?';

async function open({ width = 1440, theme = 'dark', seed = {} } = {}) {
  const context = await app.browser.newContext({ viewport: { width, height: 812 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  const created = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (/conferencias\/registro$/.test(request.url())) created.push(request.postDataJSON()); });
  await page.addInitScript(data => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, { openmun_legal_accepted_v1: 'true', openmun_paises: JSON.stringify(COUNTRIES), ...seed,
    ...(theme === 'light' && { openmun_config: JSON.stringify({ accessibility: { themeMode: 'light' } }) }) });
  await page.goto(app.url + '/');
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
  return { page, errors, created, close: () => context.close(),
    online: () => page.locator('.dashboard-mode-option', { hasText: 'Online' }),
    shot: name => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/online-y-comienzo-${name}-${width}-${theme}.png` }) };
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
// The buttons of the Online window that stick out of it (it scrolls down, never sideways).
const cutButtons = page => page.getByRole('dialog', { name: 'Online' }).evaluate(dialog => {
  const body = [...dialog.children].at(-1);
  const edge = body.getBoundingClientRect().left + body.clientWidth - parseFloat(getComputedStyle(body).paddingRight);
  return [...body.querySelectorAll('button')].filter(b => b.getBoundingClientRect().right > edge + 1).map(b => b.textContent.trim());
});

const remembered = {
  'nothing of a conference': {},
  'a conference looked at before': { openmun_current_conf_id: 'old-conf', openmun_active_conference: '{"id":"old-conf","nombre":"Otra"}' },
  'a room joined before as a delegation': { openmun_current_conf_id: 'old-conf', openmun_current_comite_id: 'old-room',
    openmun_last_room_id: 'OLD-ROOM', openmun_user_role: 'delegate' }
};
for (const [name, seed] of Object.entries(remembered)) {
  test(`without a conference it asks, and creates it only when accepted: ${name}`, { timeout: 60_000 }, async () => {
    const { page, errors, created, online, close } = await open({ seed });
    try {
      await online().click();
      const question = page.getByRole('dialog', { name: QUESTION });
      await question.waitFor();
      await question.getByRole('button', { name: 'Seguir en Local' }).click();
      await question.waitFor({ state: 'detached' });
      assert.equal(await page.getByRole('dialog').count(), 0, 'nothing else opens');
      assert.deepEqual(created, [], 'nothing was created');
      assert.equal(await online().getAttribute('aria-pressed'), 'false');

      await online().click();
      await question.getByRole('button', { name: 'Crear y pasar a Online' }).click();
      await page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
      assert.equal(created.length, 1);
      assert.match(created[0].comite.id, /^mun-/, 'a room of its own');
      assert.equal(created[0].comite.datos_json.paises.length, 3, 'with what was prepared');
      await page.getByText('Claves de este comité online').waitFor();
      // They have just accepted a conference: nothing on the page may say there is none.
      await page.getByText('Estás Online · Conferencia propia').waitFor();
      assert.match(await page.locator('.dashboard-mode-switch').getAttribute('title'), /^Online · Conferencia propia/, 'the bar says it at every width');
      assert.equal(await page.getByText(/sin conferencia/i).count(), 0);

      // Local and back: it is its own conference now, so there is nothing to ask.
      await page.keyboard.press('Escape');
      await page.locator('.dashboard-mode-option', { hasText: 'Local' }).click();
      await page.getByRole('button', { name: 'Pasar a Local', exact: true }).click();
      await page.locator('.dashboard-mode-option[aria-pressed="false"]', { hasText: 'Online' }).waitFor();
      await page.locator('.dashboard-sidebar-toggle').last().click();
      await page.locator('.dashboard-sidebar button', { hasText: 'Online' }).first().click();
      await page.getByText(/Este comité es de una conferencia \(Conferencia propia\)/).waitFor();
      await page.keyboard.press('Escape');
      await online().click();
      await page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
      assert.equal(created.length, 1);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

// A chair of a real conference, on the day after: the browser remembers the committee, the tab's
// session is gone.
async function chairWithoutSession(options) {
  const opened = await open(options);
  const { page } = opened;
  const id = 'real-' + Math.random().toString(36).slice(2, 8);
  await page.evaluate(async ({ id, countries }) => {
    const { default: service } = await import('/src/services/conferenceService.js');
    await service.crearConferencia({ id, nombre: 'Real', pin_admin: 'org-pin-123' });
    await service.verificarAdmin(id, 'org-pin-123');
    await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Consejo Uno', pin_mesa: '654321', datos_json: { nombreComite: 'Consejo Uno', comision: 'Consejo Uno', paises: countries } });
    service.limpiarSesionActiva();
    for (const [key, value] of Object.entries({ openmun_current_conf_id: id, openmun_current_comite_id: id + '-a', openmun_last_room_id: id + '-a',
      openmun_user_role: 'chair', openmun_mesa_activa: 'true' })) localStorage.setItem(key, value);
  }, { id, countries: COUNTRIES });
  opened.created.length = 0;
  await page.reload();
  return { ...opened, id };
}

for (const organizesAnother of [false, true]) test(`a chair whose session ended is not asked to create anything: they go back in with the Chair PIN${organizesAnother
  ? ', also while this tab organizes another conference' : ''}`, { timeout: 60_000 }, async () => {
  const { page, id, errors, created, online, close } = await chairWithoutSession();
  try {
    if (organizesAnother) {
      await page.evaluate(async other => {
        const { default: service } = await import('/src/services/conferenceService.js');
        await service.crearConferencia({ id: other, nombre: 'Propia', pin_admin: 'org-pin-123' });
        await service.verificarAdmin(other, 'org-pin-123');
        localStorage.setItem('openmun_current_conf_id', other);
      }, 'own-' + Math.random().toString(36).slice(2, 8));
      created.length = 0;
    }
    await online().click();
    const modal = page.getByRole('dialog', { name: 'Online' });
    await modal.getByText(/Tu sesión de Mesa caducó o se cerró/).waitFor();
    assert.equal(await page.getByRole('dialog', { name: QUESTION }).count(), 0);
    await modal.getByRole('button', { name: 'Entrar con el PIN de Mesa' }).click();
    assert.equal(await page.locator('.join-room-input').inputValue(), (id + '-a').toUpperCase());
    await page.locator('.join-page input[type="password"]').fill('654321');
    await page.locator('.join-submit').click();
    await page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('openmun_current_comite_id')), id + '-a');
    assert.deepEqual(created, [], 'no second conference');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

for (const width of [1440, 375]) test(`the «not in the room» notice can be closed and comes back when going back in fails again, ${width} px`, { timeout: 60_000 }, async () => {
  const { page, id, errors, online, close } = await chairWithoutSession({ width });
  try {
    await page.evaluate(committee => localStorage.setItem('openmun_sala_en_vivo', committee), id + '-a');
    await page.reload();
    const notice = page.getByRole('alert').filter({ hasText: 'No estás conectado a la sala' });
    const modal = page.getByRole('dialog', { name: 'Online' });
    const tryAgain = async () => {
      await online().click();
      await modal.getByRole('button', { name: 'Entrar con el PIN de Mesa' }).waitFor();
      assert.equal(await page.getByText(/Tu sesión de Mesa caducó o se cerró/).count(), 1, 'the reason is said once');
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'detached' });
      await notice.waitFor();
    };
    await tryAgain();
    assert.ok(await fits(page));
    // On a phone the button goes under the text instead of over it.
    const [text, button] = [await notice.locator('p').last().boundingBox(), await notice.getByRole('button', { name: 'Entrar con el PIN de Mesa' }).boundingBox()];
    assert.ok(text.width > 200 && (button.y >= text.y + text.height || button.x >= text.x + text.width), 'the text is readable');
    await page.waitForTimeout(300);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/aviso-${width}.png` });
    await notice.getByRole('button', { name: 'Cerrar' }).click();
    await notice.waitFor({ state: 'detached' });

    // The way back in is still behind the Online button, and failing again says it again.
    await tryAgain();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a room created here opens again with its own keys, whatever conference this tab organizes', { timeout: 60_000 }, async () => {
  const { page, created, errors, online, close } = await open();
  try {
    await online().click();
    await page.getByRole('button', { name: 'Crear y pasar a Online' }).click();
    await page.getByText('Claves de este comité online').waitFor();
    await page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
    const quick = await page.evaluate(() => localStorage.getItem('openmun_current_comite_id'));
    await page.keyboard.press('Escape');
    await page.locator('.dashboard-mode-option', { hasText: 'Local' }).click();
    await page.getByRole('button', { name: 'Pasar a Local', exact: true }).click();
    await page.locator('.dashboard-mode-option[aria-pressed="false"]', { hasText: 'Online' }).waitFor();
    await page.evaluate(async id => {
      const { default: service } = await import('/src/services/conferenceService.js');
      await service.crearConferencia({ id, nombre: 'Propia', pin_admin: 'org-pin-123' });
      await service.verificarAdmin(id, 'org-pin-123');
      service.guardarSesionActiva({ id, nombre: 'Propia' });
    }, 'own-' + Math.random().toString(36).slice(2, 8));
    created.length = 0;
    await online().click();
    await page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('openmun_current_comite_id')), quick);
    assert.deepEqual(created, []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

for (const width of [1440, 375]) {
  for (const theme of ['dark', 'light']) {
    test(`the question and the way back fit at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
      const first = await open({ width, theme, seed: remembered['a conference looked at before'] });
      try {
        await first.online().click();
        await first.page.getByRole('dialog', { name: QUESTION }).waitFor();
        assert.ok(await fits(first.page));
        await first.page.waitForTimeout(300);
        await first.shot('pregunta');
      } finally { await first.close(); }
      const second = await chairWithoutSession({ width, theme });
      try {
        await second.online().click();
        await second.page.getByRole('button', { name: 'Entrar con el PIN de Mesa' }).waitFor();
        assert.ok(await fits(second.page));
        assert.deepEqual(await cutButtons(second.page), [], 'every button is inside the window');
        await second.page.waitForTimeout(300);
        await second.shot('mesa-caducada');
      } finally { await second.close(); }
    });
  }
}
