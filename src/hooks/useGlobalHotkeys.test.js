import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./useGlobalHotkeys.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const atajoPermitido = vm.runInNewContext(`${source}\natajoPermitido`, { DASHBOARD_TABS: [] });
const element = (tagName, role) => ({ tagName, getAttribute: () => role || null });
const SPACE = { code: 'Space', key: ' ' };
const N = { code: 'KeyN', key: 'n' };

test('shortcuts act on the page, never on what someone writes or a dialog', () => {
  assert.equal(atajoPermitido(N, element('BODY'), null), true);
  assert.equal(atajoPermitido(SPACE, element('BODY'), null), true);
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(atajoPermitido(N, element(tag), null), false, tag);
  assert.equal(atajoPermitido(N, element('BODY'), {}), false, 'behind a dialog');
});

test('a held key is one order, and Space on a focused button presses the button', () => {
  assert.equal(atajoPermitido({ ...N, repeat: true }, element('BODY'), null), false);
  assert.equal(atajoPermitido(SPACE, element('BUTTON'), null), false);
  assert.equal(atajoPermitido(SPACE, element('DIV', 'switch'), null), false);
  assert.equal(atajoPermitido(N, element('BUTTON'), null), true, 'other keys do nothing on a button, so the shortcut acts');
});

test('a button that was clicked does not keep Space for itself', () => {
  assert.equal(atajoPermitido(SPACE, element('BUTTON'), null, true), true, 'the clock starts, whatever was clicked last');
  assert.equal(atajoPermitido(SPACE, element('INPUT'), null, true), false, 'a clicked field is being written in');
});
