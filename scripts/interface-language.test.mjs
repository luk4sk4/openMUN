// What the server answers and what a component writes by hand reach the screen in the language chosen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map([['openmun_language', 'en']]);
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) };
globalThis.window = new EventTarget();
const { crisisStore } = await import('../src/services/crisisStore.js');
await import('../src/languages/index.js').then(({ changeAppLanguage }) => changeAppLanguage('en'));

test('the crisis room explains its errors in English in the English interface', async () => {
  await assert.rejects(crisisStore.uploadImage({}), { message: 'Your own images need the live room.' });
  const service = { roomId: 'r', luaxJoined: true, socket: { connected: true, rpc: async () => { throw Object.assign(new Error('Acceso denegado'), { status: 403 }); } } };
  crisisStore.joined(service, null);
  await assert.rejects(crisisStore.reply('e1', 'x'), error => error.message !== 'Acceso denegado' && /access|allowed|permission/i.test(error.message));
  crisisStore.left?.(service);
});

test('messages written by hand in these screens go through the translations', () => {
  for (const [file, text] of [
    ['views/ConferenceView.jsx', 'Conferencia no encontrada en el servidor'], ['views/SecretariatView.jsx', "'En Discusión'"],
    ['crisis/CrisisComposer.jsx', "'Ministerio de"], ['modals/CloudSessionsModal.jsx', "'Sobrescribir'"],
    ['modals/CloudSessionsModal.jsx', "'Desconocida'"], ['modals/CloudSessionsModal.jsx', 'Conferencia activa:']
  ]) {
    assert.ok(!readFileSync(new URL('../src/components/' + file, import.meta.url), 'utf8').includes(text), `${file}: ${text}`);
  }
});

test('no screen shows the raw text of a server error', () => {
  for (const file of ['conference/PersonalCodeSignIn.jsx', 'conference/AccesoOrganizacionPin.jsx', 'messaging/MensajeriaConferencia.jsx',
    'common/ConferenceBanner.jsx', 'views/ConferenceView.jsx']) {
    const source = readFileSync(new URL('../src/components/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\+ \(?(err|error|failure)\??\.message|(err|error|failure)\??\.message \|\| t\(/, file);
  }
});
