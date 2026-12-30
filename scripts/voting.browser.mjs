// A vote from start to end: the chair opens it, the room screen and the phones show it, the roll call
// survives changing tabs, the chair has the last word, and the result stays in Info.
//
//   node scripts/voting.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const tab = (person, name) => person.page.locator('.dashboard-tabs-scroll button', { hasText: name }).first().click();
const widget = person => person.page.locator('.vote-open-button').first();
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('Local: the chair opens, calls the roll, decides and closes; the result stays in Info', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, { ...LOCAL, openmun_paises: COUNTRIES.map((p, i) => ({ ...p, veto: i === 0 })) });
  const { page } = ana;
  try {
    await tab(ana, 'Votación');
    await page.getByPlaceholder(/Asunto o Título/).first().fill('Resolución 1.1');
    const opened = page.context().waitForEvent('page');
    await page.locator('.dashboard-sidebar-toggle').last().click();
    await page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click();
    const screen = await opened;
    screen.setDefaultTimeout(10_000);
    await screen.setViewportSize({ width: 1280, height: 720 });

    // The roll call opens the vote, and the room reads who is called.
    await page.getByRole('button', { name: 'Modo Roll Call' }).first().click();
    await screen.locator('.room-screen-called', { hasText: 'Chile' }).waitFor();
    await shot(screen, 'vote-screen-call');
    const call = page.locator('.vote-call').first();
    await call.getByRole('button', { name: 'Pasar', exact: true }).click();
    await screen.locator('.room-screen-called', { hasText: 'España' }).waitFor();
    await call.getByRole('button', { name: 'A Favor', exact: true }).click();
    // Leaving the tab does not lose the place.
    await tab(ana, 'GSL');
    await tab(ana, 'Votación');
    await call.getByText('Kenia', { exact: true }).waitFor();
    await shot(page, 'vote-chair-call');
    // One Ctrl+Z takes back the vote and the call.
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Control+z');
    await call.getByText('España', { exact: true }).waitFor();
    await call.getByRole('button', { name: 'A Favor', exact: true }).click();
    await call.getByRole('button', { name: 'A Favor', exact: true }).click();
    await call.getByText(/Ronda 2/).waitFor();
    await call.getByRole('button', { name: 'En Contra', exact: true }).click();
    await screen.locator('.room-screen-result', { hasText: 'Vetada' }).waitFor();

    // The veto was cast, and the chair still has the last word: said as such, and undoable.
    await page.getByRole('group', { name: 'Resultado' }).first().getByRole('button', { name: 'Aprobada' }).click();
    await screen.locator('.room-screen-result', { hasText: 'Decisión de la Mesa' }).waitFor();
    await shot(screen, 'vote-screen-decided');
    await shot(page, 'vote-chair-decided');
    await widget(ana).click();
    await ana.until(() => window.sesion().tipoSesion === 'formal');
    await screen.locator('.room-screen-result', { hasText: 'Aprobada' }).waitFor(); // still there for a moment
    const [log] = await page.evaluate(() => window.sesion().historicoVotaciones);
    assert.deepEqual([log.asunto, log.estado, log.decidida, log.favor, log.contra], ['Resolución 1.1', 'aprobada', true, 2, 1]);

    await tab(ana, 'Info');
    await page.getByRole('tab', { name: 'Votaciones' }).click();
    const entry = page.locator('.vote-log li');
    await entry.locator('summary').click();
    await entry.getByText('España, Kenia').waitFor();
    await entry.getByText('Decisión de la Mesa', { exact: false }).waitFor();
    await shot(page, 'vote-info');
    assert.ok(await fits(page));
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('explaining the vote is one list with one clock, wherever the chair looks', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const { page } = ana;
  try {
    await page.evaluate(() => {
      const s = window.sesion();
      s.registrarVotoPais('p0', 'favor_derechos');
      s.registrarVotoPais('p1', 'contra_derechos');
      s.registrarVotoPais('p2', 'favor');
    });
    await tab(ana, 'Votación');
    const rights = page.locator('.rights-panel');
    await rights.first().waitFor();
    assert.equal(await rights.count(), 1, 'once in this tab');
    await shot(page, 'vote-rights');
    await rights.getByRole('button', { name: 'Concluir intervención' }).click();
    await rights.getByRole('button', { name: 'Iniciar', exact: true }).click();
    await rights.getByText(/: 1 de 2/).waitFor();
    await tab(ana, 'Enmiendas');
    await rights.getByText(/: 1 de 2/).waitFor();
    await rights.locator('.rights-speaker-name', { hasText: 'España' }).waitFor();
    if (process.env.SHOTS) await page.waitForTimeout(300);
    await shot(page, 'vote-rights-amend');
    await rights.getByRole('button', { name: 'Pausar' }).waitFor();
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('a phone votes only while the vote is open, and then reads the result', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const phone = await openPerson(app, {}, { viewport: { width: 375, height: 812 } });
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(ana, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await phone.page.goto(`${app.url}/?mode=join&room=${room}`);
    await phone.page.locator('.join-role', { hasText: 'Delega' }).click();
    await phone.page.locator('.join-submit').click();
    await phone.page.getByRole('button', { name: /España/ }).first().click();
    await phone.page.keyboard.press('Enter');
    await phone.page.locator('.room-status').waitFor();
    const card = phone.page.locator('.live-vote');
    assert.equal(await card.count(), 0, 'nothing to vote yet');

    await tab(ana, 'Votación');
    await widget(ana).click();
    await card.getByText('Votación abierta').waitFor();
    await card.getByRole('button', { name: 'A Favor', exact: true }).click();
    await card.getByText(/Voto emitido/i).waitFor();
    await ana.until(() => window.sesion().votacionSesion.votos.p1 === 'favor');
    await shot(phone.page, 'vote-phone-open');
    assert.ok(await fits(phone.page));

    // Two delegations are missing: closing asks first, then counts what there is.
    await widget(ana).click();
    await ana.page.getByText('Faltan 2 delegaciones por votar', { exact: false }).waitFor();
    await ana.page.getByRole('button', { name: 'Cerrar votación' }).last().click();
    await card.getByText('Rechazada').waitFor();
    await card.getByText('A Favor: 1', { exact: false }).waitFor();
    await shot(phone.page, 'vote-phone-result');
    await card.getByRole('button', { name: 'Cerrar' }).click();
    await card.waitFor({ state: 'detached' });

    // The next vote starts empty.
    await widget(ana).click();
    await card.getByText('Votación abierta').waitFor();
    assert.equal(await card.getByText(/Voto emitido/i).count(), 0);
    assert.deepEqual([ana.errors, phone.errors], [[], []]);
  } finally { await ana.close(); await phone.close(); }
});

test('a vote reaches a phone that is reading another tab, and counting hands asks before clearing it', { timeout: 90_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const phone = await openPerson(app, {}, { viewport: { width: 375, height: 812 } });
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(ana, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await phone.page.goto(`${app.url}/?mode=join&room=${room}`);
    await phone.page.locator('.join-role', { hasText: 'Delega' }).click();
    await phone.page.locator('.join-submit').click();
    await phone.page.getByRole('button', { name: /España/ }).first().click();
    await phone.page.keyboard.press('Enter');
    await phone.page.locator('.room-status').waitFor();
    await phone.page.getByRole('button', { name: /^Avisos/ }).first().click();

    await tab(ana, 'Votación');
    await widget(ana).click();
    await phone.page.locator('.toast-region').getByText('Votación abierta').waitFor();
    const card = phone.page.locator('.live-vote');
    await card.getByRole('button', { name: 'A Favor', exact: true }).click();
    await ana.until(() => window.sesion().votacionSesion.votos.p1 === 'favor');
    assert.ok(await fits(phone.page));

    // A show of hands keeps no names: the vote with a name is cleared only if the chair says so.
    await tab(ana, 'Enmiendas');
    const { page } = ana;
    const more = page.getByRole('button', { name: 'Una mano más: A Favor' }).first();
    await more.click();
    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: '¿Contar a mano alzada?' });
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal(await page.evaluate(() => window.sesion().votacionSesion.votos.p1), 'favor');
    await more.click();
    await dialog.getByRole('button', { name: 'Contar manos' }).click();
    await ana.until(() => window.sesion().votacionSesion.manos?.favor >= 1);
    await more.click(); // from here on there is nothing to lose
    await ana.until(() => window.sesion().votacionSesion.manos?.favor >= 2);
    assert.deepEqual([ana.errors, phone.errors], [[], []]);
  } finally { await ana.close(); await phone.close(); }
});
