import assert from 'node:assert/strict';
import { test } from 'node:test';
import { siguienteFoco } from './useDialog.js';

const [a, b, c] = ['a', 'b', 'c'];
test('Tab goes round inside the dialog and otherwise moves as usual', () => {
  assert.equal(siguienteFoco([a, b, c], c, false), a);
  assert.equal(siguienteFoco([a, b, c], a, true), c);
  assert.equal(siguienteFoco([a, b, c], b, false), null);
  assert.equal(siguienteFoco([a, b, c], b, true), null);
});
test('from the dialog itself, Tab enters at the start and Shift+Tab at the end', () => {
  assert.equal(siguienteFoco([a, b, c], 'dialog', false), null);
  assert.equal(siguienteFoco([a, b, c], 'dialog', true), c);
  assert.equal(siguienteFoco([], 'dialog', false), null);
});
