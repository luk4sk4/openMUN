import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { conVeto, esConsejoDeSeguridad, figuraAusente, filtrarDelegaciones, identificarPais, mismoPais, nombreCorrecto, sinRepetidas, sugerirPaises, tieneVeto } from './paises.js';
import { DATOS_PAISES } from './paisesDatos.js';
import { normalizarBandera } from './flags.js';

const PAISES = DATOS_PAISES.trim().split('\n').map(linea => {
  const [iso, codigos, es, en, otros] = linea.split('|');
  return { iso, codigos: codigos.split(',').filter(Boolean), es, en, otros: otros.split(';').filter(Boolean) };
});
const iso = texto => identificarPais(texto)?.iso ?? null;
const comprobar = casos => {
  const fallos = Object.entries(casos).flatMap(([esperado, textos]) => textos
    .filter(texto => iso(texto) !== (esperado === 'nada' ? null : esperado))
    .map(texto => `${texto} → ${iso(texto)} (se esperaba ${esperado})`));
  assert.deepEqual(fallos, []);
};

test('los datos no tienen repetidos: cada nombre y cada código lleva a su país, y todos tienen bandera', () => {
  assert.equal(new Set(PAISES.map(p => p.iso)).size, PAISES.length);
  assert.ok(PAISES.length >= 250);
  const fallos = PAISES.flatMap(p => [p.es, p.en, ...p.otros, p.iso, ...p.codigos]
    .filter(texto => iso(texto) !== p.iso).map(texto => `${texto} → ${iso(texto)}, no ${p.iso}`));
  assert.deepEqual(fallos, []);
  const banderas = new URL('../../node_modules/flag-icons/flags/4x3/', import.meta.url);
  assert.deepEqual(PAISES.filter(p => !fs.existsSync(new URL(`${p.iso}.svg`, banderas))).map(p => p.iso), []);
});

test('están todos los países de Unicode, en español y en inglés', () => {
  for (const idioma of ['es', 'en']) {
    const nombres = new Intl.DisplayNames([idioma], { type: 'region' });
    const fallos = PAISES.filter(p => p.iso !== 'un' && p.iso !== 'eu' && iso(nombres.of(p.iso.toUpperCase())) !== p.iso);
    assert.deepEqual(fallos.map(p => p.iso), []);
  }
});

test('siglas, códigos y nombres oficiales', () => comprobar({
  gb: ['UK', 'uk', 'U.K.', 'GBR', 'Great Britain', 'United Kingdom of Great Britain and Northern Ireland',
    'The United Kingdom of Great Britain and Norten Ireland....', 'Reino Unido de Gran Bretaña e Irlanda del Norte'],
  us: ['USA', 'U.S.A.', 'US', 'EEUU', 'EE.UU.', 'EE. UU.', 'E.E.U.U.', 'The United States of America', 'Estados Unidos de América'],
  de: ['GER', 'DEU', 'Federal Republic of Germany', 'República Federal de Alemania'],
  ae: ['UAE', 'EAU', 'E.A.U.'],
  sa: ['KSA', 'Kingdom of Saudi Arabia', 'Arabia Saudí'],
  kr: ['ROK', 'Korea, Republic of', 'Republic of Korea', 'Rep. of Korea', 'S. Korea', 'Corea del Sur'],
  kp: ['DPRK', "Democratic People's Republic of Korea", 'Democratic People’s Republic of Korea',
    "Korea (Democratic People's Republic of)", 'RPDC', 'N. Korea', 'República Popular Democrática de Corea'],
  cn: ['PRC', 'P.R. China', "People's Republic of China", 'República Popular China'],
  tw: ['Republic of China', 'República de China', 'Chinese Taipei'],
  cd: ['DRC', 'RDC', 'D.R. Congo', 'DR Congo', 'Congo (DRC)', 'Congo, Democratic Republic of the', 'Dem. Rep. Congo'],
  cg: ['Congo', 'Republic of the Congo', 'Congo-Brazzaville'],
  ir: ['Iran (Islamic Republic of)', 'República Islámica de Irán'],
  ve: ['Venezuela, Bolivarian Republic of', 'Venezuela (Bolivarian Republic of)'],
  la: ["Lao People's Democratic Republic", 'Lao PDR'],
  ci: ["Côte d'Ivoire", 'Cote d’Ivoire', 'Ivory Coast'],
  es: ['Kingdom of Spain', 'Reino de España', 'ESP', 'Delegación de España', 'España 2', 'España (observador)', '🇪🇸 España'],
  dm: ['Dominica', 'Commonwealth of Dominica'],
  do: ['Dominican Republic', 'Rep. Dominicana'],
  kn: ['St. Kitts and Nevis', 'St Kitts & Nevis'],
  ba: ['Bosnia & Herzegovina', 'Bosnia-Herzegovina'],
  za: ['RSA', 'Republic of South Africa'],
  ss: ['South Sudan', 'Sudán del Sur'],
  cf: ['República Centroafricana', 'CAR', 'RCA']
}));

