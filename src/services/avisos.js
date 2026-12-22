import { useEffect, useState, useCallback } from 'react';
import conferenceService from './conferenceService.js';

// Avisos de la conferencia: el único tipo de aviso que hay. Llegan a toda la conferencia, a un
// comité o a un rol (en un comité o en todos); el servidor solo manda a cada persona los suyos
// (backend/luax/src/realtime/handlers/notices.js).
//
// Se piden una vez por conferencia y comité, y después se mantienen al día con los avisos que el
// servidor empuja por la conexión de la sesión (luaxGateway → openmun_nuevo_aviso y
// openmun_aviso_desactivado). Sin sondeos: todas las pantallas leen esta misma lista.

const listas = new Map(); // clave → { avisos, cargando, error, oyentes:Set, cargada, turno }
// rol: el de la pantalla, cuya sesión pide la lista (una pestaña puede tener la de Mesa y la de Staff).
const clave = (conferenciaId, comiteId, todos, rol) => `${conferenciaId || ''}|${comiteId || ''}|${todos ? 1 : 0}|${rol || ''}`;

function avisar(entrada) {
  for (const oyente of entrada.oyentes) oyente({ avisos: entrada.avisos, cargando: entrada.cargando, error: entrada.error });
}

async function cargar(k, conferenciaId, comiteId, todos, rol) {
  const entrada = listas.get(k);
  if (!entrada || !conferenciaId) return;
  const turno = entrada.turno = (entrada.turno || 0) + 1; // solo vale la última petición
  entrada.cargando = true;
  avisar(entrada);
  let avisos = null;
  let error = null;
  try {
    const res = await conferenceService.obtenerAvisos(conferenciaId, comiteId, rol, null, todos);
    avisos = Array.isArray(res?.avisos) ? res.avisos : [];
  } catch (err) {
    error = err;
  }
  if (entrada.turno !== turno) return;
  if (avisos) {
    entrada.avisos = avisos;
    entrada.cargada = true;
  }
  entrada.error = error;
  entrada.cargando = false;
  avisar(entrada);
}

// Vuelve a pedir las listas que alguna pantalla está mostrando.
function recargarActivas(cuales = () => true) {
  for (const [k, entrada] of listas) {
    const [conf, comite, todos, rol] = k.split('|');
    if (entrada.oyentes.size && cuales(entrada, conf)) cargar(k, conf, comite || null, todos === '1', rol || null);
  }
}

// Un aviso nuevo o retirado llega a todas las listas de su conferencia.
if (typeof window !== 'undefined') {
  window.addEventListener('openmun_nuevo_aviso', e => {
    const aviso = e.detail;
    if (!aviso?.id) return;
    for (const [k, entrada] of listas) {
      if (!k.startsWith(`${aviso.conferencia_id}|`) || entrada.avisos.some(a => String(a.id) === String(aviso.id))) continue;
      entrada.avisos = [aviso, ...entrada.avisos];
      avisar(entrada);
    }
  });
  window.addEventListener('openmun_aviso_desactivado', e => {
    const id = String(e.detail?.id ?? '');
    if (!id) return;
    for (const [k, entrada] of listas) {
      if (!k.startsWith(`${e.detail.conferencia_id}|`)) continue;
      const todos = k.split('|')[2] === '1';
      entrada.avisos = todos
        ? entrada.avisos.map(a => String(a.id) === id ? { ...a, activo: false } : a)
        : entrada.avisos.filter(a => String(a.id) !== id);
      avisar(entrada);
    }
  });
  // Lo que se envió mientras no había conexión, o con la pestaña dormida, no vuelve a llegar solo.
  window.addEventListener('openmun_conexion_recuperada', () => recargarActivas());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recargarActivas(); });
  // Una lista que se pidió antes de tener sesión.
  window.addEventListener('openmun_sesion_abierta', e =>
    recargarActivas((entrada, conf) => !entrada.cargada && !entrada.cargando && conf === e.detail?.conferenceId));
}

// Apunta un oyente a una lista y la pide si aún no está. Devuelve cómo dejar de escuchar.
export function suscribirAvisos({ conferenciaId, comiteId = null, todos = false, rol = null }, oyente) {
  const k = clave(conferenciaId, comiteId, todos, rol);
  let entrada = listas.get(k);
  if (!entrada) {
    entrada = { avisos: [], cargando: false, error: null, oyentes: new Set(), cargada: false };
    listas.set(k, entrada);
  }
  entrada.oyentes.add(oyente);
  if (!entrada.cargada && !entrada.cargando) cargar(k, conferenciaId, comiteId, todos, rol);
  else oyente({ avisos: entrada.avisos, cargando: entrada.cargando, error: entrada.error });
  return () => { entrada.oyentes.delete(oyente); };
}

// Lista de avisos de una conferencia (y, si se da, del comité de esta persona). todos: también los
// retirados (para la organización).
export function useAvisos({ conferenciaId, comiteId = null, todos = false, rol = null } = {}) {
  const k = clave(conferenciaId, comiteId, todos, rol);
  const [estado, setEstado] = useState(() => {
    const entrada = listas.get(k);
    return { avisos: entrada?.avisos || [], cargando: !entrada?.cargada && !entrada?.error, error: entrada?.error || null };
  });

  useEffect(() => {
    if (!conferenciaId) {
      setEstado({ avisos: [], cargando: false, error: null });
      return undefined;
    }
    return suscribirAvisos({ conferenciaId, comiteId, todos, rol }, setEstado);
  }, [conferenciaId, comiteId, todos, rol]);

  const recargar = useCallback(() => cargar(k, conferenciaId, comiteId, todos, rol), [k, conferenciaId, comiteId, todos, rol]);
  return { ...estado, recargar };
}

// Al cambiar de conferencia o cerrar sesión, se olvidan las listas guardadas.
export function olvidarAvisos() {
  listas.clear();
}
