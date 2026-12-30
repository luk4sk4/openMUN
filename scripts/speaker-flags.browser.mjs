// The flag of a delegation that asks for the floor from its phone, in a committee that only has the
// names of its delegations: once the chair approves the turn, the list and the phone show its own.
//
//   node scripts/browser-checks.mjs speaker-flags      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

// Every flag shown next to that delegation, without repeats.
const flags = async (page, scope) => {
  const found = page.locator(scope).locator('img[alt="Francia"]');
  await found.first().waitFor();
  return [...new Set(await found.evaluateAll(all => all.map(img => img.getAttribute('src'))))];
};

test("an approved turn keeps the delegation's flag", { timeout: 60_000 }, async () => {
  const paises = ['Francia', 'Chile'].map((nombre, i) => ({ id: 'p' + i, nombre, estatus: 'Presente' }));
  const [chair, phone] = await Promise.all([openPerson(app, { ...LOCAL, openmun_paises: paises }), openPerson(app, {}, { viewport: { width: 375, height: 812 } })]);
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await phone.page.goto(`${app.url}/?mode=join&room=${room}`);
    await phone.page.locator('.join-role', { hasText: 'Delega' }).click();
    await phone.page.locator('.join-submit').click();
    await phone.page.getByRole('button', { name: /Francia/ }).first().click();
    await phone.page.keyboard.press('Enter');

    const saved = {};
    for (const [list, tab, card] of [['oradoresCola', 'GSL', /Lista General/i], ['oradoresCaucus', 'Debate', /Caucus moderado/i]]) {
      if (tab === 'Debate') await chair.page.evaluate(() => window.sesion().setCaucusActivo({ activo: true, tipo: 'Caucus moderado', tema: 'Presas', tiempoTotal: 600, tiempoOrador: 45, proponente: 'Chile' }));
      await phone.page.getByRole('region', { name: card }).getByRole('button', { name: 'Pedir la palabra' }).click();
      await chair.page.locator('.dashboard-sidebar-toggle').last().click();
      await chair.page.locator('.dashboard-sidebar button', { hasText: 'Solicitudes' }).click();
      await chair.page.locator('.live-actions').getByRole('button', { name: 'Aprobar' }).click();
      await chair.until(key => window.sesion()[key].length === 1, list);
      saved[list] = await chair.page.evaluate(key => window.sesion()[key][0].bandera, list);
      await chair.page.keyboard.press('Escape');
      await chair.page.getByRole('dialog').waitFor({ state: 'detached' });
      await chair.page.locator('.dashboard-tabs-scroll button', { hasText: tab }).first().click();
      assert.deepEqual(await flags(chair.page, 'main'), ['/flags/fr.svg'], tab);
      if (process.env.SHOTS) await chair.page.screenshot({ path: `${process.env.SHOTS}/flags-${tab}.png` });
    }
    assert.deepEqual(saved, { oradoresCola: '', oradoresCaucus: '' }, 'the server does not write the UN flag');
    assert.deepEqual([...chair.errors, ...phone.errors], []);
  } finally { await Promise.all([chair.close(), phone.close()]); }
});