test('faltas de ortografía en los dos idiomas', () => comprobar({
  gb: ['Untied Kingdom', 'United Kindgom', 'Reino Undio', 'Ingalterra'],
  us: ['Estados Undios', 'Untied States', 'Estados Unidso de America'],
  de: ['Alemnaia', 'Germnay', 'Alemánia'],
  fr: ['Fracia', 'Frnace', 'Republica Francessa'],
  es: ['Espanya', 'Espagna', 'Spian'],
  ch: ['Switzerand', 'Switerland'],
  se: ['Sweeden'],
  nl: ['Paises Vajos', 'Netherland', 'Neatherlands'],
  ph: ['Philipines', 'Phillipines', 'Filipnas'],
  kr: ['South Koera', 'Corea del Srr'],
  kp: ['North Koera', 'Corea del Nrte'],
  sa: ['Arabia Saudta', 'Suadi Arabia'],
  kz: ['Kazahkstan', 'Kazajstán'],
  kg: ['Kyrgistan', 'Kirguizistán'],
  co: ['Columbia'],
  hu: ['Ungría'],
  mx: ['Mejico', 'Mexcio'],
  ly: ['Lybia'],
  mm: ['Myanmmar'],
  tr: ['Turkye', 'Turquia'],
  nz: ['New Zeland', 'Nueva Zelandia'],
  za: ['Sudafrcia', 'South Afirca'],
  ma: ['Marueccos', 'Morroco']
}));

test('los países de nombre parecido no se mezclan', () => comprobar({
  ne: ['Niger', 'Níger', 'Republic of the Niger'], ng: ['Nigeria'],
  at: ['Austria'], au: ['Australia'],
  ir: ['Iran'], iq: ['Iraq', 'Irak'],
  ml: ['Mali'], mt: ['Malta'], mw: ['Malawi'], mv: ['Maldivas'], my: ['Malasia'],
  se: ['Suecia'], ch: ['Suiza'], sz: ['Swaziland'],
  sk: ['Slovakia', 'Eslovaquia'], si: ['Slovenia', 'Eslovenia'],
  lr: ['Liberia'], ly: ['Libia'], lb: ['Líbano'],
  gn: ['Guinea'], gq: ['Guinea Ecuatorial'], gw: ['Guinea-Bissau'], pg: ['Papúa Nueva Guinea'], gy: ['Guyana'],
  mr: ['Mauritania'], mu: ['Mauricio', 'Mauritius'],
  zm: ['Zambia'], gm: ['Gambia'],
  py: ['Paraguay'], uy: ['Uruguay'],
  sd: ['Suddan', 'Sudna', 'Sduan'], ss: ['S. Sudan', 'South Sudn', 'Sudan del Srr'],
  nada: ['Nigera', 'Slovekia']
}));

