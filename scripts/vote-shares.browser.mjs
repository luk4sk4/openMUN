// A parliament votes with the seats of each party: the template brings them, the chair changes them
// in «Reparto de votos», and the count, the majorities and the log use them.
//
//   node scripts/vote-shares.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const countries = page => page.evaluate(() => JSON.parse(localStorage.getItem('openmun_paises')));
const until = async (page, check) => {
  for (let i = 0; i < 50; i++) { if (check(await countries(page))) return; await page.waitForTimeout(100); }
  assert.fail('the list was not saved in 5 s');
};

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`the chair sets the votes of each party and they count, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const context = await app.browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, locale: 'es-ES' });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.addInitScript(theme => {
      localStorage.setItem('openmun_legal_accepted_v1', 'true');
      if (theme === 'light') localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode: 'light' } }));
    }, theme);
    const shot = async name => { await page.waitForTimeout(300); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/votos-${name}-${width}-${theme}.png` }); };
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    try {
      await page.goto(app.url + '/');
      await page.locator('.dashboard-tabs-scroll button').first().click();
      await page.locator('.committee-templates button', { hasText: 'Congreso de los Diputados' }).click();
      const share = votes => width === 375 ? votes : `${votes} votos`; // a phone shows the number alone, so the names fit
      const row = name => page.locator('.attendance-row', { hasText: name });
      await row('Grupo Popular').locator('.attendance-votes').getByText(share('133'), { exact: true }).locator('visible=true').waitFor();

      // Everything at once.
      await page.getByRole('button', { name: 'Reparto de votos' }).click();
      const dialog = page.getByRole('dialog', { name: 'Reparto de votos' });
      await dialog.getByText('Total: 350 votos · mayoría simple: 176 · 2/3: 234').waitFor();
      const pp = dialog.getByLabel('Votos de Grupo Popular');
      assert.equal(await pp.inputValue(), '133');
      await shot('reparto');
      const whole = box => box.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + 24, r.top + 24)); });
      assert.ok(await whole(dialog), 'nothing covers its title');
      for (const wrong of ['', '0', '1.5', '2000']) {
        await pp.fill(wrong);
        await dialog.getByRole('button', { name: 'Guardar' }).click();
        assert.ok(await dialog.isVisible(), `«${wrong}» is not saved`);
      }
      await pp.fill('100');
      await dialog.getByText('Total: 317 votos · mayoría simple: 159').waitFor();
      assert.ok(await fits(), 'no sideways scroll');
      await dialog.getByRole('button', { name: 'Guardar' }).click();
      await dialog.waitFor({ state: 'detached' });
      await row('Grupo Popular').locator('.attendance-votes').getByText(share('100'), { exact: true }).locator('visible=true').waitFor();
      await until(page, list => list.find(p => p.nombre === 'Grupo Popular').escanos === 100);

      // Closing without saving changes nothing, and one party can be changed from its own window.
      await page.getByRole('button', { name: 'Reparto de votos' }).click();
      await dialog.getByRole('button', { name: 'Un voto cada una' }).click();
      await dialog.getByText('Total: 10 votos').waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await row('Grupo VOX').locator('.attendance-name').click();
      const edit = page.getByRole('dialog', { name: 'Editar Delegación' });
      await edit.waitFor();
      assert.ok(await whole(edit), 'nothing covers its title');
      await edit.locator('.edit-country-votes input').fill('70');
      await edit.locator('.edit-country-votes').scrollIntoViewIfNeeded();
      await shot('editar');
      await edit.getByRole('button', { name: 'Guardar' }).click();
      await row('Grupo VOX').locator('.attendance-votes').getByText(share('70'), { exact: true }).locator('visible=true').waitFor();
      assert.equal((await countries(page)).find(p => p.nombre === 'Grupo Popular').escanos, 100);

      // The attendance list works out its majorities with the votes in the room, not with the ten parties.
      const all = await page.locator('.attendance-row').count();
      for (let i = 0; i < all; i++) await page.locator('.attendance-row').nth(i).getByRole('button', { name: 'Presente', exact: true }).click();
      await until(page, list => list.every(p => p.estatus === 'Presente'));
      await shot('comienzo');
      const present = (await countries(page)).reduce((sum, p) => sum + p.escanos, 0);
      await page.getByText(String(Math.floor(present / 2) + 1), { exact: true }).locator('visible=true').first().waitFor();

      await page.locator('.dashboard-tabs-scroll button', { hasText: 'Votación' }).click();
      // It starts with the chamber's own rule (more in favour than against); the absolute majority
      // follows the new seats: 168 of 335, not the 176 of the template.
      assert.equal(await page.getByRole('button', { name: 'Absoluta: 176' }).count(), 0);
      await page.getByRole('button', { name: 'Absoluta: 168' }).first().click();
      await page.getByRole('button', { name: 'Absoluta: 168', pressed: true }).first().waitFor();

      // The vote counts the new seats: 100 are 68 short of 168, and the 70 of the other party pass it.
      await page.locator('.dashboard-tabs-scroll button', { hasText: 'Cámara' }).click();
      const chamber = page.locator('.camara').filter({ has: page.locator('.camara-dibujo') });
      await chamber.locator('.vote-open-button').click();
      const favour = party => page.getByRole('group', { name: `Voto de ${party}` }).getByRole('button', { name: 'A Favor', exact: true }).click();
      await favour('Grupo Popular');
      await chamber.locator('.camara-estado').getByText('Faltan 68 para 168').waitFor();
      await favour('Grupo VOX');
      await chamber.locator('.camara-estado').getByText('Llega a 168').waitFor();
      await shot('votacion');
      assert.ok(await fits(), 'no sideways scroll');

      await page.reload();
      await until(page, list => list.find(p => p.nombre === 'Grupo VOX').escanos === 70);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

