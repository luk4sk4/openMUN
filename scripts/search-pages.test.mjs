// The pages search engines read without JavaScript (scripts/support/search-pages.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SEARCH_PAGES, SITE, searchPage } from './support/search-pages.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const index = read('index.html');
const spanish = JSON.parse(read('src/languages/es.json'));
const html = Object.fromEntries(SEARCH_PAGES.map(page => [page.path, searchPage(index, page, spanish)]));
const canonical = source => source.match(/<link rel="canonical" href="([^"]*)"/)[1];

test('each page has its own title, canonical, description and heading', () => {
  const pages = [index, ...Object.values(html)];
  for (const pattern of [/<title>(.*)<\/title>/, /<link rel="canonical" href="([^"]*)"/, /<meta name="description" content="([^"]*)"/, /<h1>(.*)<\/h1>/]) {
    const values = pages.map(source => source.match(pattern)?.[1]);
    assert.ok(values.every(Boolean), String(pattern));
    assert.equal(new Set(values).size, pages.length, `repeated: ${values.join(' | ')}`);
  }
  for (const [path, source] of Object.entries(html)) assert.equal(canonical(source), SITE + path);
});

test('each page still starts the app', () => {
  for (const source of Object.values(html)) assert.match(source, /<div id="root">[\s\S]*<script type="module" src="\/src\/main\.jsx">/);
});

test('a legal page says everything its React page says', () => {
  for (const [path, component] of [['/privacy', 'PrivacyPolicyPage'], ['/terms', 'TermsConditionsPage']]) {
    const page = SEARCH_PAGES.find(item => item.path === path);
    const shown = [...read(`src/components/pages/${component}.jsx`).matchAll(new RegExp(`\\bt\\(\\s*'${page.section}\\.(\\w+)'`, 'g'))].map(match => match[1]);
    assert.ok(shown.length > 20, `${component}: ${shown.length} texts found`);
    const listed = new Set([page.title.split('.')[1], page.kicker, page.heading, page.lead, ...page.body.split(/\s+/)]);
    assert.deepEqual(shown.filter(key => !listed.has(key)), [], `${path}: add these to scripts/support/search-pages.mjs`);
  }
});

test('the guide and the debates page say their own texts, all of them', () => {
  const { pistas } = SEARCH_PAGES.find(page => page.path === '/aprender').texts;
  for (const { secciones, glosario } of Object.values(pistas)) {
    for (const { titulo } of secciones) assert.ok(html['/aprender'].includes(`<h3>${titulo}</h3>`), titulo);
    for (const [word] of glosario) assert.ok(html['/aprender'].includes(`<strong>${word}:</strong>`), word);
  }
  const { mociones } = SEARCH_PAGES.find(page => page.path === '/debates').texts;
  for (const motion of mociones) assert.ok(html['/debates'].includes(`<li>${motion}</li>`), motion);
  for (const path of ['/aprender', '/debates']) assert.doesNotMatch(html[path], /undefined|\[object/);
});

test('the sitemap and both Nginx sites know the same pages', () => {
  const sitemap = [...read('public/sitemap.xml').matchAll(/<loc>(.*)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(sitemap.sort(), [`${SITE}/`, ...SEARCH_PAGES.map(page => SITE + page.path)].sort());
  const names = SEARCH_PAGES.map(page => page.path.slice(1)).sort();
  for (const site of ['openmun', 'pruebas']) {
    const found = read(`backend/luax/deploy/${site}.nginx.conf`).match(/location ~ \^\/\(([\w|-]+)\)\$ \{/);
    assert.deepEqual(found?.[1].split('|').sort(), names, site);
    // With a slash at the end they used to answer the home page: they go to the address without it.
    const slash = read(`backend/luax/deploy/${site}.nginx.conf`).match(/location ~ \^\/\(([\w|-]+)\)\/\$ \{([^}]*)\}/);
    assert.deepEqual(slash?.[1].split('|').sort(), names, `${site}, with a slash at the end`);
    assert.match(slash[2], /return 301 \/\$1\$is_args\$args;/);
  }
});

test('the app asks nothing of another site: the security headers would block it', () => {
  assert.doesNotMatch(read('vite.config.js'), /googleapis|gstatic/);
  assert.doesNotMatch(read('src/components/widgets/ImportarPaises.jsx'), /import\('https?:/);
});

test('a missing text or an unrecognised index.html stops the build', () => {
  assert.throws(() => searchPage(index, { ...SEARCH_PAGES[0], body: 'p noSuchText' }, spanish), /noSuchText/);
  assert.throws(() => searchPage(index.replace('rel="canonical"', 'rel="other"'), SEARCH_PAGES[0], spanish), /canonical/);
});
