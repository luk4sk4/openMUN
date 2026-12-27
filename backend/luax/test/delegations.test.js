// Delegations as the room sees them: a delegate acts only for a delegation still on the list, and
// one delegation is held by one device at a time.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');

async function room() {
  const server = await startServer({ limits: { rate: 10_000, burst: 10_000 } });
  const registered = await server.post('/conferencias/registro', { id: 'del', nombre: 'Del', pin_admin: 'del-org-pin' });
  const org = await server.connect(registered.data.token);
  await org.ok('committee.create', { id: 'd1', nombre: 'D1', datos_json: {
    paises: [{ id: 'fr', nombre: 'France' }, { id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }] } });
  const chair = await server.connect((await org.ok('committee.session', { comiteId: 'd1', role: 'chair' })).token);
  await chair.ok('committee.join', { comiteId: 'd1' });
  const clients = [org, chair];
  const r = {
    server, org, chair,
    // A delegate with the shared access (no PIN in this conference): a new session each time.
    async delegate() {
      const login = await server.post('/comites/d1/participantes', { role: 'delegate' });
      const client = await server.connect(login.data.token);
      client.token = login.data.token;
      clients.push(client);
      return client;
    },
    async reconnect(token) {
      const client = await server.connect(token);
      client.token = token;
      clients.push(client);
      return client;
    },
    act: (action, payload, id) => chair.ok('committee.command', { comiteId: 'd1', type: 'SESSION_ACTION', payload: { action, payload, id } }),
    command: (client, type, payload) => client.rpc('committee.command', { comiteId: 'd1', type, payload }),
    state: async () => (await chair.ok('committee.command', { comiteId: 'd1', type: 'REQUEST_FULL_SYNC', payload: {} })).state,
    async close() {
      for (const client of clients) client.close();
      await server.close();
    }
  };
  return r;
}

