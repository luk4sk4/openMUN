// Staff: approves the notes of the delegations and watches the room, which only the chair changes.
//
//   node scripts/staff-console.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

for (const width of [1440, 375]) {
  test(`Staff approves notes and watches the room, at ${width} px`, { timeout: 60_000 }, async () => {
    const chair = await openPerson(app, LOCAL);
    const spain = await openPerson(app, LOCAL);
    const staff = await openPerson(app, {}, { viewport: { width, height: 812 } });
    const { page } = staff;
    try {
      const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      await live(chair, `async (room, access, roomId) => {
        await room.enterAsChair({ roomId, passwords: { secretariat: 'secret-pass-1', staff: 'staff-pass-1', backroom: 'backroom-pass-1' } });
        await room.updateRoomSettings({ requireStaffNoteApproval: true });
      }`, room);
      await spain.page.goto(`${app.url}/?mode=join&room=${room}`);
      await spain.page.locator('.join-role', { hasText: 'Delega' }).click();
      await spain.page.locator('.join-submit').click();
      await spain.page.getByRole('button', { name: /España/ }).first().click();
      await spain.page.keyboard.press('Enter');
      await spain.page.locator('.live-turn').first().waitFor();
      await page.goto(`${app.url}/?mode=join&room=${room}`);
      await page.locator('.join-role', { hasText: 'Staff' }).click();
      await page.locator('.join-page input[type="password"]').fill('staff-pass-1');
      await page.locator('.join-submit').click();
      const tab = name => page.locator('.dashboard-tabs-scroll button', { hasText: name });
      await tab('Mensajería').waitFor();

      // The counter says how many notes wait for Staff, not how many there are.
      const send = (to, text) => live(spain, 'async (room, access, [to, text]) => { if (!await room.sendNote(to, text)) throw new Error("not sent"); }', [to, text]);
      await send('Kenia', '¿Votáis con nosotros?');
      await tab('Mensajería').locator('.dashboard-unread', { hasText: /^1$/ }).waitFor();
      await tab('Mensajería').click();
      const note = page.locator('div', { hasText: '¿Votáis con nosotros?' }).filter({ has: page.locator('.note-state') }).last();
      await note.getByText('Pendiente de aprobación de staff').waitFor();
      assert.equal(await note.getByText('Recibida').count(), 0, 'it is a note between two delegations');
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/staff-notes-${width}.png` });
      await page.getByRole('button', { name: 'Aprobar y entregar' }).click();
      await tab('Mensajería').locator('.dashboard-unread').waitFor({ state: 'detached' });

      // The room is read, never changed: no states of the session, no clocks, no lists to edit.
      assert.equal(await page.locator('.dashboard-session-states').count(), 0);
      await tab('Sala').click();
      await page.getByRole('region', { name: 'En la sala' }).getByText('Kenia').waitFor();
      await page.locator('.room-status').waitFor();
      assert.equal(await page.locator('.mesa-tarjeta button').count(), 0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/staff-room-${width}.png` });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual([staff.errors, spain.errors], [[], []]);
    } finally { await chair.close(); await spain.close(); await staff.close(); }
  });
}
