// The committee prepared in this browser survives a mistyped code, a link to another room and going into
// another committee; and going Online keeps its clock.
//
//   node scripts/local-work.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const kept = person => person.page.evaluate(() => [localStorage.getItem('openmun_comite'), JSON.parse(localStorage.getItem('openmun_intervenciones') || '[]').length]);
const code = () => 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
const join = async (person, room) => {
  await person.page.goto(`${app.url}/?mode=join&room=${room}`);
  await person.page.locator('.join-role', { hasText: 'Delega' }).click();
  await person.page.locator('.join-submit').click();
};

test('a wrong code touches nothing, and the right one puts the local committee away to bring it back', { timeout: 90_000 }, async () => {
  const host = await openPerson(app, LOCAL);
  const ana = await openPerson(app, { ...LOCAL, openmun_comite: 'Mi comité', openmun_last_room_id: 'MUN-VIEJA1' });
  try {
    const room = code();
    await live(host, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);

    await join(ana, code());
    await ana.page.getByRole('alert').first().waitFor();
    assert.deepEqual(await kept(ana), ['Mi comité', 1], 'a room that does not exist');

    await join(ana, room);
    await ana.page.getByRole('button', { name: /España/ }).first().click();
    await ana.page.keyboard.press('Enter');
    await ana.page.locator('.room-status').waitFor();

    // Back on the chair's panel, the menu offers it.
    await ana.page.goto(app.url + '/?mode=chair');
    await ana.page.locator('.dashboard-tabs-scroll').waitFor();
    await ana.page.locator('.dashboard-sidebar-toggle').last().click();
    await ana.page.getByRole('button', { name: /Gestión de Sesión/ }).click();
    const back = ana.page.getByRole('menuitem', { name: /Volver a Mi comité/ });
    await back.waitFor();
    if (process.env.SHOTS) await ana.page.screenshot({ path: `${process.env.SHOTS}/recover.png` });
    await back.click();
    await ana.until(() => window.sesion?.()?.nombreComite === 'Mi comité');
    assert.deepEqual(await kept(ana), ['Mi comité', 1]);
    assert.deepEqual(ana.errors, []);
  } finally { await host.close(); await ana.close(); }
});

test('going Online keeps the clock and the mode, and a full browser does not break the page', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, { ...LOCAL, openmun_tipo_sesion: 'informal',
    openmun_reloj_debate: { modo: 'GSL', corriendo: false, segundosRestantes: 77, tiempoInicial: 90, timestamp: 1 } });
  try {
    await live(ana, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', code());
    await ana.page.waitForTimeout(500);
    const now = await ana.page.evaluate(() => { const s = window.sesion(); return [s.relojDebateState.tiempoInicial, s.relojDebateState.segundosRestantes, s.tipoSesion]; });
    assert.deepEqual(now, [90, 77, 'informal']);

    await ana.page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await ana.page.evaluate(() => window.sesion().agregarOrador({ nombre: 'Kenia' }));
    await ana.page.getByText('Este navegador no tiene sitio', { exact: false }).waitFor();
    await ana.until(() => window.sesion().oradoresCola.length === 1);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('deleting the session also deletes its votes and notes, and they do not come back with the next vote', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const { page } = ana;
  const tab = name => page.locator('.dashboard-tabs-scroll button', { hasText: name }).first().click();
  const vote = async title => {
    await tab('Votación');
    await page.getByPlaceholder(/Asunto o Título/).first().fill(title);
    await page.locator('.vote-open-button').first().click();
    await page.getByRole('group', { name: 'Resultado' }).first().getByRole('button', { name: 'Aprobada' }).click();
    await page.locator('.vote-open-button').first().click();
    await ana.until(text => window.sesion().historicoVotaciones.some(v => v.asunto === text), title);
  };
  const titles = () => page.evaluate(() => [window.sesion().historicoVotaciones, JSON.parse(localStorage.getItem('openmun_historico_votaciones') || '[]')].map(list => list.map(v => v.asunto)));
  try {
    await vote('Del comité anterior');
    await page.evaluate(() => window.sesion().setNotasOradores([{ id: 'n1', pais: 'Chile', nota: 'Del comité anterior' }]));

    await page.locator('.dashboard-sidebar-toggle').last().click();
    await page.getByRole('button', { name: /Gestión de Sesión/ }).click();
    await page.getByRole('menuitem', { name: /Eliminar sesión/i }).click();
    await page.getByRole('button', { name: 'Eliminar sesión', exact: true }).last().click();
    await ana.until(() => window.sesion().paises.length === 0);
    assert.deepEqual(await titles(), [[], []]);
    assert.equal(await page.evaluate(() => window.sesion().notasOradores.length), 0);

    await page.evaluate(countries => window.sesion().setPaises(countries), LOCAL.openmun_paises);
    await vote('Del comité nuevo');
    await page.reload();
    await page.waitForFunction(() => window.sesion?.());
    assert.deepEqual(await titles(), [['Del comité nuevo'], ['Del comité nuevo']]);
    await tab('Info');
    await page.getByRole('tab', { name: 'Votaciones' }).click();
    await page.locator('.vote-log li', { hasText: 'Del comité nuevo' }).waitFor();
    assert.equal(await page.locator('.vote-log li').count(), 1);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('going into another committee leaves the votes and notes of the previous one behind', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, { ...LOCAL, openmun_comite: 'Mi comité',
    openmun_historico_votaciones: [{ id: 'v1', asunto: 'Del comité anterior', estado: 'aprobada', fecha: new Date().toISOString() }],
    openmun_notas_oradores: [{ id: 'n1', pais: 'Chile', nota: 'Del comité anterior' }] });
  try {
    const before = await ana.page.evaluate(() => [window.sesion().historicoVotaciones.length, window.sesion().notasOradores.length]);
    assert.deepEqual(before, [1, 1]);
    await ana.page.evaluate(async () => { const { dejarComite } = await import('/src/utils/almacen.js'); dejarComite('mun-otro'); });
    await ana.until(() => window.sesion().paises.length === 0);
    const after = await ana.page.evaluate(() => [window.sesion().historicoVotaciones.length, window.sesion().notasOradores.length]);
    assert.deepEqual(after, [0, 0]);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
