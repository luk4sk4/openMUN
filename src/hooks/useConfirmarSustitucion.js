import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../context/ConfirmContext';
import { useSession } from '../context/SessionContext';
import { contarPuntuacion } from '../utils/contarPuntuacion';

// Antes de abrir un archivo de otro comité, o anterior a la puntuación, que dejaría sin notas el que hay en
// pantalla: se pregunta y, si sigue, se descarga antes un respaldo. nueva: la puntuación que trae el archivo.
export function useConfirmarSustitucion() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { puntuacion, descargarSesionJSON } = useSession();
  return useCallback(async (nueva) => {
    const hay = contarPuntuacion(puntuacion);
    if (!hay.total) return true;
    const trae = contarPuntuacion(nueva);
    const seguir = await confirm({
      title: t('scoring.ui.replaceTitle'), type: 'warning', confirmText: t('scoring.ui.replaceConfirm'), cancelText: t('common.cancel'),
      message: t('scoring.ui.replaceMessage', hay),
      submessage: trae.total ? t('scoring.ui.replaceWith', trae) : t('scoring.ui.replaceWithNothing')
    });
    if (seguir) descargarSesionJSON();
    return Boolean(seguir);
  }, [confirm, descargarSesionJSON, puntuacion, t]);
}
