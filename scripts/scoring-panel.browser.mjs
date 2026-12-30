// Scoring as a chair does it, through the screen (docs/PUNTUACION.md, phase 2): the quick panel while
// the debate goes on, the full view with its ranking, awards and criteria, the files, two chairs in a
// room, and a phone. scoring.browser.mjs checks the same data from the session, without the screen.
//
//   node scripts/scoring-panel.browser.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, live, openPerson } from './support/person.mjs';

const speakers = countries => countries.map(c => ({ id: `o-${c.id}`, nombre: c.nombre, bandera: '' }));
const DEBATE = { ...LOCAL, openmun_oradores: speakers([COUNTRIES[2], COUNTRIES[1]]) };
let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const goTo = (page, tab) => page.locator('.dashboard-tabs-scroll button', { hasText: tab }).click();
const openPanel = async ({ page }) => {
  await goTo(page, 'GSL');
  await page.locator('.dashboard-puntuar').click();
  await page.locator('.pt-panel').waitFor();
};
const openView = async ({ page }) => {
  await goTo(page, 'Info');
  await page.locator('.info-selector button', { hasText: 'Puntuación' }).click();
  await page.locator('.pt-vista').waitFor();
};
const tick = (page, name) => page.locator('.pt-tick', { hasText: name });
const count = (page, name) => tick(page, name).locator('b').innerText();
const criterion = (page, name) => page.locator('.pt-criterio').filter({ hasText: name });
const overflow = page => page.evaluate(() => {
  const outside = [...document.querySelectorAll('.pt-panel *, .pt-vista > *, .pt-ficha *, .pt-dialogo *')]
    .filter(el => !el.closest('.pt-solo-lector') && el.getBoundingClientRect().width && el.getBoundingClientRect().right > innerWidth + 1).map(el => el.className || el.tagName);
  return document.documentElement.scrollWidth > innerWidth ? ['page', ...outside] : outside;
});

const reachable = (page, selector) => page.evaluate((s) => {
  const el = document.querySelector(s);
  const { x, y, width, height } = el.getBoundingClientRect();
  return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
}, selector);
const inOneRoom = async (ana, bea) => {
  const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  const { chairPin, conferenceId } = await live(ana, `async (room, access, roomId) => {
    const keys = new Promise(resolve => { const stop = room.subscribe((event, data) => { if (event === 'quick_room') { stop(); resolve(data); } }); });
    await room.enterAsChair({ roomId, passwords: { secretariat: 'secret-pass-1', staff: 'staff-pass-1', backroom: 'backroom-pass-1' } });
    return keys;
  }`, room);
  await live(bea, `async (room, access, { cid, pin, conferenceId }) => {
    await access.verifyChair(cid, pin);
    localStorage.setItem('openmun_current_conf_id', conferenceId);
    localStorage.setItem('openmun_current_comite_id', cid);
    await room.enterAsChair({ roomId: cid });
  }`, { cid: room.toLowerCase(), pin: chairPin, conferenceId });
  await bea.until(() => window.sesion().paises.length === 3);
};

