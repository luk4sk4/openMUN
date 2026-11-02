import React, { useState } from 'react';
import { Search, Trash2, Plus, ArrowUpDown, GripVertical, Mic } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import CountryFlag from '../common/CountryFlag';
import EmptyState from '../common/EmptyState';
import { useTranslation } from 'react-i18next';

const ListaOradores = () => {
  const { t } = useTranslation();
  const {
    paises,
    oradoresCola,
    agregarOrador,
    removerOrador,
    vaciarOradoresGSL,
    ordenarOradoresGSLAlfabetico,
    reordenarOradoresGSL
  } = useSession();

  const [busqueda, setBusqueda] = useState('');
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  const paisesDisponibles = paises.filter(
    p =>
      p.nombre.toLowerCase().includes(busqueda.toLowerCase()) &&
      !oradoresCola.some(o => o.nombre === p.nombre)
  );

  const handleSeleccionarPaisAñadir = paisObj => {
    agregarOrador(paisObj);
    setBusqueda('');
  };

  const handleVaciarLista = () => {
    if (oradoresCola.length === 0) return;
    vaciarOradoresGSL();
  };

  return (
    <div
      style={{
        position: 'relative',
        padding: '1rem 1.15rem',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        backgroundColor: 'transparent',
        color: 'var(--ink-12)',
        gap: '0.75rem'
      }}
    >
      {/* Cabecera */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Mic size={15} style={{ color: 'var(--ink-10)' }} />
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--ink-12)' }}>
            {t('timers.gslSpeakersList', 'Lista de oradores')}
          </h3>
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
            {oradoresCola.length}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={ordenarOradoresGSLAlfabetico}
            disabled={oradoresCola.length <= 1}
            className="tactile-btn-secondary"
            style={{ height: '28px', padding: '0 0.5rem', fontSize: '0.72rem' }}
            title="Ordenar lista alfabéticamente (A-Z)"
          >
            <ArrowUpDown size={12} />
            <span>A Z</span>
          </button>

          <button
            type="button"
            onClick={handleVaciarLista}
            disabled={oradoresCola.length === 0}
            className="tactile-btn-secondary"
            style={{ height: '28px', padding: '0 0.5rem', fontSize: '0.72rem', color: 'var(--ink-10)' }}
            title="Vaciar lista de oradores"
          >
            <Trash2 size={12} />
            <span>{t('common.clearAll', 'Vaciar')}</span>
          </button>
        </div>
      </div>

      {/* Buscador (Tactile Well) */}
      <div style={{ position: 'relative' }}>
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
          placeholder={t('timers.addCountryQueuePlaceholder', 'Añadir delegación a la cola...')}
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          style={{
            width: '100%',
            height: '34px',
            padding: '0 0.65rem 0 2rem',
            borderRadius: '6px',
            fontSize: '0.8125rem',
            color: 'var(--ink-12)'
          }}
        />

        {busqueda.trim().length > 0 && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              right: 0,
              backgroundColor: 'var(--surface-raised)',
              borderRadius: '8px',
              maxHeight: '180px',
              overflowY: 'auto',
              zIndex: 20,
              boxShadow: 'var(--shadow-menu)',
              padding: '4px'
            }}
          >
            {paisesDisponibles.length === 0 ? (
              <div style={{ padding: '0.6rem', fontSize: '0.78rem', color: 'var(--ink-10)', textAlign: 'center' }}>
                {t('countries.noMatchingResults', 'Sin resultados coincidentes')}
              </div>
            ) : (
              paisesDisponibles.map(p => (
                <div
                  key={p.id}
                  onClick={() => handleSeleccionarPaisAñadir(p)}
                  style={{
                    padding: '0.4rem 0.65rem',
                    fontSize: '0.8125rem',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    color: 'var(--ink-12)'
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <CountryFlag bandera={p.bandera} nombre={p.nombre} size="sm" />
                    <span style={{ fontWeight: 500 }}>{p.nombre}</span>
                  </span>
                  <Plus size={14} style={{ color: 'var(--ink-9)' }} />
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Cola de Oradores */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        {oradoresCola.length === 0 ? (
          <EmptyState
            icon={Mic}
            title={t('timers.emptyGslTitle', 'Sin oradores en lista')}
            description={t('timers.emptyGslQueue', 'Busca una delegación arriba o añádela desde el panel lateral.')}
            compact={true}
          />
        ) : (
          oradoresCola.map((orador, index) => {
            const esActual = index === 0;
            const esSiguiente = index === 1;
            const isDragging = draggedIndex === index;
            const isDragOver = dragOverIndex === index;

            return (
              <div
                key={orador.id}
                className={esActual ? 'anim-speaker-turn' : ''}
                draggable
                onDragStart={e => {
                  e.dataTransfer.setData('text/plain', index.toString());
                  e.dataTransfer.effectAllowed = 'move';
                  setDraggedIndex(index);
                }}
                onDragOver={e => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDragEnter={e => {
                  e.preventDefault();
                  if (draggedIndex !== index) setDragOverIndex(index);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === index) setDragOverIndex(null);
                }}
                onDrop={e => {
                  e.preventDefault();
                  const fromIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);
                  if (!isNaN(fromIndex) && fromIndex !== index) {
                    reordenarOradoresGSL(fromIndex, index);
                  }
                  setDraggedIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDraggedIndex(null);
                  setDragOverIndex(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: esActual ? '46px' : '38px',
                  padding: '0.4rem 0.65rem',
                  borderRadius: '6px',
                  backgroundColor: isDragOver
                    ? 'color-mix(in srgb, var(--btn-bg) 12%, transparent)'
                    : esActual
                      ? 'rgba(16, 185, 129, 0.11)'
                      : esSiguiente
                        ? 'var(--surface-well)'
                        : 'transparent',
                  borderBottom: esActual || esSiguiente ? 'none' : '0.5px solid var(--hairline)',
                  boxShadow: esActual
                    ? 'inset 2.5px 0 0 0 #10b981, 0 0 0 0.5px rgba(16, 185, 129, 0.28)'
                    : 'none',
                  opacity: isDragging ? 0.45 : 1,
                  cursor: 'grab'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                  <GripVertical size={13} style={{ color: 'var(--ink-8)', flexShrink: 0 }} />
                  <span
                    className="tabular-nums"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      color: esActual ? '#10b981' : esSiguiente ? 'var(--btn-bg)' : 'var(--ink-9)',
                      width: '22px'
                    }}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <CountryFlag bandera={orador.bandera} nombre={orador.nombre} size="md" />
                  <span
                    style={{
                      fontWeight: esActual ? 600 : 500,
                      fontSize: esActual ? '0.88rem' : '0.8125rem',
                      color: 'var(--ink-12)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {orador.nombre}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                  {esActual && (
                    <span
                      style={{
                        fontSize: '0.66rem',
                        backgroundColor: 'rgba(16, 185, 129, 0.18)',
                        color: '#10b981',
                        padding: '1px 7px',
                        borderRadius: '9999px',
                        fontWeight: 600
                      }}
                    >
                      {t('timers.speaking', 'En uso')}
                    </span>
                  )}
                  {esSiguiente && (
                    <span
                      style={{
                        fontSize: '0.66rem',
                        backgroundColor: 'color-mix(in srgb, var(--btn-bg) 16%, transparent)',
                        color: 'var(--btn-bg)',
                        padding: '1px 7px',
                        borderRadius: '9999px',
                        fontWeight: 600
                      }}
                    >
                      {t('timers.next', 'Siguiente')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removerOrador(orador.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--ink-9)',
                      cursor: 'pointer',
                      padding: '3px',
                      display: 'flex',
                      alignItems: 'center',
                      borderRadius: '4px'
                    }}
                    title="Quitar de la cola"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default ListaOradores;
