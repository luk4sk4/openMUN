// A saved session comes back as it was: both readers of a copy (the chair's own file and a committee
// of a conference) keep flags, ids, veto, debate mode and speech counts.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const { validateSessionJSON, normalizarDatosComite } = await server.ssrLoadModule('/src/utils/sessionValidator.js');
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