test('the panel: the speaker first, one tap per tick, the keyboard, and the debate goes on', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  const { page } = ana;
  try {
    await goTo(page, 'GSL');
    await page.locator('[data-widget^="cronometro_"] button').first().waitFor(); // Space is the clock's once its timer has loaded
    await page.keyboard.press('p');
    const panel = page.locator('.pt-panel');
    await panel.locator('.pt-delegacion', { hasText: 'Kenia' }).waitFor();

    await tick(page, 'POI hecho').click(); // one tap for whoever speaks
    assert.equal(await count(page, 'POI hecho'), '1');
    await page.keyboard.press('1');
    assert.equal(await count(page, 'POI hecho'), '2');

    // After a tap, Space is still the clock and never another tick.
    await page.keyboard.press('Space');
    await panel.getByRole('button', { name: 'Pausar' }).waitFor();
    assert.equal(await count(page, 'POI hecho'), '2');
    await page.keyboard.press('Space');
    await panel.getByRole('button', { name: 'Pausar' }).waitFor({ state: 'detached' });

    await page.keyboard.press('u');
    assert.equal(await count(page, 'POI hecho'), '1');
    await panel.getByText('Deshecho: POI hecho, Kenia').waitFor();

    // Another delegation: from the keyboard, without touching the debate.
    await page.keyboard.press('/');
    await page.keyboard.type('espan');
    await page.keyboard.press('Enter');
    await panel.locator('.pt-delegacion', { hasText: 'España' }).waitFor();
    await page.keyboard.press('3');
    // One tick for somebody else and the panel is back with whoever speaks.
    await panel.locator('.pt-delegacion', { hasText: 'Kenia' }).waitFor();
    assert.ok(Object.values((await ana.scoring()).marcas).some(m => m.t === 'roi' && m.d === 'p1'));
    assert.equal(await page.evaluate(() => window.sesion().oradoresCola[0].nombre), 'Kenia');
    await panel.getByRole('button', { name: 'Seguir con España' }).click();
    await panel.locator('.pt-delegacion', { hasText: 'España' }).waitFor();
    assert.equal(await count(page, 'ROI'), '1');

    // What subtracts asks why first; the text typed there is no shortcut.
    await panel.getByText('Más ticks').click();
    await tick(page, 'Amonestación').click();
    await page.keyboard.type('1 aviso previo');
    await page.keyboard.press('Enter');
    assert.equal(await count(page, 'Amonestación'), '1');
    assert.ok(Object.values((await ana.scoring()).marcas).some(m => m.t === 'amon' && m.m === '1 aviso previo' && m.d === 'p1'));

    // Rubric: one tap, half a point, the same tap again removes it, and digits inside the criterion.
    await panel.getByRole('button', { name: /Ahora habla Kenia/ }).click();
    const speaking = criterion(page, 'Oratoria');
    await speaking.getByRole('radio', { name: '8', exact: true }).click();
    await speaking.getByRole('button', { name: /Medio punto/ }).click();
    await speaking.locator('.pt-criterio-valor', { hasText: '8,5' }).waitFor();
    await speaking.getByRole('radio', { name: '8', exact: true }).click();
    await speaking.locator('.pt-criterio-valor', { hasText: '8 ' }).waitFor();
    await speaking.getByRole('radio', { name: '8', exact: true }).click();
    await speaking.getByText('Sin nota').waitFor();
    await speaking.getByRole('radio', { name: '1', exact: true }).focus();
    await page.keyboard.press('7');
    await speaking.locator('.pt-criterio-valor', { hasText: '7' }).waitFor();
    assert.equal(await count(page, 'POI hecho'), '1', 'a digit inside a criterion is a score, not a tick');

    // A comment half written keeps its delegation when the speaker changes.
    await panel.getByLabel('Comentario de la sesión').fill('Escucha y responde');
    await panel.getByRole('button', { name: /siguiente orador/i }).click();
    await panel.getByRole('button', { name: /Ahora habla España/ }).click();
    await panel.locator('.pt-delegacion', { hasText: 'España' }).waitFor();
    await ana.until(() => Object.values(window.sesion().puntuacion.hojas).find(h => h.d === 'p2').s[0].c === 'Escucha y responde');

    // Hidden scores leave the ticks working and no figure on the screen.
    await panel.getByRole('button', { name: 'Ocultar notas' }).click();
    assert.equal(await page.locator('.pt-criterio, .pt-tick b, .pt-delegacion b').count(), 0);
    await panel.getByRole('button', { name: 'Ocultar notas' }).click();

    // What is projected carries none of it: the panel closes, and the room screen never had it.
    const opened = page.context().waitForEvent('page');
    await page.locator('.dashboard-sidebar-toggle').last().click();
    await page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click();
    const screen = await opened;
    await screen.locator('.room-screen-speaker').waitFor();
    assert.equal(await screen.locator('[class*="pt-"]').count(), 0);
    assert.doesNotMatch(await screen.locator('body').innerText(), /Puntuar|Oratoria|POI|Escucha y responde/);
    await screen.close();
    await page.getByRole('button', { name: /Pantalla completa/ }).first().click();
    const mode = page.getByRole('menu').getByRole('menuitem').or(page.getByRole('menu').getByRole('button')).first();
    if (await mode.count()) await mode.click();
    await panel.waitFor({ state: 'detached' });
    await page.keyboard.press('p');
    assert.equal(await panel.count(), 0, 'P does not bring it back while presenting');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('the full view: ranking, awards, criteria, closing, the history and the files', { timeout: 120_000 }, async () => {
  const countries = [...COUNTRIES, { id: 'p3', nombre: '=1+1', bandera: '', estatus: 'Presente' }];
  const ana = await openPerson(app, { ...DEBATE, openmun_paises: countries }, { acceptDownloads: true });
  const { page } = ana;
  try {
    await openView(ana);
    await page.locator('.pt-evaluador input').fill('Ana');
    await page.keyboard.press('Enter');
    await page.getByText('Evalúa: Ana').waitFor();
    const row = name => page.locator('.pt-fila-delegacion', { hasText: name });
    assert.match(await row('Chile').innerText(), /—/, 'nobody starts with a 0');
    await row('Chile').click();
    const card = page.getByRole('dialog', { name: 'Chile' });
    // What openMUN already counted, and one of them set aside and back.
    await card.getByText('Ver uno a uno').click();
    await card.getByRole('button', { name: 'No contar' }).first().click();
    await card.getByRole('button', { name: 'Contar', exact: true }).click();
    assert.equal(await card.getByRole('button', { name: 'No contar' }).count(), 3);
    for (const radio of await card.getByRole('radio', { name: '9', exact: true }).all()) await radio.click();
    await card.getByText(/0,75 × 9,00 \+ 0,25 × /).waitFor();
    await card.getByLabel('Comentario de la sesión').fill('Muy buena negociación');
    await card.getByRole('button', { name: 'Delegación siguiente' }).click();
    for (const radio of await page.getByRole('dialog').getByRole('radio', { name: '6', exact: true }).all()) await radio.click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });

    await page.getByRole('tab', { name: 'Clasificación y premios' }).click();
    // Rows are painted when they come into sight (content-visibility); until then they have no innerText.
    await ana.until(() => /1\s+Chile/.test(document.querySelector('.pt-clasificacion li')?.innerText));
    assert.equal(await page.locator('.pt-clasificacion li').count(), 2, 'whoever has no scores is not ranked last, but apart');
    const best = page.locator('[data-premio]').first();
    await best.getByRole('button', { name: 'Aceptar' }).click();
    assert.equal(await best.locator('.pt-concedido').innerText(), 'Chile');

    // Criteria: a new one, renamed, moved from the keyboard, archived and recovered.
    await page.getByRole('tab', { name: 'Criterios y ticks' }).click();
    const criteria = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Criterios sobre 10' }) }).first();
    await criteria.getByRole('button', { name: 'Añadir' }).click();
    const name = criteria.getByLabel('Nombre de Nuevo criterio');
    await name.fill('Improvisación');
    await name.press('Enter');
    const up = criteria.getByRole('button', { name: 'Subir Improvisación' });
    await up.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const order = () => criteria.locator('li .pt-editor-campos > label:first-child input').evaluateAll(inputs => inputs.map(input => input.value));
    await page.waitForFunction(() => document.querySelectorAll('.pt-editor')[0].children[5].querySelector('input').value === 'Improvisación');
    await criteria.getByRole('button', { name: 'Archivar Improvisación' }).click();
    assert.ok(!(await order()).includes('Improvisación'));
    await criteria.getByText('Archivados (1)').click();
    await criteria.getByRole('button', { name: 'Recuperar Improvisación' }).click();
    assert.ok((await order()).includes('Improvisación'));
    await criteria.getByRole('button', { name: 'Archivar Improvisación' }).click();

    // A template says first what comes in and what is archived.
    await page.getByLabel('Plantillas').selectOption('crisis');
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.getByText(/Se usarán: .* Se archivarán: /).waitFor();
    await page.getByRole('button', { name: 'Cancelar' }).last().click();
    assert.equal((await ana.scoring()).criterios.filter(c => !c.x).length, 7);

    // The three files open and hold what the screen shows.
    const file = async (format) => {
      await page.getByRole('button', { name: 'Exportar', exact: true }).click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: format, exact: true }).click()]);
      return readFileSync(await download.path());
    };
    const csv = (await file('CSV')).toString('utf8');
    assert.match(csv, /^\ufeffPuesto,/);
    assert.match(csv, /\r\n1,Chile,/);
    assert.match(csv, /,'=1\+1,/, 'a name that looks like a formula is text');
    assert.match(csv, /Muy buena negociación/);
    const { read, utils } = await import('xlsx');
    const book = read(await file('Excel'));
    const first = utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1 });
    assert.ok(first.some(line => line.includes('Chile')));
    assert.ok(Object.values(book.Sheets).every(sheet => Object.values(sheet).every(cell => !cell?.f)), 'no formulas');
    assert.equal((await file('PDF')).subarray(0, 5).toString(), '%PDF-');

    // Closed: read only everywhere, until it is reopened.
    await page.getByRole('tab', { name: 'Clasificación y premios' }).click();
    await page.getByRole('button', { name: 'Cerrar evaluación' }).click();
    await page.getByRole('button', { name: 'Cerrar evaluación' }).last().click();
    await page.getByRole('button', { name: 'Reabrir' }).waitFor();
    await page.getByRole('tab', { name: 'Delegaciones' }).click();
    await row('Chile').click();
    assert.ok(await page.getByRole('dialog').getByRole('radio').first().isDisabled());
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Reabrir' }).click();

    // The + and − of the history are the same ticks.
    await page.locator('.info-selector button', { hasText: 'Histórico' }).click();
    const poi = async () => Object.values((await ana.scoring()).marcas).filter(m => m.t === 'poi').map(m => m.d);
    const line = page.locator('tr', { hasText: 'Kenia' }).first();
    await line.getByLabel('Sumar 1 pregunta realizada').click();
    assert.deepEqual(await poi(), ['p2']);
    await line.getByLabel('Restar 1 pregunta').click();
    assert.deepEqual(await poi(), []);

    // A backup of another committee says what is lost, and saves it first.
    const old = JSON.stringify({ version: '2.0', tipo: 'openmun_full_backup', comision: 'Viejo', paises: COUNTRIES });
    await page.locator('input[type="file"][accept*="json"]').first().setInputFiles({ name: 'viejo.json', mimeType: 'application/json', buffer: Buffer.from(old) });
    await page.getByText(/El comité en pantalla tiene 15 notas o comentarios/).waitFor();
    const [saved] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar respaldo y cargar' }).click()]);
    assert.match(readFileSync(await saved.path(), 'utf8'), /Muy buena negociación/);
    await ana.until(() => window.sesion().puntuacion === null);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('two chairs in a room: each one scores blind, both see the mean, and a cut says what is left to send', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  const bea = await openPerson(app);
  try {
    await inOneRoom(ana, bea);

    for (const [person, name] of [[ana, 'Ana'], [bea, 'Bea']]) {
      await openPanel(person);
      await person.page.locator('.pt-panel .pt-evaluador input').fill(name);
      await person.page.keyboard.press('Enter');
      await person.page.locator('.pt-panel').getByText('Evalúa: ' + name).waitFor();
    }
    await tick(ana.page, 'POI hecho').click();
    await tick(bea.page, 'POI hecho').locator('b').waitFor();
    await tick(bea.page, 'POI hecho').click();
    await bea.page.getByText(/Ana también lo ha marcado hace \d+ s/).waitFor();
    await tick(ana.page, 'POI hecho').locator('b', { hasText: '2' }).waitFor();

    await criterion(ana.page, 'Oratoria').getByRole('radio', { name: '9', exact: true }).click();
    const hers = criterion(bea.page, 'Oratoria');
    await hers.getByText('Ana: ya tiene nota').waitFor();
    assert.doesNotMatch(await hers.locator('.pt-ayuda').last().innerText(), /9/);
    await hers.getByRole('radio', { name: '5', exact: true }).click();
    await hers.getByText('Ana: 9').waitFor();
    await hers.getByText('Discrepancia').waitFor();
    await criterion(ana.page, 'Oratoria').getByText('Bea: 5').waitFor();

    await ana.cut();
    await tick(ana.page, 'ROI').click();
    assert.equal(await count(ana.page, 'ROI'), '1');
    await ana.page.locator('.pt-panel').getByText('1 cambio por enviar').waitFor();
    ana.wire.cut = false;
    // A try made during the cut hangs until Socket.IO gives it up (20 s); the next one gets through.
    await tick(bea.page, 'ROI').locator('b').waitFor({ timeout: 40_000 });
    await ana.page.locator('.pt-panel').getByText('por enviar').waitFor({ state: 'detached' });
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});

