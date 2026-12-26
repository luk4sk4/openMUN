import { segundosRestantes } from '../utils/agendaDebate';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSession } from '../context/SessionContext';
import { RELOJ_INICIAL, relojEn } from '../../backend/luax/src/shared/debate.mjs';

// The committee's clock as it stands now, for the timers on screen. There is one clock (the shared
// relojDebateState: values at a moment and whether it runs) and every timer only draws it, so a
// reload, a background tab or another chair can never leave a timer showing a time of its own.
// modo: 'GSL' or 'CAUCUS'; corriendo is true only while that one is counting.
export function useRelojDebate(modo) {
  return useReloj(useSession().relojDebateState, modo);
}

// Seconds left of the clock of an agenda debate ({ restante, fin }), redrawn while it runs.
export function useRestante(reloj, ventana = window) {
  const [, dibujar] = useState(0);
  const fin = reloj?.fin;
  useEffect(() => {
    if (!fin) return undefined;
    const id = ventana.setInterval(() => dibujar(n => n + 1), 250);
    return () => ventana.clearInterval(id);
  }, [fin, ventana]);
  return reloj ? segundosRestantes(reloj) : 0;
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
let enPantalla = []; // chair timers on screen
let enmiendas = null; // the amendments timer on screen, with a clock of its own: { nombre } of who has the floor
const oyentes = new Set();
const avisar = () => { for (const oyente of oyentes) oyente(); };
const suscribir = (oyente) => {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
};

// Which clock is in use: the one that runs; if none does, the one on screen (as the keyboard shortcuts
// choose it); with none on screen, the one of the debate under way.
const relojEnCurso = (relojDebateState, caucusActivo) => (relojDebateState?.corriendo ? relojDebateState.modo || 'GSL' : caucusActivo?.activo ? 'CAUCUS' : 'GSL');
const elegido = enCurso => enPantalla.find(c => c.modo === enCurso) || enPantalla[0];

// The debate as a chair has it in front: { modo: 'GSL' | 'CAUCUS' | 'ENMIENDAS', orador }.
export function useDebateEnUso() {
  const { relojDebateState, caucusActivo, oradoresCola, oradoresCaucus } = useSession();
  const timers = useSyncExternalStore(suscribir, () => enPantalla);
  const enmienda = useSyncExternalStore(suscribir, () => enmiendas);
  if (!relojDebateState?.corriendo && !timers.length && enmienda) return { modo: 'ENMIENDAS', cola: [], orador: enmienda.nombre ? enmienda : null };
  const modo = elegido(relojEnCurso(relojDebateState, caucusActivo))?.modo ?? relojEnCurso(relojDebateState, caucusActivo);
  const cola = (modo === 'CAUCUS' ? oradoresCaucus : oradoresCola) || [];
  const primero = cola[0];
  return { modo, cola, orador: typeof primero === 'string' ? { nombre: primero } : primero || null };
}

// The mode of the clock that runs while no timer of its own is on screen, or null.
export function useRelojFueraDeVista() {
  const { relojDebateState } = useSession();
  const timers = useSyncExternalStore(suscribir, () => enPantalla);
  const modo = relojDebateState?.corriendo ? relojDebateState.modo || 'GSL' : null;
  return timers.some(c => c.modo === modo) ? null : modo;
}

// The amendments timer says it is on screen and who it has chosen.
export function useCronometroEnmiendas(nombre) {
  useEffect(() => {
    const yo = { nombre };
    enmiendas = yo;
    avisar();
    return () => {
      if (enmiendas !== yo) return;
      enmiendas = null;
      avisar();
    };
  }, [nombre]);
}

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

  const enCurso = relojEnCurso(relojDebateState, caucusActivo);
  const enCursoRef = useRef(enCurso);
  enCursoRef.current = enCurso;
  useEffect(() => {
    const yo = { modo };
    enPantalla = [...enPantalla, yo];
    avisar();
    // One key press is one order, even with several timers on screen: it goes to the clock in use.
    const alPulsar = e => {
      if (elegido(enCursoRef.current) === yo) controlarRelojDebate(ATAJOS[e.type], { modo });
    };
    for (const evento of Object.keys(ATAJOS)) window.addEventListener(evento, alPulsar);
    return () => {
      enPantalla = enPantalla.filter(c => c !== yo);
      avisar();
      for (const evento of Object.keys(ATAJOS)) window.removeEventListener(evento, alPulsar);
    };
  }, [modo, controlarRelojDebate]);

  return reloj;
}
