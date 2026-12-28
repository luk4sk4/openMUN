// /debates: a competitive debate with no room and no account. The clock and its bell, the points of
// information, what is kept after a reload, and the decision.
//
//   node scripts/debates.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

async function open(width, theme, path = '/debates', locale = 'es-ES') {
  const context = await app.browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, locale });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', r => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.clock.install();
  await page.addInitScript(value => {
    localStorage.setItem('openmun_legal_accepted_v1', 'true');
    if (!localStorage.getItem('openmun_config')) localStorage.setItem('openmun_config', JSON.stringify({ accessibility: { themeMode: value } }));
  }, theme);
  await page.goto(app.url + path);
  const shot = async name => {
    const wide = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(wide[0] <= wide[1], `${name}: ${wide[0]} px in ${wide[1]}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/debates-${name}-${width}-${theme}.png`, fullPage: true, animations: 'disabled' });
  };
  return { context, page, errors, shot, close: () => context.close() };
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const clock = page => page.getByRole('timer');

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`a British Parliamentary debate from the motion to the decision, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, shot, close } = await open(width, theme);
    try {
      await page.getByRole('heading', { name: 'Introducción' }).waitFor({ timeout: 30_000 }); // Vite builds the page the first time
      await button(page, 'British Parliamentary').click();
      await page.getByRole('heading', { name: 'Primer ministro' }).waitFor();
      assert.match(await page.title(), /British Parliamentary/);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://openmun.app/debates');
      const menu = await page.locator('.dashboard-toolbar-right').boundingBox();
      assert.ok(menu.x + menu.width > width - 40, 'the menu button sits at the right edge, with nothing in the middle of the bar');
      await shot('vacio');
      await button(page, 'Proponer una moción').click();
      assert.match(await page.getByLabel('Moción').inputValue(), /^Esta casa /);

      // The first minute is protected; then a point lasts 15 seconds and is counted.
      const point = page.getByRole('button', { name: /^Punto de información/ });
      await button(page, 'Empezar').click();
      assert.ok(await point.isDisabled());
      await page.clock.fastForward(70_000);
      await page.getByText('Se admiten puntos', { exact: true }).waitFor();
      assert.equal(await clock(page).innerText(), '1:10');
      await point.click();
      await page.getByText(/^Punto en curso: 1[45] s$/).waitFor();
      assert.ok(await point.isDisabled());
      await shot('punto');
      await page.clock.fastForward(16_000);
      await button(page, 'Punto de información (1)').waitFor();

      // Paused it stays; a reload keeps the time, the motion and the speech.
      await button(page, 'Pausar').click();
      const stopped = await clock(page).innerText();
      await page.clock.fastForward(30_000);
      assert.equal(await clock(page).innerText(), stopped);
      await page.reload();
      assert.equal(await clock(page).innerText(), stopped);
      assert.match(await page.getByLabel('Moción').inputValue(), /^Esta casa /);
      await button(page, 'Seguir').click();
      await page.clock.fastForward(400_000);
      await page.getByText('Tiempo cumplido').waitFor();
      await shot('fin');
      await button(page, 'Siguiente').click();
      await page.getByRole('heading', { name: 'Líder de la Oposición' }).waitFor();
      assert.equal(await clock(page).innerText(), '0:00');

      // The decision: places first, marks optional, and never an order the totals deny.
      const verdict = page.locator('.debates-veredicto [role="status"]');
      const team = name => page.getByRole('group', { name, exact: true });
      const place = (name, n) => page.getByRole('group', { name: `Puesto: ${name}` }).getByRole('button', { name: n }).click();
      assert.equal(await verdict.innerText(), 'Equipos por ordenar: 4');
      await place('Cámara baja, Oposición', '1.º');
      await place('Cámara alta, Gobierno', '2.º');
      await place('Cámara alta, Oposición', '3.º');
      assert.match(await verdict.innerText(), /^Gana Cámara baja, Oposición/);
      assert.match(await verdict.innerText(), /Puntos: .*Cámara baja, Gobierno 0$/);
      await team('Cámara alta, Gobierno').getByLabel('Primer ministro', { exact: true }).fill('150');
      assert.equal(await verdict.innerText(), 'Notas que faltan o se salen del rango: 8');
      const marks = { 'Cámara baja, Oposición': 78, 'Cámara alta, Gobierno': 80, 'Cámara alta, Oposición': 74, 'Cámara baja, Gobierno': 72 };
      for (const [name, mark] of Object.entries(marks)) for (const input of await team(name).locator('input').all()) await input.fill(String(mark));
      assert.match(await verdict.innerText(), /^El orden no cuadra/);
      await place('Cámara alta, Gobierno', '1.º'); // swaps with the one that had it
      assert.match(await verdict.innerText(), /^Gana Cámara alta, Gobierno/);
      await shot('fallo');

      await button(page, 'Empezar otro debate').click();
      await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: 'Empezar otro debate' }).click();
      await page.getByRole('heading', { name: 'Primer ministro' }).waitFor();
      assert.equal(await verdict.innerText(), 'Equipos por ordenar: 4');
      assert.match(await page.getByLabel('Moción').inputValue(), /^Esta casa /);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('two tabs follow each other, so neither erases what the other wrote', { timeout: 60_000 }, async () => {
  const { context, page, close } = await open(1440, 'dark');
  try {
    await button(page, 'Académico').waitFor({ timeout: 30_000 });
    const other = await context.newPage();
    await other.goto(app.url + '/debates');
    await button(other, 'Crear formato').click();
    await other.getByLabel('Nombre', { exact: true }).fill('Liga del cole');
    await button(other, 'Guardar').click();
    await button(page, 'Liga del cole').waitFor();
    await page.getByLabel('Moción').fill('Esta casa prohibiría los deberes');
    await other.reload();
    await button(other, 'Liga del cole').waitFor();
    assert.equal(await other.getByLabel('Moción').inputValue(), 'Esta casa prohibiría los deberes');
  } finally { await close(); }
});

test('the teams of today have a name, and the clock can count down', { timeout: 60_000 }, async () => {
  const { page, errors, shot, close } = await open(375, 'dark');
  try {
    await page.getByRole('heading', { name: 'Introducción' }).waitFor({ timeout: 30_000 });
    assert.equal(await page.getByRole('button', { name: /^Interpelación/ }).count(), 0, 'no button for points in a speech without them');
    await page.getByText('Quién debate').click();
    await page.locator('.debates-nombres').getByLabel('A favor').fill('Colegio Norte');
    await page.locator('legend', { hasText: 'Colegio Norte · A favor' }).waitFor();
    await page.getByLabel('Cuenta atrás').check();
    assert.equal(await clock(page).innerText(), '4:00');
    await button(page, 'Empezar').click();
    await page.clock.fastForward(60_000);
    await page.waitForFunction(() => document.querySelector('[role="timer"]').textContent === '3:00');
    await page.clock.fastForward(190_000);
    await page.waitForFunction(() => document.querySelector('[role="timer"]').textContent === '+0:10');
    await shot('atras');
    await page.reload();
    await page.locator('legend', { hasText: 'Colegio Norte · A favor' }).waitFor();
    assert.ok(await page.getByLabel('Cuenta atrás').isChecked(), 'both are kept');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('World Schools: preparation, a reply without points, and each format keeps its own debate', { timeout: 60_000 }, async () => {
  const { page, errors, shot, close } = await open(1440, 'light');
  try {
    await button(page, 'British Parliamentary').click();
    await button(page, 'Empezar').click();
    await page.clock.fastForward(20_000);
    await button(page, 'World Schools').click();
    assert.equal(await clock(page).innerText(), '0:00');
    await button(page, 'Preparar 60 min').click();
    await page.clock.fastForward(60_000);
    await page.getByRole('button', { name: /^Preparación: 59:/ }).waitFor();
    await page.clock.fastForward(3_545_000);
    await page.getByText('La preparación ha terminado.').waitFor();
    await page.locator('.debates-orden button').nth(6).click();
    await page.getByText('En este discurso no se admiten puntos').waitFor();
    await shot('replica');
    await page.getByRole('group', { name: 'Puesto: Oposición' }).getByRole('button', { name: 'Gana' }).click();
    await page.getByText('Gana Oposición', { exact: true }).waitFor();
    await button(page, 'British Parliamentary').click();
    assert.equal(await clock(page).innerText(), '0:20', 'it stopped when the other format opened');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the home page leads to it, «Volver» comes back, and it reads in English', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await open(1440, 'dark', '/', 'en-GB');
  try {
    await page.getByRole('button', { name: /^Academic\/BP/ }).click();
    await page.getByRole('heading', { name: 'Introduction' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/debates');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: /^Academic\/BP/ }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

for (const [width, theme] of [[1440, 'dark'], [375, 'light']]) {
  test(`times, turns and teams can be changed, and put back, at ${width} px, ${theme}`, { timeout: 60_000 }, async () => {
    const { page, errors, shot, close } = await open(width, theme);
    try {
      const editor = page.getByRole('dialog', { name: /^(Ajustar|Tu formato)/ });
      const save = () => editor.getByRole('button', { name: 'Guardar', exact: true }).click();
      await page.getByText('En este discurso no se admiten puntos').waitFor({ timeout: 30_000 });
      await shot('academico');
      await button(page, 'British Parliamentary').click();
      await button(page, 'Empezar').click();
      await page.clock.fastForward(20_000);
      await button(page, 'Pausar').click();

      // Five-minute speeches with 30 protected seconds: the debate goes on where it was.
      await button(page, 'Ajustar').click();
      await editor.getByLabel('Todos los discursos a').fill('5');
      await editor.getByRole('button', { name: 'Poner' }).click();
      await editor.getByText('8 discursos, 40:00 en total').waitFor();
      await shot('editor-discursos');
      assert.ok(await editor.evaluate(e => [...e.querySelectorAll('.editor-cuerpo')].every(c => c.scrollWidth <= c.clientWidth)), 'nothing sticks out of the editor');
      await editor.getByLabel('Tiempo del 2, Líder de la Oposición').fill('mucho');
      await save();
      await editor.getByText('Escribe un tiempo como 7 o 1:30.').waitFor();
      await editor.getByLabel('Tiempo del 2, Líder de la Oposición').fill('4:30');
      await button(editor, 'General').click();
      await editor.getByLabel('Protegido al empezar').fill('0:30');
      await editor.getByLabel('Protegido al acabar').fill('0:30');
      await editor.getByLabel('Cómo se llaman').fill('Pregunta');
      await shot('editor-general');
      await save();
      await editor.waitFor({ state: 'detached' });
      assert.equal(await clock(page).innerText(), '0:20');
      await page.getByText('Puntos de 0:30 a 4:30').waitFor();
      await page.getByRole('button', { name: 'British Parliamentary (cambiado)' }).waitFor();
      await page.getByRole('button', { name: 'Pregunta', exact: true }).waitFor();
      assert.match(await page.locator('.debates-orden li').nth(1).innerText(), /4:30/);
      await page.reload();
      await page.getByText('Puntos de 0:30 a 4:30').waitFor();

      // Fewer turns start the debate again, and only after a yes; the original comes back the same way.
      await button(page, 'Ajustar').click();
      await editor.getByRole('button', { name: /^Quitar: 8,/ }).click();
      await save();
      await page.getByRole('button', { name: 'Guardar y empezar' }).click();
      await editor.waitFor({ state: 'detached' });
      assert.equal(await clock(page).innerText(), '0:00');
      assert.equal(await page.locator('.debates-orden li').count(), 7);
      await button(page, 'Ajustar').click();
      await editor.getByRole('button', { name: 'Restaurar el original' }).click();
      await page.getByText('¿Restaurar el original?').waitFor();
      await page.getByRole('button', { name: 'Restaurar el original' }).first().click();
      await editor.waitFor({ state: 'detached' });
      await page.getByText('Puntos de 1:00 a 6:00').waitFor();
      await button(page, 'British Parliamentary').waitFor();
      assert.equal(await page.locator('.debates-orden li').count(), 8);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('a format of your own, with three teams, to a file and back', { timeout: 60_000 }, async () => {
  const { page, errors, shot, close } = await open(1440, 'dark');
  try {
    const editor = page.getByRole('dialog', { name: /^(Ajustar|Tu formato)/ });
    const save = () => editor.getByRole('button', { name: 'Guardar', exact: true }).click();
    await button(page, 'Crear formato').click({ timeout: 30_000 });
    await editor.getByRole('button', { name: 'World Schools' }).click();
    await save();
    await editor.getByText('Falta el nombre.').waitFor();
    await editor.getByLabel('Nombre', { exact: true }).fill('Liga del insti');
    await editor.getByLabel(/^Preparación/).fill('0');
    await button(editor, 'Equipos').click();
    await editor.getByRole('button', { name: 'Añadir equipo' }).click();
    await editor.getByLabel('Equipo 3', { exact: true }).fill('Mediación');
    await editor.getByLabel('Cada puesto da puntos').check();
    await shot('editor-equipos');
    await button(editor, 'Discursos').click();
    await editor.getByRole('button', { name: 'Añadir discurso' }).click();
    await editor.getByLabel('Nombre del discurso 9').fill('Balance');
    await editor.getByLabel('Equipo del 9, Balance').selectOption({ label: 'Mediación' });
    await editor.getByRole('button', { name: 'Más del 9, Balance' }).click();
    await editor.getByLabel('Qué tiene que hacer').fill('Busca un acuerdo.');
    await save();
    await editor.waitFor({ state: 'detached' });
    assert.equal(await page.getByRole('button', { name: /^Preparar/ }).count(), 0, 'no preparation, no button');
    await page.locator('.debates-orden button').nth(8).click();
    await page.getByText('Busca un acuerdo.').waitFor();
    await page.getByRole('group', { name: 'Puesto: Mediación' }).getByRole('button', { name: '3.º' }).waitFor();

    await button(page, 'Ajustar').click();
    const [download] = await Promise.all([page.waitForEvent('download'), editor.getByRole('button', { name: 'Descargar' }).click()]);
    assert.equal(download.suggestedFilename(), 'liga-del-insti.json');
    const file = await download.path();
    await editor.getByRole('button', { name: 'Borrar formato' }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog', { name: '¿Borrar este formato?' })).getByRole('button', { name: 'Borrar formato' }).click();
    await page.getByRole('button', { name: 'Liga del insti' }).waitFor({ state: 'detached' });

    await button(page, 'Crear formato').click();
    const input = editor.locator('input[type=file]');
    await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await editor.getByText('Ese archivo no es un formato de openMUN.').waitFor();
    await input.setInputFiles({ name: 'liga.json', mimeType: 'application/json', buffer: await readFile(file) });
    await save();
    await page.getByRole('button', { name: 'Liga del insti' }).waitFor();
    assert.equal(await page.locator('.debates-orden li').count(), 9);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
