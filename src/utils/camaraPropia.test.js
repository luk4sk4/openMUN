import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { borradorDe, cambiosDe, conIguales, conTotal, duplicar, erroresDe, grupoNuevo, insignia, leerLista, mismosEscanos, nuevaClave, paisesDeBorrador, sonPaises, totalDe, totalMiembros, votosDeMayoria } from './camaraPropia.js';
import { reduceDebate } from '../../backend/luax/src/shared/debate.mjs';

const nombreMayoria = clase => ({ mas_si_que_no: 'Más síes que noes', mitad: 'Mitad más uno' })[clase] ?? clase;
const enviar = (state, borrador) => reduceDebate(state, { type: 'configurarCamara', id: 'x', at: 1, payload: cambiosDe(borrador, { camara: state.camara, paises: state.paises ?? [], nombreMayoria }) });
const abrir = (state, tipo) => ({ ...borradorDe(state.camara, state.paises ?? [], tipo), quitar: [] });
const BRASIL = 'Partido Liberal; PL; 99; Oposição\nFederação Brasil da Esperança\tFE\t80\tGoverno\nOutros 334';

test('a pasted list becomes the groups of a chamber, whatever separates its columns', () => {
  assert.deepEqual(leerLista(BRASIL), [{ nombre: 'Partido Liberal', siglas: 'PL', escanos: '99', bloque: 'Oposição' }, { nombre: 'Federação Brasil da Esperança', siglas: 'FE', escanos: '80', bloque: 'Governo' }, { nombre: 'Outros', escanos: '334' }]);
  assert.deepEqual(leerLista('Ana; Reina; Norte; #AABBCC\n\n  \n42', { personajes: true }), [{ nombre: 'Ana', cargo: 'Reina', bloque: 'Norte', color: '#aabbcc' }]);
  assert.deepEqual(leerLista(null), []);
});

test('the Brazilian chamber written by hand: seats, majorities and badges', () => {
  const borrador = { ...abrir({}, 'parlamento'), grupos: leerLista(BRASIL).map(grupoNuevo) };
  borrador.mayorias.push({ clave: 'm', nombre: 'PEC', clase: 'tres_quintos', votos: '' });
  assert.deepEqual([totalDe(borrador.grupos), votosDeMayoria(borrador.mayorias[2], 513), erroresDe(borrador)], [513, 308, []]);
  const state = enviar({}, borrador);
  assert.deepEqual(state.camara.mayorias, [{ nombre: 'Más síes que noes', regla: 'mas_si_que_no' }, { nombre: 'Mitad más uno', parte: 'mitad', votos: 257 }, { nombre: 'PEC', parte: 'tres_quintos', votos: 308 }]);
  assert.deepEqual([state.camara.escanos, state.votacionSesion.tipoMayoria, state.paises[2].siglas], [513, 'relativa', 'OU']);
  assert.match(decodeURIComponent(state.paises[0].bandera), /^data:image\/svg\+xml,<svg [^]+>PL<\/text><\/svg>$/);
  // Open it again and save without touching anything: nothing changes.
  assert.deepEqual(enviar(state, abrir(state)), state);
  assert.deepEqual(abrir(state).mayorias.map(m => m.clase), ['mas_si_que_no', 'mitad', 'tres_quintos']);
});

test('only what changed is sent, so what another chair does meanwhile stays', () => {
  const state = enviar({}, { ...abrir({}, 'parlamento'), grupos: leerLista(BRASIL).map(grupoNuevo) });
  const borrador = abrir(state);
  borrador.grupos[0].escanos = '100';
  borrador.grupos = borrador.grupos.slice(0, 2);
  borrador.quitar = [state.paises[2].id];
  const { grupos, quitar } = cambiosDe(borrador, { camara: state.camara, paises: state.paises, nombreMayoria });
  assert.deepEqual([grupos, quitar], [[{ id: state.paises[0].id, escanos: 100 }, { id: state.paises[1].id }], [state.paises[2].id]]);
  const mientras = { ...state, paises: state.paises.map(p => ({ ...p, estatus: 'Presente' })) };
  const despues = reduceDebate(mientras, { type: 'configurarCamara', id: 'y', at: 2, payload: cambiosDe(borrador, { camara: state.camara, paises: state.paises, nombreMayoria }) });
  assert.deepEqual(despues.paises.map(p => [p.escanos, p.estatus]), [[100, 'Presente'], [80, 'Presente']]);
  assert.equal(despues.camara.mayorias[1].votos, 91, 'half plus one of 180');
});

