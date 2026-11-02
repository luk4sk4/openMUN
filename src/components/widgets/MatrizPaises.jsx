import React, { useState } from 'react';
import {
  Crown,
  Search,
  Users,
  Play,
  Sparkles,
  RotateCcw,
  ArrowUpDown,
  GripVertical,
  MoreHorizontal,
  Check,
  Plus,
  ArrowLeft
} from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import CountryFlag from '../common/CountryFlag';
import EditarPaisModal from '../modals/EditarPaisModal';
import EmptyState from '../common/EmptyState';
import VirtualizedList from '../common/VirtualizedList';
import ImportarPaises from './ImportarPaises';
import { useTranslation } from 'react-i18next';

const MatrizPaises = () => {
  const { t } = useTranslation();
  const {
    paises,
    cambiarEstatusPais,
    actualizarPais,
    eliminarPais,
    resetearAsistencia,
    toggleVetoPais,
    ordenarPaisesAlfabetico,
    reordenarPaises
  } = useSession();

  const [busqueda, setBusqueda] = useState('');
  const [filtroEstatus, setFiltroEstatus] = useState('TODOS');
  const [filtroEquipo, setFiltroEquipo] = useState('TODOS');
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [paisAEditar, setPaisAEditar] = useState(null);
  const [mostrarImportacion, setMostrarImportacion] = useState(false);

  // Estado para Roll Call Nominal de Asistencia
  const [modoRollCall, setModoRollCall] = useState(false);
  const [rondaRollCall, setRondaRollCall] = useState(1);
  const [indiceRollCall, setIndiceRollCall] = useState(0);
  const [paisesPasados, setPaisesPasados] = useState([]);

  const totalPaises = paises.length;
  const presentes = paises.filter(p => p.estatus === 'Presente').length;
  const presentesYVotando = paises.filter(p => p.estatus === 'Presente y Votando').length;
  const ausentes = paises.filter(p => p.estatus === 'Ausente').length;
  const totalConVeto = paises.filter(p => p.veto).length;

  const listaPaisesRondaRollCall = React.useMemo(() => {
    const todosOrdenados = [...paises].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    if (rondaRollCall === 1) return todosOrdenados;
    return todosOrdenados.filter(p => paisesPasados.includes(p.id));
  }, [paises, rondaRollCall, paisesPasados]);

  const paisActualRollCall = listaPaisesRondaRollCall[indiceRollCall] || null;

  const toggleModoRollCall = () => {
    if (!modoRollCall) {
      setModoRollCall(true);
      setRondaRollCall(1);
      setIndiceRollCall(0);
      setPaisesPasados([]);
    } else {
      setModoRollCall(false);
    }
  };

  const registrarYAvanzarRollCall = estatus => {
    if (!paisActualRollCall) return;

    let nuevosPasados = paisesPasados;
    if (estatus === 'pasar') {
      if (!paisesPasados.includes(paisActualRollCall.id)) {
        nuevosPasados = [...paisesPasados, paisActualRollCall.id];
        setPaisesPasados(nuevosPasados);
      }
    } else {
      cambiarEstatusPais(paisActualRollCall.id, estatus);
    }

    if (indiceRollCall < listaPaisesRondaRollCall.length - 1) {
      setIndiceRollCall(prev => prev + 1);
    } else if (rondaRollCall === 1 && nuevosPasados.length > 0) {
      setRondaRollCall(2);
      setIndiceRollCall(0);
    } else {
      setModoRollCall(false);
    }
  };

  const listaEquipos = React.useMemo(() => {
    const s = new Set();
    paises.forEach(p => {
      if (p.equipo && p.equipo.trim()) s.add(p.equipo.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'));
  }, [paises]);

  const paisesFiltrados = React.useMemo(() => {
    return paises.filter(p => {
      const q = busqueda.toLowerCase().trim();
      const coincideTexto = !q || p.nombre.toLowerCase().includes(q) || (p.equipo && p.equipo.toLowerCase().includes(q));
      if (!coincideTexto) return false;
      if (filtroEstatus === 'VETO' && !p.veto) return false;
      if (filtroEstatus !== 'TODOS' && filtroEstatus !== 'VETO' && p.estatus !== filtroEstatus) return false;
      if (filtroEquipo !== 'TODOS' && (p.equipo || '').trim() !== filtroEquipo) return false;
      return true;
    });
  }, [paises, busqueda, filtroEstatus, filtroEquipo]);

  const renderPaisItem = (p, index) => {
    const isDragging = draggedIndex === index;
    const isDragOver = dragOverIndex === index;

    return (
      <div
        key={p.id}
        draggable
        onDragStart={() => setDraggedIndex(index)}
        onDragOver={e => {
          e.preventDefault();
          if (dragOverIndex !== index) setDragOverIndex(index);
        }}
        onDrop={() => {
          if (draggedIndex !== null && dragOverIndex !== null && draggedIndex !== dragOverIndex) {
            const fromOriginal = paises.findIndex(item => item.id === paisesFiltrados[draggedIndex].id);
            const toOriginal = paises.findIndex(item => item.id === paisesFiltrados[dragOverIndex].id);
            if (fromOriginal !== -1 && toOriginal !== -1) {
              reordenarPaises(fromOriginal, toOriginal);
            }
          }
          setDraggedIndex(null);
          setDragOverIndex(null);
        }}
        onDragEnd={() => {
          setDraggedIndex(null);
          setDragOverIndex(null);
        }}
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(140px, 1.35fr) minmax(85px, 0.65fr) auto 28px',
          alignItems: 'center',
          gap: '0.5rem',
          minHeight: '42px',
          padding: '0.35rem 0.65rem',
          borderBottom: '0.5px solid var(--hairline)',
          backgroundColor: isDragOver
            ? 'color-mix(in srgb, var(--btn-bg) 10%, transparent)'
            : 'transparent',
          fontSize: '0.8125rem',
          opacity: isDragging ? 0.45 : 1,
          transition: 'background-color 150ms var(--ease-out-strong)'
        }}
      >
        {/* Columna 1: Grip + Bandera + Nombre + Equipo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <GripVertical
            size={13}
            style={{ color: 'var(--ink-8)', cursor: 'grab', flexShrink: 0 }}
            title="Arrastrar para reordenar"
          />
          <div
            onClick={() => setPaisAEditar(p)}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0 }}
          >
            <CountryFlag bandera={p.bandera} nombre={p.nombre} size="md" />
          </div>
          <span
            onClick={() => setPaisAEditar(p)}
            style={{
              fontWeight: 500,
              color: 'var(--ink-12)',
              cursor: 'pointer',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
            title={p.nombre}
          >
            {p.nombre}
          </span>
          {p.equipo && (
            <span
              title={`Equipo: ${p.equipo}`}
              style={{
                fontSize: '0.68rem',
                padding: '1px 6px',
                borderRadius: '9999px',
                backgroundColor: 'var(--surface-well)',
                color: 'var(--ink-10)',
                fontWeight: 500,
                maxWidth: '100px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              {p.equipo}
            </span>
          )}
        </div>

        {/* Columna 2: Derecho a Veto */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => toggleVetoPais(p.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              height: '22px',
              padding: p.veto ? '0 0.5rem' : '0 0.25rem',
              borderRadius: '9999px',
              border: 'none',
              backgroundColor: p.veto ? 'var(--accent-gold-tint)' : 'transparent',
              color: p.veto ? 'var(--accent-gold)' : 'var(--ink-8)',
              fontSize: '0.7rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
            title={p.veto ? 'Quitar derecho a Veto (P5)' : 'Asignar derecho a Veto (P5)'}
          >
            {p.veto ? (
              <>
                <Crown size={11} fill="currentColor" />
                <span>Veto</span>
              </>
            ) : (
              <span>—</span>
            )}
          </button>
        </div>

        {/* Columna 3: Selector Táctil Segmentado de Asistencia */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            backgroundColor: 'var(--surface-well)',
            border: '0.5px solid var(--hairline)',
            borderRadius: '6px',
            padding: '2px',
            gap: '2px',
            justifySelf: 'end'
          }}
        >
          <button
            type="button"
            onClick={() => cambiarEstatusPais(p.id, 'Presente')}
            style={{
              height: '24px',
              padding: '0 0.5rem',
              fontSize: '0.72rem',
              fontWeight: p.estatus === 'Presente' ? 600 : 500,
              borderRadius: '4px',
              border: 'none',
              backgroundColor:
                p.estatus === 'Presente' ? 'rgba(16, 185, 129, 0.18)' : 'transparent',
              color: p.estatus === 'Presente' ? '#10b981' : 'var(--ink-10)',
              boxShadow:
                p.estatus === 'Presente' ? 'inset 0 0 0 0.5px rgba(16, 185, 129, 0.45)' : 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            {t('countries.present', 'Presente')}
          </button>

          <button
            type="button"
            onClick={() => cambiarEstatusPais(p.id, 'Presente y Votando')}
            style={{
              height: '24px',
              padding: '0 0.5rem',
              fontSize: '0.72rem',
              fontWeight: p.estatus === 'Presente y Votando' ? 600 : 500,
              borderRadius: '4px',
              border: 'none',
              backgroundColor:
                p.estatus === 'Presente y Votando' ? 'rgba(59, 130, 246, 0.18)' : 'transparent',
              color: p.estatus === 'Presente y Votando' ? '#3b82f6' : 'var(--ink-10)',
              boxShadow:
                p.estatus === 'Presente y Votando'
                  ? 'inset 0 0 0 0.5px rgba(59, 130, 246, 0.45)'
                  : 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            {t('countries.presentAndVotingShort', 'P. y votando')}
          </button>

          <button
            type="button"
            onClick={() => cambiarEstatusPais(p.id, 'Ausente')}
            style={{
              height: '24px',
              padding: '0 0.5rem',
              fontSize: '0.72rem',
              fontWeight: p.estatus === 'Ausente' ? 600 : 500,
              borderRadius: '4px',
              border: 'none',
              backgroundColor:
                p.estatus === 'Ausente' ? 'rgba(239, 68, 68, 0.18)' : 'transparent',
              color: p.estatus === 'Ausente' ? '#ef4444' : 'var(--ink-10)',
              boxShadow:
                p.estatus === 'Ausente' ? 'inset 0 0 0 0.5px rgba(239, 68, 68, 0.45)' : 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            {t('countries.absent', 'Ausente')}
          </button>
        </div>

        {/* Columna 4: Acción Editar (⋯) */}
        <button
          type="button"
          onClick={() => setPaisAEditar(p)}
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: 'transparent',
            color: 'var(--ink-9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0
          }}
          title="Editar delegación"
        >
          <MoreHorizontal size={14} />
        </button>
      </div>
    );
  };

  return (
    <div
      style={{
        padding: '1rem 1.15rem',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        backgroundColor: 'transparent',
        color: 'var(--ink-12)',
        gap: '0.75rem',
        position: 'relative'
      }}
    >
      {/* ── CABECERA DEL MÓDULO: Título + Contador + Acciones ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Users size={16} style={{ color: 'var(--ink-10)' }} />
          <h2 style={{ margin: 0, fontSize: '1rem', lineHeight: '1.5rem', fontWeight: 600, color: 'var(--ink-12)' }}>
            {t('countries.delegationsTitle', 'Delegaciones')}
          </h2>
          <span
            className="tabular-nums"
            style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              padding: '1px 7px',
              borderRadius: '9999px',
              backgroundColor: 'var(--surface-well)',
              color: 'var(--ink-11)'
            }}
          >
            {totalPaises}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          {!mostrarImportacion && totalPaises > 0 && (
            <button
              type="button"
              onClick={toggleModoRollCall}
              className="tactile-btn-secondary"
              style={{
                height: '30px',
                color: modoRollCall ? '#ef4444' : 'var(--ink-12)'
              }}
            >
              <Play size={12} fill="currentColor" />
              <span>
                {modoRollCall
                  ? t('countries.closeRollCall', 'Cerrar pase')
                  : t('countries.rollCallShort', 'Pase de lista')}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMostrarImportacion(prev => !prev)}
            className="tactile-btn-secondary"
            style={{
              height: '30px',
              color: mostrarImportacion ? 'var(--ink-12)' : 'var(--btn-bg)'
            }}
          >
            {mostrarImportacion ? <ArrowLeft size={13} /> : <Plus size={13} />}
            <span>
              {mostrarImportacion
                ? t('countries.backToMatrix', 'Volver a lista')
                : t('countries.addCountryBtn', 'Añadir país')}
            </span>
          </button>
        </div>
      </div>

      {mostrarImportacion ? (
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <ImportarPaises />
        </div>
      ) : (
        <>
          {paisAEditar && (
            <EditarPaisModal
              isOpen={!!paisAEditar}
              pais={paisAEditar}
              onClose={() => setPaisAEditar(null)}
              onGuardar={(id, datos) => {
                actualizarPais(id, datos);
                setPaisAEditar(null);
              }}
              onEliminar={id => {
                eliminarPais(id);
                setPaisAEditar(null);
              }}
            />
          )}

          {/* ── BARRA DE BÚSQUEDA (WELL) Y FILTROS ── */}
          <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 200px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--ink-9)',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                placeholder={t('countries.searchPlaceholder', 'Buscar delegación...')}
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
                style={{
                  width: '100%',
                  height: '34px',
                  padding: '0 0.65rem 0 2rem',
                  fontSize: '0.8125rem',
                  borderRadius: '6px',
                  color: 'var(--ink-12)'
                }}
              />
            </div>

            <select
              value={filtroEstatus}
              onChange={e => setFiltroEstatus(e.target.value)}
              style={{
                height: '34px',
                padding: '0 0.65rem',
                fontSize: '0.78rem',
                borderRadius: '6px',
                color: 'var(--ink-11)',
                cursor: 'pointer'
              }}
            >
              <option value="TODOS">{t('common.allStates', 'Todos los estados')} ({totalPaises})</option>
              <option value="Presente">{t('countries.present', 'Presente')} ({presentes})</option>
              <option value="Presente y Votando">{t('countries.presentAndVoting', 'P. y votando')} ({presentesYVotando})</option>
              <option value="Ausente">{t('countries.absent', 'Ausente')} ({ausentes})</option>
              <option value="VETO">{t('voting.vetoEnabled', 'Con derecho a veto')} ({totalConVeto})</option>
            </select>

            {listaEquipos.length > 0 && (
              <select
                value={filtroEquipo}
                onChange={e => setFiltroEquipo(e.target.value)}
                style={{
                  height: '34px',
                  padding: '0 0.65rem',
                  fontSize: '0.78rem',
                  borderRadius: '6px',
                  color: 'var(--ink-11)',
                  cursor: 'pointer'
                }}
              >
                <option value="TODOS">Equipos ({listaEquipos.length})</option>
                {listaEquipos.map(eq => (
                  <option key={eq} value={eq}>{eq}</option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={ordenarPaisesAlfabetico}
              className="tactile-btn-secondary"
              style={{ height: '34px', padding: '0 0.6rem' }}
              title="Ordenar alfabéticamente A-Z"
            >
              <ArrowUpDown size={13} />
              <span>A Z</span>
            </button>
          </div>

          {/* ── PANEL DE PASE DE LISTA NOMINAL INTERACTIVO ── */}
          {modoRollCall && (
            <div
              style={{
                backgroundColor: 'var(--surface-well)',
                border: '0.5px solid var(--hairline-strong)',
                borderRadius: '8px',
                padding: '0.75rem 0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderBottom: '0.5px solid var(--hairline)',
                  paddingBottom: '0.35rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Sparkles size={14} style={{ color: 'var(--btn-bg)' }} />
                  <span style={{ fontWeight: 600, fontSize: '0.76rem', color: 'var(--ink-12)' }}>
                    {rondaRollCall === 1
                      ? t('countries.round1', 'Primera ronda · Pase de lista nominal')
                      : t('countries.round2', 'Segunda ronda · Delegaciones pasadas')}
                  </span>
                </div>
                <span className="tabular-nums" style={{ fontSize: '0.72rem', color: 'var(--ink-10)' }}>
                  {paisActualRollCall
                    ? `${indiceRollCall + 1} / ${listaPaisesRondaRollCall.length}`
                    : t('countries.rollCallFinished', 'Completado')}
                </span>
              </div>

              {paisActualRollCall ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <CountryFlag bandera={paisActualRollCall.bandera} nombre={paisActualRollCall.nombre} size="lg" />
                    <div>
                      <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--ink-12)' }}>
                        {paisActualRollCall.nombre}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--ink-10)' }}>
                        {paisActualRollCall.estatus}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => registrarYAvanzarRollCall('Presente')}
                      className="tactile-btn-secondary"
                      style={{ color: '#10b981' }}
                    >
                      {t('countries.present', 'Presente')}
                    </button>
                    <button
                      type="button"
                      onClick={() => registrarYAvanzarRollCall('Presente y Votando')}
                      className="tactile-btn-secondary"
                      style={{ color: '#3b82f6' }}
                    >
                      {t('countries.presentAndVotingShort', 'P. y votando')}
                    </button>
                    {rondaRollCall === 1 && (
                      <button
                        type="button"
                        onClick={() => registrarYAvanzarRollCall('pasar')}
                        className="tactile-btn-secondary"
                      >
                        Pasar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => registrarYAvanzarRollCall('Ausente')}
                      className="tactile-btn-secondary"
                      style={{ color: '#ef4444' }}
                    >
                      {t('countries.absent', 'Ausente')}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '0.4rem', color: '#10b981', fontSize: '0.8125rem', fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                  <Check size={15} />
                  <span>{t('countries.rollCallCompleted', 'Pase de lista completado.')}</span>
                </div>
              )}
            </div>
          )}

          {/* ── CABECERA DE COLUMNAS DE LA TABLA TÁCTIL ── */}
          {paisesFiltrados.length > 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(140px, 1.35fr) minmax(85px, 0.65fr) auto 28px',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.25rem 0.65rem 0.35rem 0.65rem',
                borderBottom: '0.5px solid var(--hairline-strong)',
                fontSize: '0.68rem',
                fontWeight: 600,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: 'var(--ink-9)'
              }}
            >
              <span>{t('countries.colDelegation', 'Delegación')}</span>
              <span>{t('countries.colVeto', 'Derecho a veto')}</span>
              <span style={{ justifySelf: 'end', paddingRight: '0.5rem' }}>{t('countries.colAttendance', 'Asistencia')}</span>
              <span />
            </div>
          )}

          {/* ── CUERPO DE LA TABLA ── */}
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
            {paisesFiltrados.length === 0 ? (
              <EmptyState
                icon={Users}
                title={
                  paises.length === 0
                    ? t('countries.noDelegationsLoaded', 'No hay delegaciones cargadas')
                    : t('countries.noMatchFound', 'Sin coincidencias')
                }
                description={
                  paises.length === 0
                    ? t('countries.matrixImportHelp', 'Importa un archivo, carga una plantilla oficial o añade países manualmente.')
                    : t('countries.filterHelp', 'Prueba con otro término de búsqueda o cambia el filtro de estado.')
                }
                compact={true}
              />
            ) : paisesFiltrados.length > 25 ? (
              <VirtualizedList
                items={paisesFiltrados}
                itemHeight={43}
                overscan={6}
                renderItem={(p, index) => renderPaisItem(p, index)}
              />
            ) : (
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {paisesFiltrados.map((p, index) => renderPaisItem(p, index))}
              </div>
            )}
          </div>

          {/* ── PIE DE TABLA: Resumen y Restablecer asistencia ── */}
          {totalPaises > 0 && (
            <div
              className="tabular-nums"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: '0.45rem',
                borderTop: '0.5px solid var(--hairline)',
                fontSize: '0.75rem',
                color: 'var(--ink-10)'
              }}
            >
              <span>
                {totalPaises} {t('countries.delegationsCount', 'delegaciones')} · {totalConVeto} {t('countries.withVetoCount', 'con derecho a veto')}
              </span>
              <button
                type="button"
                onClick={resetearAsistencia}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--ink-10)',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '2px 4px',
                  borderRadius: '4px'
                }}
              >
                <RotateCcw size={12} />
                <span>{t('countries.resetAttendance', 'Restablecer asistencia')}</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MatrizPaises;
