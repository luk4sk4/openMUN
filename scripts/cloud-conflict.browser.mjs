// The cloud never replaces a copy this browser did not open or create: it stops, says so and offers to open
// it, replace it or save under another name. Its own copies go on saving by themselves.
//
//   node scripts/cloud-conflict.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const PASSWORD = 'cloud-pass-1';
const cloud = (person, body, arg) => person.page.evaluate(`(async () => (${body})(await import('/src/services/cloudService.js'), ${JSON.stringify(arg ?? null)}))()`);
const shot = (person, name) => process.env.SHOTS && person.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
// A chair with this committee on screen and the account signed in.
async function chair(account, data = {}, options = {}, register = false) {
  const person = await openPerson(app, { ...LOCAL, ...data }, options);
  await cloud(person, register ? '(c, a) => c.registrarConferencia(a.name, a.password)' : '(c, a) => c.loginConferencia(a.name, a.password)', { name: account, password: PASSWORD });
  await person.page.reload();
  await person.page.waitForFunction(() => window.sesion?.()?.isCloudLinked);
  return person;
}
const addCountry = (person, nombre) => person.page.evaluate(n => window.sesion().agregarPais({ nombre: n }), nombre);
const copies = person => cloud(person, 'async c => Object.fromEntries(await Promise.all((await c.listarComites()).map(async row => [row.name, (await c.cargarComite(row.id)).paises.map(p => p.nombre).join()])))');
const copyHas = async (person, name, country) => {
  for (let n = 0; n < 40; n++) {
    const text = (await copies(person))[name];
    if (text?.includes(country)) return text;
    await person.page.waitForTimeout(250);
  }
  throw new Error(`«${name}» never had ${country}: ${JSON.stringify(await copies(person))}`);
};
const settled = person => person.page.waitForTimeout(3500); // the automatic save waits 2.5 s after a change
const notice = person => person.page.getByRole('region', { name: 'Notificaciones' }).getByText('La nube no está guardando esta sesión');
const account = () => 'Copias ' + Math.random().toString(36).slice(2, 10);

