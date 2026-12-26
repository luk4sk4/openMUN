import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeProfileCode,
  isCompleteProfileCode,
  roleFromText,
  parseProfileRows,
  buildCsv,
  chunk,
  countryKey,
  countryIndex,
  committeeCountry
} from './profileCodes.js';

const committees = [
  { id: 'ag', nombre: 'Asamblea General' },
  { id: 'cs', nombre: 'Consejo de Seguridad' }
];

test('personal codes ignore case, spaces and dashes', () => {
  assert.equal(normalizeProfileCode(' abcd-efgh 2345 '), 'ABCDEFGH2345');
  assert.ok(isCompleteProfileCode('abcd-efgh-2345'));
  assert.ok(isCompleteProfileCode('ABCDEFGH2345'));
  assert.ok(!isCompleteProfileCode('ABCD-EFGH'));
});

test('role names in Spanish and English map to server roles', () => {
  assert.equal(roleFromText('Delegado'), 'delegate');
  assert.equal(roleFromText('Presidencia'), 'chair');
  assert.equal(roleFromText('mesa'), 'chair');
  assert.equal(roleFromText('Secretaría'), 'secretariat');
  assert.equal(roleFromText('secretariado'), 'secretariat');
  assert.equal(roleFromText('Mesa privada'), 'secretariat');
  assert.equal(roleFromText('Organización'), 'org');
  assert.equal(roleFromText('STAFF'), 'staff');
  assert.equal(roleFromText('backroom'), 'backroom');
  assert.equal(roleFromText('Profesora'), 'faculty');
  assert.equal(roleFromText('Faculty Advisor'), 'faculty');
  assert.equal(roleFromText('tesorero'), null);
});

test('rows are validated with the server rules and committees match by id or name', () => {
  const { rows, missing } = parseProfileRows([
    ['Rol', 'Nombre', 'Comité', 'País'],
    ['delegado', 'Ana', 'Asamblea General', 'Francia'],
    ['mesa', 'Luis', 'cs', ''],
    ['staff', 'Eva', '', ''],
    ['organizacion', 'Marta', 'ag', ''],
    ['presidencia', 'Pablo', '', ''],
    ['staff', 'Iván', 'cs', 'Chile'],
    ['delegado', 'Sara', 'Comité inexistente', 'Chile'],
    ['tesorero', 'Teo', 'ag', ''],
    ['', '', '', ''],
    ['delegado', '', 'ag', 'Chile'],
    ['delegado', 'Rosa', 'ag', 'francia']
  ], committees);
  assert.deepEqual(missing, []);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows[0].input, { rol: 'delegate', nombre: 'Ana', comiteId: 'ag', pais: 'Francia', equipo: null });
  assert.equal(rows[0].line, 2);
  assert.deepEqual(rows[1].input, { rol: 'chair', nombre: 'Luis', comiteId: 'cs', pais: null, equipo: null });
  assert.deepEqual(rows[2].input, { rol: 'staff', nombre: 'Eva', comiteId: null, pais: null, equipo: null });
  assert.deepEqual(rows[3].errors, ['orgCommittee']);
  assert.deepEqual(rows[4].errors, ['committeeRequired']);
  assert.deepEqual(rows[5].errors, ['countryNotAllowed']);
  assert.deepEqual(rows[6].errors, ['committee']);
  assert.deepEqual(rows[7].errors, ['role']);
  assert.deepEqual(rows[8].errors, ['name']);
  assert.equal(rows[8].line, 11);
  assert.deepEqual(rows[9].warnings, ['duplicateCountry']);
});

test('teams go to delegations and faculty, and a faculty needs one and no committee', () => {
  const { rows } = parseProfileRows([
    ['rol', 'nombre', 'comite', 'pais', 'equipo'],
    ['delegado', 'Ana', 'ag', 'Francia', 'Colegio Azul'],
    ['profesora', 'Marta', '', '', 'Colegio Azul'],
    ['faculty', 'Sin equipo', '', '', ''],
    ['faculty advisor', 'Con comité', 'ag', '', 'Colegio Azul'],
    ['mesa', 'Luis', 'ag', '', 'Colegio Azul']
  ], committees);
  assert.deepEqual(rows[0].input, { rol: 'delegate', nombre: 'Ana', comiteId: 'ag', pais: 'Francia', equipo: 'Colegio Azul' });
  assert.deepEqual(rows[1].input, { rol: 'faculty', nombre: 'Marta', comiteId: null, pais: null, equipo: 'Colegio Azul' });
  assert.deepEqual(rows[2].errors, ['teamRequired']);
  assert.deepEqual(rows[3].errors, ['facultyCommittee']);
  assert.deepEqual(rows[4].errors, ['teamNotAllowed']);
  assert.equal(parseProfileRows([['role', 'name', 'school'], ['teacher', 'Tom', 'Blue']], committees).rows[0].input.equipo, 'Blue');
});

