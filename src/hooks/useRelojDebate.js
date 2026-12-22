import { useEffect, useRef, useState } from 'react';
import { useSession } from '../context/SessionContext';
import { RELOJ_INICIAL, relojEn } from '../../backend/luax/src/shared/debate.mjs';

// The committee's clock as it stands now, for the timers on screen. There is one clock (the shared
// relojDebateState: values at a moment and whether it runs) and every timer only draws it, so a
// reload, a background tab or another chair can never leave a timer showing a time of its own.
// modo: 'GSL' or 'CAUCUS'; corriendo is true only while that one is counting.
export function useRelojDebate(modo) {
  return useReloj(useSession().relojDebateState, modo);
}

// The same for a clock that does not come from this browser's session (a delegate's room). ventana: the
// window that shows it, since a browser slows down the timers of a page left in the background.
export function useReloj(relojDebateState, modo, ventana = window) {
  const reloj = relojDebateState || RELOJ_INICIAL;
  const corriendo = Boolean(reloj.corriendo) && (reloj.modo || 'GSL') === modo;
  const [, dibujar] = useState(0);

  useEffect(() => {
    if (!corriendo) return;
    let timer;
    const repintar = () => {
      dibujar(n => n + 1);
      // Next drawing right after the shared clock's next whole second.
      const fraccion = (((Date.now() - (reloj.timestamp || 0)) % 1000) + 1000) % 1000;
      timer = ventana.setTimeout(repintar, 1005 - fraccion);
    };
    const alVolver = () => { if (!ventana.document.hidden) { ventana.clearTimeout(timer); repintar(); } };
    repintar();
    ventana.document.addEventListener('visibilitychange', alVolver);
    return () => {
      ventana.clearTimeout(timer);
      ventana.document.removeEventListener('visibilitychange', alVolver);
    };
  }, [corriendo, reloj.timestamp, ventana]);

  return { ...relojEn(reloj, Date.now()), corriendo };
}

const ATAJOS = {
  openmun_hotkey_toggle_timer: 'toggle',
  openmun_hotkey_next_speaker: 'next_speaker',
  openmun_hotkey_reset_timer: 'reset'
};
const enPantalla = []; // chair timers on screen

// A chair's timer: the clock of its mode plus what every chair timer shares. While it counts, the
// debate session stays marked as active; the keyboard shortcuts act on the timer that is on screen.
export function useCronometroMesa(modo) {
  const { controlarRelojDebate, registrarActividadDebate, relojDebateState, caucusActivo } = useSession();
  const reloj = useRelojDebate(modo);

  useEffect(() => {
    if (!reloj.corriendo) return;
    const timer = setInterval(registrarActividadDebate, 60000);
    return () => clearInterval(timer);
  }, [reloj.corriendo, registrarActividadDebate]);

  const enCurso = relojDebateState?.corriendo ? relojDebateState.modo : caucusActivo?.activo ? 'CAUCUS' : 'GSL';
  const enCursoRef = useRef(enCurso);
  enCursoRef.current = enCurso;
  useEffect(() => {
    const yo = { modo };
    enPantalla.push(yo);
    // One key press is one order, even with several timers on screen: it goes to the clock in use.
    const alPulsar = e => {
      const elegido = enPantalla.find(c => c.modo === enCursoRef.current) || enPantalla[0];
      if (elegido === yo) controlarRelojDebate(ATAJOS[e.type], { modo });
    };
    for (const evento of Object.keys(ATAJOS)) window.addEventListener(evento, alPulsar);
    return () => {
      enPantalla.splice(enPantalla.indexOf(yo), 1);
      for (const evento of Object.keys(ATAJOS)) window.removeEventListener(evento, alPulsar);
    };
  }, [modo, controlarRelojDebate]);

  return reloj;
}
