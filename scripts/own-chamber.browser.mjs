// A chamber or a crisis the chairs write themselves, without a template: the editor, its own templates and what
// the phones see of it.
//
//   node scripts/own-chamber.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const saved = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const shot = async (page, name) => { await page.waitForTimeout(250); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const tab = (page, name) => page.locator('.dashboard-tabs-scroll button', { hasText: name }).first().click();
const part = (editor, name) => editor.locator('nav button', { hasText: name }).click();

async function open({ width = 1440, theme = 'dark', locale = 'es-ES' } = {}) {
  const context = await app.browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, locale, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(theme => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    if (theme === 'light') localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode: 'light' } }));
  }, theme);
  await page.goto(app.url + '/');
  await tab(page, locale === 'es-ES' ? 'Comienzo' : 'Setup');
  return { page, errors, close: () => context.close() };
}

const BRASIL = `Partido Liberal; PL; 99; Oposição
Federação Brasil da Esperança; FE; 80; Governo
União Brasil; UB; 59; Centro
Progressistas; PP; 50; Centro
Outros partidos; OUT; 225; Centro`;

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`the Brazilian Chamber from nothing, at ${width} px, ${theme}`, { timeout: 90_000 }, async () => {
    const { page, errors, close } = await open({ width, theme });
    try {
      await page.getByRole('button', { name: 'Crear una cámara' }).click();
      const editor = page.getByRole('dialog', { name: 'Tu cámara' });
      await editor.getByLabel('Nombre de fila 1').waitFor();
      await shot(page, `editor-vacio-${width}`);
      await editor.getByLabel('Nombre del comité').fill('Câmara dos Deputados');

      // Nothing written yet: it says what is missing and stays open.
      await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
      await editor.getByRole('alert').getByText('Añade al menos un grupo.').waitFor();

      await editor.getByRole('button', { name: 'Pegar una lista' }).click();
      await editor.locator('.editor-pegar textarea').fill(BRASIL);
      await editor.getByRole('button', { name: 'Añadir a la lista' }).click();
      await editor.getByText('513 escaños en 5 grupos').waitFor();
      await shot(page, `editor-grupos-${width}`);
      assert.ok(await fits(page), 'no sideways scroll');
      assert.ok(await editor.evaluate(e => [...e.querySelectorAll('.editor-cuerpo')].every(c => c.scrollWidth <= c.clientWidth)), 'nothing sticks out of the editor');

      await part(editor, 'General');
      await editor.getByRole('button', { name: 'En filas' }).click();
      await editor.getByLabel('Votar a favor se llama').fill('Sim');
      await editor.getByLabel('Votar en contra se llama').fill('Não');
      await shot(page, `editor-general-${width}`);

      await part(editor, 'Mayorías');
      await editor.getByText('257 votos').waitFor();
      await editor.getByRole('button', { name: 'Añadir mayoría' }).click();
      await editor.getByLabel('Nombre', { exact: true }).last().fill('PEC');
      await editor.getByLabel('Regla').last().selectOption('tres_quintos');
      await editor.getByText('308 votos').waitFor();
      await shot(page, `editor-mayorias-${width}`);

      await part(editor, 'Fases');
      await editor.getByRole('button', { name: 'Añadir fase' }).click();
      await editor.getByLabel('Nombre', { exact: true }).fill('Líderes');
      await editor.getByLabel('Minutos').fill('500');
      await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
      await editor.getByRole('alert').getByText('Escribe minutos, como 7 o 1:30, hasta 120.').waitFor();
      await editor.getByLabel('Minutos').fill('2.5');
      await shot(page, `editor-fases-${width}`);
      await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
      await editor.waitFor({ state: 'detached' });

      const camara = await saved(page, 'openmun_camara');
      assert.deepEqual([camara.tipo, camara.disposicion, camara.escanos, camara.mayorias.map(m => [m.nombre, m.votos ?? m.regla]), camara.turnos], ['parlamento', 'aula', 513, [['Simple', 'mas_si_que_no'], ['Absoluta', 257], ['PEC', 308]], [{ nombre: 'Líderes', segundos: 150 }]]);

      // It is shown at once, with its name, and votes with those rules.
      assert.equal(await saved(page, 'openmun_comite').catch(() => page.evaluate(() => localStorage.getItem('openmun_comite'))), 'Câmara dos Deputados');
      const chamber = page.locator('.camara').filter({ has: page.locator('.camara-dibujo.is-aula') });
      await chamber.getByRole('button', { name: 'Marcar presentes' }).click();
      await chamber.getByRole('button', { name: 'PEC: 308' }).click();
      await page.getByRole('group', { name: 'Voto de Outros partidos' }).getByRole('button', { name: 'Sim', exact: true }).click();
      await chamber.locator('.camara-estado').getByText('Faltan 83 para 308').waitFor();
      await shot(page, `propia-camara-${width}`);

      // Changing a group mid-vote keeps the vote and who is in the room, and one Ctrl+Z takes the change back.
      await chamber.getByRole('button', { name: 'Personalizar' }).click();
      const again = page.getByRole('dialog', { name: 'Tu cámara' });
      await part(again, 'Grupos');
      await again.getByLabel('Escaños de Outros partidos').fill('308');
      await again.getByRole('button', { name: 'Guardar', exact: true }).click();
      await again.waitFor({ state: 'detached' });
      const paises = await saved(page, 'openmun_paises');
      assert.deepEqual([paises.length, paises.every(p => p.estatus === 'Presente'), paises[4].escanos], [5, true, 308]);
      assert.equal(Object.values((await saved(page, 'openmun_votacion')).votos).length, 1);
      await page.keyboard.press('Control+z');
      await chamber.locator('.camara-estado').getByText('Faltan 83 para 308').waitFor();
      assert.ok(await fits(page), 'no sideways scroll');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test(`a crisis of its own, with powers, resources and statuses, at ${width} px, ${theme}`, { timeout: 90_000 }, async () => {
    const { page, errors, close } = await open({ width, theme });
    try {
      await page.getByRole('button', { name: 'Crear una crisis' }).click();
      const editor = page.getByRole('dialog', { name: 'Tu crisis' });
      await part(editor, 'Estados y recursos');
      await editor.getByRole('button', { name: 'Añadir recurso' }).click();
      await editor.getByLabel('Recursos de fila 1').fill('Oro');
      await editor.getByRole('button', { name: 'Añadir estado' }).click();
      await editor.getByLabel('Nombre de fila 3').fill('Hechizado');
      await editor.getByLabel('Sigue votando').last().check();
      await shot(page, `editor-estados-${width}`);
      await part(editor, 'Personajes');
      await editor.getByLabel('Nombre de fila 1').fill('Leonor');
      await editor.getByLabel('Cargo de Leonor').fill('Reina');
      await editor.getByRole('button', { name: 'Añadir poder' }).click();
      await editor.getByLabel('Poder 1 de Leonor').fill('Veta un decreto');
      await editor.getByLabel('Usos 1 de Leonor').fill('2');
      await editor.getByLabel('Oro de Leonor').fill('5');
      await shot(page, `editor-personaje-${width}`);
      assert.ok(await editor.evaluate(e => [...e.querySelectorAll('.editor-cuerpo')].every(c => c.scrollWidth <= c.clientWidth)), 'nothing sticks out of the editor');
      // A picture of its own, and a copy with another name. A file that is not a picture says so.
      const picture = editor.getByLabel('Imagen de Leonor');
      await picture.setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('nada') });
      await editor.getByText('Ese archivo no es una imagen').waitFor();
      await picture.setInputFiles('public/android-chrome-192x192.png');
      await editor.getByRole('button', { name: 'Quitar imagen' }).waitFor();
      await editor.getByRole('button', { name: 'Duplicar' }).click();
      await editor.getByLabel('Nombre de Leonor 2').fill('El mensajero');
      await shot(page, `editor-imagen-${width}`);
      assert.ok(await editor.evaluate(e => [...e.querySelectorAll('.editor-cuerpo')].every(c => c.scrollWidth <= c.clientWidth)), 'nothing sticks out of the editor');
      await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
      await editor.waitFor({ state: 'detached' });

      const card = page.locator('.camara-ficha');
      await card.getByText('Quedan 2 de 2 usos').waitFor();
      await card.getByRole('button', { name: 'Gastar uno' }).click();
      await card.getByText('Quedan 1 de 2 usos').waitFor();
      await card.getByRole('button', { name: 'Quitar 1 de Oro' }).click();
      await card.locator('.camara-recursos b').getByText('4', { exact: true }).waitFor();
      await card.getByRole('button', { name: 'Hechizado' }).click();
      await shot(page, `propia-personajes-${width}`);
      assert.equal(await card.getByText('no vota').count(), 0, 'this status still votes');
      await card.getByRole('button', { name: 'Detenido' }).click();
      await card.getByText('no vota').waitFor();
      const [leonor, copy] = await saved(page, 'openmun_paises');
      assert.match(leonor.bandera, /^data:image\/(webp|png|jpeg)/);
      assert.deepEqual([copy.cargo, copy.habilidades[0].gastados], ['Reina', 0]);
      assert.deepEqual([leonor.situacion, leonor.sinVotar, Object.values(leonor.recursos), leonor.habilidades], ['detenido', true, [4], [{ texto: 'Veta un decreto', usos: 2, gastados: 1 }]]);
      // From the card, straight to that character.
      await card.getByRole('button', { name: 'Editar' }).click();
      assert.equal(await page.getByLabel('Cargo de Leonor').inputValue(), 'Reina');
      await page.keyboard.press('Escape');
      await page.locator('.editor-camara').waitFor({ state: 'detached' });
      assert.ok(await fits(page), 'no sideways scroll');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('a committee that is already going becomes a chamber; its template is saved, downloaded, deleted and imported', { timeout: 90_000 }, async () => {
  const { page, errors, close } = await open();
  try {
    await page.locator('.committee-templates button', { hasText: 'G20' }).click();
    await page.locator('.attendance-row').first().waitFor();
    const before = await saved(page, 'openmun_paises');
    await page.getByRole('button', { name: 'Cámara o crisis' }).click();
    const editor = page.getByRole('dialog', { name: 'Tu cámara' });
    await editor.getByRole('button', { name: /^Personajes/ }).click();

    // Leaving without saving asks first; nothing has changed in the committee.
    await page.keyboard.press('Escape');
    await page.getByText('¿Cerrar sin guardar?').waitFor();
    await page.getByRole('button', { name: 'Seguir editando' }).click();
    await part(editor, 'Grupos');
    await editor.getByLabel(`Escaños de ${before[0].nombre}`).fill('12');
    await editor.getByRole('button', { name: `Quitar: ${before[1].nombre}` }).click();
    await editor.getByText(`Al guardar salen del comité: ${before[1].nombre}.`).waitFor();
    await editor.getByRole('button', { name: 'Guardar como plantilla' }).click();
    await editor.getByLabel('Nombre de la plantilla').fill('Mi G20');
    await editor.getByRole('button', { name: 'Guardar plantilla' }).click();
    await editor.getByLabel('Nombre de la plantilla').waitFor({ state: 'detached' });
    assert.equal((await saved(page, 'openmun_paises')).length, before.length, 'a template does not touch the committee');
    await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
    await editor.waitFor({ state: 'detached' });
    const after = await saved(page, 'openmun_paises');
    assert.deepEqual([after.length, after[0].bandera, after[0].escanos], [before.length - 1, before[0].bandera, 12], 'countries keep their flags');
    for (const name of ['Cámara', 'Personajes']) await page.locator('.dashboard-tabs-scroll button', { hasText: name }).waitFor();

    // The rules go and the delegations stay.
    await page.getByRole('button', { name: 'Personalizar', exact: true }).first().click();
    await page.getByRole('button', { name: 'Quitar las reglas' }).click();
    await page.getByRole('button', { name: 'Quitar', exact: true }).click();
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Personajes' }).waitFor({ state: 'detached' });
    assert.equal((await saved(page, 'openmun_paises')).length, before.length - 1);

    // Another committee: the template is there, whole.
    await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/^openmun_(paises|camara|comite)$/.test(key)) localStorage.removeItem(key); });
    await page.reload();
    await tab(page, 'Comienzo');
    await page.getByRole('button', { name: 'Mías' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar «Mi G20»' }).click()]);
    const file = await download.path();
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).formato, 'openmun-plantilla');
    await shot(page, 'plantillas-mias');
    await page.getByRole('button', { name: 'Borrar «Mi G20»' }).click();
    await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await page.getByText('Aún no tienes plantillas tuyas').waitFor();
    await page.locator('input[type=file][accept=".json,application/json"]').first().setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nada":1}') });
    await page.getByRole('alert').getByText('no es una plantilla').waitFor();
    await page.locator('input[type=file][accept=".json,application/json"]').first().setInputFiles({ name: 'mi-g20.json', mimeType: 'application/json', buffer: readFileSync(file) });
    const again = { name: 'mi-g20.json', mimeType: 'application/json', buffer: readFileSync(file) };
    await page.locator('.committee-templates button', { hasText: 'Mi G20' }).waitFor();
    await page.locator('input[type=file][accept=".json,application/json"]').first().setInputFiles(again);
    await page.locator('.committee-templates button', { hasText: 'Mi G20 (2)' }).waitFor(); // it does not replace yours
    await page.locator('.committee-templates button', { hasText: 'Mi G20' }).last().click();
    await tab(page, 'Personajes');
    assert.equal((await saved(page, 'openmun_paises')).length, before.length - 1);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a tie says who breaks it, also when everybody has voted', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open();
  try {
    await page.getByRole('button', { name: 'Crear una cámara' }).click();
    const editor = page.locator('.editor-camara');
    await editor.getByRole('button', { name: 'Pegar una lista' }).click();
    await editor.locator('.editor-pegar textarea').fill('Rojo 10\nAzul 10');
    await editor.getByRole('button', { name: 'Añadir a la lista' }).click();
    await part(editor, 'General');
    await editor.getByLabel('Quién decide un empate').fill('la presidencia');
    await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
    await page.getByRole('button', { name: 'Marcar presentes' }).click();
    await page.getByRole('group', { name: 'Voto de Rojo' }).getByRole('button', { name: 'A Favor' }).click();
    await page.getByRole('group', { name: 'Voto de Azul' }).getByRole('button', { name: 'En Contra' }).click();
    await page.locator('.camara-estado').getByText('Empate: decide la presidencia').waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the phone of a character sees its powers, resources and status', { timeout: 90_000 }, async () => {
  const chair = await openPerson(app, { ...LOCAL, openmun_paises: [], openmun_comite: '' });
  const phone = await openPerson(app, {}, { viewport: { width: 375, height: 812 } });
  try {
    await tab(chair.page, 'Comienzo');
    await chair.page.getByRole('button', { name: 'Crear una crisis' }).click();
    const editor = chair.page.locator('.editor-camara');
    await part(editor, 'Estados y recursos');
    await editor.getByRole('button', { name: 'Añadir recurso' }).click();
    await editor.getByLabel('Recursos de fila 1').fill('Tropas');
    await part(editor, 'Personajes');
    await editor.getByLabel('Nombre de fila 1').fill('Leonor');
    await editor.getByLabel('Cargo de Leonor').fill('Reina');
    await editor.getByRole('button', { name: 'Añadir poder' }).click();
    await editor.getByLabel('Poder 1 de Leonor').fill('Veta un decreto');
    await part(editor, 'General');
    await editor.getByLabel('Lo que ha pasado').fill('El castillo amanece cercado.');
    await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
    await editor.waitFor({ state: 'detached' });
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await phone.page.goto(`${app.url}/?mode=join&room=${room}`);
    await phone.page.locator('.join-role', { hasText: 'Delega' }).click();
    await phone.page.locator('.join-submit').click();
    await phone.page.getByRole('button', { name: /Leonor/ }).first().click();
    await phone.page.keyboard.press('Enter');
    const role = phone.page.locator('.camara-papel');
    await role.getByText('Veta un decreto').waitFor();
    await phone.page.getByText('Situación de partida').click();
    await phone.page.getByText('El castillo amanece cercado.').waitFor();
    await tab(chair.page, 'Personajes');
    const more = chair.page.getByRole('button', { name: 'Sumar 1 de Tropas' });
    for (let i = 0; i < 3; i++) await more.click();
    await role.locator('.camara-recursos b').getByText('3', { exact: true }).waitFor();
    await chair.page.locator('.camara-ficha').getByRole('button', { name: 'Disponible' }).click();
    await role.getByText('Usado').waitFor();
    assert.equal(await role.getByRole('button').count(), 0, 'only the chairs change it');
    await shot(phone.page, 'movil-papel-propio');
    assert.ok(await fits(phone.page), 'no sideways scroll');
    assert.deepEqual([chair.errors, phone.errors], [[], []]);
  } finally { await chair.close(); await phone.close(); }
});

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) test(`Federal Europe: other countries, another total and other seats, at ${width} px, ${theme}`, { timeout: 90_000 }, async () => {
  const { page, errors, close } = await open({ width, theme });
  const inside = editor => editor.evaluate(e => [...e.querySelectorAll('.editor-cuerpo')].every(c => c.scrollWidth <= c.clientWidth));
  try {
    await page.locator('.committee-templates button', { hasText: 'Cámara de la Ciudadanía' }).click();
    await tab(page, 'Cámara');
    await page.getByText('27 países miembros · 720 escaños').click();
    await page.getByRole('button', { name: 'Cambiar países y escaños' }).click();
    const editor = page.getByRole('dialog', { name: 'Tu cámara' });
    await editor.getByRole('button', { name: 'Quitar: Francia' }).click();
    await editor.getByLabel('Añadir un país').fill('noru');
    await editor.getByRole('button', { name: 'Noruega' }).click();
    await editor.getByLabel('Escaños de Noruega').fill('20');
    await editor.getByText('659 escaños de 27 países · 719 en los partidos').waitFor();
    await shot(page, `editor-miembros-${width}`);
    assert.ok(await fits(page) && await inside(editor), 'nothing sticks out');
    await editor.getByRole('button', { name: 'Repartir 659 entre los partidos' }).click();
    await editor.getByText('659 escaños de 27 países', { exact: true }).waitFor();

    await part(editor, 'Grupos');
    const whole = editor.getByLabel('Escaños en total');
    assert.equal(await whole.inputValue(), '659');
    await whole.fill('3');
    await whole.press('Enter');
    await editor.getByRole('alert').getByText('Al menos 9').waitFor();
    await whole.fill('500');
    await whole.press('Enter');
    await editor.getByText('500 escaños en 9 grupos').waitFor();
    await editor.getByLabel('Escaños de Renew Europe').fill('100');
    await shot(page, `editor-total-${width}`);
    assert.ok(await fits(page) && await inside(editor), 'nothing sticks out');
    await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
    await editor.waitFor({ state: 'detached' });
    const seats = (await saved(page, 'openmun_paises')).reduce((sum, p) => sum + p.escanos, 0);
    assert.equal((await saved(page, 'openmun_paises')).find(p => p.nombre === 'Renew Europe').escanos, 100);
    const { miembros, mayorias } = await saved(page, 'openmun_camara');
    assert.deepEqual([miembros.length, miembros[0].nombre, mayorias[1].votos], [27, 'Noruega', Math.floor(seats / 2) + 1]);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the federal Senate takes another state with the seats of the others', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open();
  try {
    await page.locator('.committee-templates button', { hasText: 'Senado de los Estados' }).click();
    await tab(page, 'Cámara');
    await page.getByRole('button', { name: 'Personalizar' }).last().click();
    const editor = page.getByRole('dialog', { name: 'Tu cámara' });
    await part(editor, 'Grupos');
    await editor.getByLabel('Añadir un país').fill('Ucrania');
    await editor.getByLabel('Añadir un país').press('Enter');
    await editor.getByText('112 escaños en 28 grupos').waitFor();
    await editor.getByLabel('A cada uno').fill('2');
    await editor.getByLabel('A cada uno').press('Enter');
    await editor.getByText('56 escaños en 28 grupos').waitFor();
    await shot(page, 'editor-senado');
    await editor.getByRole('button', { name: 'Guardar', exact: true }).click();
    await editor.waitFor({ state: 'detached' });
    const states = await saved(page, 'openmun_paises');
    assert.deepEqual([states.length, states.at(-1).bandera, states.at(-1).escanos], [28, 'ua', 2]);
    assert.equal(await page.locator('.camara-codigo').count(), 28, 'the codes stay after editing');
    const boxes = await page.locator('.camara-codigo').evaluateAll(all => all.map(e => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; }));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 3 || b.bottom <= a.top + 3, 'two codes on top of each other')));
    await shot(page, 'senado-28');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the editor speaks English', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open({ locale: 'en-GB' });
  try {
    await page.getByRole('button', { name: 'Create a chamber' }).click();
    const editor = page.getByRole('dialog', { name: 'Your chamber' });
    await editor.getByLabel('Name of row 1').fill('Liberal Party');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await tab(page, 'Chamber');
    await page.getByRole('button', { name: 'Absolute: 1' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