test('a crisis with powers, resources and statuses of its own', () => {
  const oro = nuevaClave('r');
  const borrador = { ...abrir({}, 'personajes'), recursos: [{ id: oro, nombre: 'Oro' }], situaciones: [{ id: 'herido', nombre: 'Herido', vota: true }],
    grupos: [grupoNuevo({ nombre: 'Leonor', cargo: 'Reina', habilidades: [{ clave: 'a', texto: 'Veta un decreto', usos: '2', gastados: 0 }, { clave: 'b', texto: ' ', usos: '' }], recursos: { [oro]: '-5' } }), grupoNuevo({ nombre: 'Portugal' })] };
  assert.deepEqual(erroresDe(borrador), []);
  const state = enviar({}, borrador);
  assert.deepEqual([state.camara.tipo, state.camara.disposicion, state.camara.situaciones, state.camara.recursos], ['personajes', 'circulo', [{ id: 'herido', nombre: 'Herido', vota: true }], [{ id: oro, nombre: 'Oro' }]]);
  assert.deepEqual([state.paises[0].habilidades, state.paises[0].recursos, state.paises[0].escanos], [[{ texto: 'Veta un decreto', usos: 2, gastados: 0 }], { [oro]: -5 }, undefined]);
  assert.equal(state.paises[1].bandera, 'pt', 'a country keeps its flag');
  assert.deepEqual(enviar(state, abrir(state)), state);
});

test('the usual statuses and the power of a template stay as they are when nobody touches them', () => {
  const state = { camara: { tipo: 'personajes', mayorias: [{ nombre: 'Simple', regla: 'mas_si_que_no' }], turnos: [], plantilla: 'excomm', decide: 'Presidente' }, paises: [{ id: 'a', nombre: 'Kennedy', color: '#112233', siglas: 'JFK', bandera: insignia('JFK', '#112233'), poderes: 'Decide', poderUsado: true, estatus: 'Presente' }] };
  const { camara, grupos } = cambiosDe(abrir(state), { camara: state.camara, paises: state.paises, nombreMayoria });
  assert.deepEqual([grupos, camara.situaciones, camara.plantilla, camara.decide], [[{ id: 'a' }], undefined, 'excomm', 'Presidente']);
  const nombres = { nombreMayoria, nombreSituacion: id => ({ detenido: 'Detenido', fuera: 'Fuera de juego' })[id] };
  const borrador = abrir(state);
  borrador.situaciones[0].nombre = 'Detenido';
  assert.equal(cambiosDe(borrador, { ...state, ...nombres }).camara.situaciones, undefined, 'their usual names are not stored: each person reads them in their language');
  borrador.situaciones[0].vota = true;
  assert.deepEqual(cambiosDe(borrador, { ...state, ...nombres }).camara.situaciones, [{ id: 'detenido', nombre: 'Detenido', vota: true }, { id: 'fuera', nombre: 'Fuera de juego', vota: false }]);
});

test('what is wrong is said where it is', () => {
  const borrador = { ...abrir({}, 'parlamento'), grupos: [grupoNuevo({ id: '1', nombre: 'A', escanos: '0' }), grupoNuevo({ id: '2', nombre: 'a ' }), grupoNuevo({ id: '3', escanos: '4' }), grupoNuevo()],
    turnos: [{ clave: 't1', nombre: 'Réplica', minutos: '2,5', nota: '' }, { clave: 't2', nombre: 'X', minutos: '500', nota: '' }], mayorias: [{ clave: 'm1', nombre: '', clase: 'fija', votos: '' }] };
  assert.deepEqual(erroresDe(borrador).map(e => [e.seccion, e.clave, e.error]), [['grupos', '1', 'errorEscanos'], ['grupos', '2', 'errorRepetido'], ['grupos', '3', 'errorNombre'], ['mayorias', 'm1', 'errorVotos'], ['fases', 't2', 'errorMinutos']]);
  assert.deepEqual(erroresDe({ ...borrador, parlamento: false, grupos: [], turnos: [], mayorias: [] }).map(e => e.error), ['errorTipo', 'errorSinPersonajes']);
});

