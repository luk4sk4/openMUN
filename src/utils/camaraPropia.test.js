import test from 'node:test';
import assert from 'node:assert/strict';
import { borradorDe, cambiosDe, erroresDe, grupoNuevo, insignia, leerLista, nuevaClave, paisesDeBorrador, totalDe, votosDeMayoria } from './camaraPropia.js';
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
  assert.deepEqual(state.camara.mayorias, [{ nombre: 'Más síes que noes', regla: 'mas_si_que_no' }, { nombre: 'Mitad más uno', votos: 257 }, { nombre: 'PEC', votos: 308 }]);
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