test('a delegation renamed, removed or absent cannot vote, and a stale vote round is refused', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const delegate = await r.delegate();
    await delegate.ok('committee.join', { comiteId: 'd1' });
    await delegate.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country: 'france' } });
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'favor' })).ok);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'favor' });

    // The chair renames France: its delegate keeps it and the very next vote counts.
    const others = [{ id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }];
    await r.act('setPaises', { paises: [{ id: 'fr', nombre: 'Francia' }, ...others] });
    const renamed = await r.command(delegate, 'CAST_VOTE', { vote: 'contra' });
    assert.ok(renamed.ok, renamed.error);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'contra' }, 'one vote, under the same delegation');

    // The chair removes it: the delegate is told to pick again instead of voting into the void.
    await r.act('setPaises', { paises: others });
    for (const [type, payload] of [['CAST_VOTE', { vote: 'contra' }], ['REQUEST_SPEAKING', { speechType: 'GSL' }],
      ['SUBMIT_AMENDMENT', { textoPropuesto: 'x' }]]) {
      const refused = await r.command(delegate, type, payload);
      assert.deepEqual([refused.status, refused.error], [409, 'Tu delegación ya no está en la lista del comité. Vuelve a elegirla.'], type);
    }
    await r.act('setPaises', { paises: [{ id: 'fr', nombre: 'Francia' }, ...others] });
    await delegate.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country: 'Francia' } });
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'contra' })).ok);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'contra' }, 'the vote counts under the delegation');

    // Marked absent: no vote, but it can still ask for the floor.
    await r.act('cambiarEstatusPais', { id: 'fr', nuevoEstatus: 'Ausente' });
    const absent = await r.command(delegate, 'CAST_VOTE', { vote: 'favor' });
    assert.deepEqual([absent.status, absent.error], [409, 'Tu delegación figura como ausente. Pide a la Mesa que registre tu asistencia para votar.']);
    assert.ok((await r.command(delegate, 'REQUEST_SPEAKING', { speechType: 'GSL' })).ok);
    await r.act('cambiarEstatusPais', { id: 'fr', nuevoEstatus: 'Presente y Votando' });

    // The vote was reset while the delegate's screen still showed the old one.
    await r.act('resetearVotacion', {}, 'round-2');
    const ronda = (await r.state()).votacionSesion.ronda;
    assert.equal(ronda, 'round-2');
    const stale = await r.command(delegate, 'CAST_VOTE', { vote: 'favor', ronda: 'round-1' });
    assert.deepEqual([stale.status, stale.error], [409, 'La votación cambió mientras votabas. Vota de nuevo en la votación actual.']);
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'favor', ronda })).ok);
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'contra' })).ok, 'clients without a round keep working');
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'contra' });

    // Abstaining: never in a procedural vote, and never for a delegation present and voting.
    await r.act('configurarVotacion', { ajustes: { tipoVotacion: 'procedural' } });
    const procedural = await r.command(delegate, 'CAST_VOTE', { vote: 'abstencion' });
    assert.deepEqual([procedural.status, procedural.error], [409, 'En una votación procedimental no hay abstenciones.']);
    await r.act('configurarVotacion', { ajustes: { tipoVotacion: 'substantive' } });
    const voting = await r.command(delegate, 'CAST_VOTE', { vote: 'abstencion' });
    assert.deepEqual([voting.status, voting.error], [409, 'Tu delegación está «presente y votando»: no puede abstenerse.']);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'contra' }, 'a refused abstention leaves the vote as it was');

    // A chamber without abstentions, and a character the story has taken out: each refusal says why.
    await r.act('configurarVotacion', { ajustes: { sinAbstencion: true } });
    const commons = await r.command(delegate, 'CAST_VOTE', { vote: 'abstencion' });
    assert.deepEqual([commons.status, commons.error], [409, 'En esta cámara no hay abstenciones.']);
    await r.act('actualizarPais', { id: 'fr', nuevosCampos: { situacion: 'detenido' } });
    const out = await r.command(delegate, 'CAST_VOTE', { vote: 'favor' });
    assert.deepEqual([out.status, out.error], [409, 'Tu personaje está fuera de juego y no puede votar.']);
    await r.act('actualizarPais', { id: 'fr', nuevosCampos: { situacion: null } });
    await r.act('configurarVotacion', { ajustes: { sinAbstencion: false } });
    const back = await r.command(delegate, 'CAST_VOTE', { vote: 'favor' });
    assert.ok(back.ok, back.error);
    await r.act('cambiarEstatusPais', { id: 'fr', nuevoEstatus: 'Presente' });
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'abstencion' })).ok);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'abstencion' });

    // A vote that cannot count is refused out loud: the phone must not show it as cast.
    const refused = async (why, action, payload) => {
      await r.act(action, payload);
      const answer = await r.command(delegate, 'CAST_VOTE', { vote: 'favor' });
      assert.deepEqual([answer.ok, answer.status], [false, 409]);
      assert.match(answer.error, why);
    };
    // The votes of each delegation are the chair's: the server keeps them and counts with them.
    await r.act('resetearVotacion', {}, 'round-2b');
    await r.act('asignarVotos', { votos: { fr: 133 } });
    assert.equal((await r.state()).paises.find(p => p.id === 'fr').escanos, 133);
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'favor' })).ok);
    await r.act('cerrarVotacion', {});
    assert.equal((await r.state()).votacionSesion.cerrada.favor, 133);
    const forbidden = await r.command(delegate, 'SESSION_ACTION', { action: 'asignarVotos', payload: { votos: { fr: 999 } } });
    assert.equal(forbidden.ok, false, 'a delegation cannot give itself votes');
    await r.act('resetearVotacion', {}, 'round-3');
    await refused(/mano alzada/, 'contarManos', { voto: 'favor', cambio: 1 });
    await refused(/ya ha cerrado/, 'cerrarVotacion', {});
    await r.act('resetearVotacion', {}, 'round-4');
    await refused(/observadora/, 'actualizarPais', { id: 'fr', nuevosCampos: { observador: true } });
    assert.deepEqual((await r.state()).votacionSesion.votos, {});
  } finally {
    await r.close();
  }
});

