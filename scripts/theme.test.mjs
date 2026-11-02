import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDark, defaultLight, getThemeCssVars, migrateTheme } from '../src/utils/theme.js';

const luminance = hex => hex.slice(1).match(/../g)
  .map(channel => parseInt(channel, 16) / 255)
  .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);

const contrast = (a, b) => {
  const values = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (values[1] + 0.05) / (values[0] + 0.05);
};

test('old saved colors migrate without losing custom settings or mutating the source', () => {
  const saved = {
    backgroundColor: '#0C0E14', panelColor: '#161922', primaryColor: '#123456',
    fontFamily: 'Georgia', borderRadius: '12px'
  };
  const original = structuredClone(saved);
  assert.deepEqual(migrateTheme(saved, 'dark'), {
    ...defaultDark, primaryColor: '#123456', fontFamily: 'Georgia', borderRadius: '12px'
  });
  assert.deepEqual(saved, original);
  assert.equal(migrateTheme({ backgroundColor: '#F1F5F9', primaryColor: '#2563eb' }, 'light').backgroundColor, '#E1DCC9');
  assert.equal(migrateTheme({ primaryColor: '#B0BA99' }, 'dark').primaryColor, '#E1DCC9');
});

test('missing and malformed imported themes use the selected mode', () => {
  for (const invalid of [undefined, null, [], 'invalid', 42]) {
    assert.deepEqual(migrateTheme(invalid, 'light'), defaultLight);
    assert.deepEqual(migrateTheme(invalid, 'dark'), defaultDark);
  }
  assert.deepEqual(migrateTheme({ textColor: null, primaryColor: '' }, 'light'), defaultLight);
});

test('both palettes keep normal text, status labels, and primary controls readable', () => {
  for (const mode of ['light', 'dark']) {
    const vars = getThemeCssVars(undefined, { themeMode: mode });
    const surfaces = ['--bg-color', '--panel-color', '--card-header-bg', '--input-bg'];
    const labels = ['--text-color', '--muted-text', '--info-text', '--purple-text', '--success-text', '--danger-text', '--warning-text', '--orange-text'];
    for (const label of labels) {
      for (const surface of surfaces) {
        assert.ok(contrast(vars[label], vars[surface]) >= 4.5, `${mode}: ${label} on ${surface}`);
      }
    }
    assert.ok(contrast(vars['--btn-text'], vars['--btn-bg']) >= 4.5, `${mode}: primary control`);
    assert.ok(contrast(vars['--btn-text'], vars['--btn-hover']) >= 4.5, `${mode}: primary hover`);
    assert.ok(contrast(vars['--accent-text'], vars['--accent-color']) >= 4.5, `${mode}: accent control`);
  }
});

test('custom primary colors get an appropriate label and dyslexia keeps its font override', () => {
  assert.equal(getThemeCssVars({ primaryColor: '#123456' }, { themeMode: 'dark' })['--btn-text'], '#F4F0E4');
  assert.equal(getThemeCssVars({ primaryColor: '#ffff00' }, { themeMode: 'light' })['--btn-text'], '#000000');
  assert.match(getThemeCssVars(undefined, { dyslexiaMode: true })['--font-family'], /OpenDyslexic/);
});
