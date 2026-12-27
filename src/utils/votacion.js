// The vote count and its rules live with the debate rules the server applies. Here: what only the
// chairs' voting widgets need.
import { admiteAbstencion, avanzarPaseLista, esSustantiva, listaPaseLista, mayoriasDe, MAX_VOTOS, PASE_INICIAL, puedeAbstenerse, puedeVotar, resultadoVotacion, soloObserva, sumaVotos, VOTACION_INICIAL, votosDe } from '../../backend/luax/src/shared/debate.mjs';

export { admiteAbstencion, avanzarPaseLista, esSustantiva, listaPaseLista, mayoriasDe, MAX_VOTOS, PASE_INICIAL, puedeAbstenerse, puedeVotar, resultadoVotacion, soloObserva, sumaVotos, VOTACION_INICIAL, votosDe };

export const estaEnSala = pais => pais?.estatus === 'Presente' || pais?.estatus === 'Presente y Votando';
