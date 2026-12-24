import React, { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { cambiarPuntuarUi, usePuntuarUi } from '../../hooks/usePuntuarUi';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import WidgetSkeleton from '../skeletons/WidgetSkeleton';
import HistoricoDelegaciones from './HistoricoDelegaciones';

const VistaPuntuacion = lazyWithRetry(() => import('../scoring/VistaPuntuacion'), 'VistaPuntuacion');

// La pestaña Info de la Mesa: lo que ha pasado en el debate, o cómo se puntúa. Secretaría usa solo el
// Histórico, sin este selector: no recibe la puntuación.
export default function HistoricoYPuntuacion(props) {
  const { t } = useTranslation();
  const { vista } = usePuntuarUi();
  return (
    <div className="info-con-puntuacion">
      <div className="info-selector" role="group" aria-label={t('tabs.info')}>
        <button type="button" aria-pressed={vista === 'historico'} onClick={() => cambiarPuntuarUi({ vista: 'historico' })}>{t('scoring.ui.history')}</button>
        <button type="button" aria-pressed={vista === 'puntuacion'} onClick={() => cambiarPuntuarUi({ vista: 'puntuacion' })}>{t('scoring.ui.title')}</button>
      </div>
      <div className="info-contenido">
        {vista === 'puntuacion'
          ? <Suspense fallback={<WidgetSkeleton widgetId="historico_delegaciones" isLight={props.isLight} />}><VistaPuntuacion /></Suspense>
          : <HistoricoDelegaciones />}
      </div>
    </div>
  );
}
