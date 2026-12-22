// Faculty passwords live only in the organizer's browser: no text may promise that they work elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');

test('faculty passwords are said to work only in this browser, and what to use on another device', () => {
  for (const [language, browser, code] of [['es', /navegador/, /código personal/], ['en', /browser/, /personal (Faculty )?code/]]) {
    const { teams: { performance }, conferences } = JSON.parse(read(`languages/${language}.json`));
    for (const [name, text] of Object.entries({
      copied: performance.credentialsInstructions, window: performance.localOnlyHelp || '',
      signIn: performance.privacyNote, settings: conferences.facultyAdvisorPinDesc.replace('personal Faculty code', 'personal code')
    })) {
      assert.match(text, browser, `${language} ${name}`);
      assert.match(text, code, `${language} ${name}`);
    }
  }
  assert.match(read('components/conference/RendimientoEquiposTab.jsx'), /t\('teams\.performance\.localOnlyHelp'/);
});
