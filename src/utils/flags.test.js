import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFlagImageUrl } from './flags.js';

test('a delegation saved with the UN flag shows its own when its name says which it is', () => {
  // Speakers and motions saved before the server stopped writing the UN flag on them.
  assert.equal(getFlagImageUrl('🇺🇳', 'Francia'), '/flags/fr.svg');
  assert.equal(getFlagImageUrl('', 'Francia'), '/flags/fr.svg');
  assert.equal(getFlagImageUrl('🇪🇸', 'Francia'), '/flags/es.svg', 'a flag chosen by the chair stays');
  for (const flag of ['🇺🇳', 'un', '']) {
    assert.equal(getFlagImageUrl(flag, 'ONU'), '/flags/un.svg');
    assert.equal(getFlagImageUrl(flag, 'Sin orador en turno'), '/flags/un.svg');
  }
});
