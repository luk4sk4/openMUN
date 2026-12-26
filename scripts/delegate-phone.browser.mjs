// A delegation on its phone: picking who it is, its turn while a caucus runs, what the chair did with its
// amendments, and the notices of the conference, all readable at 375 px.
//
//   node scripts/delegate-phone.browser.mjs      SHOTS=folder also saves pictures
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { LOCAL, live, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const PHONE = { viewport: { width: 375, height: 812 } };
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const whole = locator => locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth);
const newRoom = () => 'MUN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
async function enter(person, room, country) {
  await person.page.goto(`${app.url}/?mode=join&room=${room}`);
  await person.page.locator('.join-role', { hasText: 'Delega' }).click();
  await person.page.locator('.join-submit').click();
  if (!country) return;
  await person.page.getByRole('button', { name: new RegExp(country) }).first().click();
  await person.page.keyboard.press('Enter');
  await person.page.locator('.live-turn').first().waitFor();
}

test('picking the delegation: the taken ones keep their name and are not offered', { timeout: 60_000 }, async () => {
  const name = 'República Democrática del Congo';
  const paises = [{ id: 'a', nombre: name, estatus: 'Presente' }, { id: 'b', nombre: 'Chile', estatus: 'Presente' }, { id: 'c', nombre: 'Kenia', estatus: 'Presente' }];
  const [ana, congo, phone] = await Promise.all([openPerson(app, { ...LOCAL, openmun_paises: paises }), openPerson(app, {}, PHONE), openPerson(app, {}, PHONE)]);
  try {
    const room = newRoom();
    await live(ana, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await enter(congo, room, 'Congo');
    await enter(phone, room);
    const taken = phone.page.locator('.openmun-country-card', { hasText: 'Ocupad' });
    await taken.waitFor();
    assert.ok(await whole(taken.getByText(name)));
    await phone.page.getByText('2 delegaciones disponibles').waitFor();
    await shot(phone.page, 'phone-pick');
    assert.ok(await fits(phone.page));
  } finally { await Promise.all([ana, congo, phone].map(p => p.close())); }
});

test('its turn during a caucus, and what became of its amendment', { timeout: 60_000 }, async () => {
  const resolution = { tituloProyecto: 'Agua para todos', articulos: [{ id: 'art1', numero: 1, prefijo: 'Artículo 1', texto: 'Pide agua limpia.' }], enmiendas: [] };
  const ana = await openPerson(app, { ...LOCAL, openmun_enmiendas: resolution, openmun_oradores: [{ id: 'o1', nombre: 'España', bandera: '' }] });
  const phone = await openPerson(app, {}, PHONE);
  const { page } = phone;
  try {
    const room = newRoom();
    await live(ana, 'async (room, access, roomId) => { await room.enterAsChair({ roomId }); }', room);
    await enter(phone, room, 'España');
    const card = name => page.getByRole('region', { name });
    const caucus = card(/Caucus moderado/i);
    assert.equal(await caucus.count(), 0, 'nothing to ask for: no caucus is open');
    await ana.page.evaluate(() => window.sesion().agregarOrador({ id: 'p1', nombre: 'España', bandera: '' }));
    await card(/Lista General/i).getByText('Te toca').or(card(/Lista General/i).getByText(/turno/i)).first().waitFor();
    assert.equal(await page.locator('.room-status').getByText('En pausa').count(), 0, 'a turn nobody started is not paused');
    await ana.page.evaluate(() => window.sesion().setCaucusActivo({ activo: true, tipo: 'Caucus moderado', tema: 'Presas', tiempoTotal: 600, tiempoOrador: 45, proponente: 'Kenia' }));
    await caucus.getByRole('button', { name: 'Pedir la palabra' }).waitFor();
    await card(/Lista General/i).getByText('Eres la primera en hablar cuando acabe el caucus').waitFor();
    // Second in the general list is not «after the current speaker»: whoever speaks now is in the caucus.
    await ana.page.evaluate(() => window.sesion().agregarOrador({ id: 'p2', nombre: 'Kenia', bandera: '' }));
    await ana.page.evaluate(() => window.sesion().reordenarOradoresGSL(1, 0));
    await card(/Lista General/i).getByText('En la lista: 1 delegación antes que tú').waitFor();
    assert.ok(await whole(page.locator('.dashboard-committee-name')), 'the committee says its name whole');
    await shot(page, 'phone-caucus');

    // Every part of Enmiendas says its name whole.
    await page.locator('.dashboard-tabs-scroll button', { hasText: 'Enmiendas' }).click();
    const parts = page.locator('.live-subtabs [role=tab]');
    assert.equal(await parts.count(), 4);
    for (const part of await parts.all()) assert.ok(await whole(part), await part.innerText());

    // The chair admits it from its inbox: the inbox closes itself, and the phone stops saying «sent».
    await live(phone, `async room => { if (!await room.submitAmendment({ tipo: 'modificacion', articuloId: 'art1', articuloNumero: 'Artículo 1', textoOriginal: 'limpia', textoPropuesto: 'potable',
      justificacion: '', rangoTexto: { texto: 'Pide agua limpia.', inicio: 10, fin: 16 } })) throw new Error('not sent'); }`);
    await ana.page.locator('.dashboard-tabs-scroll button', { hasText: 'Enmiendas' }).first().click();
    await ana.page.getByRole('button', { name: /Buzón|propuestas/i }).first().click();
    const inbox = ana.page.getByRole('dialog', { name: /Buzón/ });
    await inbox.getByText('Modificación').waitFor();
    await ana.page.keyboard.press('Escape');
    await inbox.waitFor({ state: 'detached' });
    await ana.page.getByRole('button', { name: /Buzón|propuestas/i }).first().click();
    await inbox.getByRole('button', { name: 'Admitir a debate' }).click();
    await inbox.waitFor({ state: 'detached' });
    await ana.until(() => window.sesion().enmiendasSesion.enmiendas[0]?.estado === 'pendiente');
    // It hears what the chair decided, wherever it is looking (a phone shows its notices one by one).
    await page.getByText('La Mesa ha admitido tu enmienda a debate.').waitFor({ timeout: 25_000 });
    await parts.filter({ hasText: 'Historial' }).click();
    await page.getByText('Admitida', { exact: true }).waitFor();
    await shot(page, 'phone-amendments');
    assert.ok(await fits(page));
    assert.deepEqual([ana.errors, phone.errors], [[], []]);
  } finally { await ana.close(); await phone.close(); }
});

test('a notice touched with a finger still goes away and lets the next one through', { timeout: 60_000 }, async () => {
  const { page, errors, close } = await openPerson(app, LOCAL, { ...PHONE, hasTouch: true, isMobile: true });
  try {
    await page.locator('.dashboard-tabs-scroll').waitFor();
    await page.evaluate(() => ['Primero', 'Segundo'].forEach(message => window.dispatchEvent(new CustomEvent('openmun_toast', { detail: { message, duration: 1500 } }))));
    await page.getByText('Primero').tap();
    await page.getByText('Segundo').waitFor({ timeout: 6000 });
    await page.getByText('Primero').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the notice of the conference is read whole, and the privacy one leaves the form in view', { timeout: 60_000 }, async () => {
  const org = await openPerson(app, LOCAL);
  const phone = await openPerson(app, {}, PHONE);
  const { page } = phone;
  try {
    const id = 'aviso-' + Math.random().toString(36).slice(2, 8);
    const text = 'El autobús de vuelta sale a las 19:00 desde la puerta principal. Quien no esté a esa hora tiene que avisar a su Faculty.';
    await org.page.evaluate(async ([id, text]) => {
      const { default: service } = await import('/src/services/conferenceService.js');
      await service.crearConferencia({ id, nombre: 'Avisos', pin_admin: 'org-pin-123' });
      await service.verificarAdmin(id, 'org-pin-123');
      await service.crearOActualizarComite(id, { id: id + '-a', nombre: 'Uno', pin_mesa: '654321', datos_json: { nombreComite: 'Uno', comision: 'Uno',
        paises: [{ id: 'p1', nombre: 'España', estatus: 'Presente' }] } });
      await service.crearAviso(id, { comite_id: null, tipo: 'urgente', mensaje: text }, null, 'org');
    }, [id, text]);
    await enter(phone, id + '-a', 'España');
    const notice = page.getByRole('status').filter({ hasText: 'El autobús' }).getByText(text, { exact: false }).last();
    await notice.waitFor();
    assert.ok(await notice.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), 'none of it is cut');
    await shot(page, 'phone-notice');
    assert.ok(await fits(page));

    await page.evaluate(() => localStorage.removeItem('openmun_legal_accepted_v1'));
    const fresh = await app.browser.newContext({ ...PHONE, locale: 'es-ES' });
    const door = await fresh.newPage();
    await door.goto(`${app.url}/?mode=join`);
    const privacy = await door.locator('.openmun-legal-banner').boundingBox();
    await shot(door, 'phone-privacy');
    assert.ok(privacy.height <= 812 / 4, `it takes ${privacy.height} px`);
    await fresh.close();
    assert.deepEqual(phone.errors, []);
  } finally { await org.close(); await phone.close(); }
});
