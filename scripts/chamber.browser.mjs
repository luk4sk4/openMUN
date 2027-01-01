// Committees with rules of their own: the vote of a parliament seat by seat, pacts, the order of the debate and
// the characters of a crisis, on the chair's screen, the projector and the phones.
//
//   node scripts/chamber.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const saved = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const until = async (check, what) => { for (let i = 0; i < 60; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(what); };
const shot = async (page, name) => { await page.waitForTimeout(300); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function openWith(template, { width = 1440, theme = 'dark' } = {}) {
  const context = await app.browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('dialog', dialog => { errors.push('dialog: ' + dialog.message()); dialog.dismiss(); });
  await page.addInitScript(theme => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    if (theme === 'light') localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode: 'light' } }));
  }, theme);
  await page.goto(app.url + '/');
  await tab(page, 'Comienzo');
  if (template) await page.locator('.committee-templates button', { hasText: template }).click();
  return { page, errors, close: () => context.close() };
}
const tab = (page, name) => page.locator('.dashboard-tabs-scroll button', { hasText: name }).first().click();
const vote = (page, group, sense) => page.getByRole('group', { name: `Voto de ${group}` }).getByRole('button', { name: sense, exact: true }).click();

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`the Congress votes seat by seat and adds up pacts, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, close } = await openWith('Congreso de los Diputados', { width, theme });
    try {
      await tab(page, 'Cámara');
      const chamber = page.locator('.camara').filter({ has: page.locator('.camara-dibujo') });
      await chamber.getByText('10 grupos ausentes: no votan.').waitFor();
      await shot(page, `camara-ausentes-${width}-${theme}`);
      await chamber.getByRole('button', { name: 'Marcar presentes' }).click();
      await chamber.getByText('10 grupos ausentes').waitFor({ state: 'detached' });

      assert.equal(await chamber.getByLabel('Qué se vota').inputValue(), 'Debate de investidura');
      await chamber.getByLabel('Qué se vota').fill('Investidura');
      await chamber.getByLabel('Qué se vota').press('Enter');
      await chamber.getByRole('button', { name: 'Absoluta: 176' }).click();
      await chamber.locator('.vote-open-button').click();
      const status = chamber.locator('.camara-estado');
      await vote(page, 'Grupo Popular', 'A Favor');
      await status.getByText('Faltan 43 para 176').waitFor();
      await vote(page, 'Grupo VOX', 'A Favor');
      await vote(page, 'Grupo Socialista', 'En Contra');
      await shot(page, `camara-voto-${width}-${theme}`);
      assert.equal(await chamber.locator('.camara-dibujo path[data-voto="contra"]').count(), 1);
      const { votos, minimoFavor, asunto } = await saved(page, 'openmun_votacion');
      assert.deepEqual([Object.keys(votos).length, minimoFavor, asunto], [3, 176, 'Investidura']);
      assert.ok(await fits(page), 'no sideways scroll');

      // A pact is a sum: the vote does not move.
      await chamber.getByRole('button', { name: 'Pactos' }).click();
      await chamber.locator('.camara-grupo-pacto', { hasText: 'Grupo Socialista' }).click();
      await chamber.locator('.camara-grupo-pacto', { hasText: 'Grupo Popular' }).click();
      await chamber.locator('.camara-metas').getByText('Absoluta: Llega a 176').waitFor();
      await shot(page, `camara-pactos-${width}-${theme}`);
      assert.deepEqual((await saved(page, 'openmun_votacion')).votos, votos);

      // The other voting panel speaks of the same majorities.
      await tab(page, 'Votación');
      assert.equal(await page.getByRole('button', { name: 'Absoluta: 176' }).first().getAttribute('aria-pressed'), 'true');
      // Its parties are in no country: beside the list goes the chamber, not a map of the world with nobody on it.
      await page.locator('.camara-dibujo path').first().waitFor();
      assert.ok(await fits(page), 'no sideways scroll');
      await shot(page, `camara-votacion-${width}-${theme}`);
      await page.reload();
      await page.getByRole('button', { name: 'Absoluta: 176' }).first().waitFor();
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test(`Federal Europe: every party and every state can be told apart, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    for (const [template, groups] of [['Cámara de la Ciudadanía', 9], ['Senado de los Estados', 27]]) {
      const { page, errors, close } = await openWith(template, { width, theme });
      try {
        assert.equal(await page.locator('.dashboard-agenda').textContent(), '3 temas pendientes');
        await tab(page, 'Cámara');
        const chamber = page.locator('.camara').filter({ has: page.locator('.camara-dibujo') });
        await chamber.getByRole('button', { name: 'Marcar presentes' }).click();
        const seats = chamber.locator('.camara-dibujo path');
        assert.equal(await seats.count(), groups);
        // The seats still to vote, as painted: far enough from the background, and never like the next group.
        const seen = await seats.evaluateAll(paths => {
          const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
          const pixel = (...layers) => { ctx.clearRect(0, 0, 1, 1); for (const [fill, alpha] of layers) { ctx.globalAlpha = alpha; ctx.fillStyle = fill; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const light = rgb => rgb.map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
          const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
          const back = getComputedStyle(paths[0].closest('.camara')).backgroundColor;
          return paths.map(path => { const { fill } = getComputedStyle(path); return { fill, pending: contrast(pixel([back, 1], [fill, 0.38]), pixel([back, 1])), full: contrast(pixel([fill, 1]), pixel([back, 1])) }; });
        });
        for (const { fill, pending, full } of seen) assert.ok(pending >= 1.3 && full >= 2.2, `${template}: ${fill} ${pending.toFixed(2)} ${full.toFixed(2)}`);
        seen.forEach(({ fill }, i) => assert.notEqual(fill, seen[i + 1]?.fill));
        const codes = chamber.locator('.camara-codigo');
        assert.equal(await codes.count(), template.startsWith('Senado') ? 27 : 0);
        if (await codes.count()) assert.equal(await codes.first().isVisible(), width > 400);
        // No name is cut.
        assert.ok(await chamber.locator('.camara-grupos li > span').evaluateAll(names => names.every(n => n.scrollWidth <= n.clientWidth && getComputedStyle(n).textOverflow !== 'ellipsis')));
        await shot(page, `europa-${groups}-${width}-${theme}`);
        assert.ok(await fits(page), 'no sideways scroll');
        assert.deepEqual(errors, []);
      } finally { await close(); }
    }
  });

  test(`the order of the debate gives each group its time, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, close } = await openWith('Congreso de los Diputados', { width, theme });
    try {
      await tab(page, 'Cámara');
      const order = page.locator('.camara').filter({ has: page.locator('.camara-turno') });
      await order.getByRole('button', { name: /Réplica/ }).click();
      await order.getByRole('timer').getByText('10:00').waitFor();
      const minutes = order.getByLabel('Minutos por grupo');
      assert.equal(await minutes.inputValue(), '10');
      await minutes.fill('0');
      await order.getByRole('alert').waitFor();
      assert.ok(await order.getByRole('button', { name: 'Preparar turnos' }).isDisabled());
      await minutes.fill('6');
      await order.getByRole('button', { name: 'Según escaños' }).click();
      await order.getByRole('button', { name: 'Preparar turnos' }).click();
      await until(async () => (await saved(page, 'openmun_oradores'))?.length === 10, 'the ten turns are on the list');
      const turns = await saved(page, 'openmun_oradores');
      assert.equal(turns[0].nombre, 'Grupo Popular');
      assert.ok(turns[0].tiempoCedido > turns[9].tiempoCedido && turns.reduce((s, x) => s + x.tiempoCedido, 0) <= 3600);
      await order.locator('.camara-orador').getByText('Grupo Popular').waitFor();
      await shot(page, `camara-orden-${width}-${theme}`);
      await order.getByRole('button', { name: 'Siguiente turno' }).click();
      await order.locator('.camara-orador').getByText('Grupo Socialista').waitFor();
      // Turns already waiting are not replaced without asking.
      await order.getByRole('button', { name: 'Preparar turnos' }).click();
      await page.getByRole('button', { name: 'Cancelar' }).click();
      assert.equal((await saved(page, 'openmun_oradores')).length, 9);
      assert.ok(await fits(page), 'no sideways scroll');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });

  test(`the characters of a crisis have a status and a power, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, close } = await openWith('ExComm', { width, theme });
    try {
      await tab(page, 'Personajes');
      const panel = page.locator('.camara').filter({ has: page.locator('.camara-ficha') });
      await panel.locator('.camara-lista button', { hasText: 'Lyndon B. Johnson' }).click();
      const card = panel.locator('.camara-ficha');
      await card.getByText('Sondea al Congreso').waitFor();
      await card.getByText('Los mensajes privados necesitan la sala en vivo').waitFor();
      await card.getByRole('button', { name: 'Disponible' }).click();
      await card.getByRole('button', { name: 'Usado' }).waitFor();
      await card.getByRole('button', { name: 'Detenido' }).click();
      await card.getByText('no vota').waitFor();
      await shot(page, `personajes-${width}-${theme}`);
      const johnson = (await saved(page, 'openmun_paises')).find(p => p.nombre === 'Lyndon B. Johnson');
      assert.deepEqual([johnson.situacion, johnson.poderUsado, johnson.cargo], ['detenido', true, 'Vicepresidente']);
      assert.ok(await fits(page), 'no sideways scroll');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('the Commons face each other without abstentions, and a UN committee has none of this', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await openWith('Cámara de los Comunes');
  try {
    // One undo takes the whole template back, with its tab; the chair does not stay on an empty one.
    await tab(page, 'Cámara');
    await page.locator('.camara-dibujo').waitFor();
    await page.keyboard.press('Control+z');
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Cámara' }).waitFor({ state: 'detached' });
    await page.locator('.committee-templates button', { hasText: 'Cámara de los Comunes' }).click();
    await tab(page, 'Cámara');
    await page.locator('.camara-dibujo.is-enfrentada').waitFor();
    await page.getByRole('button', { name: 'Marcar presentes' }).click();
    const laborista = page.getByRole('group', { name: 'Voto de Partido Laborista' });
    assert.deepEqual(await laborista.getByRole('button').evaluateAll(all => all.map(b => b.getAttribute('aria-label'))), ['Aye', 'No']);
    await vote(page, 'Partido Laborista', 'Aye');
    await vote(page, 'Partido Conservador', 'No');
    await shot(page, 'camara-comunes');
    assert.deepEqual(errors, []);
  } finally { await close(); }
  const un = await openWith('G20');
  try {
    await un.page.locator('.attendance-row').first().waitFor();
    assert.equal(await un.page.locator('.dashboard-tabs-scroll button', { hasText: /Cámara|Personajes/ }).count(), 0);
  } finally { await un.close(); }
});

