import i18n from '../../../languages/index.js';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../../context/ConfirmContext';
import React, { useState, useRef, memo } from 'react';
import {
  Edit3,
  Trash2,
  Plus,
  Check,
  ChevronDown,
  ChevronRight,
  Scissors
} from 'lucide-react';
import EnmiendaCard from './EnmiendaCard';

/**
 * Componente interactivo para cada cláusula/artículo de la resolución.
 * Permite edición rápida inline, selección contextual de fragmentos de texto
 * para proponer enmiendas específicas y visualización colapsable de enmiendas vinculadas.
 */
const ArticuloItem = memo(({
  art,
  enmiendas = [],
  paises = [],
  onProponerEnmienda,
  onEditarArticulo,
  onEliminarArticulo,
  onVotarEnmienda,
  onResolverEnmienda,
  onEliminarEnmienda
}) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [isEditing, setIsEditing] = useState(false);
  const [editPrefijo, setEditPrefijo] = useState(art.prefijo || '');
  const [editTexto, setEditTexto] = useState(art.texto || '');
  const [expandidoEnmiendas, setExpandidoEnmiendas] = useState(true);
  const [rangoSeleccionado, setRangoSeleccionado] = useState(null);
  const textContainerRef = useRef(null);
  const texto = art.texto?.replace(/\r\n?/g, '\n') || '';
  const rango = rangoSeleccionado?.texto === texto ? rangoSeleccionado : null;
  const textoSeleccionadoLocal = rango ? texto.slice(rango.inicio, rango.fin).trim() : '';

  const handleMouseUp = () => {
    const seleccion = window.getSelection();
    const nodo = textContainerRef.current?.firstChild;
    if (seleccion?.rangeCount && seleccion.toString().trim()) {
      const seleccionado = seleccion.getRangeAt(0);
      if (seleccionado.startContainer === nodo && seleccionado.endContainer === nodo) {
        const inicio = nodo.textContent.slice(0, seleccionado.startOffset).replace(/\r\n?/g, '\n').length;
        const fin = nodo.textContent.slice(0, seleccionado.endOffset).replace(/\r\n?/g, '\n').length;
        setRangoSeleccionado({ texto, inicio, fin });
        return;
      }
    }
    setRangoSeleccionado(null);
  };

  const handleStartEdit = () => {
    setEditPrefijo(art.prefijo || (art.esPreambulo ? i18n.t('ui.preamble2') : t('ui.article2', { v0: art.numero })));
    setEditTexto(art.texto || '');
    setIsEditing(true);
  };

  const handleSaveEdit = () => {
    if (onEditarArticulo) {
      onEditarArticulo(art.id, editPrefijo, editTexto);
    }
    setIsEditing(false);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditTexto(art.texto || '');
  };

  const enmiendasPendientes = enmiendas.filter(e => e.estado === 'pendiente').length;

  return (
    <div
      style={{
        backgroundColor: 'var(--panel-color)',
        border: `1px solid ${
          art.modificado
            ? 'var(--success-color)'
            : art.suprimido
              ? 'var(--danger-color)'
              : 'var(--subborder-color)'
        }`,
        borderRadius: 'var(--border-radius, 6px)',
        padding: '0.75rem 0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
        transition: 'border-color 0.15s ease'
      }}
    >
      {/* ── BARRA SUPERIOR DEL ARTÍCULO ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {/* Badge del tipo de cláusula */}
          <span style={{
            fontSize: '0.74rem',
            fontWeight: '700',
            backgroundColor: art.esPreambulo ? 'var(--accent-soft)' : 'var(--input-bg)',
            color: art.esPreambulo ? 'var(--accent-color)' : 'var(--text-color)',
            padding: '0.2rem 0.55rem',
            borderRadius: 'var(--border-radius, 4px)',
            border: `1px solid ${art.esPreambulo ? 'var(--accent-color)' : 'var(--border-color)'}`,
            letterSpacing: '0.02em'
          }}>
            {art.prefijo || (art.esPreambulo ? t('ui.preamble2') : t('ui.article3', { v0: art.numero }))}
          </span>

          {art.modificado && (
            <span style={{
              fontSize: '0.64rem',
              fontWeight: '700',
              backgroundColor: 'var(--success-soft)',
              color: 'var(--success-color)',
              border: '1px solid var(--success-color)',
              padding: '0.15rem 0.45rem',
              borderRadius: 'var(--border-radius, 4px)'
            }}>
              {t('ui.modified2')}
            </span>
          )}

          {art.suprimido && (
            <span style={{
              fontSize: '0.64rem',
              fontWeight: '700',
              backgroundColor: 'var(--danger-soft)',
              color: 'var(--danger-color)',
              border: '1px solid var(--danger-color)',
              padding: '0.15rem 0.45rem',
              borderRadius: 'var(--border-radius, 4px)'
            }}>
              {t('ui.deleted')}
            </span>
          )}

          {enmiendasPendientes > 0 && (
            <span style={{
              fontSize: '0.64rem',
              fontWeight: '700',
              backgroundColor: 'var(--warning-soft)',
              color: 'var(--warning-color)',
              border: '1px solid var(--warning-color)',
              padding: '0.15rem 0.45rem',
              borderRadius: 'var(--border-radius, 4px)'
            }}>
              {enmiendasPendientes} {t('ui.pending3')}{enmiendasPendientes > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Acciones principales */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          {!isEditing && (
            <>
              <button
                type="button"
                onClick={handleStartEdit}
                title={t('ui.editThisSectionSWordingDirectly')}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-color)',
                  padding: '0.25rem 0.5rem',
                  borderRadius: 'var(--border-radius, 5px)',
                  fontSize: '0.72rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                <Edit3 size={12} />
                <span>{t('ui.edit')}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: t('ui.deleteClause', 'Eliminar cláusula'),
                    message: t('ui.deleteThisClauseFromTheResolution'),
                    confirmText: t('common.delete', 'Eliminar'),
                    cancelText: t('common.cancel', 'Cancelar'),
                    type: 'danger'
                  });
                  if (ok && onEliminarArticulo) {
                    onEliminarArticulo(art.id);
                  }
                }}
                title={t('ui.deleteThisSection')}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--danger-color)',
                  padding: '0.25rem 0.5rem',
                  borderRadius: 'var(--border-radius, 5px)',
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <Trash2 size={12} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onProponerEnmienda && onProponerEnmienda(art.id, rango)}
            style={{
              backgroundColor: textoSeleccionadoLocal ? 'var(--btn-bg)' : 'var(--accent-soft)',
              border: `1px solid ${textoSeleccionadoLocal ? 'var(--btn-bg)' : 'var(--accent-color)'}`,
              color: textoSeleccionadoLocal ? 'var(--btn-text)' : 'var(--accent-color)',
              padding: '0.25rem 0.6rem',
              borderRadius: 'var(--border-radius, 5px)',
              fontSize: '0.72rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              transition: 'all 0.15s ease'
            }}
          >
            <Plus size={13} />
            <span>{textoSeleccionadoLocal ? t('ui.amendSelection') : t('ui.proposeAmendment')}</span>
          </button>
        </div>
      </div>

      {/* ── CUERPO DE TEXTO O EDITOR INLINE ── */}
      {isEditing ? (
        <div style={{
          backgroundColor: 'var(--input-bg)',
          padding: '0.65rem 0.75rem',
          borderRadius: 'var(--border-radius, 6px)',
          border: '1px solid var(--accent-color)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem'
        }}>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--muted-text)', minWidth: '85px' }}>
              {t('ui.prefixTitle')}
            </label>
            <input
              type="text"
              value={editPrefijo}
              onChange={e => setEditPrefijo(e.target.value)}
              style={{
                flex: 1,
                padding: '0.3rem 0.5rem',
                backgroundColor: 'var(--panel-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius, 4px)',
                color: 'var(--text-color)',
                fontSize: '0.76rem'
              }}
              placeholder={t('ui.eGArticle1OrPreamble')}
            />
          </div>
          <textarea
            value={editTexto}
            onChange={e => setEditTexto(e.target.value)}
            rows={4}
            style={{
              width: '100%',
              padding: '0.5rem',
              backgroundColor: 'var(--panel-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius, 4px)',
              color: 'var(--text-color)',
              fontSize: '0.8rem',
              lineHeight: 1.5,
              resize: 'vertical',
              fontFamily: 'inherit'
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={handleCancelEdit}
              style={{
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--muted-text)',
                padding: '0.25rem 0.55rem',
                borderRadius: 'var(--border-radius, 4px)',
                fontSize: '0.72rem',
                cursor: 'pointer'
              }}
            >
              {t('toast.cancelBtn')}
            </button>
            <button
              type="button"
              onClick={handleSaveEdit}
              style={{
                backgroundColor: 'var(--btn-bg)',
                border: 'none',
                color: 'var(--btn-text)',
                padding: '0.25rem 0.65rem',
                borderRadius: 'var(--border-radius, 4px)',
                fontSize: '0.72rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.25rem'
              }}
            >
              <Check size={12} /> {t('ui.saveChanges')}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          <div
            ref={textContainerRef}
            onMouseUp={handleMouseUp}
            style={{
              fontSize: '0.84rem',
              lineHeight: 1.6,
              color: 'var(--text-color)',
              fontStyle: art.esPreambulo ? 'italic' : 'normal',
              padding: '0.25rem 0.1rem',
              whiteSpace: 'pre-wrap',
              userSelect: 'text',
              cursor: 'text'
            }}
          >
            {art.texto}
          </div>

          {/* Tooltip contextual si hay texto seleccionado con el ratón */}
          {textoSeleccionadoLocal && (
            <div style={{
              position: 'absolute',
              bottom: '4px',
              right: '4px',
              backgroundColor: 'var(--btn-bg)',
              color: 'var(--btn-text)',
              padding: '0.3rem 0.6rem',
              borderRadius: 'var(--border-radius, 5px)',
              fontSize: '0.72rem',
              fontWeight: '700',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              animation: 'fadeIn 0.2s ease'
            }}
            onClick={() => onProponerEnmienda && onProponerEnmienda(art.id, rango)}
            >
              <Scissors size={12} />
              <span>{t('ui.amend2')}{textoSeleccionadoLocal.length > 25 ? textoSeleccionadoLocal.substring(0, 22) + '...' : textoSeleccionadoLocal}"</span>
            </div>
          )}
        </div>
      )}

      {/* ── SECCIÓN DE ENMIENDAS ASOCIADAS ── */}
      {enmiendas.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.2rem' }}>
          <div
            onClick={() => setExpandidoEnmiendas(e => !e)}
            style={{
              fontSize: '0.68rem',
              fontWeight: '800',
              color: 'var(--muted-text)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
              cursor: 'pointer',
              userSelect: 'none'
            }}
          >
            {expandidoEnmiendas ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <span>{t('ui.amendmentMotions')}{enmiendas.length})</span>
          </div>

          {expandidoEnmiendas && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', paddingLeft: '0.25rem' }}>
              {enmiendas.map(enm => (
                <EnmiendaCard
                  key={enm.id}
                  enm={enm}
                  paises={paises}
                  articuloTexto={art.texto}
                  onVotar={onVotarEnmienda}
                  onResolver={onResolverEnmienda}
                  onEliminar={onEliminarEnmienda}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default ArticuloItem;
