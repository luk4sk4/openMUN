// The organization, as someone who has never seen the panel: a conference with an access PIN, its
// settings, its copy, its committees and its teams. And the notices and the crisis, which reach everyone they should.
//
//   node scripts/conference-org.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const COUNTRIES = ['Chile', 'España', 'Kenia'].map((nombre, i) => ({ id: `p${i}`, nombre, estatus: 'Presente', equipo: i ? undefined : 'Colegio Azul' }));
const newId = () => 'org-' + Math.random().toString(36).slice(2, 8);

// Someone who organizes a conference with one committee, on the panel of the organization.
async function organizer(id, { options, mode = 'admin' } = {}) {
  const person = await openPerson(app, {}, options);
  await person.page.evaluate(async ({ id, countries, mode }) => {
    const { default: service } = await import('/src/services/conferenceService.js');
    await service.crearConferencia({ id, nombre: 'MUN de prueba', pin_admin: 'org-pin-123', pin_acceso: 'entrar-26' });
    await service.verificarAdmin(id, 'org-pin-123');
    await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Consejo Uno', pin_mesa: 'mesa-pin-1',
      datos_json: { nombreComite: 'Consejo Uno', comision: 'Consejo Uno', paises: countries } });
    window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId: id, mode } }));
  }, { id, countries: COUNTRIES, mode });
  await person.page.locator('main').getByText('Consejo Uno').first().waitFor({ state: 'attached' });
  return person;
}
const shot = (person, name) => process.env.SHOTS && person.page.screenshot({ path: `${process.env.SHOTS}/org-${name}.png` });
const fits = async person => assert.ok(await person.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
const toast = (person, text) => person.page.locator('.toast-region').getByText(text);

test('the link of a conference with a PIN asks for it, and only a wrong PIN is an error', { timeout: 60_000 }, async () => {
  const id = newId();
  const org = await organizer(id);
  const visitor = await openPerson(app, {}, { viewport: { width: 375, height: 812 } });
  const { page } = visitor;
  try {
    await page.goto(`${app.url}/conf/${id}`);
    await page.getByText('Esta conferencia pide un PIN de acceso').waitFor();
    const pin = page.locator('#conference-join-pin');
    assert.ok(await pin.evaluate(el => el === document.activeElement), 'ready to type the PIN');
    assert.equal(await page.getByText('(Opcional)').count(), 0);
    assert.equal(await page.getByText('no es correcto').count(), 0, 'nothing has gone wrong yet');
    await shot(visitor, 'pin');
    await fits(visitor);
    await pin.fill('otro-pin');
    await page.keyboard.press('Enter');
    await page.getByText('El PIN de acceso no es correcto').waitFor();
    await pin.fill('entrar-26');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Comités de la Conferencia' }).waitFor();
    assert.deepEqual(visitor.errors, []);
  } finally { await org.close(); await visitor.close(); }
});

for (const width of [1440, 375]) {
  test(`every field of the settings has its name, and saving says so, at ${width} px`, { timeout: 60_000 }, async () => {
    const org = await organizer(newId(), { options: { viewport: { width, height: 812 } } });
    const { page } = org;
    try {
      await page.getByRole('button', { name: 'Configuración General' }).click();
      await page.getByLabel('Correo de contacto de la organización').fill('hola@mun.test');
      const pin = page.getByLabel('PIN de acceso', { exact: true });
      await pin.fill('nuevo-pin-26');
      await page.getByRole('button', { name: 'Mostrar PIN' }).first().click();
      assert.equal(await pin.getAttribute('type'), 'text');
      await page.getByLabel('Cambiar PIN de organización').waitFor();
      await fits(org);
      // Dressed like the rest of the app, not with the bare controls of the browser.
      assert.ok(await pin.evaluate(el => el.getBoundingClientRect().height >= 36));
      await page.getByRole('button', { name: 'Guardar configuración' }).click();
      await page.getByText('Conferencia actualizada.').waitFor();
      await shot(org, 'settings-' + width);
      assert.deepEqual(org.errors, []);
    } finally { await org.close(); }
  });
}

test('a template asks before replacing a list and never renames the committee', { timeout: 60_000 }, async () => {
  const org = await organizer(newId());
  const { page } = org;
  try {
    await page.getByRole('button', { name: 'Preparar comité' }).click();
    const editor = page.getByRole('dialog', { name: 'Consejo Uno' });
    await editor.getByRole('button', { name: /Importar/ }).first().click();
    await editor.getByRole('button', { name: /Plantillas/ }).first().click();
    const use = editor.getByRole('button', { name: 'Usar esta plantilla' }).first();
    await use.click();
    const question = page.getByRole('dialog', { name: 'Cambiar la lista de delegaciones' });
    await question.getByText('El comité ya tiene 3 delegaciones').waitFor();
    await shot(org, 'template');
    await question.getByRole('button', { name: 'Cancelar' }).click();
    await editor.getByText('3 delegaciones', { exact: true }).waitFor();
    await use.click();
    await question.getByRole('button', { name: 'Usar la plantilla' }).click();
    await editor.getByText('3 delegaciones', { exact: true }).waitFor({ state: 'detached' });
    assert.equal(await editor.getByRole('textbox', { name: 'Nombre del comité' }).first().inputValue(), 'Consejo Uno');
    assert.deepEqual(org.errors, []);
  } finally { await org.close(); }
});

test('a copy is found with the keyboard, says what it brings, and its committees come back with a PIN', { timeout: 60_000 }, async () => {
  const org = await organizer(newId());
  const { page } = org;
  try {
    // Deleting says which committee goes.
    await page.getByRole('button', { name: 'Eliminar comité: Consejo Uno' }).click();
    const deleting = page.getByRole('dialog');
    await deleting.getByText('Se borra «Consejo Uno»').waitFor();
    await deleting.getByRole('button', { name: 'Eliminar' }).click();
    await page.getByRole('button', { name: 'Eliminar comité: Consejo Uno' }).waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Copia de Seguridad' }).first().click();
    const zone = page.getByRole('button', { name: /Recuperar una copia/ });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), zone.press('Enter')]);
    await chooser.setFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      conferencia: { id: 'x', nombre: 'Copia' }, avisos: [{ mensaje: 'Comida a las 13:00', tipo: 'info' }],
      comites: [{ id: 'vuelve-' + Math.random().toString(36).slice(2, 8), nombre: 'Consejo Dos', datos_json: { nombreComite: 'Consejo Dos', paises: COUNTRIES } }] })) });
    const question = page.getByRole('dialog', { name: 'Recuperar la copia' });
    await question.getByText('trae 1 comité, 1 aviso y 0 tareas').waitFor();
    await shot(org, 'copy');
    await question.getByRole('button', { name: 'Recuperar', exact: true }).click();
    await toast(org, 'Recuperado: 1 comité, 1 aviso y 0 tareas.').waitFor();
    await toast(org, 'tiene un PIN de Mesa nuevo').waitFor();
    await page.getByRole('button', { name: /^Comités/ }).last().click();
    const pin = page.locator('.perfiles-code-row', { hasText: 'Consejo Dos' });
    await pin.waitFor();
    assert.match(await pin.innerText(), /\d{6}/);
    await shot(org, 'copy-pins');
    assert.deepEqual(org.errors, []);
  } finally { await org.close(); }
});

