const { test } = require('node:test');
const assert = require('node:assert/strict');
const { privateState, publicState, chairState, viewFor } = require('../src/services/committeeState');

test('state preserves chair history while public projection excludes credentials and personal notes', () => {
  const source = { nombreComite: 'Test', pin_mesa: '1234', notes: [{ text: 'private' }],
    config: { staffPassword: 'secret', density: 2 }, registroIntervenciones: [{ nota: 'private' }],
    paises: [{ nombre: 'Spain', delegado: 'private name', email: 'private', estatus: 'presente' }],
    agendaSesion: { topico: 'Climate', notes: ['private'] } };
  assert.deepEqual(publicState(source), { nombreComite: 'Test', paises: [{ nombre: 'Spain', estatus: 'presente' }], agendaSesion: { topico: 'Climate' } });
  const privateCopy = privateState(source);
  assert.equal(privateCopy.notes[0].text, 'private');
  assert.deepEqual(privateCopy.config, { density: 2 });
  assert.equal(privateCopy.pin_mesa, undefined);
  assert.equal(source.pin_mesa, '1234');
  assert.throws(() => privateState([]));
  assert.throws(() => privateState({ text: '\0' }));
});

test('chair restoration keeps private delegation fields without resurrecting deleted countries', () => {
  const restored = chairState({ paises: [
    { id: 'es', nombre: 'Spain', delegado: 'Private', estatus: 'ausente' },
    { id: 'fr', nombre: 'France', delegado: 'Deleted' }
  ], notes: ['private'] }, { paises: [{ id: 'es', nombre: 'España', estatus: 'presente' }] });
  assert.deepEqual(restored.paises, [{ id: 'es', nombre: 'España', delegado: 'Private', estatus: 'presente' }]);
  assert.deepEqual(restored.notes, ['private']);
  assert.equal(publicState(restored).paises[0].delegado, undefined);
});

test('the scores stay with the chairs, and the requests with whoever answers them', () => {
  const source = { nombreComite: 'Test', paises: [{ id: 'es', nombre: 'Spain', mediaNotas: 3.5 }], ajustesHistorico: { tiempoExtra: { es: 5 } },
    speakingRequests: [{ id: 'r' }], enmiendasPropuestas: [{ id: 'e' }] };
  const state = publicState(source);
  assert.deepEqual(state, { nombreComite: 'Test', paises: [{ id: 'es', nombre: 'Spain' }],
    speakingRequests: [{ id: 'r' }], enmiendasPropuestas: [{ id: 'e' }] });
  assert.equal(chairState(privateState(source), state).paises[0].mediaNotas, 3.5);
  const log = { registroIntervenciones: [] };
  // 'secretariat' is «Mesa privada», the chairs' own second screen.
  for (const role of ['chair', 'org', 'secretariat']) assert.deepEqual(viewFor(role, state, log), { ...state, ...log });
  for (const role of ['delegate', 'staff', 'backroom', 'unknown', undefined]) {
    assert.deepEqual(viewFor(role, state, log), { nombreComite: 'Test', paises: [{ id: 'es', nombre: 'Spain' }] }, 'role ' + role);
  }
});

// Cleaning against the previous clean state (realtime/debate.js, step) keeps what the action left
// untouched as it is. It must give exactly what cleaning everything again gives: no credential or
// personal field may survive because its branch was reused, and nothing valid may be lost.
test('cleaning only what changed equals cleaning everything again', () => {
  const fc = require('fast-check');
  const key = fc.oneof({ weight: 5, arbitrary: fc.constantFrom('nombre', 'votos', 'derechos', 'id', 'estatus', 'Spain', 'France', 'a') },
    fc.constantFrom('pin', 'token', 'notes', 'email', 'delegado', 'config', '__proto__', 'constructor', 'registroIntervenciones'),
    fc.string({ maxLength: 6 }));
  const json = fc.letrec(tie => ({
    value: fc.oneof({ depthSize: 'small', withCrossShrink: true }, fc.string({ maxLength: 6 }), fc.integer(), fc.boolean(), fc.constant(null),
      fc.array(tie('value'), { maxLength: 4 }), fc.dictionary(key, tie('value'), { maxKeys: 4 }))
  })).value;
  const topKeys = ['nombreComite', 'paises', 'oradoresCola', 'votacionSesion', 'mociones', 'roomSettings', 'notes', 'pin_mesa',
    'registroIntervenciones', 'agendaSesion'];
  const country = fc.oneof(fc.string({ maxLength: 6 }), fc.record({ nombre: fc.string({ maxLength: 6 }), delegado: fc.string(),
    email: fc.string(), estatus: fc.constantFrom('presente', 'ausente') }, { requiredKeys: ['nombre'] }));
  const state = fc.record(Object.fromEntries(topKeys.map(name => [name,
    ['paises', 'oradoresCola'].includes(name) ? fc.array(country, { maxLength: 5 }) : json])), { requiredKeys: [] });
  // What a debate rule returns: some branches of the clean state reused as they are (identity),
  // some replaced by new raw values, nested or not.
  const reuse = (clean, raw, picks) => {
    const next = { ...clean };
    picks.forEach((mode, i) => {
      const name = topKeys[i];
      if (mode === 'raw') next[name] = raw[name];
      else if (mode === 'nested' && clean[name] && typeof clean[name] === 'object' && !Array.isArray(clean[name])) {
        next[name] = { ...clean[name], ...(raw[name] && typeof raw[name] === 'object' && !Array.isArray(raw[name]) ? raw[name] : { extra: raw[name] ?? 1 }) };
      } else if (mode === 'nested' && Array.isArray(clean[name])) {
        next[name] = [...clean[name].slice(1), ...(Array.isArray(raw[name]) ? raw[name] : [])];
      }
    });
    return next;
  };
  fc.assert(fc.property(state, state, fc.array(fc.constantFrom('keep', 'raw', 'nested'), { minLength: topKeys.length, maxLength: topKeys.length }),
    (first, raw, picks) => {
      const outcome = run => { try { return { value: run() }; } catch (error) { return { status: error.status }; } };
      const cleanPublic = outcome(() => publicState(first, { limit: false }));
      const cleanPrivate = outcome(() => privateState(first, { limit: false }));
      fc.pre(cleanPublic.value && cleanPrivate.value);
      const nextPublic = reuse(cleanPublic.value, raw, picks);
      assert.deepEqual(outcome(() => publicState(nextPublic, { limit: false }, cleanPublic.value)),
        outcome(() => publicState(nextPublic, { limit: false })));
      const nextPrivate = reuse(cleanPrivate.value, raw, picks);
      assert.deepEqual(outcome(() => privateState(nextPrivate, { limit: false }, cleanPrivate.value)),
        outcome(() => privateState(nextPrivate, { limit: false })));
    }), { numRuns: 3000 });
});

test('the room keeps what the debate rules store in a speaker: speaking last and yielded time', () => {
  const state = publicState({ oradoresCaucus: [{ id: 'c1', nombre: 'Chile', esProponenteUltimo: true, email: 'x' }],
    oradoresCola: [{ id: 'o1', nombre: 'Peru', tiempoCedido: 40 }] });
  assert.deepEqual(state.oradoresCaucus, [{ id: 'c1', nombre: 'Chile', esProponenteUltimo: true }]);
  assert.deepEqual(state.oradoresCola, [{ id: 'o1', nombre: 'Peru', tiempoCedido: 40 }]);
});