test('con una falta en cualquier letra casi siempre acierta, y casi nunca dice otro país', () => {
  let total = 0, bien = 0, mal = 0;
  for (const { iso: esperado, es, en } of PAISES) for (const nombre of new Set([es, en])) {
    if (nombre.length < 5) continue;
    for (let i = 1; i < nombre.length; i++) {
      for (const escrito of [nombre.slice(0, i) + nombre.slice(i + 1), nombre.slice(0, i) + 'x' + nombre.slice(i + 1),
        nombre.slice(0, i) + (nombre[i + 1] || '') + nombre[i] + nombre.slice(i + 2)]) {
        const leido = iso(escrito);
        total++;
        if (leido === esperado) bien++;
        else if (leido) mal++;
      }
    }
  }
  assert.ok(bien / total > 0.93, `acierta el ${(100 * bien / total).toFixed(1)} %`);
  assert.ok(mal / total < 0.003, `confunde el ${(100 * mal / total).toFixed(2)} %`);
});

test('lo que no es un país se queda sin adivinar', () => comprobar({
  nada: ['', '   ', '???', 'Cruz Roja', 'Greenpeace', 'Interpol', 'UNICEF', 'OTAN', 'NATO', 'Amnistía Internacional', 'Google',
    'Microsoft', 'Unión Africana', 'African Union', 'Liga Árabe', 'Prensa', 'Banco Mundial', 'World Bank', 'Human Rights Watch',
    'Alemania Oriental (RDA)', 'Alemania Occidental (RFA)', 'Yugoslavia', 'Unión Soviética (URSS)', 'Prusia', 'Siberia', 'Escocia',
    'Cataluña', 'Texas', 'California', 'Irlanda del Norte', 'Northern Ireland', 'Ministerio de Defensa', 'Presidente', 'Delegación',
    'República', 'Ana García', 'Lucas Martín', 'Marina', 'x'.repeat(500)]
}));

test('veto, banderas y comparación usan el mismo reconocimiento', () => {
  for (const nombre of ['UK', 'Rusia', 'French Republic', 'EE. UU.', 'P.R. China']) assert.equal(tieneVeto(nombre), true, nombre);
  for (const nombre of ['Republic of China', 'España', 'Cruz Roja', '']) assert.equal(tieneVeto(nombre), false, nombre);
  assert.equal(normalizarBandera('', 'United Kingdom of Great Britain and Northern Ireland'), 'gb');
  assert.equal(normalizarBandera('UK', 'Lo que sea'), 'gb');
  assert.equal(normalizarBandera('ESP'), 'es');
  assert.equal(normalizarBandera('un', 'Fracia'), 'fr');
  assert.equal(normalizarBandera('🇺🇳', 'España'), 'es');
  assert.equal(normalizarBandera('🇺🇳', 'Cruz Roja'), 'un');
  assert.equal(normalizarBandera('🇨🇦', 'Francia'), 'ca');
  assert.equal(normalizarBandera('', 'Cruz Roja'), 'un');
  assert.equal(normalizarBandera('https://ejemplo.org/a.png', 'Francia'), 'https://ejemplo.org/a.png');
  assert.equal(mismoPais('UK', 'Reino Unido'), true);
  assert.equal(mismoPais('Cruz Roja', 'Greenpeace'), false);
});

test('el buscador encuentra por cualquier nombre y pone primero lo escrito entero', () => {
  const lista = ['Ukraine', 'United Kingdom', 'Irán', 'Irlanda', 'Alemania', 'Cruz Roja'].map(nombre => ({ nombre, equipo: 'Azul' }));
  const busca = (q, otros) => filtrarDelegaciones(lista, q, otros).map(p => p.nombre);
  assert.deepEqual(busca('UK'), ['United Kingdom', 'Ukraine']);
  assert.deepEqual(busca('reino'), ['United Kingdom']);
  assert.deepEqual(busca('irlan'), ['Irlanda']); // a medio escribir no es una falta de «Irán»
  assert.deepEqual(busca('germ'), ['Alemania']);
  assert.deepEqual(busca('Germnay'), ['Alemania']);
  assert.deepEqual(busca('roja'), ['Cruz Roja']);
  assert.deepEqual(busca('zzz'), []);
  assert.equal(busca('azul', p => [p.equipo]).length, 6);
  assert.equal(filtrarDelegaciones(lista, '  '), lista);
});