test('on a phone: a sheet with its own clock, targets for a thumb and nothing out of the screen, with 193 long names', { timeout: 90_000 }, async () => {
  const many = Array.from({ length: 193 }, (_, i) => ({ id: `p${i}`, nombre: i % 3 ? `Delegación ${i}` : `República Democrática Popular de Nombrelarguísimo ${i}`, bandera: '', estatus: 'Presente' }));
  const ana = await openPerson(app, { ...DEBATE, openmun_paises: many, openmun_oradores: speakers(many.slice(0, 3)) }, { viewport: { width: 375, height: 812 }, hasTouch: true });
  const { page } = ana;
  try {
    await openPanel(ana);
    await tick(page, 'POI hecho').tap();
    assert.equal(await count(page, 'POI hecho'), '1');
    const box = await page.locator('.pt-panel').boundingBox();
    assert.ok(box.y >= 812 * 0.39 && Math.round(box.y + box.height) === 812, 'the sheet leaves the debate in sight');
    assert.ok(await page.locator('.pt-panel .pt-reloj b').isVisible());
    const small = await page.evaluate(() => [...document.querySelectorAll('.pt-panel :is(button, select, input:not([type="checkbox"]))')]
      .map(el => [el.className || el.tagName, el.getBoundingClientRect().height]).filter(([, height]) => height && height < 43.5));
    assert.deepEqual(small, []);
    assert.deepEqual(await overflow(page), []);
    // The keyboard of the phone covers the lower half: the sheet goes above it, with only what is being used.
    const keyboard = height => page.evaluate((h) => {
      Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: h });
      window.visualViewport.dispatchEvent(new Event('resize'));
    }, height);
    await page.locator('.pt-panel input[type="search"]').focus();
    await keyboard(460);
    const above = await page.locator('.pt-panel').boundingBox();
    assert.ok(above.y >= 0 && above.y + above.height <= 461, 'nothing under the keyboard');
    assert.equal(await page.locator('.pt-panel .pt-reloj').isVisible(), false);
    assert.ok(await reachable(page, '.pt-panel input[type="search"]'), 'the header of the board does not cover it');
    await page.locator('.pt-panel input[type="search"]').fill('delegación');
    assert.ok((await page.locator('.pt-resultados').boundingBox()).height > 300);
    await keyboard(812);
    await page.locator('.pt-panel .pt-reloj').waitFor();
    await page.locator('.pt-panel input[type="search"]').fill('nombrelargu');
    await page.getByRole('option').first().tap();
    await page.locator('.pt-delegacion', { hasText: 'Nombrelarguísimo 0' }).waitFor();
    assert.deepEqual(await overflow(page), []);
    await page.locator('.pt-panel').getByRole('button', { name: 'Ver la puntuación completa' }).tap();
    await page.locator('.pt-vista').waitFor();
    assert.equal(await page.locator('.pt-fila-delegacion').count(), 193);
    assert.deepEqual(await overflow(page), []);
    await page.locator('.pt-fila-delegacion').nth(3).tap();
    await page.getByRole('dialog').waitFor();
    assert.deepEqual(await overflow(page), []);
    await page.keyboard.press('Escape');
    for (const tab of ['Clasificación y premios', 'Criterios y ticks']) {
      await page.getByRole('tab', { name: tab }).tap();
      assert.deepEqual(await overflow(page), [], tab);
    }
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

const delegation = (page, name) => page.locator('.pt-panel .pt-delegacion', { hasText: name });
const search = async (page, text) => {
  await page.locator('.pt-panel input[type="search"]').fill(text);
  await page.keyboard.press('Enter');
};
const nextSpeaker = person => person.page.evaluate(() => window.sesion().controlarRelojDebate('next_speaker', { modo: 'GSL' }));

test('undo takes back what was done here, scores included, one by one and never what was there before', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  const { page } = ana;
  try {
    await ana.score('puntuarMarca', 'p2', 'poi');
    await openPanel(ana);
    const panel = page.locator('.pt-panel');
    assert.equal(await panel.getByRole('button', { name: 'Deshacer' }).count(), 0, 'nothing done here yet');
    await page.keyboard.press('u');
    assert.equal(await count(page, 'POI hecho'), '1');

    const oratory = criterion(page, 'Oratoria');
    await oratory.getByRole('radio', { name: '8', exact: true }).click();
    await oratory.getByRole('radio', { name: '2', exact: true }).click();
    await panel.locator('.pt-panel-pie').getByText('Oratoria 2: Kenia').waitFor();
    await panel.getByRole('button', { name: 'Deshacer' }).click();
    await oratory.locator('.pt-criterio-valor', { hasText: '8 ' }).waitFor();
    await panel.getByRole('button', { name: 'Deshacer' }).click();
    await oratory.getByText('Sin nota').waitFor();
    assert.equal(await panel.getByRole('button', { name: 'Deshacer' }).count(), 0);
    assert.equal(await count(page, 'POI hecho'), '1');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('after tapping a score the digits stay in that criterion, Space is the clock and Escape goes back to the ticks', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  const { page } = ana;
  try {
    await openPanel(ana);
    const panel = page.locator('.pt-panel');
    const oratory = criterion(page, 'Oratoria');
    await oratory.getByRole('radio', { name: '8', exact: true }).click();
    await page.keyboard.press('7');
    await oratory.locator('.pt-criterio-valor', { hasText: '7' }).waitFor();
    await oratory.getByRole('radio', { name: '6', exact: true }).click();
    await page.keyboard.press('Space');
    await panel.getByRole('button', { name: 'Pausar' }).waitFor();
    await oratory.locator('.pt-criterio-valor', { hasText: '6' }).waitFor();
    await page.keyboard.press('Space');
    await panel.getByRole('button', { name: 'Pausar' }).waitFor({ state: 'detached' });
    assert.deepEqual(Object.keys((await ana.scoring()).marcas), [], 'no digit became a tick');

    await page.keyboard.press('c');
    await page.keyboard.press('9');
    assert.equal(Object.values((await ana.scoring()).hojas)[0].s[0].v.length, 2, 'C goes to the next criterion');
    await page.keyboard.press('Escape');
    await page.keyboard.press('1');
    assert.equal(await count(page, 'POI hecho'), '1');

    // The keys also work with the focus on the board, out of the panel.
    await page.locator('.dashboard-tabs-scroll button').first().focus();
    await page.keyboard.press('1');
    assert.equal(await count(page, 'POI hecho'), '2');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('two chairs: a delegation being scored does not change under the finger when the other one moves the debate on', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, { ...DEBATE, openmun_oradores: [...speakers([...COUNTRIES].reverse()), { id: 'o-last', nombre: 'Kenia', bandera: '' }] });
  const bea = await openPerson(app);
  try {
    await inOneRoom(ana, bea);
    const { page } = ana;
    await openPanel(ana);
    await delegation(page, 'Kenia').waitFor();
    await criterion(page, 'Oratoria').getByRole('radio', { name: '8', exact: true }).click();
    await nextSpeaker(bea);
    await page.locator('.pt-reloj', { hasText: 'Habla: España' }).waitFor();
    await page.locator('.pt-criterio').nth(1).getByRole('radio', { name: '7', exact: true }).click();
    assert.deepEqual(Object.values((await ana.scoring()).hojas).map(h => [h.d, h.s[0].v.length]), [['p2', 2]], 'both scores are for Kenia');
    await page.getByRole('button', { name: /Ahora habla España/ }).click();
    await delegation(page, 'España').waitFor();

    // Just looking at whoever speaks: a tap that lands right after the change does not count.
    await page.evaluate(() => {
      new MutationObserver((_, observer) => {
        if (!document.querySelector('.pt-delegacion')?.textContent.includes('Chile')) return;
        observer.disconnect();
        document.querySelector('.pt-tick').click();
      }).observe(document.querySelector('.pt-panel'), { subtree: true, childList: true, characterData: true });
    });
    await nextSpeaker(bea);
    await page.getByText('Ahora habla Chile. Ese toque no se ha contado.').waitFor();
    assert.deepEqual(Object.keys((await ana.scoring()).marcas), []);
    await page.waitForTimeout(650);
    await tick(page, 'POI hecho').click();
    assert.equal(await count(page, 'POI hecho'), '1');

    // Whoever moves the debate on goes with it, even with a score just given.
    await criterion(page, 'Oratoria').getByRole('radio', { name: '6', exact: true }).click();
    await page.locator('.pt-panel').getByRole('button', { name: /siguiente orador/i }).click();
    await delegation(page, 'Kenia').waitFor();
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});

test('a JSON with only delegations, from the import dialog: the list changes and the committee and its scores stay', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const { page } = ana;
  try {
    await ana.score('puntuarNota', 'p0', 0, 'ora', 8);
    await goTo(page, 'Comienzo');
    await page.locator('.country-matrix-add').click();
    const dialog = page.locator('.country-import-dialog-content');
    await dialog.getByRole('button', { name: 'Archivo' }).click();
    await dialog.locator('input[accept*=".json"]').setInputFiles({ name: 'lista.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{ nombre: 'Chile' }, { nombre: 'Kenia' }, { nombre: 'Perú' }])) });
    await dialog.getByText('Revisión: 3 delegaciones').waitFor();
    await dialog.getByRole('button', { name: 'Importar y Reemplazar' }).click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: /reemplazar|sustituir|confirmar/i }).last();
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await ana.until(() => window.sesion().paises.some(p => p.nombre === 'Perú'));
    const state = await page.evaluate(() => {
      const s = window.sesion();
      return { comite: s.nombreComite, tema: s.agendaSesion?.temaActual, discursos: s.registroIntervenciones.length, chile: s.paises.find(p => p.nombre === 'Chile').id, nombres: s.paises.map(p => p.nombre).sort() };
    });
    assert.deepEqual(state, { comite: 'Consejo', tema: 'Agua', discursos: 1, chile: 'p0', nombres: ['Chile', 'Kenia', 'Perú'] });
    assert.equal(Object.values((await ana.scoring()).hojas)[0].d, 'p0');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('the panel follows the timer on screen: GSL, moderated caucus and amendments', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, { ...DEBATE, openmun_oradores_caucus: speakers([COUNTRIES[0]]), openmun_caucus: { activo: true, tema: 'Agua', tipo: 'Caucus Moderado', tiempoTotal: 600, tiempoOrador: 60 } });
  const { page } = ana;
  try {
    await openPanel(ana);
    await delegation(page, 'Kenia').waitFor(); // the caucus is open, but the list on screen is the GSL
    await goTo(page, 'Debate');
    await delegation(page, 'Chile').waitFor();
    await goTo(page, 'Enmiendas');
    await page.locator('.pt-reloj', { hasText: 'Enmiendas: Chile' }).waitFor();
    assert.equal(await page.locator('.pt-panel').getByText('habla', { exact: true }).count(), 0);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('what openMUN counted can be set aside from the panel, and criteria without weight say so', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  const { page } = ana;
  try {
    await openPanel(ana);
    await search(page, 'chile');
    const panel = page.locator('.pt-panel');
    await panel.locator('summary', { hasText: '(automático)' }).click();
    await panel.getByRole('button', { name: 'No contar' }).first().click();
    await panel.getByRole('button', { name: 'Contar', exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Deshacer' }).click();
    await panel.getByRole('button', { name: 'Contar', exact: true }).waitFor({ state: 'detached' });

    for (const { id } of (await ana.scoring()).criterios) await ana.score('guardarElementoPuntuacion', 'criterios', id, { p: 0 });
    await openView(ana);
    await page.getByRole('tab', { name: 'Criterios y ticks' }).click();
    await page.getByText(/Ningún criterio tiene peso/).waitFor();
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('the panel leaves the timer in sight on a small laptop and stays usable with little height', { timeout: 60_000 }, async () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, nombre: `Delegación ${i}`, bandera: '', estatus: 'Presente' }));
  const ana = await openPerson(app, { ...DEBATE, openmun_paises: many, openmun_oradores: speakers(many.slice(0, 3)) }, { viewport: { width: 1024, height: 768 } });
  const { page } = ana;
  try {
    await openPanel(ana);
    const main = await page.locator('.con-puntuar > main').boundingBox();
    assert.ok(main.x + main.width <= 1024 - 359, 'the panel covers nothing of the board');
    const list = await page.locator('.con-puntuar [data-widget="lista_oradores"]').boundingBox();
    assert.ok(list.width > 220, 'the names of the list fit in a line');
    assert.deepEqual(await overflow(page), []);
    // The arrows keep the chosen one in sight.
    await page.locator('.pt-panel input[type="search"]').fill('deleg');
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
    assert.ok(await page.evaluate(() => {
      const [list, chosen] = ['.pt-resultados', '.pt-resultados [aria-selected="true"]'].map(s => document.querySelector(s).getBoundingClientRect());
      return chosen.top >= list.top - 1 && chosen.bottom <= list.bottom + 1;
    }));
    await page.keyboard.press('Escape');
    for (const [width, height] of [[375, 420], [812, 375]]) {
      await page.setViewportSize({ width, height });
      const room = await page.locator('.pt-panel-cuerpo').boundingBox();
      assert.ok(room.height > height * 0.55, `${width}×${height}: ${room.height}`);
      await page.locator('.pt-panel-cuerpo').evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert.ok(await page.locator('.pt-delegacion').isVisible());
      const [body, name] = [await page.locator('.pt-panel-cuerpo').boundingBox(), await page.locator('.pt-delegacion').boundingBox()];
      assert.ok(await reachable(page, '.pt-delegacion h3'), 'the header of the board does not cover it');
      assert.ok(name.y >= body.y - 1 && name.y < body.y + 20, 'who is being scored stays on top');
      assert.deepEqual(await overflow(page), []);
    }
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
