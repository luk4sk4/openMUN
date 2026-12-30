// The conference panel in a real page: what the server refuses is said where the person is, and
// nothing they did is lost in silence.
//
//   node scripts/conference-panel.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const COUNTRIES = ['Chile', 'España', 'Kenia'].map((nombre, i) => ({ id: `p${i}`, nombre, estatus: 'Presente' }));

// A conference made through the page's own service, so its organizer session is in this tab.
async function panel(mode, { signedIn = true, teams = [] } = {}) {
  const context = await app.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => { errors.push('native dialog: ' + dialog.message()); dialog.dismiss(); });
  await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
  // Refuse one action of the gateway: refuse.action = 'committee.update'.
  const refuse = { action: null, calls: [] };
  await page.routeWebSocket(/socket\.io/, socket => {
    const server = socket.connectToServer();
    const refused = new Set();
    socket.onMessage(message => {
      const call = /^42(\d+)\["rpc",\{"action":"([\w.]+)"/.exec(String(message));
      if (call) refuse.calls.push(call[2]);
      if (call && refuse.action === call[2]) refused.add(call[1]);
      server.send(message);
    });
    server.onMessage(message => {
      const answer = /^43(\d+)\[/.exec(String(message));
      socket.send(answer && refused.delete(answer[1])
        ? `43${answer[1]}[${JSON.stringify({ ok: false, status: 503, error: 'Sin conexión con el servidor' })}]` : message);
    });
  });
  await page.goto(app.url + '/');
  const id = 'panel-' + Math.random().toString(36).slice(2, 8);
  await page.evaluate(async ({ id, countries, signedIn, mode }) => {
    const { default: service } = await import('/src/services/conferenceService.js');
    await service.crearConferencia({ id, nombre: 'Panel', pin_admin: 'org-pin-123' });
    await service.verificarAdmin(id, 'org-pin-123');
    await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Consejo Uno', datos_json: { nombreComite: 'Consejo Uno', comision: 'Consejo Uno', paises: countries } });
    await service.crearTareaChecklist(id, { titulo: 'Llevar placas' });
    if (!signedIn) service.limpiarSesionActiva();
    window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId: id, mode } }));
  }, { id, countries: COUNTRIES.map((country, i) => ({ ...country, equipo: teams[i] })), signedIn, mode });
  await page.locator('main').getByText('Consejo Uno').first().waitFor({ state: 'attached' });
  return { page, id, errors, refuse, close: () => context.close() };
}

