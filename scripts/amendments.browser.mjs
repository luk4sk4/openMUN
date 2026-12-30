// The amendments tab: the vote panel says whether a vote is open, and putting another text in asks first
// and takes nothing of the old one with it.
//
//   node scripts/amendments.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

// What a laptop screen used to cut: the title of the text under vote, the count next to the result,
// the hint of the search box and the kinds of motion.
test('on a laptop the vote panel and the search box show their whole texts', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, { ...LOCAL, openmun_enmiendas: OLD }, { viewport: { width: 1280, height: 800 } });
  const { page } = ana;
  try {
    const tab = name => page.locator('.dashboard-tabs-scroll button', { hasText: name }).first();
    await tab('Enmiendas').click();
    await page.getByRole('button', { name: 'Abrir votación' }).first().click();
    const title = page.getByText('Proyecto de Resolución / Moción', { exact: true }).first();
    assert.ok(await title.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), 'the title is whole');
    await page.getByRole('button', { name: 'Todos a favor' }).click();
    await page.getByText('Ir a siguiente tema').first().waitFor();
    const tops = await page.getByText('Ir a siguiente tema').first().evaluate(el => {
      const count = el.closest('button').parentElement.previousElementSibling;
      return { lines: Math.round(count.offsetHeight / parseFloat(getComputedStyle(count).fontSize)), tops: new Set([...count.children].map(x => x.offsetTop)).size };
    });
    assert.equal(tops.tops, 1);
    assert.ok(tops.lines <= 2, `the count takes one line, not ${tops.lines}`);
    for (const name of ['GSL', 'Debate']) {
      await tab(name).click();
      const box = page.locator('.anadir-paises-search-input').first();
      assert.ok(await box.evaluate(el => {
        const pen = document.createElement('canvas').getContext('2d');
        pen.font = getComputedStyle(el).font;
        return pen.measureText(el.placeholder).width <= el.clientWidth;
      }), `the hint fits in ${name}`);
    }
    await page.getByRole('button', { name: 'Nueva Moción' }).first().click();
    const kind = page.getByText('Caucus No Moderado', { exact: true }).first();
    assert.ok(await kind.evaluate(el => el.scrollWidth <= el.clientWidth), 'the kind of motion is whole');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

// The title printed at the top came back as a preamble, and the PDF's page footer inside the last clause.
test('a resolution exported to Word or PDF comes back as it was, with its title', { timeout: 90_000 }, async () => {
  const clauses = [['Preámbulo', 'Recordando la Carta,', true], ['Artículo 1', 'Pide pozos nuevos.'], ['Artículo 2', 'Crea un fondo común.']];
  const texts = clauses.map(([, texto]) => texto);
  const TITLE = 'Agua y saneamiento en África: ¿quién paga los pozos y quién decide dónde se abren primero?';
  const ana = await openPerson(app, { ...LOCAL, openmun_enmiendas: { tituloProyecto: TITLE, textoResolucion: texts.join('\n'), documentoOrigen: null, enmiendas: [],
    articulos: clauses.map(([prefijo, texto, esPreambulo], i) => ({ id: esPreambulo ? 'preambulo' : `art_${i}`, numero: i, prefijo, texto, ...(esPreambulo && { esPreambulo }) })) } });
  const { page } = ana;
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Enmiendas' }).first().click();
    for (const [button, name] of [['Word (.docx)', 'word.docx'], ['PDF (.pdf)', 'pdf.pdf']]) {
      await page.getByText('Documento Consolidado', { exact: true }).first().click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
      const buffer = readFileSync(await download.path());
      await page.getByRole('button', { name: /Cargar/ }).first().click();
      await page.locator('input[type=file][accept*=".docx"]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
      await page.getByRole('dialog').getByRole('button', { name: 'Abrir', exact: false }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await ana.until(old => window.sesion().enmiendasSesion.textoResolucion !== old, texts.join('\n'));
      const now = await page.evaluate(() => window.sesion().enmiendasSesion);
      assert.deepEqual(now.articulos.map(a => a.texto), texts, name);
      assert.equal(now.tituloProyecto, TITLE, name);
    }
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
