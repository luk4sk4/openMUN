import { useCallback, useEffect, useMemo, useState } from 'react';
import { aplicarPuntuacion, ASIENTO, TOPE_PUNTUACION } from '../../backend/luax/src/shared/puntuacion.mjs';
import liveRoom from '../services/liveRoom';

// Puntuar delegaciones desde este navegador (contrato: docs/PUNTUACION.md).
//
// Las reglas son las compartidas con el servidor: cada orden se comprueba aquí antes de mostrarla y el
// servidor la vuelve a comprobar. Quien entra con perfil puntúa con su nombre, que pone el servidor;
// quien entra con el PIN de Mesa, o trabaja en Local, tiene un «asiento»: un identificador al azar de
// este navegador y el nombre que escriba.

// El asiento es de este navegador, no del comité: ninguna copia lo lleva ni lo cambia (las claves con
// «__» no se importan). «Eliminar sesión» lo borra.
export const CLAVE_ASIENTO = 'openmun__asiento_puntuacion';

const aleatorioHex = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
const nuevoAsiento = () => ({ id: 'm' + aleatorioHex(6), n: '' });
const leerAsiento = () => {
  try {
    const { id, n } = JSON.parse(localStorage.getItem(CLAVE_ASIENTO)) || {};
    if (ASIENTO.test(id)) return { id, n: typeof n === 'string' ? n : '' };
  } catch { /* sin asiento guardado */ }
  return null;
};
const bytes = valor => new TextEncoder().encode(JSON.stringify(valor ?? null)).length;

// despachar y stateRef: los de SessionContext. Cada función devuelve { ok, motivo? }: el motivo es una
// clave de scoring.errors.* (la misma que usa el servidor, más `permiso`).
export function usePuntuador({ despachar, stateRef }) {
  const [asiento, setAsiento] = useState(leerAsiento);
  const [perfil, setPerfil] = useState(() => liveRoom.evaluador || null);
  useEffect(() => liveRoom.subscribe(() => setPerfil(liveRoom.evaluador || null)), []);

  const guardarAsiento = useCallback((nuevo) => {
    try { localStorage.setItem(CLAVE_ASIENTO, JSON.stringify(nuevo)); } catch { /* vale hasta recargar */ }
    setAsiento(nuevo);
    return nuevo;
  }, []);

  useEffect(() => {
    const olvidar = () => {
      if (!leerAsiento()) setAsiento(null);
    };
    window.addEventListener('openmun_session_cleared', olvidar);
    return () => window.removeEventListener('openmun_session_cleared', olvidar);
  }, []);

  const enviar = useCallback((type, payload) => {
    // Quien está en la sala con otro rol (Secretaría, delegación…) no puntúa: el servidor tampoco lo deja.
    if (liveRoom.role !== 'none' && !liveRoom.isChair) return { ok: false, motivo: 'permiso' };
    const suPerfil = liveRoom.evaluador;
    const quien = suPerfil || leerAsiento() || guardarAsiento(asiento || nuevoAsiento());
    const firmar = datos => ({ ...datos, a: quien.id, ...(suPerfil && { an: quien.n }) });
    const { puntuacion: previa, paises } = stateRef.current;
    const datos = firmar(payload);
    const { puntuacion, motivo } = aplicarPuntuacion(previa, { type, payload: datos, at: Date.now() }, { paises });
    if (motivo) return { ok: false, motivo };
    if (puntuacion === previa) return { ok: true };
    const tamano = bytes(puntuacion);
    if (tamano > TOPE_PUNTUACION && tamano > bytes(previa)) return { ok: false, motivo: 'lleno' };
    despachar(type, datos);
    // El nombre que este navegador ya sabe aparece también en un comité donde aún no había puntuado.
    if (!suPerfil && quien.n && puntuacion.evaluadores.some(e => e.id === quien.id && !e.n)) {
      despachar('nombrarEvaluador', firmar({ n: quien.n }));
    }
    return { ok: true };
  }, [asiento, despachar, guardarAsiento, stateRef]);

  return useMemo(() => ({
    // Quién puntúa desde aquí: { id, n, perfil }. n vacío: aún sin nombre («Mesa»).
    evaluador: { ...(perfil || asiento || { id: null, n: '' }), perfil: Boolean(perfil) },

    // Un tick. Devuelve también su id, para «Deshacer». motivo: el de una amonestación. descarta: la
    // referencia de un hecho automático que no se debe contar («moc:<id>»).
    puntuarMarca: (delegacion, tipo, { motivo, descarta } = {}) => {
      const id = aleatorioHex(8);
      const resultado = enviar('puntuarMarca', { id, d: delegacion, t: tipo, h: Date.now() + (liveRoom.luaxClockOffset || 0),
        ...(motivo && { m: motivo }), ...(descarta && { x: descarta }) });
      return resultado.ok ? { ...resultado, id } : resultado;
    },
    quitarMarca: id => enviar('quitarMarca', { id }),

    // nota: de 0 a 10, de medio en medio; null la quita. sesion: inicio de la sesión de debate, 0 sin sesión.
    puntuarNota: (delegacion, sesion, criterio, nota) => enviar('puntuarNota', { d: delegacion, s: sesion, c: criterio, v: nota }),
    // cambios: { comentario?, ausente? }
    anotarHoja: (delegacion, sesion, { comentario, ausente } = {}) => enviar('anotarHoja', { d: delegacion, s: sesion,
      ...(comentario !== undefined && { c: comentario }), ...(ausente !== undefined && { f: Boolean(ausente) }) }),

    // lista: 'criterios' | 'tipos' | 'premios'. Sin id se crea uno. antesDe: id, o null para el final.
    guardarElementoPuntuacion: (lista, id, cambios, antesDe) => {
      const propio = id || 'c' + aleatorioHex(5);
      const resultado = enviar('guardarElementoPuntuacion', { lista, id: propio, cambios, ...(antesDe !== undefined && { antesDe }) });
      return resultado.ok ? { ...resultado, id: propio } : resultado;
    },
    ajustarPuntuacion: cambios => enviar('ajustarPuntuacion', { cambios }),
    // plantilla: { criterios, tipos?, ajustes? }
    aplicarPlantillaPuntuacion: plantilla => enviar('aplicarPlantillaPuntuacion', plantilla),

    nombrarEvaluador: (nombre) => {
      if (liveRoom.evaluador) return { ok: false, motivo: 'perfil' };
      const resultado = enviar('nombrarEvaluador', { n: nombre });
      if (resultado.ok) guardarAsiento({ ...leerAsiento(), n: nombre.trim() });
      return resultado;
    },
    // Otra persona en el mismo ordenador: continuar como un asiento que ya puntuó en este comité, o uno
    // nuevo (sin id). Un perfil no se puede elegir: es de quien entró con su código.
    usarAsiento: (id) => {
      if (liveRoom.evaluador) return { ok: false, motivo: 'perfil' };
      const conocido = id && ASIENTO.test(id) && stateRef.current.puntuacion?.evaluadores?.find(e => e.id === id);
      if (id && !conocido) return { ok: false, motivo: 'evaluador' };
      guardarAsiento(conocido ? { id, n: conocido.n } : nuevoAsiento());
      return { ok: true };
    }
  }), [perfil, asiento, enviar, guardarAsiento, stateRef]);
}
