// «Mesa privada», the chairs' second screen: opened from the main tab it runs the debate and scores with it,
// in Local and Online, survives either tab closing and is not projected.
//
//   node scripts/mesa-privada.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const DEBATE = { ...LOCAL, openmun_oradores: COUNTRIES.map(p => ({ id: `o-${p.id}`, nombre: p.nombre, bandera: '' })) };
const queue = page => page.evaluate(() => window.sesion().oradoresCola.map(o => o.nombre));
const marks = page => page.evaluate(() => Object.keys(window.sesion().puntuacion?.marcas ?? {}).length);
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const noOverflow = async (page, where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${where}: scrolls sideways`);
const tab = (page, name) => page.locator('.dashboard-tabs-scroll button', { hasText: name });

async function openPrivate(ana) {
  const opened = ana.page.context().waitForEvent('page');
  await ana.page.locator('.dashboard-sidebar-toggle').last().click();
  await ana.page.locator('.dashboard-sidebar button', { hasText: 'Mesa privada' }).click();
  const page = await opened;
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.locator('.mesa-debate .pt-panel').waitFor();
  return { page, errors };
}

test('Local: both tabs run the same debate and scoring, and either can close', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  try {
    const { page: privada, errors } = await openPrivate(ana);
    assert.deepEqual(await privada.locator('.dashboard-tabs-scroll button').allInnerTexts(), ['Debate', 'Puntuación', 'Votación', 'Comité'], 'nothing that needs a room');
    await privada.waitForFunction(() => window.sesion?.()?.oradoresCola.length === 3);

    // From the private tab to the main one: the order, a tick, the clock.
    await privada.getByRole('button', { name: 'Bajar a Chile' }).click();
    await ana.until(() => window.sesion().oradoresCola[0].nombre === 'España');
    await privada.locator('.pt-panel').getByRole('button', { name: /POI hecho/ }).click();
    await ana.until(() => Object.keys(window.sesion().puntuacion?.marcas ?? {}).length === 1);
    // And back.
    await ana.page.evaluate(() => window.sesion().removerOrador('o-p2'));
    await ana.score('puntuarMarca', 'p2', 'roi');
    await privada.waitForFunction(() => window.sesion().oradoresCola.length === 2 && Object.keys(window.sesion().puntuacion.marcas).length === 2);
    await privada.locator('.secretariat-debate-timer-bar').getByRole('button', { name: /Iniciar|Reanudar/ }).click();
    await ana.page.locator('.dashboard-tabs-scroll button', { hasText: 'GSL' }).click();
    await ana.page.getByRole('button', { name: /Pausar/ }).first().waitFor();
    // The shortcuts of the main tab work here too.
    await privada.locator('main').click({ position: { x: 400, y: 500 } });
    await privada.keyboard.press('Space');
    await privada.locator('.secretariat-debate-timer-bar').getByRole('button', { name: 'Reanudar' }).waitFor();
    await privada.keyboard.press('v');
    await privada.locator('[aria-current="page"]', { hasText: 'Votación' }).waitFor();
    await privada.keyboard.press('p');
    await privada.locator('.pt-panel').waitFor();
    // Both at once.
    await Promise.all([ana, { page: privada }].map(({ page }, i) => page.evaluate(d => { for (let n = 0; n < 20; n++) window.sesion().puntuador.puntuarMarca(d, 'poi'); }, `p${i}`)));
    for (const page of [ana.page, privada]) await page.waitForFunction(() => Object.keys(window.sesion().puntuacion.marcas).length === 42);
    assert.deepEqual(await privada.evaluate(() => window.sesion().puntuacion), await ana.scoring());

    // The scoring panel takes the shortcuts to this screen's own tabs.
    await privada.locator('.pt-panel').getByRole('button', { name: 'Ver la puntuación completa' }).click();
    await privada.locator('.pt-vista').waitFor();
    await shot(privada, 'puntuacion-1440');
    for (const name of ['Votación', 'Comité', 'Debate']) { await tab(privada, name).click(); await privada.waitForTimeout(150); await noOverflow(privada, name); }
    await privada.getByRole('button', { name: 'Añadir países' }).click();
    await privada.getByRole('button', { name: 'Cerrar añadir países' }).click();
    await shot(privada, 'debate-1440');
    await privada.locator('.dashboard-sidebar-toggle').click();
    await privada.getByRole('button', { name: 'Cambiar a modo claro' }).click();
    await privada.locator('.dashboard-sidebar-toggle').click();
    await privada.waitForTimeout(400);
    await shot(privada, 'claro-1440');
    await privada.setViewportSize({ width: 375, height: 812 });
    await tab(privada, 'Comité').click();
    await noOverflow(privada, 'Comité 375');
    await shot(privada, 'comite-375');
    await tab(privada, 'Debate').click();
    await noOverflow(privada, '375');
    await shot(privada, 'debate-375');
    await privada.setViewportSize({ width: 1440, height: 900 });

    // The main tab (the one that orders the changes) closes: the private one goes on, and a new main tab joins it.
    await ana.page.close();
    await privada.getByRole('button', { name: 'Subir a Chile' }).click();
    const again = await privada.context().newPage();
    await again.goto(app.url + '/');
    await again.waitForFunction(() => window.sesion?.()?.oradoresCola[0]?.nombre === 'Chile');
    await again.evaluate(() => window.sesion().removerOrador('o-p0'));
    await privada.waitForFunction(() => window.sesion().oradoresCola.length === 1);
    assert.deepEqual(await queue(again), await queue(privada));
    assert.equal(await marks(again), 42);
    assert.deepEqual([ana.errors, errors], [[], []]);
  } finally { await ana.close(); }
});

test('Debate scores only whoever is speaking; the rest are in Puntuación', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  try {
    const { page: privada, errors } = await openPrivate(ana);
    await privada.waitForFunction(() => window.sesion?.()?.oradoresCola.length === 3);
    const panel = privada.locator('.mesa-debate .pt-panel');
    const names = COUNTRIES.map(p => p.nombre);
    const shows = async (speaker) => {
      await panel.locator('.pt-delegacion h3', { hasText: speaker }).waitFor();
      const text = await panel.innerText();
      for (const other of names.filter(name => name !== speaker)) assert.ok(!text.includes(other), `${other} shows while ${speaker} speaks`);
      assert.equal(await panel.locator('input[type="search"], .pt-tarjetas, .pt-resultados').count(), 0);
    };
    const first = await privada.evaluate(() => window.sesion().oradoresCola.map(o => o.nombre));
    await shows(first[0]);
    await shot(privada, 'solo-orador-1440');

    // A score does not hold the panel on them: the main tab moves on and the panel goes along.
    await panel.getByRole('radio', { name: '7', exact: true }).first().click();
    await ana.page.evaluate(() => window.sesion().controlarRelojDebate('next_speaker', { modo: 'GSL' }));
    await shows(first[1]);
    assert.match(await panel.locator('footer').innerText(), new RegExp(`Ahora habla ${first[1]}`));

    // A comment being written is not lost nor given to the next one.
    await panel.locator('textarea').first().fill('Muy claro');
    await ana.page.evaluate(() => window.sesion().controlarRelojDebate('next_speaker', { modo: 'GSL' }));
    await panel.getByRole('button', { name: `Ahora habla ${first[2]}` }).waitFor();
    assert.equal(await panel.locator('textarea').first().inputValue(), 'Muy claro');
    await panel.locator('h2').click();
    await panel.locator('textarea').first().blur();
    await shows(first[2]);
    assert.equal(await panel.locator('textarea').first().inputValue(), '');

    // Nobody left: no list of countries either, only the way to the full scoring.
    await ana.page.evaluate(() => window.sesion().vaciarOradoresGSL());
    await panel.getByText('Nadie en la lista').waitFor();
    for (const name of names) assert.ok(!(await panel.innerText()).includes(name), `${name} shows with nobody speaking`);
    await shot(privada, 'sin-orador-1440');
    await privada.setViewportSize({ width: 375, height: 812 });
    await noOverflow(privada, 'nobody speaking 375');
    await panel.scrollIntoViewIfNeeded();
    await shot(privada, 'sin-orador-375');
    await panel.locator('.pt-aviso').getByRole('button', { name: 'Ver la puntuación completa' }).click();
    await privada.locator('.pt-vista').waitFor();
    assert.deepEqual([ana.errors, errors], [[], []]);
  } finally { await ana.close(); }
});

test('Online: the private tab follows the main one into the room and out of it', { timeout: 120_000 }, async () => {
  const ana = await openPerson(app, DEBATE);
  try {
    const { page: privada, errors } = await openPrivate(ana);
    await ana.page.locator('.dashboard-mode-option', { hasText: 'Online' }).click();
    await ana.page.getByRole('button', { name: 'Crear y pasar a Online' }).click();
    await tab(privada, 'Solicitudes').waitFor();
    await privada.getByRole('button', { name: 'Bajar a Chile' }).click();
    await privada.locator('.pt-panel').getByRole('button', { name: /POI hecho/ }).click();
    await ana.until(() => window.sesion().oradoresCola[0].nombre === 'España' && Object.keys(window.sesion().puntuacion?.marcas ?? {}).length === 1);
    assert.deepEqual(await privada.evaluate(() => window.sesion().puntuacion), await ana.scoring());
    for (const name of ['Solicitudes', 'Debate']) { await tab(privada, name).click(); await privada.waitForTimeout(150); await noOverflow(privada, name); await shot(privada, `online-${name}`); }
    // A reload stays in the room.
    await privada.reload();
    await tab(privada, 'Solicitudes').waitFor();
    // The main tab leaves the room.
    await ana.page.keyboard.press('Escape'); // «Sala en vivo», open since it went Online
    await ana.page.locator('.dashboard-mode-option', { hasText: 'Local' }).click();
    const confirm = ana.page.getByRole('dialog').getByRole('button', { name: /Local|Salir|Pasar/ });
    if (await confirm.first().isVisible().catch(() => false)) await confirm.first().click();
    await tab(privada, 'Solicitudes').waitFor({ state: 'detached' });
    await ana.score('puntuarMarca', 'p1', 'poi');
    await privada.waitForFunction(() => Object.keys(window.sesion().puntuacion?.marcas ?? {}).length === 2);
    assert.deepEqual([ana.errors, errors], [[], []]);
  } finally { await ana.close(); }
});
