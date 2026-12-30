import React, { useState, useEffect } from 'react';
import { AlertCircle, Info, AlertTriangle, EyeOff, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../context/ConfirmContext';
import conferenceService from '../../services/conferenceService';
import { useAvisos } from '../../services/avisos';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import {
  formatearMensajeAviso,
  obtenerEtiquetaDestino,
  obtenerEtiquetaEmisor,
  useAvisosIgnorados,
  ignorarAviso,
  puedeBorrarAviso
} from '../../utils/announcementHelpers';

const ESTILOS_TIPO = {
  urgente: { bg: 'var(--danger-soft)', text: 'var(--danger-color)', solid: 'var(--danger-solid)', Icon: AlertCircle },
  alerta: { bg: 'var(--warning-soft)', text: 'var(--warning-color)', solid: 'var(--warning-solid)', Icon: AlertTriangle },
  logistica: { bg: 'var(--warning-soft)', text: 'var(--warning-color)', solid: 'var(--warning-solid)', Icon: AlertTriangle },
  info: { bg: 'var(--info-soft)', text: 'var(--info-color)', solid: 'var(--info-solid)', Icon: Info }
};

// Franja con los avisos de la conferencia que el servidor manda a esta persona (uno a la vez).
// Lee la misma lista que el resto de pantallas (useAvisos): sin sondeos.
const ConferenceBanner = ({
  role = null,
  comiteId = null,
  comites: propComites = null
}) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [comitesCargados, setComitesCargados] = useState([]);
  const [avisoActualIndex, setAvisoActualIndex] = useState(0);
  const descartados = useAvisosIgnorados();

  const conferenceId = conferenceService.obtenerSesionActiva()?.id?.toLowerCase() || null;
  const comiteGuardado = comiteId || (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') : null);
  const effectiveComiteId = comiteGuardado && comiteGuardado.toLowerCase() !== 'todos' ? comiteGuardado.toLowerCase() : null;
  const effectiveRole = role || (typeof window !== 'undefined' ? (localStorage.getItem('openmun_user_role') || 'chair') : 'chair');

  const tieneComitesProp = Array.isArray(propComites) && propComites.length > 0;
  useEffect(() => {
    if (tieneComitesProp || !conferenceId) return;
    let vivo = true;
    conferenceService.obtenerResumen(conferenceId).then(res => {
      if (vivo && Array.isArray(res?.comites)) setComitesCargados(res.comites);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [conferenceId, tieneComitesProp]);
  const comites = tieneComitesProp ? propComites : comitesCargados;

  const { avisos } = useAvisos({ conferenciaId: conferenceId, comiteId: effectiveComiteId, rol: effectiveRole });

  // El servidor ya decide quién lee cada aviso; aquí solo se quitan los descartados.
  const ignorados = new Set(descartados);
  const avisosVisibles = avisos.filter(a => a && a.activo !== false &&
    String(a.conferencia_id).toLowerCase() === conferenceId && !ignorados.has(String(a.id)));

  if (avisosVisibles.length === 0) return null;

  const aviso = avisosVisibles[avisoActualIndex % avisosVisibles.length];
  const puedeRetirar = puedeBorrarAviso(aviso, effectiveRole, effectiveComiteId);

  const handleBorrar = async () => {
    const ok = await confirm({
      title: t('avisos.deleteNoticeTitle'),
      message: t('avisos.deleteNoticeConfirm'),
      confirmText: t('avisos.deleteNotice'),
      cancelText: t('common.cancel'),
      type: 'danger'
    });
    if (!ok) return;
    try {
      await conferenceService.desactivarAviso(aviso.id, conferenceId, effectiveComiteId, effectiveRole);
      window.dispatchEvent(new CustomEvent('openmun_aviso_desactivado', { detail: { id: aviso.id, conferencia_id: aviso.conferencia_id } }));
    } catch (err) {
      confirm.alert(t('avisos.deleteNoticeError') + mensajeErrorServidor(err, t));
    }
  };

  const estilo = ESTILOS_TIPO[aviso.tipo] || ESTILOS_TIPO.info;
  const IconComponent = estilo.Icon;
  const metaDestino = obtenerEtiquetaDestino(aviso.comite_id, comites);
  const botonBase = {
    background: 'transparent',
    border: '1px solid currentColor',
    color: 'inherit',
    cursor: 'pointer',
    padding: '0.2rem 0.55rem',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    borderRadius: 'var(--border-radius, 6px)',
    fontSize: '0.74rem',
    fontWeight: '700'
  };

  return (
    <div role="status" style={{
      width: '100%',
      backgroundColor: estilo.bg,
      borderBottom: '1px solid var(--border-color)',
      color: estilo.text,
      padding: '0.55rem 1.2rem',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: '0.5rem 0.75rem',
      fontSize: '0.86rem',
      fontWeight: '600',
      position: 'relative',
      zIndex: 100,
      boxSizing: 'border-box'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', flex: '1 1 260px', minWidth: 0 }}>
        <IconComponent size={18} style={{ flexShrink: 0 }} aria-hidden="true" />

        <span style={{
          padding: '0.15rem 0.5rem',
          borderRadius: 'var(--border-radius, 6px)',
          backgroundColor: estilo.solid,
          color: 'var(--btn-text)',
          fontSize: '0.72rem',
          fontWeight: '800',
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          flexShrink: 0
        }}>
          {aviso.emisor ? obtenerEtiquetaEmisor(aviso.emisor) : t('ui.officialAnnouncement')}
        </span>

        {aviso.comite_id && aviso.comite_id !== 'GLOBAL' && (
          <span style={{
            padding: '0.12rem 0.45rem',
            borderRadius: 'var(--border-radius, 6px)',
            border: '1px solid currentColor',
            fontSize: '0.7rem',
            fontWeight: '800',
            flexShrink: 0
          }}>
            {t('ui.to')} {metaDestino.shortLabel}
          </span>
        )}

        <span style={{
          flex: '1 1 220px',
          minWidth: 0,
          maxHeight: '30dvh',
          overflowY: 'auto',
          overflowWrap: 'anywhere',
          lineHeight: 1.4,
          color: 'var(--text-color)'
        }}>
          {formatearMensajeAviso(aviso.mensaje, null, comites)}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        {avisosVisibles.length > 1 && (
          <>
            <span style={{ fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}>
              {(avisoActualIndex % avisosVisibles.length) + 1}/{avisosVisibles.length}
            </span>
            <button
              type="button"
              onClick={() => setAvisoActualIndex(prev => prev + 1)}
              style={{ ...botonBase, border: 'none', textDecoration: 'underline' }}
            >
              {t('timers.nextLabel')}
            </button>
          </>
        )}

        {puedeRetirar && (
          <button type="button" onClick={handleBorrar} title={t('avisos.deleteNoticeTooltip')} style={botonBase}>
            <Trash2 size={13} aria-hidden="true" />
            <span>{t('avisos.deleteNotice')}</span>
          </button>
        )}

        <button type="button" onClick={() => ignorarAviso(aviso.id)} title={t('avisos.dismissTooltip')} style={botonBase}>
          <EyeOff size={13} aria-hidden="true" />
          <span>{t('avisos.dismiss')}</span>
        </button>
      </div>
    </div>
  );
};

export default ConferenceBanner;
