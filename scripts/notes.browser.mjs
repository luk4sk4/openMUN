// The notes of a delegation: what it sent says whether it arrived, and the counter only counts what it
// has not read yet.
//
//   node scripts/notes.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

for (const width of [1440, 375]) {
  test(`sending and reading notes, at ${width} px`, { timeout: 60_000 }, async () => {
    const chair = await openPerson(app, LOCAL);
    const spain = await openPerson(app, LOCAL, { viewport: { width, height: 800 } });
    const { page } = spain;
    try {
      const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
      await page.goto(`${app.url}/?mode=join&room=${room}`);
      await page.locator('.join-role', { hasText: 'Delega' }).click();
      await page.locator('.join-submit').click();
      await page.getByRole('button', { name: /España/ }).first().click();
      await page.keyboard.press('Enter');
      await page.locator('.live-turn').first().waitFor();

      const tab = page.locator('.dashboard-tabs-scroll button', { hasText: 'Mensajería' });
      const unread = tab.locator('.dashboard-unread');
      const send = (person, to, text) => live(person, 'async (room, access, [to, text]) => { if (!await room.sendNote(to, text)) throw new Error("not sent"); }', [to, text]);

      // Its own note is not something to read, and nobody approved it: it was delivered.
      await send(spain, 'CHAIR', '¿Cuándo votamos?');
      await tab.click();
      await page.getByText('¿Cuándo votamos?').first().waitFor();
      await page.getByText('Entregada', { exact: true }).waitFor();
      assert.equal(await page.getByText(/Aprobada por staff/i).count(), 0);
      assert.equal(await unread.count(), 0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/notes-${width}.png` });

      // One from the chair counts until the tab is opened.
      await page.locator('.dashboard-tabs-scroll button', { hasText: 'Debate en Vivo' }).click();
      await send(chair, 'España', 'En diez minutos');
      await unread.getByText('1', { exact: true }).waitFor();
      await tab.click();
      await page.getByText('En diez minutos').first().waitFor();
      await unread.waitFor({ state: 'detached' });
      await page.locator('.dashboard-tabs-scroll button', { hasText: 'Debate en Vivo' }).click();
      assert.equal(await unread.count(), 0, 'read notes stay read');
      // An urgent one says so where it is announced, not only once it is open.
      await live(chair, 'async (room) => { if (!await room.sendNote("España", "Ven a la tarima", "urgente")) throw new Error("not sent"); }');
      await page.locator('.toast-region').getByText(/^Nota urgente de /).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert.deepEqual(spain.errors, []);
    } finally { await chair.close(); await spain.close(); }
  });
}
