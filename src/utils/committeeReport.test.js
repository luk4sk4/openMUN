import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage ??= { getItem: () => 'es', setItem() {} };
const { default: i18n } = await import('../languages/index.js');
const { crearActa } = await import('./committeeReportGenerator.js');
await i18n.changeLanguage('es');

const delegacion = (nombre, resto) => ({ nombre, estatus: 'Presente y Votando', tiempoHabladoTotal: 0, cantidadIntervenciones: 0, ...resto });
const datos = { nombreComite: 'Consejo de Seguridad', paises: [{ id: 'a', nombre: 'Chile', estatus: 'Presente' }],
  estadisticasDelegaciones: [delegacion('Chile', { tiempoHabladoTotal: 24, cantidadIntervenciones: 1 }), delegacion('Kenia')],
  mociones: [{ id: 'm', tipo: 'Caucus Moderado', proponente: 'Chile', tema: 'Agua', estado: 'Aprobada' }] };
const texto = async cambios => Buffer.from((await crearActa({ ...datos, ...cambios })).output('arraybuffer')).toString('latin1');

test('the minutes are of this committee, count in singular and number their pages once', async () => {
  const acta = await texto();
  assert.match(acta, /CONSEJO DE SEGURIDAD|Consejo de Seguridad/);
  assert.doesNotMatch(acta, /Comité General|COMITÉ GENERAL|Paje/);
  assert.match(acta, /1 moción\)/);
  assert.match(acta, /1 discurso\)/);
  assert.match(acta, /0 min 24 s/);
  assert.match(acta, /0 min 00 s/);
  const larga = await texto({ estadisticasDelegaciones: Array.from({ length: 80 }, (_, i) => delegacion('País ' + i)) });
  assert.equal(larga.match(/Página 2 de \d/g).length, 1);
  assert.doesNotMatch(larga, /\b2 \/ \d\)/);
});

test('the average score is written as the language writes decimals', async () => {
  const nota = { estadisticasDelegaciones: [delegacion('Chile', { mediaNotas: 8.7 })] };
  assert.match(await texto(nota), /8,7/);
  await i18n.changeLanguage('en');
  try { assert.match(await texto(nota), /8\.7/); } finally { await i18n.changeLanguage('es'); }
  const panel = readFileSync(new URL('../components/widgets/HistoricoDelegaciones.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /toFixed/, 'the panel uses the same format as the minutes');
});

test('the history panel gives the minutes the name of the committee', () => {
  const panel = readFileSync(new URL('../components/widgets/HistoricoDelegaciones.jsx', import.meta.url), 'utf8');
  assert.match(panel, /nombreComite: nombreComite/);
  assert.doesNotMatch(panel, /comiteConfig/, 'the session has no such thing');
});
