// The committee templates (src/plantillas/comites): what the chair loads has to be complete and add up.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const dir = new URL('../src/plantillas/comites/', import.meta.url);
const files = readdirSync(dir, { recursive: true }).filter(file => file.endsWith('.json')).map(file => file.replaceAll('\\', '/'));
const templates = files.map(file => ({ file, ...JSON.parse(readFileSync(new URL(file, dir), 'utf8')) }));
const recent = templates.filter(template => template.file.includes('/'));
const sum = list => list.reduce((total, item) => total + item.escanos, 0);

test('every template is in the picker, once', () => {
  const index = readFileSync(new URL('index.js', dir), 'utf8');
  const groups = index.slice(index.indexOf('const GRUPOS'));
  for (const file of files) {
    const name = index.match(new RegExp(`import (\\w+) from './${file}'`))?.[1];
    assert.ok(name, `${file}: not imported`);
    assert.equal(groups.match(new RegExp(`\\b${name}\\b`, 'g'))?.length, 1, `${file}: not in exactly one group`);
  }
  assert.equal(new Set(templates.map(template => template.id)).size, templates.length, 'repeated id');
});

for (const template of templates) test(`${template.id}: delegations`, () => {
  for (const key of ['id', 'nombre', 'descripcion', 'categoria']) assert.ok(template[key], key);
  const names = template.paises.map(p => p.nombre.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'repeated delegation');
  for (const p of template.paises) {
    assert.equal(typeof p.veto, 'boolean', p.nombre);
    if (p.bandera.startsWith('data:')) assert.match(decodeURIComponent(p.bandera), /^data:image\/svg\+xml,<svg [^]+<\/svg>$/, p.nombre);
    else assert.ok(existsSync(new URL(`../node_modules/flag-icons/flags/4x3/${p.bandera}.svg`, import.meta.url)), `${p.nombre}: no flag ${p.bandera}`);
  }
});

for (const template of recent) test(`${template.id}: chamber, sources and characters`, () => {
  const { camara, paises, id, file } = template;
  const fantasy = file.startsWith('fantasia/');
  // Two badges with the same letters cannot be told apart on the seating plan.
  const letters = paises.filter(p => p.siglas).map(p => p.siglas);
  assert.equal(new Set(letters).size, letters.length, 'repeated letters');
  for (const p of paises) {
    if (p.siglas) assert.ok(p.siglas.length >= 2 && p.siglas.length <= 5, `${p.nombre}: ${p.siglas}`);
    if (p.bandera.startsWith('data:')) assert.ok(decodeURIComponent(p.bandera).includes(`>${p.siglas.replace('&', '&amp;')}</text>`), `${p.nombre}: the badge shows other letters`);
    assert.doesNotMatch(p.cargo ?? '', /\b0 |\b1 \w+s\b/, `${p.nombre}: ${p.cargo}`);
  }
  const seats = paises.filter(p => p.escanos);
  if (seats.length) assert.equal(sum(seats) + (camara.vacantes ?? 0), camara.total, 'the seats do not add up');
  if (camara.partidos) assert.equal(sum(camara.partidos), camara.total, 'the parties do not add up');
  for (const m of camara.mayorias) assert.ok(m.regla || (m.votos > 0 && m.votos <= camara.total), m.nombre);
  if (camara.salas) for (const p of paises) assert.ok(camara.salas.includes(p.bloque), `${p.nombre}: in neither room`);
  if (template.pareja) assert.ok(templates.some(other => other.id === template.pareja && [undefined, id].includes(other.pareja)), 'pair');
  assert.equal(template.temas.length, 3);
  for (const source of template.fuentes) assert.match(source.url, /^https:\/\//);
  if (!file.startsWith('parlamentos/')) assert.ok(template.apertura, 'no opening situation');
  if (template.panel.includes('personajes')) for (const p of paises) assert.ok(p.cargo && p.poderes && p.bloque, `${p.nombre}: incomplete character`);
  // Other people's works always carry the notice; the zombie outbreak is ours.
  if (fantasy && id !== 'brote_zombi') assert.match(template.aviso, /^Plantilla no oficial/);
});
