// What every timer on screen shows: the shared clock (values at a moment) read at another moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reduceDebate, relojEn, RELOJ_INICIAL } from '../../backend/luax/src/shared/debate.mjs';

const T0 = 1_700_000_000_000;
const estado = () => ({ caucusActivo: { activo: false, tiempoTotal: 600, tiempoOrador: 45 }, oradoresCola: [], relojDebateState: RELOJ_INICIAL });
const ordenar = (state, comando, payload, at) => reduceDebate(state, { type: 'controlarRelojDebate', payload: { comando, payload }, id: comando, at });

test('a running clock is read from its starting point, also past zero', () => {
  const { relojDebateState } = ordenar(estado(), 'start', { modo: 'GSL' }, T0);
  assert.equal(relojEn(relojDebateState, T0 + 15_000).segundosRestantes, 45);
  assert.equal(relojEn(relojDebateState, T0 + 65_000).segundosRestantes, -5);
});

test('adjust, reset and preset change the time every timer shows', () => {
  let state = ordenar(estado(), 'adjust', { modo: 'GSL', delta: 15 }, T0);
  assert.equal(state.relojDebateState.segundosRestantes, 75);
  state = ordenar(state, 'adjust', { modo: 'GSL', delta: -15 }, T0);
  assert.equal(state.relojDebateState.segundosRestantes, 60);
  state = ordenar(state, 'set_preset', { modo: 'GSL', segundos: 90 }, T0);
  assert.deepEqual([state.relojDebateState.segundosRestantes, state.relojDebateState.tiempoInicial], [90, 90]);
  state = ordenar(ordenar(state, 'start', { modo: 'GSL' }, T0), 'reset', { modo: 'GSL' }, T0 + 20_000);
  assert.deepEqual([state.relojDebateState.segundosRestantes, state.relojDebateState.corriendo], [90, false]);
});

test('the caucus counts the speaker and the total together', () => {
  const reloj = relojEn(ordenar(estado(), 'start', { modo: 'CAUCUS' }, T0).relojDebateState, T0 + 10_000);
  assert.deepEqual([reloj.tiempoOradorSeg, reloj.tiempoTotalSeg, reloj.segundosRestantes], [35, 590, 60]);
});

test('start and stop from two places leave one clock, with no time lost or counted twice', () => {
  let state = ordenar(estado(), 'start', { modo: 'GSL' }, T0);
  state = ordenar(state, 'start', { modo: 'GSL' }, T0 + 4_000); // the Secretariat presses start too
  state = ordenar(state, 'stop', { modo: 'GSL' }, T0 + 10_000);
  assert.equal(relojEn(state.relojDebateState, T0 + 60_000).segundosRestantes, 50, 'a stopped clock stays where it is');
  state = ordenar(state, 'start', { modo: 'GSL' }, T0 + 60_000);
  assert.equal(relojEn(state.relojDebateState, T0 + 65_000).segundosRestantes, 45);
});
