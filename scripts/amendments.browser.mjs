// The amendments tab: the vote panel says whether a vote is open, and putting another text in asks first
// and takes nothing of the old one with it.
//
//   node scripts/amendments.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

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

// The chair saves the amended text after each amendment: one draft that says it is amended, next to the one
// the delegations signed, and not one more each time.
test('saving the amended text again updates its copy and leaves the signed draft alone', { timeout: 60_000 }, async () => {
  const room = 'copias-' + Math.random().toString(36).slice(2, 8) + '-a';
  const ana = await openPerson(app, LOCAL);
  const { page } = ana;
  try {
    await page.evaluate(async ({ room, countries }) => {
      const { default: service } = await import('/src/services/conferenceService.js');
      const id = room.slice(0, -2);
      await service.crearConferencia({ id, nombre: 'Copias', pin_admin: 'org-pin-123' });
      await service.verificarAdmin(id, 'org-pin-123');
      await service.crearOActualizarComite(id, { id: room, nombre: 'Consejo', pin_mesa: 'mesa-pin-1', datos_json: { nombreComite: 'Consejo', comision: 'Consejo', paises: countries } });
    }, { room, countries: LOCAL.openmun_paises });
    await live(ana, `async (room, access, roomId) => {
      await access.verifyChair(roomId, 'mesa-pin-1');
      localStorage.setItem('openmun_current_conf_id', roomId.slice(0, -2));
      localStorage.setItem('openmun_current_comite_id', roomId);
      await room.enterAsChair({ roomId });
    }`, room);
    const drafts = () => live(ana, `async (_, access, room) => (await access.listDocuments(room, room.slice(0, -2))).documentos
      .filter(d => d.tipo === 'resolucion').map(d => d.titulo).sort()`, room);
    const put = amendments => page.evaluate(([base, enmiendas]) => window.sesion().setEnmiendasSesion({ ...base, ...window.sesion().enmiendasSesion, ...(!window.sesion().enmiendasSesion.articulos?.length && base), enmiendas }), [OLD, amendments]);
    const save = async () => {
      await page.getByRole('button', { name: 'Guardar en Resoluciones' }).click();
      await page.locator('.toast-region').getByText('se ha guardado en Resoluciones').last().waitFor();
      await ana.until(() => ![...document.querySelectorAll('button')].find(b => b.textContent.includes('Guardar en Resoluciones')).disabled);
    };
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Enmiendas' }).first().click();
    await put([]);
    // The draft as the delegations brought it: uploaded by hand, so nothing replaces it.
    await live(ana, `(_, access, room) => access.uploadDocument(room, room.slice(0, -2), { tipo: 'resolucion', titulo: 'Agua para todos',
      nombre: 'agua.pdf', file: new File(['%PDF-1.7\\n'], 'agua.pdf', { type: 'application/pdf' }) })`, room);
    const accepted = { ...OLD.enmiendas[0], estado: 'aceptada' };
    await put([accepted]);
    await save();
    assert.deepEqual(await drafts(), ['Agua para todos', 'Agua para todos (con enmiendas)']);
    await put([accepted, { ...accepted, id: 'e2' }]);
    await save();
    assert.deepEqual(await drafts(), ['Agua para todos', 'Agua para todos (con enmiendas)']);
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

// The title printed at the top came back as a preamble, and the PDF's page footer inside the last clause.
test('a resolution exported to Word, PDF or plain text comes back as it was, with its title', { timeout: 90_000 }, async () => {
  const clauses = [['Preámbulo', 'Recordando la Carta,', true], ['Artículo 1', 'Pide pozos nuevos.'], ['Artículo 2', 'Crea un fondo común.']];
  const texts = clauses.map(([, texto]) => texto);
  const TITLE = 'Agua y saneamiento en África: ¿quién paga los pozos y quién decide dónde se abren primero?';
  const ana = await openPerson(app, { ...LOCAL, openmun_enmiendas: { tituloProyecto: TITLE, textoResolucion: texts.join('\n'), documentoOrigen: null, enmiendas: [],
    articulos: clauses.map(([prefijo, texto, esPreambulo], i) => ({ id: esPreambulo ? 'preambulo' : `art_${i}`, numero: i, prefijo, texto, ...(esPreambulo && { esPreambulo }) })) } });
  const { page } = ana;
  try {
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Enmiendas' }).first().click();
    for (const [button, name] of [['Word (.docx)', 'word.docx'], ['PDF (.pdf)', 'pdf.pdf'], ['TXT', null]]) {
      await page.getByText('Documento Consolidado', { exact: true }).first().click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
      const buffer = readFileSync(await download.path());
      // Plain text is read as it is: the title, no labels of the screen and no asterisks.
      if (!name) assert.match(buffer.toString(), /^Agua y saneamiento en África: .*\n\nRecordando la Carta,\n\n[^*]*Artículo 1[^*]*Crea un fondo común\.$/s);
      await page.getByRole('button', { name: /Cargar/ }).first().click();
      await page.locator('input[type=file][accept*=".docx"]').first().setInputFiles({ name: name || download.suggestedFilename(), mimeType: 'application/octet-stream', buffer });
      await page.getByRole('dialog').getByRole('button', { name: 'Abrir', exact: false }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await ana.until(old => window.sesion().enmiendasSesion.textoResolucion !== old, texts.join('\n'));
      const now = await page.evaluate(() => window.sesion().enmiendasSesion);
      assert.deepEqual(now.articulos.map(a => a.texto), texts, button);
      assert.equal(now.tituloProyecto, TITLE, button);
    }
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});