test('the figures of the teams claim nothing nobody has done', { timeout: 60_000 }, async () => {
  const org = await organizer(newId());
  const { page } = org;
  try {
    await page.getByRole('button', { name: /Faculty Advisors/ }).first().click();
    await page.getByRole('heading', { name: 'Colegio Azul' }).waitFor();
    const teams = page.getByRole('combobox', { name: /Equipo/ }).first();
    assert.match(await teams.locator('option').first().innerText(), /\(1\)/, 'the delegations without a team are not a team');
    const leader = page.getByText('Mayor oratoria', { exact: false }).locator('xpath=../..');
    assert.match(await leader.innerText(), /—/);
    const team = page.getByRole('button', { name: 'Delegaciones de Colegio Azul' });
    const open = await team.getAttribute('aria-expanded');
    await team.click();
    assert.notEqual(await team.getAttribute('aria-expanded'), open);
    await shot(org, 'teams');
    assert.deepEqual(org.errors, []);
  } finally { await org.close(); }
});

test('the Staff panel names its fields and tells the time like a person', { timeout: 60_000 }, async () => {
  const org = await organizer(newId(), { mode: 'staff' });
  const { page } = org;
  try {
    await page.getByLabel('Tarea nueva').fill('Llevar agua');
    await page.getByLabel('Asignada a').fill('Logística');
    await page.getByLabel('Dónde').selectOption({ label: 'Consejo Uno' });
    await page.getByRole('button', { name: 'Añadir', exact: true }).click();
    await page.getByText('0 de 1 hechas').waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /\d{4}-\d{2}-\d{2}T/);
    await shot(org, 'staff');
    assert.deepEqual(org.errors, []);
  } finally { await org.close(); }
});

