// What a delegation asks the chairs: it sees it waiting, takes it back, and is told what they decided.
//
//   node scripts/requests.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const act = (person, body) => person.page.evaluate(body);
const fits = person => person.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const width of [1440, 375]) {
  test(`asking, taking back and being answered, at ${width} px`, { timeout: 90_000 }, async () => {
    const chair = await openPerson(app, LOCAL);
    const spain = await openPerson(app, { ...LOCAL, openmun_config: { themeMode: width === 375 ? 'light' : 'dark' } }, { viewport: { width, height: 800 } });
    const { page } = spain;
    try {
      const room = 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      await live(chair, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
      await page.goto(`${app.url}/?mode=join&room=${room}`);
      await page.locator('.join-role', { hasText: 'Delega' }).click();
      await page.locator('.join-submit').click();
      // Nothing covers the list until a delegation is chosen.
      await page.getByRole('button', { name: /España/ }).first().waitFor();
      const confirm = page.locator('.openmun-bottom-floating-bar');
      assert.equal(await confirm.count(), 0);
      await page.getByRole('button', { name: /España/ }).first().click();
      await confirm.getByText('España').waitFor();
      await page.keyboard.press('Enter');

      const gsl = page.locator('.live-turn').first();
      await gsl.getByRole('button', { name: 'Pedir la palabra' }).click();
      await gsl.getByText('Esperando a la Mesa').waitFor();
      await live(spain, 'room => room.requestSpeaking("MOTION", { tipo: "Caucus Moderado", tema: "Acceso al agua en zonas de conflicto", tiempoTotal: 600, tiempoOrador: 45 })');
      const mine = page.locator('.live-mine');
      await mine.getByText('Acceso al agua').waitFor();
      assert.ok(await fits(spain));
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/requests-${width}.png` });

      // It is still there after a reload.
      await page.reload();
      await gsl.getByText('Esperando a la Mesa').waitFor();

      await gsl.getByRole('button', { name: 'Retirar' }).click();
      await gsl.getByRole('button', { name: 'Pedir la palabra' }).click();
      await gsl.getByText('Esperando a la Mesa').waitFor();

      const pending = await live(chair, 'room => room.latestSessionState.speakingRequests.map(r => [r.id, r.speechType])');
      assert.equal(pending.length, 2);
      // The chair sees the motion on the board where it would go, without looking for it in a menu.
      await chair.page.locator('.dashboard-tabs-scroll button', { hasText: 'Debate' }).click();
      const waiting = chair.page.locator('.live-inline-requests', { hasText: 'Acceso al agua' });
      await waiting.waitFor();
      if (process.env.SHOTS) await chair.page.screenshot({ path: `${process.env.SHOTS}/requests-board-${width}.png` });
      for (const [id, type] of pending) await live(chair, 'async (room, access, [id, action]) => room.processSpeakingRequest(id, action)', [id, type === 'GSL' ? 'accept' : 'reject']);
      // First in the list is not speaking yet: it is when the chair starts the clock.
      await gsl.getByText('Te toca: la Mesa te dará la palabra').waitFor();
      await act(chair, () => window.sesion().controlarRelojDebate('start', { modo: 'GSL' }));
      await gsl.getByText('Tienes la palabra').waitFor();
      await mine.getByText('No aceptada').waitFor();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/requests-answered-${width}.png` });
      await mine.getByRole('button', { name: /Quitar de la lista/ }).click();
      await mine.waitFor({ state: 'detached' });

      // Admitted to the board is not approved: the delegation follows it until the committee votes it.
      await live(spain, 'room => room.requestSpeaking("MOTION", { tipo: "Caucus No Moderado", tema: "Redacción", tiempoTotal: 600 })');
      await waiting.or(chair.page.locator('.live-inline-requests', { hasText: 'Redacción' })).getByRole('button', { name: 'Poner en la pizarra la moción de España' }).click();
      await mine.getByText('En la pizarra').waitFor();
      await act(chair, () => { const { mociones, votarMocion } = window.sesion(); votarMocion(mociones.find(m => m.proponente === 'España').id, 'Fallida'); });
      await mine.getByText('No aprobada').waitFor();
      assert.equal(await mine.getByText('En la pizarra').count(), 0);
      assert.ok(await fits(spain));

      // One without a topic still says how long it is, in the chairs' tray too.
      await live(spain, 'room => room.requestSpeaking("MOTION", { tipo: "Caucus No Moderado", tiempoTotal: 900 })');
      await chair.page.locator('.dashboard-sidebar-toggle').last().click();
      await chair.page.locator('.dashboard-sidebar button', { hasText: 'Solicitudes' }).click();
      const tray = chair.page.locator('.live-item', { hasText: 'Caucus No Moderado' });
      await tray.getByText('15 min').waitFor();
      await tray.getByRole('button', { name: 'Rechazar' }).click();
      await tray.waitFor({ state: 'detached' });

      // Written with the form: it says what is missing, cuts no name and sends what was chosen.
      await page.getByRole('button', { name: 'Proponer Moción' }).first().click();
      const form = page.getByRole('dialog', { name: 'Proponer Moción de Debate' });
      const send = form.getByRole('button', { name: 'Transmitir Moción a la Mesa' });
      await form.getByText('Falta el tema de la moción.').waitFor();
      assert.equal(await send.isDisabled(), true);
      assert.deepEqual(await form.locator('.live-choices button').evaluateAll(all => all.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)), []);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/motion-form-${width}.png` });
      await form.getByLabel('Tema o Propósito *').fill('Acuíferos compartidos');
      const perSpeaker = form.getByLabel('Tiempo por Orador');
      await perSpeaker.fill('90');
      await form.getByLabel('Tiempo Total').fill('9');
      await form.getByText('Da para unas 6 intervenciones.').waitFor();
      await perSpeaker.press('Enter');
      await form.waitFor({ state: 'detached' });
      const { details: sent } = (await live(chair, 'room => room.latestSessionState.speakingRequests')).find(r => r.speechType === 'MOTION');
      assert.deepEqual([sent.tema, sent.tipo, sent.tiempoTotal, sent.tiempoOrador], ['Acuíferos compartidos', 'Caucus Moderado', 540, 90]);

      await page.getByRole('button', { name: 'Levantar Punto' }).first().click();
      const point = page.getByRole('dialog', { name: /Levantar Punto/ });
      await point.getByText('Falta explicar el motivo.').waitFor();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/point-form-${width}.png` });
      await point.getByRole('combobox').selectOption('Punto de Orden');
      await point.getByRole('textbox').fill('Falta el quórum');
      await point.getByRole('button', { name: /Transmitir Punto/ }).click();
      await point.waitFor({ state: 'detached' });

      await act(chair, () => window.sesion().agregarOrador({ nombre: 'Kenia' }));
      assert.ok(await fits(spain));
      assert.deepEqual(spain.errors, []);
    } finally { await chair.close(); await spain.close(); }
  });
}
