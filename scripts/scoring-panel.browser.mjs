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

test('the panel: the speaker first, one tap per tick, the keyboard, and the debate goes on', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  const { page } = ana;
  try {
    await goTo(page, 'GSL');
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
    assert.equal(await count(page, 'ROI'), '1');
    assert.equal(await page.evaluate(() => window.sesion().oradoresCola[0].nombre), 'Kenia');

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
    await panel.locator('textarea').fill('Escucha y responde');
    await panel.getByRole('button', { name: /siguiente orador/i }).click();
    await panel.getByRole('button', { name: /Ahora habla España/ }).click();
    await panel.locator('.pt-delegacion', { hasText: 'España' }).waitFor();
    assert.equal(Object.values((await ana.scoring()).hojas).find(h => h.d === 'p2').s[0].c, 'Escucha y responde');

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
    await card.locator('textarea').fill('Muy buena negociación');
    await card.getByRole('button', { name: 'Delegación siguiente' }).click();
    for (const radio of await page.getByRole('dialog').getByRole('radio', { name: '6', exact: true }).all()) await radio.click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });

    await page.getByRole('tab', { name: 'Clasificación y premios' }).click();
    assert.match(await page.locator('.pt-clasificacion li').first().innerText(), /1\s+Chile/);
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
    await page.waitForFunction(() => document.querySelectorAll('.pt-editor')[0].children[4].querySelector('input').value === 'Improvisación');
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
    assert.equal((await ana.scoring()).criterios.filter(c => !c.x).length, 6);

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
    await page.getByText(/El comité en pantalla tiene 13 notas o comentarios/).waitFor();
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
    await tick(bea.page, 'ROI').locator('b').waitFor();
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
