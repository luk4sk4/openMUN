// Every text the interface asks for exists in both languages: a missing one shows its key on screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const src = new URL('../src/', import.meta.url);
const language = code => JSON.parse(readFileSync(new URL(`languages/${code}.json`, src), 'utf8'));
const exists = (texts, key) => ['', '_one', '_other'].some(end => (key + end).split('.').reduce((node, part) => node?.[part], texts) !== undefined);

test('every t(\'key\') in the code has its text in Spanish and English', () => {
  const texts = { es: language('es'), en: language('en') };
  const missing = [];
  for (const file of readdirSync(src, { recursive: true }).filter(name => /\.jsx?$/.test(name) && !/\.test\.js$/.test(name))) {
    const code = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8');
    // t('a.b') and i18nKey="a.b"; keys built at run time (t('a.' + b)) end in a dot and are left out.
    for (const [, inCall, inTrans] of code.matchAll(/\bt\(\s*'([\w.-]*[\w-])'\s*[,)]|i18nKey="([\w.-]+)"/g)) {
      const key = inCall || inTrans;
      for (const code of ['es', 'en']) if (!exists(texts[code], key)) missing.push(`${code}: ${key} (${file})`);
    }
  }
  assert.deepEqual(missing, []);
});

test('every text is used: the ones nobody shows still weigh in the first visit', () => {
  const files = readdirSync(src, { recursive: true }).filter(name => /\.(jsx?|mjs)$/.test(name) && !/\.test\.js$/.test(name));
  const code = files.map(name => readFileSync(new URL(name.replaceAll('\\', '/'), src), 'utf8')).join('\n');
  const literals = new Set([...code.matchAll(/['"`]([\w-]+(?:\.[\w-]+)+)['"`]/g)].map(match => match[1]));
  // Keys finished at run time: `voting.cast_${x}`, 'scoring.facts.' + x, or a table of 'scoring.types.'.
  const starts = [...new Set([...code.matchAll(/`([\w-]+\.[\w.-]*)\$\{|'([\w-]+(?:\.[\w-]+)*\.)'/g)].map(match => match[1] || match[2]))];
  const unused = [];
  const walk = (node, path) => {
    for (const [name, value] of Object.entries(node)) {
      const key = path + name;
      const base = key.replace(/_(one|other)$/, '');
      if (literals.has(key) || literals.has(base) || starts.some(start => key.startsWith(start))) continue;
      if (value && typeof value === 'object') walk(value, key + '.');
      else unused.push(key);
    }
  };
  walk(language('es'), '');
  assert.deepEqual(unused, []);
});

test('no emojis in the interface: Windows draws some as letters, and icons already follow the theme', () => {
  // Country flags are content, not interface: they live with the countries.
  const emoji = /[\u{1F300}-\u{1F5FF}\u{1F600}-\u{1FAFF}\u2600-\u2712\u2715-\u27BF\u2B05\u2139]/u;
  const found = [];
  for (const file of readdirSync(src, { recursive: true }).filter(name => /\.jsx$/.test(name) || /languages.(es|en)\.json$/.test(name))) {
    readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8').split('\n').forEach((line, i) => {
      if (emoji.test(line) && !/bandera|flag/i.test(line)) found.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(found, []);
});
