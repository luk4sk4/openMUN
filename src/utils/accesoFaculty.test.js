import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accesoPorEquipo, nombreAsesor } from './accesoFaculty.js';
import { codeFromHash, signInLink } from './profileCodes.js';

const asesor = (nombre, equipo, extra = {}) => ({ id: nombre, rol: 'faculty', nombre, equipo, ...extra });

test('each team has its active advisors, whatever the spelling, and no one else', () => {
  const filas = accesoPorEquipo(['Red School', 'Blue School', ' blue school'], [
    asesor('Ana', 'BLUE SCHOOL'), asesor('Luis', 'Blue School', { revocado: true }), asesor('Eva', 'Green School'),
    { ...asesor('Delegada', 'Red School'), rol: 'delegate' }
  ]);
  assert.deepEqual(filas.map(f => [f.equipo, f.asesores.map(a => a.nombre)]), [['Blue School', ['Ana']], ['Green School', ['Eva']], ['Red School', []]]);
});

test('a second advisor of a team gets another name, within the server limit', () => {
  assert.equal(nombreAsesor({ equipo: 'Blue', asesores: [] }), 'Faculty Blue');
  assert.equal(nombreAsesor({ equipo: 'Blue', asesores: [asesor('Faculty Blue', 'Blue')] }), 'Faculty Blue 2');
  const largo = 'x'.repeat(128);
  const primero = nombreAsesor({ equipo: largo, asesores: [] });
  assert.equal(primero.length, 128);
  assert.equal(nombreAsesor({ equipo: largo, asesores: [asesor(primero, largo)] }).length, 128);
});

test('a sign-in link carries the code after #, where no server or log sees it', () => {
  const link = signInLink('ABCD-EFGH-2345', 'https://openmun.app/x?room=1');
  assert.equal(link, 'https://openmun.app/?mode=join#codigo=ABCD-EFGH-2345');
  assert.equal(codeFromHash(new URL(link).hash), 'ABCD-EFGH-2345');
  for (const other of ['', '#', '#codigo=', '#codigo=ABC', '#otra=ABCD-EFGH-2345', '#codigo=<script>alert(1)']) assert.equal(codeFromHash(other), '');
});
