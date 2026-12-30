import { useTranslation } from 'react-i18next';
import React, { useEffect, useId, useRef } from 'react';
import { useDialog } from '../../../hooks/useDialog';
import {
  Inbox,
  X,
  Check,
  FilePlus,
  FileMinus,
  Edit3,
  Quote
} from 'lucide-react';
import CountryFlag from '../../common/CountryFlag';
import '../../live/live.css';

/**
 * Las enmiendas que las delegaciones proponen desde su dispositivo, a la espera de la Mesa.
 * Admitir una la apunta como pendiente; el texto solo cambia cuando el comité la aprueba.
 */
const BuzonPropuestasModal = ({
  isOpen,
  onClose,
  propuestas = [],
  paises = [],
  onAprobarPropuesta,
  onRechazarPropuesta
}) => {
  const { t } = useTranslation();
  const titleId = useId();
  const dialogRef = useDialog(isOpen, onClose);
  // Atendida la última no queda nada que hacer aquí: se cierra solo.
  const habia = useRef(0);
  useEffect(() => {
    if (isOpen && habia.current > 0 && propuestas.length === 0) onClose();
    habia.current = isOpen ? propuestas.length : 0;
  }, [isOpen, propuestas.length, onClose]);
  if (!isOpen) return null;

  return (
    <div className="live-dialog-backdrop">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="live-dialog" style={{ width: '540px' }}>
        {/* Cabecera */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--subborder-color)', paddingBottom: '0.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.95rem', fontWeight: '800' }}>
            <Inbox size={18} style={{ color: 'var(--accent-color)' }} />
            <h2 id={titleId} style={{ margin: 0, fontSize: 'inherit' }}>{t('ui.delegateProposalInbox')}{propuestas.length})</h2>
          </div>
          <button
            aria-label={t('common.close')}
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--muted-text)', cursor: 'pointer', padding: '0.2rem' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Lista de propuestas */}
        {propuestas.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--muted-text)', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
            <Inbox size={32} style={{ opacity: 0.4 }} />
            <div>{t('ui.noPendingDelegateProposalsAtThisTime')}</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {propuestas.map(prop => {
              const pObj = (paises || []).find(
                p => p.nombre?.toLowerCase() === prop.paisProponente?.toLowerCase()
              );
              const esAdicion = prop.tipo === 'adicion';
              const esSupresion = prop.tipo === 'supresion';

              return (
                <div
                  key={prop.id}
                  style={{
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <CountryFlag country={pObj} bandera={pObj?.bandera} nombre={prop.paisProponente} size="xs" />
                      <span style={{ fontSize: '0.8rem', fontWeight: '800' }}>{prop.paisProponente || t('history.delegation')}</span>
                      <span style={{
                        fontSize: '0.64rem',
                        fontWeight: '700',
                        padding: '0.15rem 0.45rem',
                        borderRadius: 'var(--border-radius, 4px)',
                        backgroundColor: esAdicion ? 'var(--success-soft)' : esSupresion ? 'var(--danger-soft)' : 'var(--accent-soft)',
                        border: `1px solid ${esAdicion ? 'var(--success-color)' : esSupresion ? 'var(--danger-color)' : 'var(--accent-color)'}`,
                        color: esAdicion ? 'var(--success-color)' : esSupresion ? 'var(--danger-color)' : 'var(--accent-color)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.2rem'
                      }}>
                        {esAdicion && <FilePlus size={11} />}
                        {esSupresion && <FileMinus size={11} />}
                        {!esAdicion && !esSupresion && <Edit3 size={11} />}
                        <span>{t(`liveRoom.amendmentTypes.${prop.tipo}`, { defaultValue: prop.tipo })}</span>
                      </span>
                    </div>

                    {prop.articuloNumero && (
                      <span style={{ fontSize: '0.68rem', color: 'var(--muted-text)', fontWeight: '700' }}>
                        {prop.articuloNumero}
                      </span>
                    )}
                  </div>

                  {prop.textoOriginal && (
                    <div style={{
                      fontSize: '0.72rem',
                      color: 'var(--danger-color)',
                      backgroundColor: 'var(--danger-soft)',
                      borderLeft: '3px solid var(--danger-color)',
                      padding: '0.3rem 0.5rem',
                      borderRadius: '0 var(--border-radius, 4px) var(--border-radius, 4px) 0',
                      textDecoration: 'line-through'
                    }}>
                      {prop.textoOriginal}
                    </div>
                  )}

                  {prop.textoPropuesto && (
                    <div style={{
                      fontSize: '0.74rem',
                      color: 'var(--success-color)',
                      backgroundColor: 'var(--success-soft)',
                      borderLeft: '3px solid var(--success-color)',
                      padding: '0.3rem 0.5rem',
                      borderRadius: '0 var(--border-radius, 4px) var(--border-radius, 4px) 0',
                      fontWeight: '600'
                    }}>
                      + {prop.textoPropuesto}
                    </div>
                  )}

                  {prop.justificacion && (
                    <div style={{
                      fontSize: '0.68rem',
                      color: 'var(--muted-text)',
                      fontStyle: 'italic',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}>
                      <Quote size={10} style={{ opacity: 0.6 }} />
                      <span>{prop.justificacion}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end', marginTop: '0.2rem' }}>
                    <button
                      onClick={() => onRechazarPropuesta && onRechazarPropuesta(prop.id)}
                      style={{
                        backgroundColor: 'var(--danger-soft)',
                        border: '1px solid var(--danger-color)',
                        color: 'var(--danger-color)',
                        borderRadius: 'var(--border-radius, 4px)',
                        padding: '0.25rem 0.6rem',
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      {t('avisos.ignore')}
                    </button>

                    <button
                      onClick={() => onAprobarPropuesta && onAprobarPropuesta(prop)}
                      style={{
                        backgroundColor: 'var(--btn-bg)',
                        border: 'none',
                        color: 'var(--btn-text)',
                        borderRadius: 'var(--border-radius, 4px)',
                        padding: '0.25rem 0.7rem',
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.25rem'
                      }}
                    >
                      <Check size={12} />
                      <span>{t('ui.admitAmendment')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default BuzonPropuestasModal;
