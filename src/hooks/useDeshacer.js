import { useCallback, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { historial } from '../services/historial';

// Undo and redo for a chair: what the button, Ctrl+Z and the command palette share.
export function useDeshacer() {
  const { t } = useTranslation();
  const { deshacer, rehacer } = useSession();
  const { addToast } = useToast();
  const vista = useSyncExternalStore(historial.suscribir, historial.leer);
  const nombrar = useCallback(gesto => {
    const que = t([`undo.actions.${gesto.tipo}`, 'undo.actions.other']);
    return gesto.nombre ? `${que} (${gesto.nombre})` : que;
  }, [t]);

  const hacer = useCallback((orden, clave) => {
    const gesto = orden();
    if (!gesto) return;
    addToast({ id: 'deshacer', duration: 4000, type: gesto.hecho ? 'success' : 'warning',
      title: t(gesto.hecho ? clave : 'undo.changed'), message: nombrar(gesto) });
  }, [addToast, nombrar, t]);

  return {
    puede: vista.deshacer ? nombrar(vista.deshacer) : null,
    puedeRehacer: vista.rehacer ? nombrar(vista.rehacer) : null,
    deshacer: useCallback(() => hacer(deshacer, 'undo.done'), [hacer, deshacer]),
    rehacer: useCallback(() => hacer(rehacer, 'undo.redone'), [hacer, rehacer])
  };
}