test('English headers work and missing columns are reported', () => {
  const { rows } = parseProfileRows([['role', 'name', 'committee', 'country'], ['delegate', 'Ann', 'ag', 'Chile']], committees,
    { countries: new Map([['ag', new Set([countryKey('Francia')])]]) });
  assert.deepEqual(rows[0].warnings, ['countryUnknown']);
  assert.deepEqual(parseProfileRows([['nombre', 'pais'], ['Ana', 'Chile']], committees).missing, ['role']);
  assert.deepEqual(parseProfileRows([], committees).missing, ['role', 'name']);
});

test('CSV export quotes values and neutralises spreadsheet formulas', () => {
  const csv = buildCsv(['name', 'code'], [['=SUM(A1)', 'ABCD-EFGH-2345'], ['Pérez, Ana', 'X']]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv.slice(1), 'name,code\r\n\'=SUM(A1),ABCD-EFGH-2345\r\n"Pérez, Ana",X\r\n');
});

test('imports are split into batches the server accepts', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(chunk(Array.from({ length: 2500 })).length, 3);
});

test('a country written another way joins the delegation of its committee', () => {
  const countries = countryIndex(new Map([['ag', ['Reino Unido', 'Côte d\'Ivoire', 'China']]]));
  const { rows } = parseProfileRows([
    ['rol', 'nombre', 'comite', 'pais'],
    ['delegado', 'Ana', 'ag', 'UK'],
    ['delegado', 'Luis', 'ag', 'United Kindgom'],
    ['delegado', 'Eva', 'ag', 'Costa de Marfil'],
    ['delegado', 'Pau', 'ag', 'Chile']
  ], committees, { countries });
  assert.deepEqual(rows.map(row => row.input.pais), ['Reino Unido', 'Reino Unido', 'Côte d\'Ivoire', 'Chile']);
  assert.deepEqual(rows.map(row => row.warnings), [[], ['duplicateCountry'], [], ['countryUnknown']]);
  // Two delegations of the same country: nobody can tell which one, so it stays as written.
  assert.equal(committeeCountry('UK', new Map([['reino unido', 'Reino Unido'], ['great britain', 'Great Britain']])), 'UK');
});

const sheet = [
  ['rol', 'nombre', 'comite', 'pais'],
  ['mesa', 'Luis', 'Consejo de Derechos Humanos', ''],
  ['delegado', 'Ana', 'Consejo de derechos humanos', 'Reino Unido'],
  ['delegado', 'Eva', 'Consejo de Derechos Humanos', 'UK'],
  ['delegado', 'Teo', 'Asamblea General', 'Kenia'],
  ['delegado', 'Sol', 'ag', 'Francia'],
  ['faculty', 'Marta', 'Otro', '']
];

test('a delegate whose committee has an empty list is warned about, and the sheet can fill it', () => {
  const { rows, newCountries } = parseProfileRows(sheet, committees, { countries: countryIndex(new Map([['ag', []]])) });
  assert.deepEqual(rows[3].warnings, ['countryUnknown']);
  assert.deepEqual(newCountries, [{ committeeId: 'ag', committeeName: 'Asamblea General', countries: ['Kenia', 'Francia'] }]);
  assert.deepEqual(parseProfileRows(sheet, committees).rows[3].warnings, [], 'a list not read yet says nothing');
});

test('a sheet names the committees to create, with their delegations once each', () => {
  const refused = parseProfileRows(sheet, committees);
  assert.deepEqual(refused.newCommittees, [{ key: 'consejo de derechos humanos', name: 'Consejo de Derechos Humanos', countries: ['Reino Unido'], rows: 3 }]);
  assert.deepEqual(refused.rows[0].errors, ['committee'], 'not without being asked: it may be a typo');

  const { rows } = parseProfileRows(sheet, committees, { createCommittees: true });
  assert.deepEqual(rows.map(row => Boolean(row.input)), [true, true, true, true, true, false]);
  assert.equal(rows[0].newCommittee, 'consejo de derechos humanos');
  assert.equal(rows[2].input.pais, 'Reino Unido');
  assert.deepEqual(rows[2].warnings, ['duplicateCountry']);
  assert.equal(rows[3].newCommittee, null);
});