test('a delegation stays with its device for a while and is never held by two devices', { timeout: 60_000 }, async () => {
  const r = await room();
  const taken = 'Esa delegación ya está conectada en otro dispositivo. Si es el tuyo, pide a la Mesa que lo desconecte.';
  const select = (client, country) => r.command(client, 'SELECT_COUNTRY', { country });
  try {
    const first = await r.delegate();
    const second = await r.delegate();
    for (const client of [first, second]) await client.ok('committee.join', { comiteId: 'd1' });
    assert.ok((await select(first, 'France')).ok);
    assert.deepEqual([(await select(second, 'France')).status, (await select(second, 'France')).error], [409, taken]);

    // The first device drops (a phone locking): nobody else can take France meanwhile...
    first.close();
    await settle(200);
    const held = await select(second, 'France');
    assert.equal(held.status, 409);
    assert.match(held.error, /se desconectó hace un momento/);
    // ...and the same session gets it back when it returns.
    const back = await r.reconnect(first.token);
    assert.equal((await back.ok('committee.join', { comiteId: 'd1' })).country, 'France');
    assert.deepEqual((await select(second, 'France')).error, taken);

    // Both sessions say France (the first one's hold had expired while the second took it): the one
    // joining loses it and is told why.
    const third = await r.delegate();
    await r.server.server.sessions.setCountry(r.server.server.sessions.digestOf(third.token), 'France');
    const joined = await third.ok('committee.join', { comiteId: 'd1' });
    assert.deepEqual([joined.country, joined.countryMessage], [null, taken]);
    const told = await third.waitFor(e => e.event === 'luax-message' && e.data.type === 'SELECT_COUNTRY_RESULT');
    assert.deepEqual(told.data.payload, { success: false, country: null, message: taken });
    await settle(50);
    assert.equal(r.server.server.sessions.get(third.token).country, null, 'its session no longer claims France');

    // The chair disconnects the device holding France: it keeps nothing and France is free at once.
    const backPeer = [...r.server.server.io.sockets.sockets.values()]
      .find(socket => socket.data.digest === r.server.server.sessions.digestOf(first.token));
    const kicked = new Promise(resolve => back.socket.once('disconnect', resolve));
    await r.chair.ok('committee.command', { comiteId: 'd1', type: 'KICK_PEER', payload: { peerId: backPeer.id } });
    await kicked;
    assert.ok((await select(second, 'France')).ok);

    // A delegation with a personal code is taken with that code only.
    await r.org.ok('profiles.import', { perfiles: [{ rol: 'delegate', nombre: 'Italy delegate', comiteId: 'd1', pais: 'Italy' }] });
    assert.deepEqual((await select(third, 'Italy')).error, 'Esta delegación tiene código personal: entra con él.');
  } finally {
    await r.close();
  }
});

test('one delegate cannot fill the room or be told that a lost request was sent', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const delegate = await r.delegate();
    await delegate.ok('committee.join', { comiteId: 'd1' });
    await delegate.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country: 'france' } });
    for (const [type, payload] of [['SUBMIT_AMENDMENT', { textoPropuesto: 'x'.repeat(10_001) }], ['SUBMIT_AMENDMENT', { articuloNumero: 'x'.repeat(1_001) }],
      ['SUBMIT_AMENDMENT', { rangoTexto: { texto: 'x'.repeat(10_001) } }], ['REQUEST_SPEAKING', { speechType: 'MOTION', details: { tema: 'x'.repeat(1_001) } }],
      ['REQUEST_SPEAKING', { speechType: 'POINT', details: { deep: { deeper: { x: 1 } } } }]]) {
      const refused = await r.command(delegate, type, payload);
      assert.deepEqual([refused.status, refused.error], [400, 'El texto es demasiado largo. Acórtalo y vuelve a enviarlo.'], type);
    }
    for (let n = 1; n <= 10; n++) assert.ok((await r.command(delegate, 'SUBMIT_AMENDMENT', { textoPropuesto: 'Clause ' + n })).ok);
    const eleventh = await r.command(delegate, 'SUBMIT_AMENDMENT', { textoPropuesto: 'one more' });
    assert.deepEqual([eleventh.status, /demasiadas enmiendas pendientes/.test(eleventh.error)], [409, true]);
    const pending = (await r.state()).enmiendasPropuestas;
    assert.equal(pending.length, 10);
    // Once the chairs clear one, the delegation can send another.
    await r.act('eliminar_propuesta_enmienda', { id: pending[0].id });
    assert.ok((await r.command(delegate, 'SUBMIT_AMENDMENT', { textoPropuesto: 'one more' })).ok);
  } finally {
    await r.close();
  }
});

// «Aprobación de Staff» is off until a chair turns it on. The room used to act as if it were on: notes
// between delegations waited for a Staff nobody had, and their writer was told they had been sent.
test('notes between delegations arrive at once unless the chairs ask for approval', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const [france, spain] = [await r.delegate(), await r.delegate()];
    for (const [client, country] of [[france, 'France'], [spain, 'Spain']]) {
      await client.ok('committee.join', { comiteId: 'd1' });
      await client.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country } });
    }
    const send = (id, text) => france.ok('committee.command', { comiteId: 'd1', type: 'SEND_NOTE', payload: { id, to: 'Spain', text } });
    const read = text => spain.pushes('luax-message', 'NOTE_RECEIVED').some(note => note.payload.text === text);
    assert.equal((await send('n1', 'Shall we sponsor it?')).note.status, 'approved');
    await settle();
    assert.ok(read('Shall we sponsor it?'));

    await r.chair.ok('committee.command', { comiteId: 'd1', type: 'UPDATE_ROOM_SETTINGS', payload: { requireStaffNoteApproval: true } });
    assert.equal((await send('n2', 'And this one?')).note.status, 'pending');
    await settle();
    assert.ok(!read('And this one?'), 'it waits for Staff');
  } finally {
    await r.close();
  }
});