test('una lista pegada con un país dos veces lo deja una vez, y no añade los que ya están', () => {
  const lista = nombres => nombres.map(nombre => ({ nombre }));
  const unicas = (nombres, yaEstan = []) => sinRepetidas(lista(nombres), lista(yaEstan)).map(p => p.nombre);
  assert.deepEqual(unicas(['Kenia', 'Perú', 'kenia', 'KENYA', 'Peru']), ['Kenia', 'Perú']);
  assert.deepEqual(unicas(['UK', 'Reino Unido', 'Cruz Roja', 'cruz roja', 'OMS']), ['UK', 'Cruz Roja', 'OMS']);
  assert.deepEqual(unicas(['Francia 1', 'Francia 2', 'Níger', 'Nigeria', 'Corea del Sur', 'Corea del Norte']).length, 6, 'dos delegaciones del mismo país son dos');
  assert.deepEqual(unicas(['Spain', 'Chile'], ['España']), ['Chile']);
});

test('las propuestas salen en el idioma de la interfaz', () => {
  assert.deepEqual(sugerirPaises('UK', 'es')[0], { nombre: 'Reino Unido', iso: 'gb' });
  assert.deepEqual(sugerirPaises('reino unido', 'en-GB')[0], { nombre: 'United Kingdom', iso: 'gb' });
  assert.equal(sugerirPaises('Alemnaia', 'es')[0].nombre, 'Alemania');
  assert.ok(sugerirPaises('a', 'es').length <= 6);
});

test('a delegation is only said to be absent once the roll has been called', () => {
  const lista = [{ nombre: 'Chile', estatus: 'Ausente' }, { nombre: 'Kenia', estatus: 'Ausente' }];
  assert.equal(figuraAusente(lista, 'Chile'), false, 'nobody has been called yet');
  lista[1].estatus = 'Presente y Votando';
  assert.deepEqual(['Chile', 'Kenia', 'Perú'].map(nombre => figuraAusente(lista, nombre)), [true, false, false]);
});

test('a misspelt country is written right, in the language it came in, and nothing else changes', () => {
  const cases = { 'Alemaña': 'Alemania', brasil: 'Brasil', brazil: 'Brazil', 'FRANCIA 2': 'Francia 2', Phillipines: 'Philippines',
    UK: 'UK', 'Reino de España': 'Reino de España', España: 'España', 'Cruz Roja': 'Cruz Roja', Prusia: 'Prusia', 'Delegación 3': 'Delegación 3', '': '' };
  for (const [written, right] of Object.entries(cases)) assert.equal(nombreCorrecto(written), right, written);
  assert.deepEqual([nombreCorrecto('iran'), nombreCorrecto('iran', 'en-US'), nombreCorrecto('turquia', 'en')], ['Irán', 'Iran', 'Turquía']);
});

test('solo el Consejo de Seguridad tiene veto, aunque en la lista estén los cinco permanentes', () => {
  const lista = ['España', 'Francia', 'EEUU', 'Reino Unido', 'China', 'Rusia'].map(nombre => ({ nombre, veto: null }));
  const conCorona = (paises, comite) => conVeto(paises, comite).filter(p => p.veto).length;
  for (const comite of ['ACNUR', 'DISEC', 'Comité 3', 'Consejo de Derechos Humanos', 'ECOSOC', 'Consejo de la UE']) assert.equal(conCorona(lista, comite), 0, comite);
  for (const comite of ['Consejo de Seguridad', 'UN Security Council', 'CSNU', 'UNSC', 'CS Histórico 1962', 'HSC']) assert.equal(conCorona(lista, comite), 5, comite);
  // Sin nombre todavía decide la lista: los cinco en una mesa de quince.
  assert.equal(conCorona(lista, ''), 5);
  assert.equal(conCorona(lista.slice(1, 3), ''), 0);
  assert.equal(esConsejoDeSeguridad('', [...lista, ...Array(20).fill({ nombre: 'Chile' })]), false);
  // Lo que diga la hoja manda, en cualquier comité.
  assert.deepEqual(conVeto([{ nombre: 'Kenia', veto: true }, { nombre: 'Francia', veto: false }], 'Consejo de Seguridad').map(p => p.veto), [true, false]);
});
