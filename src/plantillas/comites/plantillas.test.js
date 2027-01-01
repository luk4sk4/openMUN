import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { esConsejoDeSeguridad } from '../../utils/paises.js';
import { enIdioma } from './usePlantillas.js';

const carpeta = new URL('./', import.meta.url);
const plantillas = readdirSync(carpeta).filter(f => f.endsWith('.json')).map(f => [f, JSON.parse(readFileSync(new URL(f, carpeta), 'utf8'))]);

test('only the Security Council and the Cold War cabinet have a veto: no other template gives it', () => {
  const conVeto = plantillas.filter(([, p]) => p.paises.some(pais => pais.veto)).map(([f]) => f).sort();
  assert.deepEqual(conVeto, ['crisis.json', 'security_council.json']);
  for (const [f, p] of plantillas) if (conVeto.includes(f)) assert.equal(p.paises.filter(pais => pais.veto).length, 5, f);
});

// Someone with the page in English got «Consejo de Seguridad» with «Reino Unido» and «Estados Unidos».
test('in English, the templates of the organisations and their countries are in English', () => {
  const spanish = new Set(plantillas.flatMap(([, p]) => p.paises.map(pais => pais.nombre)));
  const same = new Set(); // names written alike in both languages: «China»
  for (const [f, p] of plantillas) {
    const en = enIdioma(p, 'en-GB');
    assert.equal(enIdioma(p, 'es'), p, f);
    for (const campo of ['nombre', 'descripcion', 'categoria']) assert.doesNotMatch(en[campo], /[áéíóúñ]|\b(de|del|la|los|y)\b/, `${f}: ${campo}`);
    assert.deepEqual(en.paises.map(({ nombre: _, ...resto }) => resto), p.paises.map(({ nombre: _, ...resto }) => resto), f);
    assert.equal(new Set(en.paises.map(pais => pais.nombre)).size, p.paises.length, f);
    for (const { nombre } of en.paises) if (spanish.has(nombre)) same.add(nombre);
  }
  for (const nombre of ['Reino Unido', 'Estados Unidos', 'Alemania', 'Unión Soviética (URSS)']) assert.ok(spanish.has(nombre) && !same.has(nombre), nombre);
  const consejo = enIdioma(plantillas.find(([f]) => f === 'security_council.json')[1], 'en');
  assert.ok(esConsejoDeSeguridad(consejo.nombre));
});

test('no template has a country twice', () => {
  for (const [f, { paises }] of plantillas) assert.equal(new Set(paises.map(p => p.nombre.toLowerCase())).size, paises.length, f);
});

// Every flag travels to every phone in the room, and the server cuts a longer one (handlers/conference.js).
test('every flag of the special templates is short, drawn in the page and safe', () => {
  for (const grupo of ['parlamentos', 'historicas', 'fantasia']) {
    const dir = new URL(`${grupo}/`, carpeta);
    for (const f of readdirSync(dir)) {
      for (const { nombre, bandera } of JSON.parse(readFileSync(new URL(f, dir), 'utf8')).paises) {
        assert.ok(bandera.length <= 2048, `${f}: ${nombre}`);
        if (/^[a-z]{2}$/.test(bandera)) continue;
        assert.match(bandera, /^data:image\/svg\+xml,%3Csvg .*%3C\/svg%3E$/, `${f}: ${nombre}`);
        assert.doesNotMatch(decodeURIComponent(bandera).replace("xmlns='http://www.w3.org/2000/svg'", ''), /https?:|<script|\son\w+=/, `${f}: ${nombre}`);
      }
    }
  }
});

test('the countries of the historical committees fly the flag of their time', () => {
  const de = (id, nombre) => JSON.parse(readFileSync(new URL(`historicas/${id}.json`, carpeta), 'utf8')).paises.find(p => p.nombre === nombre).bandera;
  for (const [id, nombre] of [['cachemira_1967', 'Unión Soviética'], ['cachemira_1967', 'Etiopía'], ['malvinas_1982', 'Zaire'], ['paz_paris_1919', 'China'], ['paz_paris_1919', 'Reino de Hiyaz'], ['paz_paris_1919', 'Estados Unidos']]) {
    assert.match(de(id, nombre), /^data:/, nombre);
    assert.doesNotMatch(de(id, nombre), /%3Ctext/, `${nombre} has a flag, not its initials`);
  }
});
