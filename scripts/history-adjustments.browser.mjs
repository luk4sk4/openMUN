// The manual corrections of the history table (speeches, questions, time) belong to the committee: with
// two chairs in the room, what one imports or corrects reaches the other, and nobody's copy undoes it.
//
//   node scripts/history-adjustments.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const speeches = person => person.page.evaluate(() => window.sesion().generarSnapshotSesion().ajustesHistorico.discursosExtra?.TODOS_p0 ?? 0);
const sees = (person, n) => person.until(
  value => window.sesion?.() && (window.sesion().generarSnapshotSesion().ajustesHistorico.discursosExtra?.TODOS_p0 ?? 0) === value, n);

test('two chairs: imported and manual adjustments reach both, and the periodic copy of one does not undo them', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, { ...LOCAL, openmun_historico_discursos_extra: { TODOS_p0: 2 } });
  const bea = await openPerson(app);
  try {
    const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    const { chairPin, conferenceId } = await live(ana, `async (room, access, roomId) => {
      const keys = new Promise(resolve => { const stop = room.subscribe((event, data) => { if (event === 'quick_room') { stop(); resolve(data); } }); });
      await room.enterAsChair({ roomId });
      return keys;
    }`, room);
    await live(bea, `async (room, access, { cid, pin, conferenceId }) => {
      await access.verifyChair(cid, pin);
      localStorage.setItem('openmun_current_conf_id', conferenceId);
      localStorage.setItem('openmun_current_comite_id', cid);
      await room.enterAsChair({ roomId: cid });
    }`, { cid: room.toLowerCase(), pin: chairPin, conferenceId });
    await sees(bea, 2); // what Ana had corrected in Local entered the room with her

    // Ana imports a backup with other adjustments.
    await ana.page.evaluate((cid) => {
      localStorage.setItem('openmun_mesa_activa', 'true');
      localStorage.setItem('openmun_current_comite_id', cid);
      const copy = window.sesion().generarSnapshotSesion();
      delete copy.salaRapida;
      copy.ajustesHistorico = { discursosExtra: { TODOS_p0: 5 }, preguntasExtra: {}, tiempoExtra: { TODOS_p0: 30 } };
      return window.sesion().cargarSesionJSON(copy);
    }, room.toLowerCase());
    await sees(bea, 5);

    // Both correct the same delegation at once: the two changes count.
    await Promise.all([ana, bea].map(person => person.page.evaluate(() => window.sesion().ajustarHistorico('discursosExtra', 'TODOS_p0', 1))));
    await Promise.all([sees(ana, 7), sees(bea, 7)]);

    // A browser that still saves the old way does not write over them.
    await live(bea, `(room) => room.socket.rpc('committee.update', { comiteId: room.roomId.toLowerCase(), backupOnly: true,
      datos_json: { ajustesHistorico: { discursosExtra: { TODOS_p0: 1 } } } })`);
    await bea.page.reload();
    await sees(bea, 7);
    assert.equal(await speeches(ana), 7);
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});
