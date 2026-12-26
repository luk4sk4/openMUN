import { useTranslation } from 'react-i18next';
import { useSession } from '../context/SessionContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import { figuraAusente } from '../utils/paises';

// Las dos colas de oradores ('GSL' y 'DEBATE') como las maneja cualquier pantalla: añadir a quien no
// estaba en el pase de lista lo dice (puede acabar de llegar) y vaciar una cola pregunta antes.
export function useColas() {
  const { t } = useTranslation();
  const confirmar = useConfirm();
  const { addToast } = useToast();
  const { paises, oradoresCola, oradoresCaucus, agregarOrador, agregarOradorCaucus, vaciarOradoresGSL, vaciarOradoresDebate } = useSession();

  const agregar = (pais, destino) => {
    (destino === 'GSL' ? agregarOrador : agregarOradorCaucus)(pais);
    if (figuraAusente(paises, pais.nombre)) addToast(t('timers.addedAbsent', { country: pais.nombre }), 'warning');
  };

  // true si se vació.
  const vaciar = async destino => {
    const gsl = destino === 'GSL';
    const cuantos = (gsl ? oradoresCola : oradoresCaucus).length;
    if (!cuantos || !await confirmar({
      title: t(gsl ? 'timers.clearGslTitle' : 'timers.clearCaucusTitle'),
      message: t('timers.clearListMessage', { count: cuantos }),
      confirmText: t('timers.clearListConfirm'),
      type: 'danger'
    })) return false;
    (gsl ? vaciarOradoresGSL : vaciarOradoresDebate)();
    return true;
  };

  return { agregar, vaciar };
}
