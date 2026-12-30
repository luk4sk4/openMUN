import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe2 } from 'lucide-react';
import CountryFlag from '../common/CountryFlag';
import EmptyState from '../common/EmptyState';
import ColaOradores from './ColaOradores';

const enSala = pais => pais.estatus === 'Presente' || pais.estatus === 'Presente y Votando';

// «Sala» en la consola de Staff: las listas y la asistencia tal y como las lleva la Mesa. No se edita
// nada (el servidor solo se lo acepta a la Mesa); quién habla y su reloj van arriba, en RoomStatus.
export default function MonitorSala({ paises, oradoresGSL, oradoresCaucus, caucusActivo }) {
  const { t } = useTranslation();
  if (!paises.length) return <EmptyState icon={Globe2} title={t('flow.waitingTitle')} description={t('flow.waitingDesc')} />;
  const caucus = Boolean(caucusActivo?.activo);
  const presentes = paises.filter(enSala);
  const ausentes = paises.filter(pais => !enSala(pais));
  return (
    <>
      <p className="mesa-ayuda">{t('views.staff.readOnlyDebate')}</p>
      <div className="mesa-colas" style={{ marginTop: '12px' }}>
        <ColaOradores titulo={t('mesaPrivada.generalList')} vacia={t('ui.gslListEmpty')} oradores={oradoresGSL} enTurno={!caucus} />
        {(caucus || oradoresCaucus.length > 0) && (
          <ColaOradores titulo={t('mesaPrivada.caucus')} vacia={t('ui.noCaucusSpeakers')} oradores={oradoresCaucus} enTurno={caucus}
            detalle={caucus ? [t('agenda.active'), caucusActivo.tema].filter(Boolean).join(' · ') : t('ui.inactive')} />
        )}
        {[['views.staff.inRoom', presentes], ['views.staff.away', ausentes]].map(([titulo, lista]) => (
          <section key={titulo} className="mesa-tarjeta" aria-label={t(titulo)}>
            <h2 className="mesa-tarjeta-titulo">{t(titulo)} <span>({lista.length})</span></h2>
            <ul className="mesa-cola mesa-cola-fija">
              {lista.map(pais => (
                <li key={pais.id || pais.nombre}>
                  <CountryFlag bandera={pais.bandera} nombre={pais.nombre} size="sm" />
                  <span className="mesa-nombre" title={pais.nombre}>{pais.nombre}</span>
                  {pais.estatus === 'Presente y Votando' && <span className="mesa-ayuda">{t('sessionValues.Presente y Votando')}</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
