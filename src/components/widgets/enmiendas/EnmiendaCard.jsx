import i18n from '../../../languages/index.js';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../../context/ConfirmContext';
import React, { useState, memo } from 'react';
import {
  FilePlus,
  FileMinus,
  Edit3,
  Vote,
  Check,
  X,
  RotateCcw,
  Trash2,
  Eye,
  EyeOff,
  Quote,
  ArrowRight,
  AlertTriangle
} from 'lucide-react';
import { aplicarRangoEnmienda } from '../../../utils/resolutionUtils';
import CountryFlag from '../../common/CountryFlag';

/**
 * Tarjeta interactiva para cada enmienda individual con comparación visual clara (diff),
 * visualización del proponente con bandera y controles rápidos de resolución y votación.
 */
const EnmiendaCard = memo(({
  enm,
  paises = [],
  articuloTexto = '',
  onVotar,
  onResolver,
  onEliminar
}) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [mostrarPreviewContexto, setMostrarPreviewContexto] = useState(false);

  const paisObj = (paises || []).find(
    p => p.nombre?.toLowerCase() === enm.paisProponente?.toLowerCase()
  );

  const esAdicion = enm.tipo === 'adicion';
  const esSupresion = enm.tipo === 'supresion';
  const esModificacion = enm.tipo === 'modificacion';

  const estadoBadge = {
    aceptada: {
      bg: 'var(--success-soft)',
      border: 'var(--success-color)',
      color: 'var(--success-color)',
      label: t('ui.accepted3')
    },
    rechazada: {
      bg: 'var(--danger-soft)',
      border: 'var(--danger-color)',
      color: 'var(--danger-color)',
      label: t('ui.rejected3')
    },
    pendiente: {
      bg: 'var(--warning-soft)',
      border: 'var(--warning-color)',
      color: 'var(--warning-color)',
      label: t('agenda.pending')
    }
  }[enm.estado || 'pendiente'] || {
    bg: 'var(--input-bg)',
    border: 'var(--border-color)',
    color: 'var(--muted-text)',
    label: enm.estado
  };

  // Simular previsualización de cómo quedaría el texto si se aprueba
  const calcularTextoSimulado = () => {
    // Ya aplicada: la cláusula ya es el resultado.
    if (enm.estado === 'aceptada') return articuloTexto;
    if (enm.rangoTexto != null) {
      const resultado = aplicarRangoEnmienda(articuloTexto, enm);
      if (resultado === null) return t('ui.amendmentSelectionOutdated');
      return resultado.trim() ? resultado : t('ui.clauseDeletedEntirely');
    }
    if (!articuloTexto) return enm.textoPropuesto || '';
    if (esAdicion) {
      return `${articuloTexto.trim()} ${enm.textoPropuesto.trim()}`;
    }
    if (esSupresion) {
      if (enm.textoOriginal) {
        // Sin función, un «$&» del texto se leería como patrón de reemplazo.
        if (!articuloTexto.includes(enm.textoOriginal.trim())) return t('ui.amendmentSelectionOutdated');
        return articuloTexto.replace(enm.textoOriginal.trim(), () => '').replace(/\s+/g, ' ').trim();
      }
      return i18n.t('ui.clauseDeletedEntirely');
    }
    if (esModificacion) {
      if (enm.textoOriginal) {
        if (!articuloTexto.includes(enm.textoOriginal.trim())) return t('ui.amendmentSelectionOutdated');
        return articuloTexto.replace(enm.textoOriginal.trim(), () => enm.textoPropuesto.trim());
      }
      return enm.textoPropuesto.trim();
    }
    return articuloTexto;
  };

  return (
    <div
      style={{
        backgroundColor: enm.estado === 'aceptada'
          ? 'var(--success-soft)'
          : enm.estado === 'rechazada'
            ? 'var(--danger-soft)'
            : 'var(--card-hover)',
        border: `1px solid ${
          enm.estado === 'aceptada'
            ? 'var(--success-color)'
            : enm.estado === 'rechazada'
              ? 'var(--danger-color)'
              : 'var(--subborder-color)'
        }`,
        borderRadius: 'var(--border-radius, 6px)',
        padding: '0.65rem 0.75rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        transition: 'border-color 0.15s ease'
      }}
    >
      {/* ── CABECERA DE LA ENMIENDA ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {/* Badge de Tipo */}
          <span style={{
            fontSize: '0.66rem',
            fontWeight: '700',
            padding: '0.15rem 0.45rem',
            borderRadius: 'var(--border-radius, 4px)',
            backgroundColor: esAdicion
              ? 'var(--success-soft)'
              : esSupresion
                ? 'var(--danger-soft)'
                : 'var(--accent-soft)',
            border: `1px solid ${
              esAdicion
                ? 'var(--success-color)'
                : esSupresion
                  ? 'var(--danger-color)'
                  : 'var(--accent-color)'
            }`,
            color: esAdicion ? 'var(--success-color)' : esSupresion ? 'var(--danger-color)' : 'var(--accent-color)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.25rem',
            textTransform: 'uppercase',
            letterSpacing: '0.02em'
          }}>
            {esAdicion && <FilePlus size={12} />}
            {esSupresion && <FileMinus size={12} />}
            {esModificacion && <Edit3 size={12} />}
            <span>{esAdicion ? t('ui.addition2') : esSupresion ? t('ui.deletion2') : t('ui.modification2')}</span>
          </span>

          {/* Proponente con Bandera */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.3rem',
            backgroundColor: 'var(--input-bg)',
            padding: '0.15rem 0.45rem',
            borderRadius: 'var(--border-radius, 4px)',
            border: '1px solid var(--subborder-color)'
          }}>
            <CountryFlag country={paisObj} bandera={paisObj?.bandera} nombre={enm.paisProponente} size="xs" />
            <span style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-color)' }}>
              {enm.paisProponente || t('history.delegation')}
            </span>
          </div>

          {enm.articuloNumero && (
            <span style={{ fontSize: '0.68rem', color: 'var(--muted-text)', fontWeight: '600' }}>
              • {enm.articuloNumero}
            </span>
          )}
        </div>

        {/* Estado actual */}
        <span style={{
          fontSize: '0.64rem',
          fontWeight: '700',
          padding: '0.15rem 0.5rem',
          borderRadius: 'var(--border-radius, 4px)',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          backgroundColor: estadoBadge.bg,
          border: `1px solid ${estadoBadge.border}`,
          color: estadoBadge.color
        }}>
          {estadoBadge.label}
        </span>
      </div>

      {/* ── CUERPO CON COMPARACIÓN VISUAL (DIFF) ── */}
      <div style={{ fontSize: '0.76rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        {esAdicion && (
          <div style={{
            backgroundColor: 'var(--success-soft)',
            borderLeft: '3px solid var(--success-color)',
            padding: '0.4rem 0.55rem',
            borderRadius: '0 var(--border-radius, 4px) var(--border-radius, 4px) 0',
            color: 'var(--success-color)',
            fontWeight: '600',
            lineHeight: 1.4,
            wordBreak: 'break-word'
          }}>
            <span style={{ fontWeight: '800', marginRight: '0.3rem' }}>+</span>
            {enm.textoPropuesto}
          </div>
        )}

        {esSupresion && (
          <div style={{
            backgroundColor: 'var(--danger-soft)',
            borderLeft: '3px solid var(--danger-color)',
            padding: '0.4rem 0.55rem',
            borderRadius: '0 var(--border-radius, 4px) var(--border-radius, 4px) 0',
            color: 'var(--danger-color)',
            textDecoration: 'line-through',
            fontWeight: '500',
            lineHeight: 1.4,
            wordBreak: 'break-word'
          }}>
            <span style={{ fontWeight: '800', marginRight: '0.3rem', textDecoration: 'none' }}>-</span>
            {enm.textoOriginal || t('ui.deleteEntireSection')}
          </div>
        )}

        {esModificacion && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {enm.textoOriginal && (
              <div style={{
                backgroundColor: 'var(--danger-soft)',
                borderLeft: '3px solid var(--danger-color)',
                padding: '0.3rem 0.5rem',
                borderRadius: '0 var(--border-radius, 4px) var(--border-radius, 4px) 0',
                color: 'var(--danger-color)',
                textDecoration: 'line-through',
                fontSize: '0.73rem',
                lineHeight: 1.35,
                wordBreak: 'break-word'
              }}>
                <span style={{ fontWeight: '800', marginRight: '0.3rem', textDecoration: 'none' }}>Original:</span>
                {enm.textoOriginal}
              </div>
            )}
            <div style={{
              backgroundColor: 'var(--success-soft)',
              borderLeft: '3px solid var(--success-color)',
              padding: '0.35rem 0.5rem',
              borderRadius: '0 var(--border-radius, 4px) var(--border-radius, 4px) 0',
              color: 'var(--success-color)',
              fontWeight: '600',
              fontSize: '0.75rem',
              lineHeight: 1.4,
              wordBreak: 'break-word'
            }}>
              <span style={{ fontWeight: '800', marginRight: '0.3rem' }}>{t('ui.proposed2')}</span>
              {enm.textoPropuesto}
            </div>
          </div>
        )}

        {/* Motivación / Justificación */}
        {enm.justificacion && (
          <div style={{
            fontSize: '0.68rem',
            color: 'var(--muted-text)',
            fontStyle: 'italic',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.3rem',
            paddingLeft: '0.25rem',
            marginTop: '0.1rem'
          }}>
            <Quote size={11} style={{ flexShrink: 0, marginTop: '2px', opacity: 0.7 }} />
            <span>{enm.justificacion}</span>
          </div>
        )}

        {/* La regla del servidor no pudo aplicarla o deshacerla: se dice por qué y qué hacer */}
        {(enm.conflicto === 'texto' || enm.conflicto === 'posterior') && (
          <div role="status" style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.35rem',
            fontSize: '0.72rem',
            lineHeight: 1.4,
            color: 'var(--text-color)',
            backgroundColor: 'var(--warning-soft)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius, 6px)',
            padding: '0.4rem 0.55rem',
            marginTop: '0.25rem'
          }}>
            <AlertTriangle size={13} aria-hidden="true" style={{ flexShrink: 0, marginTop: '1px', color: 'var(--warning-color)' }} />
            <span>{enm.conflicto === 'texto' ? t('ui.amendmentConflictText') : t('ui.amendmentConflictLater')}</span>
          </div>
        )}
      </div>

      {/* ── PREVISUALIZACIÓN EN CONTEXTO ── */}
      {mostrarPreviewContexto && (
        <div style={{
          backgroundColor: 'var(--panel-bg)',
          border: '1px dashed var(--accent-color)',
          borderRadius: 'var(--border-radius, 6px)',
          padding: '0.5rem 0.65rem',
          fontSize: '0.72rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.3rem'
        }}>
          <div style={{ fontWeight: '700', color: 'var(--accent-color)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Eye size={12} /> {t('ui.articlePreviewIfApproved')}
          </div>
          <div style={{
            backgroundColor: 'var(--accent-soft)',
            padding: '0.4rem 0.55rem',
            borderRadius: 'var(--border-radius, 4px)',
            color: 'var(--text-color)',
            lineHeight: 1.45,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere'
          }}>
            {calcularTextoSimulado()}
          </div>
        </div>
      )}

      {/* ── BARRA DE ACCIONES ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.4rem',
        marginTop: '0.2rem',
        borderTop: '1px solid var(--subborder-color)',
        paddingTop: '0.4rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          {/* Botón de Votación Oficial */}
          <button
            onClick={() => onVotar && onVotar(enm)}
            title={t('ui.sendThisAmendmentToTheSessionVotingWidget')}
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-color)',
              color: 'var(--accent-color)',
              padding: '0.25rem 0.55rem',
              borderRadius: 'var(--border-radius, 4px)',
              fontSize: '0.68rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              transition: 'all 0.15s ease'
            }}
          >
            <Vote size={12} />
            <span>{t('motions.voteMotion')}</span>
          </button>

          {/* Toggle Previsualizar */}
          {articuloTexto && (
            <button
              onClick={() => setMostrarPreviewContexto(p => !p)}
              title={mostrarPreviewContexto ? t('ui.hidePreview') : t('ui.previewInArticle')}
              style={{
                backgroundColor: mostrarPreviewContexto ? 'var(--accent-soft)' : 'transparent',
                border: `1px solid ${mostrarPreviewContexto ? 'var(--accent-color)' : 'var(--border-color)'}`,
                color: mostrarPreviewContexto ? 'var(--accent-color)' : 'var(--muted-text)',
                padding: '0.25rem 0.45rem',
                borderRadius: 'var(--border-radius, 4px)',
                fontSize: '0.68rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.2rem'
              }}
            >
              {mostrarPreviewContexto ? <EyeOff size={11} /> : <Eye size={11} />}
              <span>{mostrarPreviewContexto ? t('ui.hide') : t('ui.preview')}</span>
            </button>
          )}
        </div>

        {/* Acciones de Estado (Aceptar / Rechazar / Deshacer / Eliminar) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          {enm.estado === 'pendiente' ? (
            <>
              <button
                onClick={() => onResolver && onResolver(enm.id, 'aceptada')}
                title={t('ui.acceptAmendmentAndAutomaticallyUpdateTheResolutionText')}
                style={{
                  backgroundColor: 'var(--btn-bg)',
                  border: 'none',
                  color: 'var(--btn-text)',
                  padding: '0.25rem 0.55rem',
                  borderRadius: 'var(--border-radius, 4px)',
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.2rem',
                  transition: 'opacity 0.15s ease'
                }}
              >
                <Check size={12} />
                <span>{t('ui.accept')}</span>
              </button>

              <button
                onClick={() => onResolver && onResolver(enm.id, 'rechazada')}
                title={t('ui.rejectAmendment')}
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  border: '1px solid var(--danger-color)',
                  color: 'var(--danger-color)',
                  padding: '0.25rem 0.55rem',
                  borderRadius: 'var(--border-radius, 4px)',
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.2rem'
                }}
              >
                <X size={12} />
                <span>{t('ui.reject')}</span>
              </button>
            </>
          ) : (
            <button
              onClick={() => onResolver && onResolver(enm.id, 'pendiente')}
              title={t('ui.revertDecisionAndMarkAsPendingAgain')}
              style={{
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--muted-text)',
                padding: '0.25rem 0.45rem',
                borderRadius: 'var(--border-radius, 4px)',
                fontSize: '0.68rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.2rem'
              }}
            >
              <RotateCcw size={11} />
              <span>{t('ui.undo2')}</span>
            </button>
          )}

          <button
            onClick={async () => {
              const ok = await confirm({
                title: t('ui.deleteAmendment', 'Eliminar enmienda'),
                message: t('ui.deleteThisAmendmentFromTheSession'),
                confirmText: t('common.delete', 'Eliminar'),
                cancelText: t('common.cancel', 'Cancelar'),
                type: 'danger'
              });
              if (ok) {
                onEliminar && onEliminar(enm.id);
              }
            }}
            title={t('ui.deleteAmendment')}
            style={{
              backgroundColor: 'transparent',
              border: 'none',
              color: 'var(--danger-color)',
              padding: '0.25rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
});

export default EnmiendaCard;
