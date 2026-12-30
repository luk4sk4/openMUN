import React, { useState } from 'react';
import { Download, Eye, EyeOff, Trophy } from 'lucide-react';
import { cambiarPuntuarUi, irAPestana, usePuntuarUi } from '../../hooks/usePuntuarUi';
import { nombreEvaluador, pendientesDe } from '../../utils/puntuacion';
import CountryFlag from '../common/CountryFlag';
import EmptyState from '../common/EmptyState';
import ClasificacionPremios from './ClasificacionPremios';
import Comentarios from './Comentarios';
import CriteriosTicks from './CriteriosTicks';
import Evaluador from './Evaluador';
import Exportar from './Exportar';
import FichaDelegacion from './FichaDelegacion';
import { buscarDelegaciones, usePorEnviar, usePuntuacion } from './usePuntuacion';
import './scoring.css';

const PARTES = ['delegaciones', 'comentarios', 'clasificacion', 'criterios'];

function Fila({ ficha, datos, ocultas, alAbrir }) {
  const { t, calculo, formato } = datos;
  const cifra = n => (ocultas ? '··' : formato.nota(n));
  const quienes = ficha.evaluadores.map(id => nombreEvaluador(calculo, id, t)).join(', ');
  return (
    <li>
      <button type="button" className="pt-fila-delegacion" onClick={() => alAbrir(ficha.id)}>
        <span className="pt-celda-nombre">{ficha.pais && <CountryFlag country={ficha.pais} size="xs" />}<span>{ficha.nombre ?? t('scoring.removedDelegation')}</span></span>
        <b className="pt-celda-final"><span className="pt-solo-lector">{t('scoring.export.final')}: </span>{cifra(ficha.final)}</b>
        <span className="pt-celda" data-titulo={t('scoring.export.rubric')}><span className="pt-solo-lector">{t('scoring.export.rubric')}: </span>{cifra(ficha.rubrica)}</span>
        <span className="pt-celda" data-titulo={t('scoring.ui.participationShort')}><span className="pt-solo-lector">{t('scoring.export.participation')}: </span>{cifra(ficha.participacion)}</span>
        <span className="pt-celda" data-titulo={t('scoring.export.criteria')}><span className="pt-solo-lector">{t('scoring.export.coverage')}: </span>{ficha.criteriosConNota}/{ficha.criteriosQuePesan}</span>
        <span className="pt-celda-texto" title={quienes}>{quienes || '—'}</span>
        <span className="pt-celda-texto">{t('scoring.status.' + ficha.estado)}{ficha.discrepancias.length > 0 && !ocultas && <b className="pt-atencion"> · {t('scoring.ui.discrepancy')}</b>}</span>
      </button>
    </li>
  );
}

function Delegaciones({ datos, alAbrir }) {
  const { t, calculo, yo } = datos;
  const { ocultas } = usePuntuarUi();
  const [filtro, setFiltro] = useState('todas');
  const [orden, setOrden] = useState('lista');
  const [busqueda, setBusqueda] = useState('');
  const mias = pendientesDe(calculo, yo);
  const paperMio = f => f.criterios.find(c => c.id === 'pp').sesiones.some(x => x.notas.some(n => n.a === yo));
  const listas = {
    todas: calculo.delegaciones, sinEvaluar: calculo.delegaciones.filter(f => f.estado === 'sinEvaluar'),
    meFaltan: mias, discrepancia: calculo.delegaciones.filter(f => f.discrepancias.length),
    ...(calculo.criterios.some(c => c.id === 'pp') && { sinPaper: calculo.delegaciones.filter(f => !paperMio(f)) })
  };
  const vistas = [...buscarDelegaciones(listas[filtro] || listas.todas, busqueda)];
  if (orden === 'nota' && !ocultas) vistas.sort((a, b) => (b.final ?? -1) - (a.final ?? -1));
  if (orden === 'nombre') vistas.sort((a, b) => a.nombre.localeCompare(b.nombre));
  const abrir = id => alAbrir(id, vistas.map(f => f.id));
  const { nombresRepetidos, sinDelegacion } = calculo.avisos;
  return <>
    <div className="pt-barra">
      <div className="pt-filtros" role="group" aria-label={t('common.filter')}>
        {Object.keys(listas).map(id => (
          <button key={id} type="button" className="pt-filtro" aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t('scoring.ui.filter_' + id)} <small>{listas[id].length}</small></button>
        ))}
      </div>
      <input type="search" className="pt-buscador" aria-label={t('scoring.ui.search')} placeholder={t('scoring.ui.search')} value={busqueda} onChange={e => setBusqueda(e.target.value)} />
      <select aria-label={t('scoring.ui.sortBy')} value={orden} onChange={e => setOrden(e.target.value)}>
        {['lista', 'nota', 'nombre'].map(id => <option key={id} value={id}>{t('scoring.ui.sort_' + id)}</option>)}
      </select>
    </div>
    {!calculo.evaluadores.length && <p className="pt-aviso">{t('scoring.ui.startHint')}</p>}
    {nombresRepetidos.length > 0 && <p className="pt-aviso">{t('scoring.ui.repeatedNames', { names: nombresRepetidos.join(', ') })}</p>}
    {sinDelegacion.length > 0 && <p className="pt-aviso">{t('scoring.ui.unknownNames', { names: sinDelegacion.join(', ') })}</p>}
    <div className="pt-tabla">
      <div className="pt-tabla-cabecera" aria-hidden="true">
        <span>{t('scoring.export.delegation')}</span><span>{t('scoring.export.final')}</span><span>{t('scoring.export.rubric')}</span><span>{t('scoring.ui.participationShort')}</span>
        <span>{t('scoring.export.criteria')}</span><span>{t('scoring.ui.scoredBy')}</span><span>{t('scoring.export.status')}</span>
      </div>
      <ul>{vistas.map(f => <Fila key={f.id} ficha={f} datos={datos} ocultas={ocultas} alAbrir={abrir} />)}</ul>
      {!vistas.length && <p className="pt-ayuda">{busqueda ? t('scoring.ui.notFound') : t('scoring.ui.filterEmpty')}</p>}
      {calculo.eliminadas.length > 0 && (
        <details>
          <summary>{t('scoring.ui.removedCount', { count: calculo.eliminadas.length })}</summary>
          <ul>{calculo.eliminadas.map(f => <Fila key={f.id} ficha={f} datos={datos} ocultas={ocultas} alAbrir={alAbrir} />)}</ul>
        </details>
      )}
    </div>
  </>;
}