test('a chair with a personal code is in the room at once: the roll call it takes reaches everybody', { timeout: 60_000 }, async () => {
  const id = newId();
  const org = await organizer(id);
  const chair = await openPerson(app);
  try {
    const link = await org.page.evaluate(async committee => {
      const { luaxAccess } = await import('/src/services/luaxAccess.js');
      const { signInLink } = await import('/src/utils/profileCodes.js');
      const { perfiles } = await luaxAccess.importProfiles(committee.slice(0, -2), [{ nombre: 'Marta Ruiz', rol: 'chair', comiteId: committee }]);
      return signInLink(perfiles[0].codigo);
    }, id + '-a');
    await chair.page.goto(link);
    await chair.page.locator('#personal-code-input + button').click();
    await chair.page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
    await chair.page.getByRole('button', { name: 'Ausente', exact: true }).first().click();
    const inServer = () => org.page.evaluate(async ([committee, conference]) => {
      const { luaxAccess } = await import('/src/services/luaxAccess.js');
      return (await luaxAccess.getCommittee(committee, conference, { organization: true })).datos_json.paises[0].estatus;
    }, [id + '-a', id]);
    for (let i = 0; i < 20 && await inServer() !== 'Ausente'; i++) await chair.page.waitForTimeout(150);
    assert.equal(await inServer(), 'Ausente');
    assert.deepEqual([org.errors, chair.errors], [[], []]);
  } finally { await org.close(); await chair.close(); }
});

test('the panel of the organization says what each room is discussing', { timeout: 60_000 }, async () => {
  const id = newId();
  const org = await organizer(id, { mode: 'staff' });
  const chair = await openPerson(app);
  try {
    const link = await org.page.evaluate(async committee => {
      const { default: service } = await import('/src/services/conferenceService.js');
      const { luaxAccess } = await import('/src/services/luaxAccess.js');
      const { signInLink } = await import('/src/utils/profileCodes.js');
      await service.actualizarComite(committee, { datos_json: { tipoSesion: 'informal', agendaSesion: { establecida: true, temaActual: 'El agua compartida', temasPropuestos: [] } } }, committee.slice(0, -2));
      const { perfiles } = await luaxAccess.importProfiles(committee.slice(0, -2), [{ nombre: 'Marta Ruiz', rol: 'chair', comiteId: committee }]);
      return signInLink(perfiles[0].codigo);
    }, id + '-a');
    await chair.page.clock.install();
    await chair.page.goto(link);
    await chair.page.locator('#personal-code-input + button').click();
    await chair.page.locator('.dashboard-mode-option[aria-pressed="true"]', { hasText: 'Online' }).waitFor();
    await chair.page.getByText('El agua compartida').first().waitFor();
    await chair.page.clock.runFor(61_000); // the chair's page reports to the conference once a minute
    await org.page.waitForTimeout(500);
    await org.page.getByRole('button', { name: 'Refrescar Estados' }).click();
    await org.page.locator('main').getByText('El agua compartida').waitFor();
    const lines = await org.page.locator('[data-room-status]').first().evaluate(badge => {
      badge.previousElementSibling.textContent = 'Organización Mundial de la Salud y otros organismos';
      const range = document.createRange();
      range.selectNodeContents(badge);
      return range.getClientRects().length;
    });
    assert.equal(lines, 1, 'the status of a room with a long name stays on one line');
    assert.deepEqual([org.errors, chair.errors], [[], []]);
  } finally { await org.close(); await chair.close(); }
});

test('a notice for a whole committee reaches Backroom, and names the committee', { timeout: 60_000 }, async () => {
  const id = newId();
  const org = await organizer(id);
  const backroom = await openPerson(app);
  try {
    const link = await org.page.evaluate(async committee => {
      const { luaxAccess } = await import('/src/services/luaxAccess.js');
      const { signInLink } = await import('/src/utils/profileCodes.js');
      const { perfiles } = await luaxAccess.importProfiles(committee.slice(0, -2), [{ nombre: 'Lola Sanz', rol: 'backroom', comiteId: committee }]);
      return signInLink(perfiles[0].codigo);
    }, id + '-a');
    await backroom.page.goto(link);
    await backroom.page.locator('#personal-code-input + button').click();
    await backroom.page.getByRole('button', { name: /Canal Directo Mesa/ }).waitFor();
    await org.page.evaluate(async ({ id }) => {
      const { default: service } = await import('/src/services/conferenceService.js');
      await service.crearAviso(id, { comite_id: id + '-a', tipo: 'urgente', mensaje: 'Evacuad la sala 3' });
    }, { id });
    const banner = backroom.page.getByRole('status').filter({ hasText: 'Evacuad la sala 3' });
    await banner.waitFor();
    await banner.getByText(/Consejo Uno/).waitFor(); // «…» until the list of committees arrives
    await org.page.getByRole('status').filter({ hasText: 'Evacuad la sala 3' }).getByText('Consejo Uno').waitFor();
    await shot(backroom, 'backroom');
    assert.deepEqual([org.errors, backroom.errors], [[], []]);
  } finally { await org.close(); await backroom.close(); }
});

