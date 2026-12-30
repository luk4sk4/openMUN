// A saved session comes back as it was: both readers of a copy (the chair's own file and a committee
// of a conference) keep flags, ids, veto, debate mode and speech counts.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const { esSoloLista, validateSessionJSON, normalizarDatosComite } = await server.ssrLoadModule('/src/utils/sessionValidator.js');
const { parsearTexto } = await server.ssrLoadModule('/src/components/widgets/ImportarPaises.jsx');

const flag = 'data:image/png;base64,' + 'A'.repeat(20_000);
const copy = {
  version: '2.0', tipo: 'openmun_full_backup', comision: 'DISEC', tipoSesion: 'informal',
  paises: [{ id: 7, nombre: 'Kosovo', bandera: flag, estatus: 'Presente y Votando', tieneVeto: true, discursos: 3 }, { id: 'cl', nombre: 'Chile', discursos: 2 }],
  ajustesHistorico: { discursosExtra: { TODOS_7: 2 } }
};

for (const [name, read] of [['the chair\'s own file', c => validateSessionJSON(JSON.stringify(c)).data], ['a committee of a conference', normalizarDatosComite]]) {
  test(`${name}: flags, ids, veto, mode and speeches survive`, () => {
    const data = read(copy);
    const [kosovo, chile] = data.paises;
    assert.equal(kosovo.id, '7');
    assert.equal(kosovo.bandera, flag, 'a flag of its own is an image, not a short text');
    assert.equal(kosovo.veto, true);
    assert.equal(kosovo.estatus, 'Presente y Votando');
    assert.equal(kosovo.discursos, 1, 'the two speeches added by hand are added again by the history');
    assert.equal(chile.discursos, 2);
    assert.equal(data.tipoSesion, 'informal');
  });
}

test('a CSV with apostrophes gives every delegation', () => {
  const paises = parsearTexto("País,Delegado\nCôte d'Ivoire,Ana\nChile,Seán O'Brien\nPerú,Eva");
  assert.deepEqual(paises.map(p => [p.nombre, p.delegado]), [["Côte d'Ivoire", 'Ana'], ['Chile', "Seán O'Brien"], ['Perú', 'Eva']]);
});

// ── The scoring of the delegations (docs/PUNTUACION.md) ──
const seat = 'm' + 'a'.repeat(12);
const scoring = { v: 1, criterios: [{ id: 'ora', p: 2 }], evaluadores: [{ id: seat, n: 'Ana' }],
  marcas: { ['0'.repeat(15) + '1']: { d: '7', t: 'poi', a: seat, h: 1000 }, pin: { d: '7' } }, hojas: { x: { d: '7', a: seat, s: [{ s: 0, v: [['ora', 8]], c: 'Muy <b>bien</b>' }] } } };
const amendments = [{ id: 'e1', paisProponente: 'Kosovo', estado: 'aceptada' }];

test('scores, ticks, comments and past amendments come back, from a file and from a committee', () => {
  const file = validateSessionJSON(JSON.stringify({ ...copy, puntuacion: scoring, historicoEnmiendas: amendments })).data;
  const committee = normalizarDatosComite({ datos_json: { ...copy, puntuacion: scoring, historicoEnmiendas: amendments } });
  for (const data of [file, committee]) {
    assert.deepEqual(Object.keys(data.puntuacion.marcas), ['0'.repeat(15) + '1']);
    const [sheet] = Object.values(data.puntuacion.hojas);
    assert.deepEqual([sheet.d, sheet.s[0].v], ['7', [['ora', 8]]]);
    assert.deepEqual(data.puntuacion.evaluadores, [{ id: seat, n: 'Ana' }]);
    assert.deepEqual(data.historicoEnmiendas, amendments);
    // Saved again and read again it is the same.
    assert.deepEqual(validateSessionJSON(JSON.stringify({ ...copy, puntuacion: data.puntuacion })).data.puntuacion, data.puntuacion);
  }
  const snapshot = validateSessionJSON({ localStorageSnapshot: { openmun_paises: copy.paises, openmun_puntuacion: JSON.stringify(scoring) } }).data;
  assert.equal(Object.keys(snapshot.puntuacion.marcas).length, 1);
  assert.equal('openmun_puntuacion' in snapshot.localStorageSnapshot, false, 'only its checked form is kept');
});

test('a copy made before scoring leaves it empty; a file that is only a design does not touch it', () => {
  const old = validateSessionJSON(JSON.stringify(copy)).data;
  assert.deepEqual([old.puntuacion, old.historicoEnmiendas], [null, []]);
  assert.deepEqual([normalizarDatosComite(copy).puntuacion, normalizarDatosComite(copy).historicoEnmiendas], [null, []]);
  const design = validateSessionJSON({ config: { theme: { primaryColor: '#123456' } } });
  assert.equal(design.valid, true);
  assert.equal('puntuacion' in design.data, false);
});

test('a copy made with a newer version is refused, not cut down', () => {
  const result = validateSessionJSON({ ...copy, puntuacion: { v: 2, marcas: {} } });
  assert.deepEqual([result.valid, result.errorType], [false, 'NEWER_SCORING']);
});

test('an old committee without ids gets the same ones every time, so its scores stay', () => {
  const old = { ...copy, paises: [{ nombre: 'Chad' }, { nombre: 'Perú' }, { nombre: 'Doble' }, { nombre: 'Doble' }] };
  for (const read of [c => validateSessionJSON(JSON.stringify(c)).data, normalizarDatosComite]) {
    const ids = read(old).paises.map(p => p.id);
    assert.deepEqual(ids.slice(0, 2), ['Chad', 'Perú']);
    assert.equal(new Set(ids).size, 4);
  }
});

test('a JSON with only delegations is a list, not a committee that empties the one on screen', () => {
  const only = data => esSoloLista(JSON.stringify(data), normalizarDatosComite(data));
  assert.equal(only([{ nombre: 'Chad' }]), true);
  assert.equal(only({ nombreComite: 'DISEC', paises: [{ nombre: 'Chad' }] }), true);
  assert.equal(only({ paises: [{ nombre: 'Chad' }], agendaSesion: { temaActual: 'Agua' } }), false);
  assert.equal(only({ paises: [{ id: '7', nombre: 'Kosovo' }], puntuacion: scoring }), false);
  assert.equal(only(copy), false, 'a backup of this app is a whole committee');
});
