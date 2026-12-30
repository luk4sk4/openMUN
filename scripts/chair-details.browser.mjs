// What a chair sees and presses all day, at 1440 px: the roll call, the motions board, the clocks after a
// caucus, and the history. Notices never land on the buttons being pressed.
//
//   node scripts/chair-details.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const tab = (page, name) => page.locator('.dashboard-tabs-scroll > button', { hasText: name }).first().click();

test('the roll call names each delegation once, and with nobody in the room there is no majority to reach', { timeout: 60_000 }, async () => {
  const { page, errors, until, close } = await openPerson(app, { ...LOCAL, openmun_paises: COUNTRIES.map(p => ({ ...p, estatus: 'Ausente' })) });
  try {
    await tab(page, 'Comienzo');
    await page.getByTitle('Mayoría simple').waitFor();
    assert.deepEqual([await page.getByTitle('Mayoría simple').innerText(), await page.getByTitle(/Mayoría cualificada/i).innerText()], ['0', '0']);
    await page.getByRole('button', { name: /Paso Nominal/ }).click();
    const closing = page.getByRole('button', { name: 'Cerrar Paso Nominal' });
    assert.equal(await closing.locator('.lucide-play').count(), 0, 'closing is not starting');
    await shot(page, 'chair-roll-call');
    for (const estatus of ['Presente', 'Ausente', 'Presente']) {
      await page.getByText(/^Turno \d de 3$/).locator('xpath=../..').getByRole('button', { name: estatus, exact: true }).click();
    }
    await closing.waitFor({ state: 'detached' });
    await until(() => window.sesion().paises.map(p => p.estatus).join() === 'Presente,Ausente,Presente');
    assert.equal(await page.getByTitle('Mayoría simple').innerText(), '2');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('an unmoderated caucus needs no topic, and when a caucus ends its clock does not stay half used', { timeout: 60_000 }, async () => {
  const { page, errors, until, close } = await openPerson(app, { ...LOCAL, openmun_historico_mociones: [] });
  try {
    await tab(page, 'Debate');
    await page.getByRole('button', { name: /Nueva Moción|Proponer Moción/i }).first().click();
    const save = page.getByRole('button', { name: 'Registrar Moción' });
    await page.getByRole('button', { name: /Selecciona el país proponente/ }).click();
    await page.locator('form').getByPlaceholder('Buscar país...', { exact: true }).fill('Kenia');
    await page.keyboard.press('Enter');
    await shot(page, 'chair-form');
    assert.equal(await save.isDisabled(), true, 'a moderated one does need it');
    await page.getByRole('button', { name: /Caucus No Moderado/ }).first().click();
    await save.click();
    await until(() => window.sesion().mociones[0]?.tema === '');
    await shot(page, 'chair-motion');
    await page.getByTitle(/Aprobar/).first().click();
    await until(() => window.sesion().caucusActivo?.activo);
    await page.evaluate(() => window.sesion().controlarRelojDebate('sync', { modo: 'CAUCUS', tiempoTotalSeg: 595 }));
    await page.getByRole('button', { name: 'Reanudar' }).first().waitFor();
    assert.equal(await page.getByText(/sin tema asignado/i).count(), 0, 'nothing is missing');
    await page.evaluate(() => window.sesion().setCaucusActivo({ ...window.sesion().caucusActivo, activo: false }));
    await page.getByText('15:00').first().waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('in English the caucus is named in English, and a motion says what it still needs', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await openPerson(app, LOCAL, { locale: 'en-GB' });
  try {
    await tab(page, 'Debate');
    await page.getByText('Moderated caucus', { exact: true }).first().waitFor();
    assert.equal(await page.getByText('Caucus Moderado').count(), 0);
    await page.getByRole('button', { name: 'New Motion' }).click();
    await page.getByText('Choose the delegation proposing it.').waitFor();
    await page.evaluate(() => window.sesion().setCaucusActivo({ activo: true, tipo: 'Caucus No Moderado', tema: '', tiempoTotal: 600, tiempoOrador: 0, proponente: 'Kenia' }));
    await page.getByText('Unmoderated caucus', { exact: true }).first().waitFor();
    assert.equal(await page.getByText('Caucus No Moderado').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a notice leaves free the buttons of the last row', { timeout: 60_000 }, async () => {
  const { page, close } = await openPerson(app, { ...LOCAL, openmun_oradores: [{ id: 'o1', nombre: 'Chile', bandera: '' }],
    openmun_enmiendas: { tituloProyecto: 'Agua', articulos: [{ id: 'a1', numero: 1, prefijo: 'Artículo 1', texto: 'Pide agua.' }], enmiendas: [] } });
  try {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('openmun_toast', { detail: { message: 'España pide la palabra', type: 'info', duration: 50_000 } })));
    const notice = page.locator('.toast-region [role="status"]').first();
    for (const [name, button] of [['GSL', /Siguiente Orador/i], ['Debate', /Siguiente Orador/i], ['Enmiendas', 'Abrir votación']]) {
      await tab(page, name);
      const box = await page.getByRole('button', { name: button }).last().boundingBox();
      const over = await notice.boundingBox();
      await shot(page, `chair-notice-${name}`);
      assert.ok(over.y + over.height <= box.y || over.x >= box.x + box.width || over.x + over.width <= box.x, `${name}: it covers the button`);
    }
  } finally { await close(); }
});

test('the history: the scores of Scoring count, a failed motion is a rejected one and nobody ranks with nothing', { timeout: 60_000 }, async () => {
  const at = Date.now() - 900;
  const { page, errors, score, close } = await openPerson(app, { ...LOCAL, openmun_historico_mociones: [
    { id: 'm1', proponente: 'Chile', estado: 'Aprobada', fecha: new Date(at).toISOString() }, { id: 'm2', proponente: 'Kenia', estado: 'Fallida', fecha: new Date(at).toISOString() }] });
  try {
    assert.equal((await score('puntuarNota', 'p1', 0, 'ora', 8.5)).ok, true);
    await tab(page, 'Info');
    await page.getByRole('row', { name: /España/ }).getByText('8.5').or(page.getByRole('row', { name: /España/ }).getByText('8,5')).waitFor();
    await shot(page, 'chair-history');
    await page.getByRole('tab', { name: /Gráficos/ }).first().click();
    await page.getByText('1 rechazada', { exact: true }).waitFor();
    await page.getByText('1 de 2 aprobadas').waitFor();
    assert.equal(await page.getByText('2.', { exact: true }).count(), 0, 'only Chile has spoken');
    await shot(page, 'chair-charts');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