test('whoever runs the crisis hears a delegation answer, and sees the whole picture of the event', { timeout: 60_000 }, async () => {
  const chair = await openPerson(app, LOCAL);
  const spain = await openPerson(app, LOCAL);
  const { page } = chair;
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await live(spain, 'async (room, access, roomId) => { await room.join({ roomId, role: "delegate" }); await room.selectCountry("España"); }', room);
    await page.evaluate(async () => {
      const { crisisStore } = await import('/src/services/crisisStore.js');
      await crisisStore.publishEvent({ title: 'Cierre del estrecho', severity: 'ultima', topic: 'militar', source: '', text: 'Sin paso.', scope: 'sala', countries: ['España'], image: 'preset:mercados' });
    });
    await spain.page.waitForFunction(async () => (await import('/src/services/crisisStore.js')).crisisStore.getSnapshot().events.length === 1);
    await spain.page.evaluate(async () => {
      const { crisisStore } = await import('/src/services/crisisStore.js');
      await crisisStore.reply(crisisStore.getSnapshot().events[0].id, 'Pedimos una reunión urgente.');
    });
    await toast(chair, 'España ha respondido a un suceso').waitFor();
    await toast(chair, 'Cierre del estrecho').waitFor();
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Crisis' }).click();
    const picture = page.locator('.crisis-onair .crisis-picture');
    await picture.waitFor();
    assert.equal(await picture.evaluate(el => getComputedStyle(el).objectFit), 'contain');
    const box = await picture.boundingBox();
    assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.05, `the frame keeps the shape of the picture: ${box.width} × ${box.height}`);
    await shot(chair, 'crisis');
    assert.deepEqual([chair.errors, spain.errors], [[], []]);
  } finally { await chair.close(); await spain.close(); }
});

test('what the Backroom sends to one delegation never shows on the projected screen of the Mesa', { timeout: 60_000 }, async () => {
  const chair = await openPerson(app, LOCAL);
  const spain = await openPerson(app, LOCAL);
  const backroom = await openPerson(app, LOCAL);
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId, passwords: { backroom: "crisis-77" } }); }', room);
    await live(spain, 'async (room, access, roomId) => { await room.join({ roomId, role: "delegate" }); await room.selectCountry("España"); }', room);
    await live(backroom, 'async (room, access, roomId) => { await room.join({ roomId, role: "backroom", password: "crisis-77" }); }', room);
    // The same Mesa, in its private tab.
    const secret = await chair.page.context().newPage();
    await secret.goto(app.url + '/?mode=secretariat&local=true&room=' + room);
    await secret.getByText('Comité online').first().waitFor(); // what was there before it came in is not announced
    await chair.page.evaluate(() => {
      window.leido = '';
      new MutationObserver(() => { window.leido += document.querySelector('.toast-region')?.innerText || ''; }).observe(document.body, { childList: true, subtree: true });
    });
    // Notices go away by themselves: each screen is looked at from before they come.
    const told = Promise.all([toast(spain, 'Reunión secreta en el puerto').waitFor(), toast(chair, 'Suceso privado del gabinete de crisis').waitFor(),
      secret.getByText('Reunión secreta en el puerto').first().waitFor()]);
    await backroom.page.evaluate(async () => {
      const { crisisStore } = await import('/src/services/crisisStore.js');
      await crisisStore.publishEvent({ title: 'Reunión secreta en el puerto', severity: 'ultima', topic: 'militar', source: '', text: 'Ven sin escolta.', scope: 'implicadas', countries: ['España'] });
    });
    await told;
    const answered = Promise.all([toast(chair, 'Una delegación ha respondido a un suceso privado').waitFor(), toast(backroom, 'España ha respondido a un suceso').waitFor()]);
    await spain.page.evaluate(async () => {
      const { crisisStore } = await import('/src/services/crisisStore.js');
      await crisisStore.reply(crisisStore.getSnapshot().events[0].id, 'Voy.');
    });
    await answered;
    await shot(chair, 'suceso-privado');
    const leido = await chair.page.evaluate(() => window.leido);
    assert.doesNotMatch(leido, /Reunión secreta|España/);

    // With nobody involved there is nobody to answer, and it says so.
    await backroom.page.evaluate(async () => {
      const { crisisStore } = await import('/src/services/crisisStore.js');
      await crisisStore.publishEvent({ title: 'Niebla en el estrecho', severity: 'aviso', topic: 'militar', source: '', text: '', scope: 'sala', countries: [] });
    });
    await chair.page.locator('.dashboard-tabs-scroll button', { hasText: 'Crisis' }).click();
    await chair.page.getByText('Solo responden las delegaciones implicadas').waitFor();
    assert.deepEqual([chair.errors, spain.errors, backroom.errors], [[], [], []]);
  } finally { await chair.close(); await spain.close(); await backroom.close(); }
});