async function join(phone, room, name) {
  await phone.page.goto(`${app.url}/?mode=join&room=${room}`);
  await phone.page.locator('.join-role', { hasText: 'Delega' }).click();
  await phone.page.locator('.join-submit').click();
  await phone.page.getByRole('button', { name: new RegExp(name) }).first().click();
  await phone.page.keyboard.press('Enter');
  await phone.page.locator('.room-status').waitFor();
}
const people = async template => {
  const chair = await openPerson(app, { ...LOCAL, openmun_paises: [], openmun_comite: '' });
  await tab(chair.page, 'Comienzo');
  await chair.page.locator('.committee-templates button', { hasText: template }).click();
  const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
  return { chair, room };
};

test('a private message reaches one character and nobody else', { timeout: 90_000 }, async () => {
  const { chair, room } = await people('ExComm');
  const [johnson, kennedy] = await Promise.all([1, 2].map(() => openPerson(app, {}, { viewport: { width: 375, height: 812 } })));
  try {
    await join(johnson, room, 'Lyndon B. Johnson');
    await join(kennedy, room, 'John F. Kennedy');
    await johnson.page.locator('.camara-papel').getByText('Sondea al Congreso').waitFor();
    await tab(chair.page, 'Personajes');
    await chair.page.locator('.camara-lista button', { hasText: 'Lyndon B. Johnson' }).click();
    await chair.page.getByRole('button', { name: 'Enviar en privado' }).click();
    await chair.page.getByText('Escribe el mensaje.').waitFor();
    await chair.page.getByLabel(/Mensaje privado para Lyndon/).fill('Averigua quién filtra a la prensa');
    await chair.page.getByRole('button', { name: 'Enviar en privado' }).click();
    await chair.page.locator('.camara-enviados').getByText('Averigua quién filtra a la prensa').waitFor();
    await johnson.page.getByRole('button', { name: /Crisis/ }).first().click();
    await johnson.page.getByText('Averigua quién filtra a la prensa').first().waitFor();
    await chair.page.locator('.camara-enviados').getByText('Leído').waitFor();
    await shot(chair.page, 'personajes-privado');
    await shot(johnson.page, 'movil-papel');
    const seen = await kennedy.page.evaluate(() => document.body.innerText + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    assert.doesNotMatch(seen, /Averigua/);
    // Out of play: the phone says so.
    await chair.page.getByRole('button', { name: 'Fuera de juego' }).click();
    await johnson.page.getByRole('button', { name: /Debate/ }).first().click();
    await johnson.page.locator('.camara-papel').getByText('Fuera de juego').waitFor();
    assert.deepEqual([chair.errors, johnson.errors, kennedy.errors], [[], [], []]);
  } finally { await Promise.all([chair, johnson, kennedy].map(p => p.close())); }
});

test('phones and projector draw the same vote', { timeout: 90_000 }, async () => {
  const { chair, room } = await people('Congreso de los Diputados');
  const phone = await openPerson(app, {}, { viewport: { width: 375, height: 812 } });
  try {
    await join(phone, room, 'Grupo Popular');
    await tab(chair.page, 'Cámara');
    await chair.page.getByRole('button', { name: 'Marcar presentes' }).click();
    await chair.page.getByLabel('Qué se vota').fill('Ley de vivienda');
    await chair.page.getByLabel('Qué se vota').press('Enter');
    await chair.page.locator('.camara .vote-open-button').click();
    await phone.page.locator('.live-vote').getByRole('button', { name: 'A Favor', exact: true }).click();
    await chair.page.locator('.camara-numero').getByText('133').waitFor();
    await phone.page.getByRole('button', { name: /Cámara/ }).first().click();
    await phone.page.locator('.camara-movil .camara-numero').first().getByText('133').waitFor();
    await phone.page.locator('.camara-grupo-pacto', { hasText: 'Grupo Popular' }).click();
    assert.ok(await fits(phone.page), 'no sideways scroll');
    await shot(phone.page, 'movil-camara');
    await chair.page.locator('.dashboard-sidebar-toggle').last().click();
    const [screen] = await Promise.all([chair.page.context().waitForEvent('page'), chair.page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click()]);
    await screen.locator('.room-screen-chamber .camara-numero').getByText('133').waitFor();
    await shot(screen, 'proyector-camara');
    assert.deepEqual([chair.errors, phone.errors], [[], []]);
  } finally { await chair.close(); await phone.close(); }
});
