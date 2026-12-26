import { useSyncExternalStore } from 'react';

// Los turnos para explicar el voto («con derechos») son de la votación, no del panel que los enseña: quién
// ha hablado, a quién le toca y su reloj son los mismos en Votación, en Enmiendas y en la mesa privada.
const DURACION = 60;
const nuevo = (ronda, duracion = DURACION) => ({ ronda, duracion, restante: duracion, fin: null, turno: null, hechos: [], avisado: false });

let estado = nuevo(null);
const oyentes = new Set();
const avisar = cambio => {
  estado = { ...estado, ...cambio };
  oyentes.forEach(oyente => oyente());
};
const suscribir = oyente => {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
};

export function useTurnosDerechos(ronda) {
  const actual = useSyncExternalStore(suscribir, () => estado);
  return {
    ...(actual.ronda === ronda ? actual : nuevo(ronda, actual.duracion)),
    cambiar: cambio => avisar({ ...(estado.ronda === ronda ? {} : nuevo(ronda, estado.duracion)), ...cambio }),
    // true solo para el primero que lo pide: con dos paneles abiertos, la alarma suena una vez.
    avisarFin: () => {
      if (estado.ronda !== ronda || estado.avisado) return false;
      estado = { ...estado, avisado: true };
      return true;
    }
  };
}
