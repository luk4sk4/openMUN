// The vote count and its rules live with the debate rules the server applies. Here: what only the
// chairs' voting widgets need, kept out of the components so it can be tested.
import { puedeAbstenerse, resultadoVotacion } from '../../backend/luax/src/shared/debate.mjs';

export { puedeAbstenerse, resultadoVotacion };

const porNombre = (a, b) => (a?.nombre || '').localeCompare(b?.nombre || '', 'es', { sensitivity: 'base' });

export const PASE_INICIAL = Object.freeze({ ronda: 1, indice: 0, pasados: Object.freeze([]), terminado: false });

// Who is called in this round: everyone, and in the second round only those who passed. A country
// that votes in the second round stays in `pasados`, so the list never moves under the chair.
export function listaPaseLista(asistentes, { ronda, pasados }) {
  const ordenados = [...asistentes].sort(porNombre);
  return ronda === 1 ? ordenados : ordenados.filter(p => pasados.includes(p.id));
}

// The roll call after the country being called votes or passes (total: countries in this round).
export function avanzarPaseLista(pase, paisId, voto, total) {
  const pasados = voto === 'pasar' && !pase.pasados.includes(paisId) ? [...pase.pasados, paisId] : pase.pasados;
  if (pase.indice < total - 1) return { ...pase, pasados, indice: pase.indice + 1 };
  if (pase.ronda === 1 && pasados.length > 0) return { ronda: 2, indice: 0, pasados, terminado: false };
  return { ...pase, pasados, terminado: true };
}

// A show of hands counts hands, not names: one more takes a delegation that has not voted, never
// one that already did. Against prefers one without a veto (a raised hand must not veto by
// accident) and abstaining takes only one that may abstain. null when nobody is left.
export function delegacionParaMano(asistentes, sesion, voto) {
  const votos = sesion?.votos || {};
  const libres = asistentes.filter(p => !['favor', 'contra', 'abstencion'].includes(votos[p.id]) &&
    (voto !== 'abstencion' || puedeAbstenerse(p, sesion)));
  return (voto === 'contra' && libres.find(p => !p.veto)) || libres[0] || null;
}