// La puntuación completa: en la pestaña Info y como widget propio.
export default function VistaPuntuacion() {
  const datos = usePuntuacion();
  const { t, calculo, puntuador, avisar, formato, cerrada } = datos;
  const { ocultas } = usePuntuarUi();
  const porEnviar = usePorEnviar();
  const [parte, setParte] = useState('delegaciones');
  const [exportando, setExportando] = useState(false);
  const [abierta, setAbierta] = useState(null); // { id, lista }
  const abrir = (id, lista = calculo.delegaciones.map(f => f.id)) => setAbierta({ id, lista });
  const ficha = abierta && [...calculo.delegaciones, ...calculo.eliminadas].find(f => f.id === abierta.id);
  const vecina = (paso) => {
    const id = abierta.lista[abierta.lista.indexOf(abierta.id) + paso];
    return abierta.lista.includes(abierta.id) && id !== undefined ? () => setAbierta({ ...abierta, id }) : undefined;
  };

  if (calculo.otraVersion) return <div className="pt-vista pt-raiz"><p className="pt-aviso">{t('scoring.errors.version')}</p></div>;
  if (!calculo.delegaciones.length && !calculo.eliminadas.length) {
    return (
      <div className="pt-vista pt-raiz">
        <EmptyState icon={Trophy} title={t('scoring.ui.title')} description={t('scoring.ui.noDelegations')} actionLabel={t('scoring.ui.addDelegations')} onAction={() => irAPestana('COMIENZO')} />
      </div>
    );
  }
  return (
    <div className="pt-vista pt-raiz">
      <header className="pt-barra">
        <div className="pt-pestanas" role="tablist" aria-label={t('scoring.ui.title')}>
          {PARTES.map(id => <button key={id} type="button" role="tab" id={'pt-tab-' + id} aria-controls="pt-parte" aria-selected={parte === id} onClick={() => setParte(id)}>{t('scoring.ui.tab_' + id)}</button>)}
        </div>
        <Evaluador datos={datos} />
        <button type="button" className="pt-boton" aria-pressed={ocultas} onClick={() => cambiarPuntuarUi({ ocultas: !ocultas })}>{ocultas ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />} {t('scoring.ui.hideScores')}</button>
        <button type="button" className="pt-boton" onClick={() => setExportando(true)}><Download size={14} aria-hidden="true" /> {t('scoring.ui.export')}</button>
      </header>
      {cerrada && (
        <div className="pt-aviso pt-linea">
          <p>{t('scoring.ui.closedBy', { name: nombreEvaluador(calculo, cerrada.a, t), date: formato.fecha(cerrada.h) })}</p>
          <button type="button" className="pt-boton" onClick={() => avisar(puntuador.ajustarPuntuacion({ cerrada: null }))}>{t('scoring.ui.reopen')}</button>
        </div>
      )}
      {porEnviar > 0 && <p className="pt-atencion" role="status">{t('scoring.ui.toSend', { count: porEnviar })}</p>}
      <div id="pt-parte" className="pt-parte" role="tabpanel" aria-labelledby={'pt-tab-' + parte}>
        {parte === 'delegaciones' && <Delegaciones datos={datos} alAbrir={abrir} />}
        {parte === 'comentarios' && <Comentarios datos={datos} alAbrir={abrir} />}
        {parte === 'clasificacion' && <ClasificacionPremios datos={datos} alAbrir={abrir} />}
        {parte === 'criterios' && <CriteriosTicks datos={datos} />}
      </div>
      {ficha && <FichaDelegacion key={ficha.id} datos={datos} ficha={ficha} alCerrar={() => setAbierta(null)} alAnterior={vecina(-1)} alSiguiente={vecina(1)} />}
      {exportando && <Exportar datos={datos} alCerrar={() => setExportando(false)} />}
    </div>
  );
}
