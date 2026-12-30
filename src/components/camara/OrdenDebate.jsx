import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListOrdered, Pause, Play, SkipForward } from 'lucide-react';
import { useConfirm } from '../../context/ConfirmContext';
import { useSession } from '../../context/SessionContext';
import { useCronometroMesa } from '../../hooks/useRelojDebate';
import { fueraDeJuego } from '../../../backend/luax/src/shared/camara.mjs';
import { turnoDe } from '../../../backend/luax/src/shared/debate.mjs';
import { minutosSegundos } from '../../utils/estadoSala';
import { repartirTiempo } from '../../utils/hemiciclo';
import { votosDe } from '../../utils/votacion';
import CountryFlag from '../common/CountryFlag';
import SinCamara from './SinCamara';
import '../widgets/ControlVotacion.css';

// Las fases del debate de una cámara y el turno de cada grupo con su tiempo. Usa el reloj y la lista de
// oradores de siempre: el proyector y los móviles enseñan lo mismo sin nada más.
export default function OrdenDebate() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { camara, paises, oradoresCola, controlarRelojDebate, iniciarFase, cargarTurnos } = useSession();
  const reloj = useCronometroMesa('GSL');
  const fase = camara?.turnos[camara.fase];
  const [minutos, setMinutos] = useState(null);
  const [modo, setModo] = useState('igual');
  const [orden, setOrden] = useState('mayor');
  if (!camara || !paises.length) return <SinCamara />;

  const hablan = paises.filter(p => !fueraDeJuego(p));
  const conEscanos = hablan.some(p => votosDe(p) !== votosDe(hablan[0]));
  const porGrupo = Number(minutos ?? (fase?.segundos || 300) / 60);
  const valido = porGrupo > 0 && porGrupo <= 120;
  const lista = conEscanos ? [...hablan].sort((a, b) => (orden === 'mayor' ? 1 : -1) * (votosDe(b) - votosDe(a))) : hablan;
  const tiempos = repartirTiempo(lista.map(votosDe), valido ? porGrupo * 60 * lista.length : 0, conEscanos ? modo : 'igual');
  const cargar = async () => {
    if (oradoresCola.length && !await confirm({ title: t('chamber.replaceTurnsTitle'), message: t('chamber.replaceTurns', { count: oradoresCola.length }),
      confirmText: t('chamber.prepareTurns'), cancelText: t('common.cancel'), type: 'warning' })) return;
    cargarTurnos(lista.map((p, i) => ({ nombre: p.nombre, segundos: tiempos[i] })));
  };
  const { tiempoAsignado } = turnoDe(reloj, reloj.timestamp, 'GSL', oradoresCola[0]);
  const quedan = reloj.segundosRestantes;
  const actual = oradoresCola[0];

  return (
    <section className="camara" aria-label={t('sidebar.widgets.orden_debate.title')}>
      <div className="camara-turno">
        <div className="camara-orador">
          {actual ? <><CountryFlag bandera={actual.bandera} nombre={actual.nombre} size="md" /><strong>{actual.nombre}</strong></> : <strong>{fase?.nombre || t('chamber.noTurns')}</strong>}
        </div>
        <div className="camara-reloj" role="timer" data-aviso={quedan < 0 ? 'fuera' : quedan <= 10 ? 'fin' : ''}>{minutosSegundos(quedan)}</div>
        <progress max={Math.max(1, tiempoAsignado || reloj.tiempoInicial)} value={Math.max(0, quedan)} aria-hidden="true" />
        <div className="camara-acciones">
          <button type="button" className="camara-boton is-principal" onClick={() => controlarRelojDebate(reloj.corriendo ? 'stop' : 'start', { modo: 'GSL' })}>
            {reloj.corriendo ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{t(reloj.corriendo ? 'timers.pause' : 'timers.start')}</button>
          <button type="button" className="camara-boton" disabled={!actual} onClick={() => controlarRelojDebate('next_speaker', { modo: 'GSL' })}><SkipForward size={14} aria-hidden="true" />{t('chamber.nextTurn')}</button>
        </div>
      </div>
      <div className="camara-cuerpo">
        {camara.turnos.length > 0 && (
          <div>
            <h3 className="camara-titulo">{t('chamber.phases')}</h3>
            <ol className="camara-fases">
              {camara.turnos.map((turno, i) => (
                <li key={`${turno.nombre}-${i}`}>
                  <button type="button" aria-current={i === camara.fase ? 'step' : undefined} onClick={() => { setMinutos(null); iniciarFase(i); }}>
                    <span>{turno.nombre}</span><b>{turno.segundos ? minutosSegundos(turno.segundos) : turno.nota || t('chamber.noLimit')}</b>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
        <div>
          <h3 className="camara-titulo">{t('chamber.turns')}</h3>
          <div className="camara-reparto">
            <label><span>{t('chamber.minutesEach')}</span>
              <input type="number" inputMode="decimal" min="0.5" max="120" step="0.5" value={minutos ?? porGrupo} aria-invalid={!valido} onChange={e => setMinutos(e.target.value)} /></label>
            {conEscanos && <>
              <div className="vote-rules-options" role="group" aria-label={t('chamber.share')}>
                {['igual', 'escanos'].map(m => <button key={m} type="button" aria-pressed={modo === m} onClick={() => setModo(m)}>{t(m === 'igual' ? 'chamber.shareEqual' : 'chamber.shareSeats')}</button>)}
              </div>
              <div className="vote-rules-options" role="group" aria-label={t('chamber.order')}>
                {['mayor', 'menor'].map(o => <button key={o} type="button" aria-pressed={orden === o} onClick={() => setOrden(o)}>{t(o === 'mayor' ? 'chamber.largestFirst' : 'chamber.smallestFirst')}</button>)}
              </div>
            </>}
          </div>
          {!valido && <p className="camara-error" role="alert">{t('chamber.minutesRange')}</p>}
          <ol className="camara-turnos">
            {lista.map((p, i) => <li key={p.id}><CountryFlag country={p} bandera={p.bandera} nombre={p.nombre} size="sm" /><span>{p.nombre}</span><b>{minutosSegundos(tiempos[i])}</b></li>)}
          </ol>
          <button type="button" className="camara-boton" disabled={!valido} onClick={cargar}><ListOrdered size={14} aria-hidden="true" />{t('chamber.prepareTurns')}</button>
        </div>
      </div>
    </section>
  );
}
