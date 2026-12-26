// The debate on a point of the agenda: its dialog uses the whole window and everything in it can be read,
// and the room screen follows it.
//
//   node scripts/agenda-debate.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const TOPIC = 'El acceso al agua potable en zonas de conflicto armado y su reparto entre los Estados vecinos';
const whole = locator => locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1);

for (const width of [1440, 375]) {
  test(`a point of the agenda is debated and voted at ${width} px`, { timeout: 60_000 }, async () => {
    const ana = await openPerson(app, { ...LOCAL, openmun_agenda: { establecida: true, temaActual: '', temasPropuestos: [{ id: 'a', titulo: TOPIC }], sesionesDebate: [] } }, { viewport: { width, height: 850 } });
    const { page } = ana;
    try {
      await page.locator('.dashboard-tabs-scroll button', { hasText: 'Comienzo' }).click();
      const opened = page.context().waitForEvent('page');
      await page.locator('.dashboard-sidebar-toggle').last().click();
      await page.locator('.dashboard-sidebar button', { hasText: 'Pantalla de sala' }).click();
      const screen = await opened;
      await page.getByRole('button', { name: 'Debatir' }).click();
      const dialog = page.getByRole('dialog', { name: TOPIC });
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      assert.ok(box.x === 0 && box.width === width, `it covers the window: ${JSON.stringify(box)}`);
      for (const part of ['.debate-modal-title', '.debate-guide-banner']) assert.ok(await whole(dialog.locator(part)), `${part} is not cut`);

      await dialog.getByRole('combobox', { name: /favor/ }).selectOption({ label: 'España' });
      await dialog.getByRole('combobox', { name: /contra/ }).selectOption({ label: 'Kenia' });
      for (const country of ['España', 'Kenia']) assert.ok(await whole(dialog.locator('.debate-speaker-row-name', { hasText: country })), `${country} is not cut`);
      await dialog.locator('.debate-speaker-row', { hasText: 'España' }).getByRole('button', { name: 'Dar la palabra' }).click();
      await dialog.getByRole('button', { name: 'Pausar' }).waitFor();
      await screen.getByText('España · A favor').waitFor();
      await screen.getByText(TOPIC).waitFor();
      if (process.env.SHOTS) { await page.screenshot({ path: `${process.env.SHOTS}/agenda-${width}.png` }); await screen.screenshot({ path: `${process.env.SHOTS}/agenda-room-${width}.png` }); }

      // With no time left there is nothing to pause.
      for (let i = 0; i < 4; i++) await dialog.getByRole('button', { name: '-15s' }).click();
      await dialog.locator('.debate-clock-display', { hasText: '00:00' }).waitFor();
      assert.equal(await dialog.getByRole('button', { name: 'Pausar' }).count(), 0);
      await dialog.getByRole('button', { name: 'Concluir intervención' }).click();
      await dialog.getByRole('button', { name: /Pasar a Votación/ }).click();
      await dialog.getByRole('button', { name: 'Todos a favor' }).click();
      await screen.locator('.room-screen-votes .is-success', { hasText: '3' }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(ana.errors, []);
    } finally { await ana.close(); }
  });
}