test('a badge cannot carry anything but its letters', () => {
  const texto = decodeURIComponent(insignia('<a>&"', '#f0e0d0'));
  assert.match(texto, />&#60;a&#62;&#38;&#34;</);
  assert.match(texto, /fill='#1a1a1a'/, 'dark letters on a light colour');
});

test('the drawing and the template use the same groups as the committee', () => {
  const borrador = { ...abrir({}, 'parlamento'), grupos: [grupoNuevo({ nombre: 'A', escanos: '3' }), grupoNuevo({ nombre: 'B' }), grupoNuevo()] };
  assert.deepEqual(paisesDeBorrador(borrador).map(p => [p.nombre, p.escanos]), [['A', 3], ['B', 1]]);
});

const reducir = (state, type, payload) => reduceDebate(state, { type, id: 'z', at: 3, payload });
const crisis = n => Array.from({ length: n }, (_, i) => grupoNuevo({ nombre: `Persona ${String.fromCharCode(65 + i)}` }));

test('a majority stays the rule the chair chose, however many people come later', () => {
  for (const [clase, antes, despues] of [['tres_quintos', 3, 12], ['dos_tercios', 4, 14], ['mitad', 3, 11], ['fija', 5, 5]]) {
    const borrador = { ...abrir({}, 'personajes'), grupos: crisis(5), mayorias: [{ clave: 'm', nombre: 'La nuestra', clase, votos: '5' }] };
    const state = enviar({}, borrador);
    assert.equal(state.camara.mayorias[0].votos, antes, clase);
    const otro = abrir(state);
    assert.equal(otro.mayorias[0].clase, clase, 'the editor shows the same rule');
    assert.equal(enviar(state, { ...otro, grupos: [...otro.grupos, ...crisis(20).slice(5)] }).camara.mayorias[0].votos, despues, clase);
    // The same when they are added from the list, without the editor.
    let lista = state;
    for (const g of crisis(20).slice(5)) lista = reducir(lista, 'agregarPais', { pais: { id: g.id, nombre: g.nombre } });
    assert.equal(lista.camara.mayorias[0].votos, despues, `${clase}, from the list`);
  }
});

test('a majority follows the seats of «Reparto de votos», and a fixed number does not', () => {
  const borrador = { ...abrir({}, 'parlamento'), grupos: [grupoNuevo({ nombre: 'A', escanos: '2' }), grupoNuevo({ nombre: 'B', escanos: '2' })],
    mayorias: [{ clave: '1', nombre: 'Dos tercios', clase: 'dos_tercios', votos: '' }, { clave: '2', nombre: 'Todos', clase: 'fija', votos: '4' }] };
  const state = enviar({}, borrador);
  const mas = reducir(state, 'asignarVotos', { votos: { [state.paises[0].id]: 38 } });
  assert.deepEqual(mas.camara.mayorias.map(m => m.votos), [27, 4]);
});

test('what the session moved while the editor was open stays', () => {
  const oro = nuevaClave('r');
  const leonor = grupoNuevo({ nombre: 'Leonor', habilidades: [{ clave: 'a', texto: 'Veta', usos: '2', gastados: 0 }, { clave: 'b', texto: 'Espía', usos: '1', gastados: 0 }], recursos: { [oro]: '10' } });
  const state = enviar({}, { ...abrir({}, 'personajes'), recursos: [{ id: oro, nombre: 'Oro' }], grupos: [leonor] });
  const borrador = abrir(state);
  const tropas = nuevaClave('r');
  borrador.recursos.push({ id: tropas, nombre: 'Tropas' });
  borrador.grupos[0].recursos[tropas] = '3';
  borrador.grupos[0].habilidades = [borrador.grupos[0].habilidades[1], { ...borrador.grupos[0].habilidades[0], texto: 'Veta un decreto' }];
  let mientras = reducir(state, 'ajustarPersonaje', { id: leonor.id, recurso: oro, cambio: -5 });
  mientras = reducir(mientras, 'ajustarPersonaje', { id: leonor.id, habilidad: 0, cambio: 1 });
  const [despues] = reducir(mientras, 'configurarCamara', cambiosDe(borrador, { camara: state.camara, paises: state.paises, nombreMayoria })).paises;
  assert.deepEqual(despues.recursos, { [oro]: 5, [tropas]: 3 });
  assert.deepEqual(despues.habilidades, [{ texto: 'Espía', usos: 1, gastados: 0 }, { texto: 'Veta un decreto', usos: 2, gastados: 1 }], 'each power keeps what it had spent, wherever it goes');
});

test('nobody is left without a vote when the characters go', () => {
  const state = reducir(enviar({}, { ...abrir({}, 'personajes'), grupos: crisis(2) }), 'configurarCamara', {});
  assert.equal(state.camara, null);
  for (const sin of [{ camara: null }, { camara: { tipo: 'parlamento', mayorias: [{ nombre: 'Simple', regla: 'mas_si_que_no' }] } }]) {
    const con = enviar({}, { ...abrir({}, 'personajes'), grupos: crisis(2) });
    const preso = reducir(con, 'actualizarPais', { id: con.paises[0].id, nuevosCampos: { situacion: 'detenido', sinVotar: true } });
    const [libre] = reducir(preso, 'configurarCamara', sin).paises;
    assert.deepEqual([libre.situacion, libre.sinVotar], [null, null]);
  }
});

test('the veto, the observers and the committee name are written here too', () => {
  const state = enviar({}, { ...abrir({}, 'parlamento'), comite: ' Consejo ', grupos: [grupoNuevo({ nombre: 'Francia', veto: true }), grupoNuevo({ nombre: 'Palaos', observador: true })] });
  assert.deepEqual([state.nombreComite, state.paises.map(p => [p.veto, p.observador, p.bandera])], ['Consejo', [[true, undefined, 'fr'], [false, true, 'pw']]]);
  assert.equal(paisesDeBorrador(abrir(state))[0].veto, true, 'a template keeps it');
  const sin = abrir(state);
  sin.grupos[0].veto = false;
  assert.ok(!enviar(state, sin).paises[0].veto);
  assert.equal('nombre' in cambiosDe({ ...abrir(state), comite: '' }, { camara: state.camara, paises: state.paises, nombreMayoria }), false, 'an empty name does not erase it');
});

test('a new name brings its own flag and initials, and what was chosen stays', () => {
  const nombres = grupos => { const state = enviar({}, { ...abrir({}, 'parlamento'), grupos }); const b = abrir(state); b.grupos.forEach((g, i) => { g.nombre = ['Argentina', 'Unión Popular', 'Otro nombre', 'Con foto'][i]; }); return enviar(state, b).paises; };
  const foto = 'data:image/webp;base64,AAAA';
  const [pais, partido, propias, imagen] = nombres([grupoNuevo({ nombre: 'Brasil' }), grupoNuevo({ nombre: 'Partido Liberal' }), grupoNuevo({ nombre: 'Lista', siglas: 'ZZ' }), grupoNuevo({ nombre: 'Foto', bandera: foto })]);
  assert.deepEqual([pais.bandera, partido.siglas, propias.siglas, imagen.bandera], ['ar', 'UP', 'ZZ', foto]);
});

test('characters are pasted in fixed columns', () => {
  assert.deepEqual(leerLista('Allen Dulles; Director; CIA\nAgente 47\nLeonor; Reina; ; 3', { personajes: true }), [{ nombre: 'Allen Dulles', cargo: 'Director', bloque: 'CIA' }, { nombre: 'Agente 47' }, { nombre: 'Leonor', cargo: 'Reina', escanos: '3' }]);
});

test('the phases keep their exact time, and the one under way stays when two have the same name', () => {
  const borrador = { ...abrir({}, 'parlamento'), grupos: crisis(2), turnos: [['Ronda', '0:45'], ['Ronda', '1:50'], ['Fin', '']].map(([nombre, minutos], i) => ({ clave: `t${i}`, nombre, minutos, nota: '' })) };
  const state = reducir(enviar({}, borrador), 'iniciarFase', { indice: 1 });
  assert.deepEqual(state.camara.turnos.map(x => x.segundos), [45, 110, 0]);
  assert.deepEqual(enviar(state, abrir(state)), state);
});

test('a copy of a character has a name of its own and its powers unspent', () => {
  const grupos = [grupoNuevo({ nombre: 'Guardia', habilidades: [{ clave: 'a', antes: 0, texto: 'Vigila', usos: '1', gastados: 1 }] }), grupoNuevo({ nombre: 'Guardia 2' })];
  const [uno, copia, dos] = duplicar(grupos, 0);
  assert.deepEqual([uno.nombre, copia.nombre, dos.nombre, copia.habilidades[0].gastados, copia.id !== uno.id], ['Guardia', 'Guardia 3', 'Guardia 2', 0, true]);
});

test('pictures that would not fit in the room are said before saving', () => {
  const grupos = Array.from({ length: 8 }, (_, i) => grupoNuevo({ nombre: `P${i}`, bandera: `data:image/png;base64,${'A'.repeat(100_000)}` }));
  assert.deepEqual(erroresDe({ ...abrir({}, 'personajes'), grupos }).map(e => e.error), ['errorPeso']);
});

const europa = () => JSON.parse(readFileSync(new URL('../plantillas/comites/parlamentos/europa_federal_camara.json', import.meta.url), 'utf8'));
const nombres = { nombreMayoria: clase => clase, nombreSituacion: () => '' };

test('another total keeps the share of each party, and going back brings the same seats', () => {
  const paises = europa().paises.map((p, i) => ({ ...p, id: 'g' + i }));
  const b = borradorDe({ tipo: 'parlamento', ...europa().camara, escanos: 719 }, paises);
  const escanos = x => x.grupos.map(g => Number(g.escanos));
  for (const total of [9, 10, 100, 501, 720, 1500]) {
    const otro = { ...b, ...conTotal(b, total) };
    assert.equal(totalDe(otro.grupos), total);
    assert.ok(escanos(otro).every(n => n >= 1));
    if (total >= 100) otro.grupos.forEach((g, i) => assert.ok(Math.abs(Number(g.escanos) - Number(b.grupos[i].escanos) * total / 719) <= 1.01, g.nombre));
    assert.deepEqual(escanos(conTotal(otro, 719)), escanos(b));
  }
  for (const malo of [8, 0, -5, 1.5, NaN, 9001]) assert.equal(conTotal(b, malo), null);
  assert.equal(totalDe(conTotal(b, 9000).grupos), 9000, 'nobody goes over a thousand');
  const observa = { ...b, grupos: b.grupos.map((g, i) => (i ? g : { ...g, observador: true })) };
  assert.equal(conTotal(observa, 300).grupos[0].escanos, '45', 'who observes is left alone');
});

test('the member countries are saved with the chamber, and its majorities follow the new total', () => {
  const paises = europa().paises.map((p, i) => ({ ...p, id: 'g' + i }));
  const camara = { tipo: 'parlamento', ...europa().camara, escanos: 719 };
  const b = borradorDe(camara, paises);
  assert.equal(totalMiembros(b.miembros), 720);
  assert.equal(sonPaises(b.grupos), false);
  const sin = { ...b, miembros: b.miembros.filter(m => m.bandera !== 'fr') };
  const listo = { ...sin, ...conTotal(sin, totalMiembros(sin.miembros)) };
  const state = reduceDebate({ paises, camara }, { type: 'configurarCamara', payload: cambiosDe(listo, { camara, paises, ...nombres }) });
  assert.equal(state.camara.miembros.length, 26);
  assert.equal(state.paises.reduce((s, p) => s + p.escanos, 0), 639);
  assert.deepEqual(state.camara.mayorias.map(m => m.votos), [undefined, 320, 426]);
  assert.deepEqual(erroresDe({ ...b, miembros: [{ clave: 'x', nombre: 'A', bandera: 'un', escanos: '0' }] }).map(e => [e.seccion, e.error]), [['paises', 'errorEscanos']]);
});

test('a senate of states: its groups are the countries, all with the same seats', () => {
  const estados = ['de', 'fr', 'es'].map((bandera, i) => grupoNuevo({ nombre: ['Alemania', 'Francia', 'España'][i], bandera, escanos: '4' }));
  assert.equal(sonPaises(estados), true);
  assert.equal(mismosEscanos(estados), '4');
  assert.deepEqual(conIguales(estados, 2).map(g => g.escanos), ['2', '2', '2']);
  assert.equal(mismosEscanos([...estados, grupoNuevo({ nombre: 'Malta', bandera: 'mt', escanos: '1' })]), '');
});