test('entering as chair a committee without a PIN says why it is not possible', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await panel('explore', { signedIn: false });
  try {
    await page.getByRole('button', { name: 'Entrar como Mesa' }).first().click();
    await page.getByText('Este comité no tiene PIN de Mesa').waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the committee editor takes a dropped list and can be closed when saving fails', { timeout: 60_000 }, async () => {
  const { page, errors, refuse, close } = await panel('admin');
  try {
    const save = page.getByRole('button', { name: 'Guardar Cambios' });
    const shut = () => page.locator('button:has(svg.lucide-x):not([role=region] *)').last().click();
    await page.getByRole('button', { name: 'Preparar comité' }).first().click();
    await save.waitFor();
    await shut();
    await save.waitFor({ state: 'detached' });
    assert.ok(!refuse.calls.includes('committee.update'), 'nothing changed, nothing saved');

    await page.getByRole('button', { name: 'Preparar comité' }).first().click();
    const file = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(['Italia\nGrecia\n'], 'paises.csv'));
      return data;
    });
    await save.dispatchEvent('drop', { dataTransfer: file });
    await page.getByText('Se importaron 2 delegaciones').waitFor();
    refuse.action = 'committee.update';
    await shut();
    await page.getByRole('button', { name: 'Cerrar sin guardar' }).click();
    await save.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the committee editor counts the topics as they are written and closes with Escape', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await panel('admin');
  try {
    await page.getByRole('button', { name: 'Preparar comité' }).first().click();
    const editor = page.getByRole('dialog', { name: 'Consejo Uno' });
    await editor.getByText('0 temas', { exact: true }).waitFor();
    const topic = editor.getByRole('textbox', { name: 'Añadir Punto de Agenda' });
    await topic.fill('Acceso al agua');
    await topic.press('Enter');
    await editor.getByText('1 tema', { exact: true }).waitFor();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/committee-editor.png` });
    await editor.getByRole('button', { name: /Ajustes/ }).last().click();
    await editor.getByText('Sin PIN, este comité solo puede abrirlo la organización.').waitFor();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/committee-settings.png` });
    await editor.getByRole('button', { name: 'Guardar y cerrar ventana' }).waitFor();
    await page.keyboard.press('Escape');
    await editor.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('checklist tasks are checkboxes for the keyboard, and a refused change says why', { timeout: 60_000 }, async () => {
  const { page, errors, refuse, close } = await panel('staff');
  try {
    const task = page.getByRole('checkbox', { name: /Llevar placas/ });
    await task.focus();
    await page.keyboard.press('Space');
    await page.locator('[role=checkbox][aria-checked=true]').waitFor();
    refuse.action = 'checklist.toggle';
    await page.keyboard.press('Space');
    await page.getByRole('region', { name: 'Notificaciones' }).getByText(/conexi/).waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a delegate picks their delegation with the keyboard', { timeout: 60_000 }, async () => {
  const { page, id, close } = await panel('explore', { signedIn: false });
  try {
    await page.goto(`${app.url}/?mode=join&room=${id}-a`);
    await page.locator('.join-role', { hasText: 'Delega' }).click();
    await page.locator('.join-submit').click();
    const chile = page.getByRole('button', { name: /Chile/ });
    await chile.focus();
    await page.keyboard.press('Enter');
    await page.locator('button[aria-pressed=true]', { hasText: 'Chile' }).waitFor();
    await page.keyboard.press('Enter');
    await page.getByText('Debate en Vivo').first().waitFor();
  } finally { await close(); }
});

test('a committee that cannot be opened is told in a notice, not in an alert box', { timeout: 60_000 }, async () => {
  const { page, errors, refuse, close } = await panel('admin');
  try {
    refuse.action = 'committee.get';
    await page.getByRole('button', { name: 'Preparar comité' }).first().click();
    await page.getByRole('region', { name: 'Notificaciones' }).getByText(/Error al cargar el comité: No hay conexión/).first().waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a faculty advisor opens their team, and only it, on their own computer', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await panel('admin', { teams: ['Blue School', 'Red School', 'Red School'] });
  const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  // The advisor's own computer: another browser profile, with nothing of the organizer's.
  const own = await app.browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'es-ES' });
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: /Faculty Advisors/ }).first().click();
    const button = page.getByRole('button', { name: 'Acceso de Faculty' }).first();
    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Acceso de Faculty' });
    await dialog.getByText('Sin acceso todavía').first().waitFor();
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'the window takes the focus');
    await shot(page, 'faculty-empty');
    await dialog.getByRole('button', { name: 'Crear código para Blue School' }).click();
    await dialog.getByRole('button', { name: 'Copiar el código de Faculty Blue School' }).click();
    await dialog.getByText('Copiado').first().waitFor();
    await shot(page, 'faculty-code');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /Equipo: Blue School/);
    const link = /https?:\S+/.exec(text)[0];

    const advisor = await own.newPage();
    advisor.setDefaultTimeout(10_000);
    advisor.on('pageerror', error => errors.push('advisor: ' + error.message));
    await advisor.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
    await advisor.goto(link);
    assert.match(await advisor.locator('#personal-code-input').inputValue(), /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    assert.ok(!advisor.url().includes('codigo='), 'the code leaves the address bar');
    await advisor.locator('#personal-code-input + button').click();
    await advisor.getByText('Chile').first().waitFor();
    const seen = await advisor.locator('main').innerText();
    assert.match(seen, /Blue School/);
    assert.doesNotMatch(seen, /Red School|España|Kenia/, 'nothing of another team');
    assert.ok(await advisor.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    await shot(advisor, 'faculty-advisor');

    // The organization takes the access back: the advisor is out at once and the code is dead.
    await dialog.getByRole('button', { name: 'Quitar el acceso de Faculty Blue School' }).click();
    await page.getByRole('button', { name: 'Quitar acceso', exact: true }).click();
    await advisor.getByText('Rendimiento de tu equipo en').waitFor();
    await shot(advisor, 'faculty-signin');
    const code = /#codigo=(\S+)/.exec(link)[1];
    await advisor.locator('#personal-code-input').fill(code);
    await advisor.locator('#personal-code-input + button').click();
    await advisor.getByText('Código no válido o revocado').waitFor();

    await dialog.getByRole('button', { name: 'Crear los 2 códigos que faltan' }).click();
    await dialog.getByRole('button', { name: 'Copiar el código de Faculty Red School' }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.ok(await button.evaluate(el => el === document.activeElement), 'focus returns');
    await button.click();
    await dialog.getByRole('button', { name: 'Copiar el código de Faculty Red School' }).waitFor(); // closing by mistake loses nothing
    assert.deepEqual(errors, []);
  } finally { await own.close(); await close(); }
});

test('importing the same copy twice adds its notices and tasks once', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await panel('admin');
  try {
    const copy = JSON.stringify({ conferencia: { id: 'x', nombre: 'Copia' }, avisos: [{ mensaje: 'Comida a las 13:00', tipo: 'info' }],
      checklist: [{ titulo: 'Agua', completado: true }, { titulo: 'Carteles' }] });
    await page.getByRole('button', { name: 'Copia de Seguridad' }).first().click();
    const input = page.locator('input[type="file"][accept*="json"]').last();
    const drop = () => input.setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(copy) });
    // It says what the copy brings before adding it.
    const restore = () => page.getByRole('dialog', { name: 'Recuperar la copia' }).getByRole('button', { name: 'Recuperar', exact: true }).click();
    await drop();
    await restore();
    await page.getByText('Recuperado: 0 comités, 1 aviso y 2 tareas.').waitFor();
    await drop();
    await restore();
    await page.getByText('3 avisos o tareas ya estaban y no se han repetido.').waitFor();
    const stored = await page.evaluate(async () => {
      const { default: service } = await import('/src/services/conferenceService.js');
      const id = service.obtenerSesionActiva().id;
      return { avisos: (await service.obtenerAvisos(id, null, null, null, true)).avisos.map(a => a.mensaje),
        tareas: (await service.obtenerChecklist(id)).checklist.map(a => [a.titulo, a.completado]).sort() };
    });
    assert.deepEqual(stored, { avisos: ['Comida a las 13:00'], tareas: [['Agua', true], ['Carteles', false], ['Llevar placas', false]] });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
