// What is happening in the room, from the committee's shared state: read by the room screen and by
// the delegate's status line, so both always say the same.
import { admiteAbstencion, puedeVotar, RELOJ_INICIAL, resultadoVotacion, turnoDe } from '../../backend/luax/src/shared/debate.mjs';
import { listaPaseLista } from './votacion.js';

const lista = value => (Array.isArray(value) ? value : []).map(o => (typeof o === 'string' ? { nombre: o } : o)).filter(o => o?.nombre);
const igual = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

// Who the roll call is calling, or null when there is none.
function llamada(paises, sesion) {
  const { pase, cerrada } = sesion;
  if (!pase || pase.terminado || cerrada) return null;
  const ronda = listaPaseLista(paises.filter(p => puedeVotar(p, sesion)), pase);
  return ronda[pase.indice] || ronda.at(-1) || null;
}

// A caucus without speaking turns (unmoderated, consultation, a custom one with only a total) counts one
// time, the total. Every screen asks here, so the chair, the projector and the delegates show the same.
export function sinTurnos(caucus) {
  const tipo = String(caucus?.tipo ?? '');
  return tipo === 'Caucus No Moderado' || tipo.includes('Consulta General') || Boolean(caucus?.personalizada && !caucus.tiempoOrador);
}
export const cuentaAtras = (modo, caucus, reloj) => (modo !== 'CAUCUS' ? reloj.segundosRestantes : sinTurnos(caucus) ? reloj.tiempoTotalSeg : reloj.tiempoOradorSeg);

// The debate on a point of the agenda, while a delegation has the floor in it or it is being voted.
function debateDeAgenda(agendaSesion) {
  const punto = (agendaSesion?.temasPropuestos || []).find(({ debate } = {}) => debate?.fase === 'votacion' || (debate?.fase === 'debate' && debate.turnoActivo));
  if (!punto) return null;
  const { fase, turnos, turnoActivo, reloj, favor, contra } = punto.debate;
  return { titulo: punto.titulo, fase, reloj, favor, contra, orador: fase === 'debate' ? (turnos || []).find(turno => turno.id === turnoActivo) || null : null };
}

// conResultado: the vote has just been closed and its result is still being shown.
export function resumenSala(state, conResultado = false) {
  const { tipoSesion = 'formal', caucusActivo, relojDebateState, votacionSesion, agendaSesion } = state || {};
  const paises = lista(state?.paises);
  const reloj = { ...RELOJ_INICIAL, ...relojDebateState };
  // The clock that runs or, when none does, the one of the debate in progress.
  const modo = reloj.corriendo ? reloj.modo : caucusActivo?.activo ? 'CAUCUS' : 'GSL';
  const caucus = modo === 'CAUCUS';
  const libre = caucus && sinTurnos(caucusActivo);
  const cola = libre ? [] : lista(caucus ? state?.oradoresCaucus : state?.oradoresCola);
  const agenda = reloj.corriendo ? null : debateDeAgenda(agendaSesion);
  return {
    escena: tipoSesion === 'receso' ? 'receso' : (tipoSesion === 'votacion' || conResultado) && votacionSesion?.asunto ? 'votacion' : agenda ? 'agenda' : 'debate',
    agenda,
    comite: state?.nombreComite || '',
    tema: (caucus && caucusActivo?.tema) || agendaSesion?.temaActual || '',
    presentes: paises.filter(p => p.estatus === 'Presente' || p.estatus === 'Presente y Votando').length,
    total: paises.length,
    modo, reloj, cola, libre,
    orador: cola[0] || null,
    votacion: votacionSesion?.asunto ? { ...resultadoVotacion(paises, votacionSesion), asunto: votacionSesion.asunto, enTurno: llamada(paises, votacionSesion), conAbstencion: admiteAbstencion(votacionSesion) } : null
  };
}

// Whether the first of a list ('GSL' or 'CAUCUS') already has the floor: their clock runs or has counted
// something. Until then they are only the one whose turn it is.
export function haEmpezado(reloj, modo, orador) {
  if (!reloj || !orador) return false;
  return Boolean(reloj.corriendo && (reloj.modo || 'GSL') === modo) || turnoDe(reloj, reloj.timestamp, modo, orador).tiempoHablado > 0;
}

// A delegation's place in the queue: 0 it has the floor, 1 it is next, n; null when it is not in it.
export function puestoEnCola(cola, pais) {
  const i = pais ? lista(cola).findIndex(o => igual(o.nombre, pais)) : -1;
  return i < 0 ? null : i;
}

export function minutosSegundos(segundos) {
  const s = Math.abs(Math.trunc(segundos) || 0);
  return `${segundos < 0 ? '-' : ''}${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