// Without a name, every committee would be saved as «Comité Principal».
for (const [width, typed, copy] of [[1440, 'Consejo', 'Consejo'], [375, '', 'Comité Principal']]) {
  test(`at ${width} px another laptop with a committee ${typed ? 'of the same name' : 'without a name'} does not touch the copy, and can choose`, { timeout: 90_000 }, async () => {
    const name = account();
    const ana = await chair(name, { openmun_comite: typed }, {}, true);
    const bea = await chair(name, { openmun_comite: typed, openmun_paises: COUNTRIES.slice(0, 1) }, { viewport: { width, height: 812 } });
    try {
      await addCountry(ana, 'Argelia');
      const friday = await copyHas(ana, copy, 'Argelia');

      await addCountry(bea, 'Bolivia');
      await settled(bea);
      assert.deepEqual(await copies(ana), { [copy]: friday }, 'the first laptop keeps its copy');
      await notice(bea).waitFor();
      await shot(bea, `cloud-notice-${width}`);

      // It stays stopped, and says so in its window with the three ways out.
      await addCountry(bea, 'Brasil');
      await settled(bea);
      assert.deepEqual(await copies(ana), { [copy]: friday });
      await bea.page.getByRole('button', { name: 'Elegir qué hacer' }).click();
      const window_ = bea.page.getByRole('dialog', { name: /Guardar en la nube/ });
      const choice = window_.getByRole('group', { name: `Ya hay una copia llamada «${copy}»` });
      for (const button of ['Abrir esa copia', 'Sustituirla', 'Guardar con otro nombre']) await choice.getByRole('button', { name: button }).waitFor();
      assert.equal(await notice(bea).count(), 0, 'the notice does not cover the window that explains it');
      await shot(bea, `cloud-choice-${width}`);
      const outside = await choice.evaluate(box => [...box.querySelectorAll('button')].filter(b => b.getBoundingClientRect().right > box.getBoundingClientRect().right).length);
      assert.equal(outside, 0);
      assert.ok(await bea.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      // Another name: both copies live, and from then on it saves by itself again.
      await choice.getByRole('button', { name: 'Guardar con otro nombre' }).click();
      // On a phone its form and the list of copies fit: no button past the edge, no name or date cut.
      assert.deepEqual(await window_.evaluate(box => ({
        copies: box.querySelectorAll('.cloud-copy-text').length,
        past: [...box.querySelectorAll('button')].filter(b => b.getBoundingClientRect().right > box.getBoundingClientRect().right - 16).map(b => b.textContent),
        cut: [...box.querySelectorAll('.cloud-copy-text, .cloud-copy-text > *')].filter(el => el.scrollWidth > el.clientWidth).map(el => el.textContent)
      })), { copies: 1, past: [], cut: [] });
      await shot(bea, `cloud-rename-${width}`);
      await window_.getByRole('textbox').fill('Consejo del sábado');
      await window_.getByRole('button', { name: 'Guardar', exact: true }).click();
      await choice.waitFor({ state: 'detached' });
      await bea.page.keyboard.press('Escape');
      await notice(bea).waitFor({ state: 'detached' });
      await addCountry(bea, 'Camerún');
      await copyHas(bea, 'Consejo del sábado', 'Camerún');
      assert.equal((await copies(ana))[copy], friday);
      // The first laptop did nothing wrong: it keeps saving without a word.
      await addCountry(ana, 'Dinamarca');
      await copyHas(ana, copy, 'Dinamarca');
      assert.equal(await notice(ana).count(), 0);
      assert.deepEqual([ana.errors, bea.errors], [[], []]);
    } finally { await ana.close(); await bea.close(); }
  });
}

test('the copy can be opened or replaced from the notice, and either way it becomes this browser\'s', { timeout: 90_000 }, async () => {
  const name = account();
  const ana = await chair(name, {}, {}, true);
  try {
    await addCountry(ana, 'Argelia');
    await copyHas(ana, 'Consejo', 'Argelia');
    await ana.close();
    for (const [button, confirm, kept] of [['Abrir esa copia', 'Cargar Comité', 'Argelia'], ['Sustituirla', 'Sobrescribir', 'Bolivia']]) {
      const bea = await chair(name, { openmun_paises: COUNTRIES.slice(0, 1) });
      try {
        await addCountry(bea, 'Bolivia');
        await notice(bea).waitFor();
        await bea.page.getByRole('button', { name: 'Elegir qué hacer' }).click();
        await bea.page.getByRole('button', { name: button }).click();
        await bea.page.getByRole('button', { name: confirm, exact: true }).last().click();
        await bea.until(country => window.sesion().paises.some(p => p.nombre === country) && window.sesion().cloudActiveComiteName === 'Consejo', kept);
        await copyHas(bea, 'Consejo', kept);
        await addCountry(bea, 'Camerún');
        await copyHas(bea, 'Consejo', 'Camerún');
        assert.equal(await notice(bea).count(), 0);
        assert.deepEqual(bea.errors, []);
      } finally { await bea.close(); }
    }
  } finally { await ana.close().catch(() => {}); }
});

test('the copies this browser made keep saving after a reload and a new name; a file loaded on top does not reach them', { timeout: 90_000 }, async () => {
  const ana = await chair(account(), {}, {}, true);
  try {
    await addCountry(ana, 'Argelia');
    await copyHas(ana, 'Consejo', 'Argelia');
    await ana.page.reload();
    await ana.page.waitForFunction(() => window.sesion?.()?.isCloudLinked);
    await addCountry(ana, 'Bolivia');
    const first = await copyHas(ana, 'Consejo', 'Bolivia');
    assert.equal(await notice(ana).count(), 0);

    // Another committee from a file, with the same name.
    await ana.page.evaluate(() => {
      const copy = window.sesion().generarSnapshotSesion();
      window.sesion().cargarSesionJSON({ ...copy, paises: copy.paises.slice(0, 1) });
    });
    await addCountry(ana, 'Camerún');
    await notice(ana).waitFor();
    assert.equal((await copies(ana))['Consejo'], first);

    // «Guardar nuevo» with a name already taken asks before replacing it.
    await ana.page.getByRole('button', { name: 'Elegir qué hacer' }).click();
    await ana.page.getByRole('button', { name: 'Guardar con otro nombre' }).click();
    await ana.page.getByRole('dialog').getByRole('textbox').fill('Consejo');
    await ana.page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await ana.page.getByText('¿Sobrescribir Comité en la Nube?').waitFor();
    assert.equal((await copies(ana))['Consejo'], first);
    await ana.page.getByRole('button', { name: 'Cancelar' }).last().click();
    assert.equal((await copies(ana))['Consejo'], first);

    // Giving the committee its name is another way out.
    await ana.page.evaluate(() => window.sesion().setNombreComite('DISEC'));
    await copyHas(ana, 'DISEC', 'Camerún');
    await notice(ana).waitFor({ state: 'detached' });
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

// Which tab of the Mesa is in charge (and saves) is for the browser to say, and it takes a moment.
test('a change made before the browser says which tab is in charge is saved too', { timeout: 60_000 }, async () => {
  const ana = await chair(account(), {}, {}, true);
  try {
    await addCountry(ana, 'Argelia');
    await copyHas(ana, 'Consejo', 'Argelia');
    await ana.page.addInitScript(() => {
      const ask = navigator.locks.request.bind(navigator.locks);
      navigator.locks.request = async (name, ...rest) => { if (name === 'openmun_mesa') await new Promise(done => setTimeout(done, 2000)); return ask(name, ...rest); };
    });
    await ana.page.reload();
    await ana.page.waitForFunction(() => window.sesion?.()?.isCloudLinked);
    await addCountry(ana, 'Bolivia');
    await copyHas(ana, 'Consejo', 'Bolivia');
    assert.deepEqual(ana.errors, []);
  } finally { await ana.close(); }
});

test('the menu, a quick room and a cut connection: nothing is replaced in silence, and nothing stops being saved', { timeout: 90_000 }, async () => {
  const name = account();
  const ana = await chair(name, {}, {}, true);
  const bea = await chair(name, { openmun_paises: COUNTRIES.slice(0, 1) });
  const { page } = bea;
  try {
    await addCountry(ana, 'Argelia');
    const friday = await copyHas(ana, 'Consejo', 'Argelia');

    // «Guardar» in the menu asks first, and «Cancelar» leaves the copy alone.
    await page.locator('.dashboard-sidebar-toggle').last().click();
    await page.getByRole('button', { name: /Gestión de Sesión/ }).click();
    await page.getByRole('menuitem', { name: 'Guardar sesión actual en la nube' }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await page.getByText('¿Sobrescribir Comité en la Nube?').waitFor();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).last().click();
    assert.equal((await copies(ana)).Consejo, friday);
    await page.keyboard.press('Escape');

    // A quick room saves a copy with its keys at once: not over somebody else's.
    await live(bea, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase());
    await notice(bea).waitFor();
    assert.equal((await copies(ana)).Consejo, friday);

    // Ana loses the connection: her change is not saved and the state says so; when it comes back, the next one is.
    await ana.cut();
    await addCountry(ana, 'Bolivia');
    await ana.until(() => window.sesion().cloudSyncStatus === 'error', null, { timeout: 30_000 });
    ana.wire.cut = false;
    await addCountry(ana, 'Camerún');
    assert.match(await copyHas(ana, 'Consejo', 'Camerún'), /Bolivia/);
    assert.equal(await notice(ana).count(), 0);
    assert.deepEqual([ana.errors, bea.errors], [[], []]);
  } finally { await ana.close(); await bea.close(); }
});
