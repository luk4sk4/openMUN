import { useTranslation } from 'react-i18next';
import { Minus, Plus, RotateCcw, Zap, ZapOff } from 'lucide-react';
import { cantidad, habilidadesDe, situacionesDe } from '../../../backend/luax/src/shared/camara.mjs';

const DE_SIEMPRE = { detenido: 'chamber.arrested', fuera: 'chamber.outOfPlay' };
/** Cómo se llama lo que le ha pasado a un personaje; '' si sigue en juego. */
export function useSituacion(camara) {
  const { t } = useTranslation();
  const nombre = s => s.nombre || t(DE_SIEMPRE[s.id]);
  const situaciones = situacionesDe(camara);
  const de = pais => { const s = pais?.situacion && situaciones.find(x => x.id === pais.situacion); return s ? nombre(s) : ''; };
  return { situaciones, nombre, de };
}

// «1962-10-16» se escribe como una fecha; «Año 10191», tal cual.
function fecha(inicio, idioma) {
  const [, a, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(inicio) || [];
  return a ? new Intl.DateTimeFormat(idioma, { dateStyle: 'long' }).format(new Date(+a, m - 1, +d)) : inicio;
}

// Con qué empieza la historia: la fecha y lo que ha pasado. Lo leen la Mesa y los móviles.
export function Apertura({ camara }) {
  const { t, i18n } = useTranslation();
  if (!camara?.apertura) return null;
  return <details className="camara-apertura"><summary>{camara.inicio ? t('chamber.openingOn', { date: fecha(camara.inicio, i18n.language) }) : t('chamber.opening')}</summary><p>{camara.apertura}</p></details>;
}

// Los poderes de un personaje. Con onGastar los lleva la Mesa; sin él, solo se leen (el móvil de la delegación).
export function Poderes({ pais, onGastar }) {
  const { t } = useTranslation();
  const poderes = habilidadesDe(pais);
  if (!poderes.length) return null;
  return (
    <ul className="camara-poderes">
      {poderes.map((h, i) => {
        const quedan = h.usos - h.gastados;
        const gastado = h.usos > 0 && quedan === 0;
        const estado = !h.usos ? t('chamber.powerAlways') : h.usos === 1 ? t(gastado ? 'chamber.powerUsed' : 'chamber.powerReady') : t('chamber.powerLeft', { left: quedan, total: h.usos });
        const Icono = gastado ? ZapOff : Zap;
        return (
          <li key={i}>
            <p className="camara-poder" data-usado={gastado}>{h.texto}</p>
            {!onGastar ? <small><Icono size={13} aria-hidden="true" />{estado}</small>
              : h.usos === 1 ? <button type="button" className="camara-boton" aria-pressed={gastado} onClick={() => onGastar(i, gastado ? -1 : 1)}><Icono size={13} aria-hidden="true" />{estado}</button>
              : <div className="camara-acciones">
                  <small><Icono size={13} aria-hidden="true" />{estado}</small>
                  {h.usos > 1 && <button type="button" className="camara-boton" disabled={gastado} onClick={() => onGastar(i, 1)}>{t('chamber.powerSpend')}</button>}
                  {h.gastados > 0 && <button type="button" className="camara-boton" onClick={() => onGastar(i, -1)}><RotateCcw size={13} aria-hidden="true" />{t('chamber.powerRestore')}</button>}
                </div>}
          </li>
        );
      })}
    </ul>
  );
}

// Los contadores de un personaje. Con onCambiar, la Mesa los sube y los baja.
export function Recursos({ camara, pais, onCambiar }) {
  const { t } = useTranslation();
  if (!camara?.recursos?.length) return null;
  return (
    <ul className="camara-recursos">
      {camara.recursos.map(r => (
        <li key={r.id}><span>{r.nombre}</span>
          {onCambiar && <button type="button" onClick={() => onCambiar(r.id, -1)} aria-label={t('chamber.resourceLess', { name: r.nombre })}><Minus size={14} aria-hidden="true" /></button>}
          <b>{cantidad(pais.recursos?.[r.id])}</b>
          {onCambiar && <button type="button" onClick={() => onCambiar(r.id, 1)} aria-label={t('chamber.resourceMore', { name: r.nombre })}><Plus size={14} aria-hidden="true" /></button>}
        </li>
      ))}
    </ul>
  );
}
