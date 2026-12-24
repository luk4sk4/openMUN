import React, { useState } from 'react';
import { useConfirm } from '../../context/ConfirmContext';
import { nombreElemento, nombreEvaluador, pendientesDe, proponerPremios } from '../../utils/puntuacion';
import { usePuntuarUi } from '../../hooks/usePuntuarUi';

function Premio({ datos, premio, propuesta }) {
  const { t, calculo, puntuador, avisar, cerrada } = datos;
  const [cambiando, setCambiando] = useState(false);
  const [elegida, setElegida] = useState('');
  const [motivo, setMotivo] = useState('');
  const nombre = nombreElemento('premios', premio, t);
  const deId = id => calculo.delegaciones.find(f => f.id === id)?.nombre ?? t('scoring.removedDelegation');
  const criterio = premio.c && calculo.criterios.find(c => c.id === premio.c);
  const { decidido } = propuesta;
  const guardar = (cambios) => {
    if (avisar(puntuador.guardarElementoPuntuacion('premios', premio.id, cambios))) setCambiando(false);
  };
  const abrir = () => { setElegida(decidido || propuesta.propuesta || ''); setMotivo(premio.m || ''); setCambiando(true); };
  let texto;
  if (decidido === '') texto = t('scoring.ui.awardVoid');
  else if (decidido) texto = deId(decidido);
  else if (propuesta.empate.length) texto = t('scoring.ui.awardTie', { names: propuesta.empate.slice(0, 5).map(deId).join(', ') + (propuesta.empate.length > 5 ? ` (+${propuesta.empate.length - 5})` : '') });
  else texto = propuesta.propuesta ? t('scoring.ui.awardProposal', { name: deId(propuesta.propuesta) }) : t('scoring.ui.awardNobody');
  return (
    <li className="pt-premio" data-premio={premio.id}>
      <div>
        <h4>{nombre}{criterio && <small className="pt-tenue"> · {nombreElemento('criterios', criterio, t)}</small>}</h4>
        <p className={decidido ? 'pt-concedido' : undefined}>{texto}</p>
        {premio.m && decidido !== undefined && <p className="pt-tenue">{premio.m}</p>}
        {propuesta.eliminada && <p className="pt-atencion">{t('scoring.ui.awardRemoved')}</p>}
        {!propuesta.coincide && !propuesta.eliminada && <p className="pt-atencion">{t('scoring.ui.awardChanged')}</p>}
      </div>
      {!cerrada && !cambiando && (
        <div className="pt-fila">
          {decidido === undefined && propuesta.propuesta && <button type="button" className="pt-boton pt-principal" onClick={() => guardar({ d: propuesta.propuesta })}>{t('scoring.ui.accept')}</button>}
          <button type="button" className="pt-boton" onClick={abrir}>{decidido || propuesta.propuesta ? t('scoring.ui.change') : t('scoring.ui.choose')}</button>
          {decidido !== '' && <button type="button" className="pt-boton" onClick={() => guardar({ d: '', m: null })}>{t('scoring.ui.leaveVoid')}</button>}
          {decidido !== undefined && <button type="button" className="pt-boton" onClick={() => guardar({ d: null, m: null })}>{t('scoring.ui.undecide')}</button>}
        </div>
      )}
      {cambiando && (
        <form className="pt-aviso" onSubmit={(e) => { e.preventDefault(); guardar({ d: elegida, m: motivo.trim() || null }); }}>
          <label className="pt-campo"><span>{t('scoring.export.delegation')}</span>
            <select value={elegida} onChange={e => setElegida(e.target.value)} required>
              <option value="">{t('scoring.ui.choose')}</option>
              {[...calculo.delegaciones].sort((a, b) => a.nombre.localeCompare(b.nombre)).map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </select>
          </label>
          <label className="pt-campo"><span>{t('scoring.ui.reasonOptional')}</span><input value={motivo} maxLength={200} onChange={e => setMotivo(e.target.value)} /></label>
          <div className="pt-fila">
            <button type="submit" className="pt-boton pt-principal" disabled={!elegida}>{t('scoring.ui.award')}</button>
            <button type="button" className="pt-boton" onClick={() => setCambiando(false)}>{t('common.cancel')}</button>
          </div>
        </form>
      )}
    </li>
  );
}

export default function ClasificacionPremios({ datos, alAbrir }) {
  const { t, calculo, puntuador, avisar, formato, cerrada, yo } = datos;
  const { ocultas } = usePuntuarUi();
  const confirm = useConfirm();
  const propuestas = proponerPremios(calculo);
  const fuera = calculo.delegaciones.filter(f => !f.clasifica);
  const misPendientes = pendientesDe(calculo, yo).length;
  const fichas = new Map(calculo.delegaciones.map(f => [f.id, f]));
  const cerrar = async () => {
    const ok = await confirm({
      title: t('scoring.ui.closeTitle'), type: 'warning', confirmText: t('scoring.ui.close'), cancelText: t('common.cancel'),
      message: fuera.length ? t('scoring.ui.closePending', { count: fuera.length }) : t('scoring.ui.closeReady'), submessage: t('scoring.ui.closeQuestion')
    });
    if (ok) avisar(puntuador.ajustarPuntuacion({ cerrada: true }));
  };
  if (ocultas) return <p className="pt-aviso">{t('scoring.ui.hiddenNote')}</p>;
  return (
    <div className="pt-dos">
      <section>
        <h3>{t('scoring.ui.ranking')}</h3>
        {!calculo.clasificacion.length && <p className="pt-ayuda">{t(calculo.sinPesos ? 'scoring.ui.noWeights' : 'scoring.ui.rankingEmpty')}</p>}
        <ol className="pt-clasificacion">
          {calculo.clasificacion.map(c => (
            <li key={c.id}>
              <button type="button" onClick={() => alAbrir(c.id)}>
                <b className="pt-puesto">{c.puesto}{c.empate ? '=' : ''}</b>
                <span>{c.nombre}{c.empate && <small className="pt-atencion"> · {t('scoring.ui.tie')}</small>}
                  {fichas.get(c.id).estado === 'incompleta' && <small className="pt-tenue"> · {t('scoring.ui.criteriaDone', { n: fichas.get(c.id).criteriosConNota, total: fichas.get(c.id).criteriosQuePesan })}</small>}</span>
                <b>{formato.nota(c.final)}</b>
              </button>
            </li>
          ))}
        </ol>
      </section>
      <div>
        <section>
          <h3>{t('scoring.ui.awardsTitle')}</h3>
          <p className="pt-ayuda">{t('scoring.ui.awardsNote')}</p>
          <ul className="pt-premios">
            {propuestas.map(propuesta => <Premio key={propuesta.id} datos={datos} propuesta={propuesta} premio={calculo.premios.find(p => p.id === propuesta.id)} />)}
          </ul>
        </section>
        <section>
          <h3>{t('scoring.ui.pendingTitle')} <span className="pt-tenue">{fuera.length}</span></h3>
          {!fuera.length ? <p className="pt-ayuda">{t('scoring.ui.pendingNone')}</p> : (
            <details open={fuera.length <= 12}>
              <summary>{t('scoring.ui.pendingCount', { count: fuera.length })}</summary>
              <div className="pt-fila">
                {fuera.map(f => <button key={f.id} type="button" className="pt-boton pt-corta" title={f.nombre} onClick={() => alAbrir(f.id)}>{f.nombre}{f.estado === 'provisional' ? ` · ${t('scoring.status.provisional')}` : ''}</button>)}
              </div>
            </details>
          )}
          {misPendientes > 0 && fuera.length !== misPendientes && <p className="pt-ayuda">{t('scoring.ui.myPending', { count: misPendientes })}</p>}
        </section>
        <section>
          {cerrada ? <>
            <p className="pt-ayuda">{t('scoring.ui.closedBy', { name: nombreEvaluador(calculo, cerrada.a, t), date: formato.fecha(cerrada.h) })}</p>
          </> : <>
            <button type="button" className="pt-boton" disabled={!calculo.clasificacion.length} onClick={cerrar}>{t('scoring.ui.close')}</button>
            <p className="pt-ayuda">{t('scoring.ui.closeNote')}</p>
          </>}
        </section>
      </div>
    </div>
  );
}
