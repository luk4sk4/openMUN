// The amendments tab: the vote panel says whether a vote is open, and putting another text in asks first
// and takes nothing of the old one with it.
//
//   node scripts/amendments.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const OLD = { tituloProyecto: 'Agua para todos', textoResolucion: '1. Pide pozos nuevos.', documentoOrigen: null,
  articulos: [{ id: 'a1', numero: 1, prefijo: 'Artículo 1', texto: 'Pide pozos nuevos.' }],
  enmiendas: [{ id: 'e1', estado: 'pendiente', tipo: 'supresion', articuloId: 'a1', articuloNumero: 'Artículo 1', paisProponente: 'Chile', textoOriginal: 'nuevos' }] };

test('another resolution leaves neither the title nor the amendments of the one before', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, { ...LOCAL, openmun_enmiendas: OLD });
  const { page } = ana;
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Enmiendas' }).first().click();
    await page.getByText('Agua para todos').first().waitFor();
    await page.getByText('1 artículo', { exact: true }).waitFor();
    await page.getByText('1 pendiente', { exact: true }).first().waitFor();

    // Nobody has opened a vote yet; then it is open, and says so.
    await page.getByText('Sin abrir', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Abrir votación' }).first().click();
    await page.getByText('En curso', { exact: true }).waitFor();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/amendments.png` });

    const upload = () => page.locator('input[type=file][accept*=".docx"]').first().setInputFiles({
      name: 'Costas limpias.txt', mimeType: 'text/plain', buffer: Buffer.from('1. Pide costas limpias.\n2. Crea un fondo común.') });
    await page.getByRole('tab', { name: /Cargar/ }).or(page.getByRole('button', { name: /Cargar|Subir/ })).first().click();
    await upload();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
    assert.equal(await page.evaluate(() => window.sesion().enmiendasSesion.tituloProyecto), 'Agua para todos');
    await upload();
    await page.getByRole('dialog').getByRole('button', { name: 'Abrir', exact: false }).click();
    await ana.until(() => window.sesion().enmiendasSesion.articulos.length === 2);
    const now = await page.evaluate(() => window.sesion().enmiendasSesion);
    assert.match(now.tituloProyecto, /^Costas limpias/);
    assert.deepEqual(now.enmiendas, []);
    await page.getByText('2 artículos', { exact: true }).waitFor();
    assert.equal(await page.getByText('Agua para todos').count(), 0);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
