import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { claveHoja } from '../../../backend/luax/src/shared/puntuacion.mjs';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import liveRoom from '../../services/liveRoom';
import { dePuntuar, pendientesDeEnviar } from '../../services/colaPuntuacion';
import { calcularPuntuacion } from '../../utils/puntuacion';
import { filtrarDelegaciones } from '../../utils/paises';

const DE_LA_SESION = ['paises', 'puntuacion', 'registroIntervenciones', 'historicoMociones', 'mociones', 'historicoEnmiendas', 'enmiendasSesion', 'agendaSesion'];

// El panel rápido y la vista completa pueden estar a la vez: el cálculo se hace una vez para los dos.
let ultimo = { datos: null, calculo: null };
function calcularUnaVez(datos) {
  if (!ultimo.datos || datos.some((dato, i) => dato !== ultimo.datos[i])) {
    ultimo = { datos, calculo: calcularPuntuacion(Object.fromEntries(DE_LA_SESION.map((clave, i) => [clave, datos[i]]))) };
  }
  return ultimo.calculo;
}

export function usePuntuacion() {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const { addToast } = useToast();
  const { puntuacion, puntuador } = session;
  const calculo = calcularUnaVez(DE_LA_SESION.map(clave => session[clave]));
  const sesionActual = calculo.sesiones.findLast(inicio => inicio <= Date.now()) ?? 0;
  const idioma = i18n.resolvedLanguage;

  // Lo que devuelve cada función del puntuador: si no se ha podido, se dice por qué.
  const avisar = useCallback((resultado) => {
    if (!resultado.ok) addToast({ id: 'puntuar_error', type: 'error', title: t('scoring.ui.notSaved'), message: t('scoring.errors.' + resultado.motivo) });
    return resultado.ok;
  }, [addToast, t]);

  const formato = useMemo(() => {
    const dos = new Intl.NumberFormat(idioma, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const libre = new Intl.NumberFormat(idioma, { maximumFractionDigits: 2 });
    return {
      nota: n => (n === null || n === undefined ? '—' : dos.format(n)), // 7,16
      numero: n => (n === null || n === undefined ? '—' : libre.format(n)), // 7,5
      hora: ms => new Date(ms).toLocaleTimeString(idioma, { hour: '2-digit', minute: '2-digit' }),
      fecha: ms => new Date(ms).toLocaleString(idioma, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    };
  }, [idioma]);

  const nombreSesion = (s) => {
    const n = calculo.sesiones.indexOf(s);
    return n === -1 ? t('scoring.noSession') : t('scoring.sessionNumber', { n: n + 1 });
  };
  const origenComentario = s => (s ? nombreSesion(s) : t('scoring.generalComment'));
  return { t, session, puntuacion, puntuador, calculo, sesionActual, avisar, formato, nombreSesion, origenComentario, yo: puntuador.evaluador.id, cerrada: calculo.ajustes.cerrada };
}

// Lo que un evaluador ha apuntado de una delegación en una sesión: { v: [[criterio, nota]], c?, f? }, o null.
export const parteDe = (puntuacion, delegacion, evaluador, sesion) =>
  (evaluador && puntuacion?.hojas?.[claveHoja(delegacion, evaluador)]?.s.find(parte => parte.s === sesion)) || null;

// Cambios de puntuación que aún no han llegado al servidor: sin conexión, en cola, o hechos en Local en un
// comité que está en el servidor.
const enCola = () => (liveRoom.socket ? (liveRoom.luaxQueue || []).filter(({ message }) => dePuntuar(message)).length : pendientesDeEnviar());
export function usePorEnviar() {
  const [n, setN] = useState(enCola);
  useEffect(() => {
    const reloj = setInterval(() => setN(enCola()), 1000);
    return () => clearInterval(reloj);
  }, []);
  return n;
}

// «Côte d'Ivoire» se encuentra con «cote d».
export const sinAcentos = texto => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export const buscarDelegaciones = (fichas, consulta) => filtrarDelegaciones(fichas, consulta, f => [f.pais?.equipo]);

// Con el ratón o el dedo un botón no se queda el foco: si no, Espacio (el reloj) pondría otro tick.
export function sinFocoAlPulsar(e) {
  if (!e.target.closest?.('button')) return;
  e.preventDefault();
  if (!e.currentTarget.contains(document.activeElement)) e.currentTarget.focus({ preventScroll: true });
}