test('a UN committee has no vote shares to set', { timeout: 60_000 }, async () => {
  const context = await app.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-ES' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  try {
    await page.addInitScript(() => localStorage.setItem('openmun_legal_accepted_v1', 'true'));
    await page.goto(app.url + '/');
    await page.locator('.dashboard-tabs-scroll button').first().click();
    await page.locator('.committee-templates button', { hasText: 'G20' }).click();
    await page.locator('.attendance-row').first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Reparto de votos' }).count(), 0);
    assert.equal(await page.locator('.attendance-votes').count(), 0);
  } finally { await context.close(); }
});

test('a party votes from its phone with all its votes, and everybody sees its badge', { timeout: 90_000 }, async () => {
  const badge = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#2f6fb5"/></svg>')}`;
  const chair = await openPerson(app, { ...LOCAL, openmun_paises: [{ id: 'pp', nombre: 'Grupo Popular', bandera: badge, escanos: 133, estatus: 'Presente' },
    { id: 'psoe', nombre: 'Grupo Socialista', bandera: badge, escanos: 117, estatus: 'Presente' }] });
  const phone = await openPerson(app, {}, { viewport: { width: 375, height: 812 } });
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await phone.page.goto(`${app.url}/?mode=join&room=${room}`);
    await phone.page.locator('.join-role', { hasText: 'Delega' }).click();
    await phone.page.locator('.join-submit').click();
    await phone.page.getByRole('button', { name: /Grupo Popular/ }).first().click();
    await phone.page.keyboard.press('Enter');
    await phone.page.locator('.room-status').waitFor();

    await chair.page.locator('.dashboard-tabs-scroll button', { hasText: 'Votación' }).first().click();
    await chair.page.locator('.vote-open-button').first().click();
    const card = phone.page.locator('.live-vote');
    await card.getByText('Tu voto vale 133 votos.').waitFor();
    await card.getByRole('button', { name: 'A Favor', exact: true }).click();
    await chair.page.getByText('133/250').first().waitFor();

    // Its badge, not the flag of the UN: on its own phone and in what it asks the chair for.
    const isBadge = src => src.startsWith('data:image/svg+xml');
    assert.ok(isBadge(await phone.page.locator('header img[alt*="Grupo Popular"], [class*="header"] img[alt*="Grupo Popular"], [class*="bar"] img[alt*="Grupo Popular"]').first().getAttribute('src')), 'on the phone');
    await live(phone, 'room => room.requestSpeaking("MOTION", { tipo: "Caucus Moderado", tema: "Vivienda", tiempoTotal: 600, tiempoOrador: 45 })');
    await chair.page.locator('.dashboard-tabs-scroll button', { hasText: 'Debate' }).first().click();
    assert.ok(isBadge(await chair.page.locator('.live-inline-request img').first().getAttribute('src')), 'in the chair\'s requests');
    assert.deepEqual([chair.errors, phone.errors], [[], []]);
  } finally { await chair.close(); await phone.close(); }
});