test('a delegation follows its own requests: waiting, answered or taken back, and nobody else is told', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const [france, spain] = [await r.delegate(), await r.delegate()];
    for (const [client, country] of [[france, 'France'], [spain, 'Spain']]) {
      await client.ok('committee.join', { comiteId: 'd1' });
      await client.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country } });
    }
    const told = client => client.pushes('luax-message', 'MY_REQUESTS').map(message => message.payload);
    assert.ok((await r.command(france, 'REQUEST_SPEAKING', { speechType: 'GSL' })).ok);
    assert.ok((await r.command(spain, 'REQUEST_SPEAKING', { speechType: 'GSL' })).ok);
    assert.ok((await r.command(france, 'REQUEST_SPEAKING', { speechType: 'MOTION', details: { tipo: 'Caucus Moderado', tema: 'Agua' } })).ok);
    await settle();
    assert.deepEqual(told(france).at(-1).requests.map(q => [q.speechType, q.tema]), [['GSL', ''], ['MOTION', 'Agua']]);
    assert.equal(told(spain).length, 1, 'only its own');

    // Asking again keeps the place it had.
    const [first] = told(france).at(-1).requests;
    await r.command(france, 'REQUEST_SPEAKING', { speechType: 'GSL' });
    await settle();
    const [again] = told(france).at(-1).requests;
    assert.deepEqual([again.speechType, again.timestamp], ['GSL', first.timestamp]);

    // Another device of the same delegation, or this one after a reload, finds them.
    const back = await r.reconnect(france.token);
    assert.equal((await back.ok('committee.join', { comiteId: 'd1' })).requests.length, 2);

    // Spain cannot take back what France asked for; France can.
    await r.command(spain, 'WITHDRAW_REQUEST', { requestId: again.id });
    assert.equal((await r.state()).speakingRequests.length, 3);
    assert.ok((await r.command(france, 'WITHDRAW_REQUEST', { requestId: again.id })).ok);
    await settle();
    assert.deepEqual(told(france).at(-1).requests.map(q => q.speechType), ['MOTION']);

    // The chairs answer: the delegation is told what they decided.
    const motion = told(france).at(-1).requests[0];
    assert.ok((await r.command(r.chair, 'PROCESS_SPEAKING_REQUEST', { requestId: motion.id, action: 'accept' })).ok);
    await settle();
    assert.deepEqual([told(france).at(-1).requests, told(france).at(-1).resolved.outcome, told(france).at(-1).resolved.tema], [[], 'accept', 'Agua']);
    // On the board is not passed: France hears the result too, from the same place.
    const [onBoard] = (await r.state()).mociones;
    assert.ok((await r.command(r.chair, 'SESSION_ACTION', { action: 'votarMocion', payload: { id: onBoard.id, nuevoEstado: 'Fallida' } })).ok);
    await settle();
    assert.deepEqual([told(france).at(-1).resolved.id, told(france).at(-1).resolved.outcome], [motion.id, 'failed']);
    assert.ok((await r.command(france, 'REQUEST_SPEAKING', { speechType: 'POINT', details: { tema: 'No se oye' } })).ok);
    await settle();
    await r.command(r.chair, 'PROCESS_SPEAKING_REQUEST', { requestId: told(france).at(-1).requests[0].id, action: 'answer' });
    await settle();
    assert.equal(told(france).at(-1).resolved.outcome, 'answer');

    // Its amendments too: left out, admitted, and what the committee voted.
    const propose = async text => {
      assert.ok((await r.command(france, 'SUBMIT_AMENDMENT', { tipo: 'adicion', textoPropuesto: text })).ok);
      return (await r.state()).enmiendasPropuestas[0].id;
    };
    const decide = async (action, payload) => {
      assert.ok((await r.command(r.chair, 'SESSION_ACTION', { action, payload })).ok);
      await settle();
      const { resolved } = told(france).at(-1);
      return [resolved.speechType, resolved.outcome, resolved.tema];
    };
    assert.deepEqual(await decide('eliminar_propuesta_enmienda', { id: await propose('Uno') }), ['AMENDMENT', 'reject', 'Uno']);
    const dos = await propose('Dos');
    assert.deepEqual(await decide('aceptarPropuestaEnmienda', { id: dos }), ['AMENDMENT', 'accept', 'Dos']);
    const { enmiendas } = (await r.state()).enmiendasSesion;
    assert.deepEqual(await decide('resolverEnmiendaResolucion', { enmiendaId: enmiendas[0].id, nuevoEstado: 'rechazada' }), ['AMENDMENT', 'failed', 'Dos']);
    assert.ok(told(spain).every(payload => !payload.resolved), 'nobody else is told');
    assert.equal(r.chair.pushes('luax-message', 'MY_REQUESTS').length, 0);
  } finally { await r.close(); }
});
