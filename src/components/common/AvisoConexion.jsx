import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WifiOff, AlertCircle, LogIn, RefreshCw } from 'lucide-react';
import { useLiveRoom } from '../../context/LiveRoomContext';

// Debajo de la barra superior, para no tapar la navegación mientras se muestra.
const barra = {
  position: 'fixed',
  top: '72px',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'min(640px, calc(100% - 32px))',
  zIndex: 9000,
  display: 'flex',
  alignItems: 'flex-start',
  gap: '0.65rem',
  padding: '0.75rem 0.9rem',
  backgroundColor: 'var(--panel-color)',
  color: 'var(--text-color)',
  border: '1px solid var(--border-color)',
  borderRadius: 'var(--border-radius, 6px)',
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18)'
};
const titulo = { margin: 0, fontWeight: '700', fontSize: '0.88rem', lineHeight: 1.35 };
const texto = { margin: '0.2rem 0 0', fontSize: '0.8rem', lineHeight: 1.45, color: 'var(--muted-text)' };

// Estado de la conexión con la sala en vivo, siempre a la vista mientras importa:
//   · sin conexión con el servidor (Socket.IO reintenta solo): qué pasa con lo que se envía;
//   · no se pudo entrar o volver a entrar: por qué, y un botón para reintentarlo;
//   · la sesión de Mesa terminó: lo que haga ya no llega a la sala, y cómo volver a entrar.
// Quien participa (delegaciones, Secretaría, Staff, Backroom) vuelve a la pantalla de entrada
// con la explicación cuando su sesión termina, así que aquí solo aparece el aviso de la Mesa.
export default function AvisoConexion() {
  const { t } = useTranslation();
  const { avisoConexion, role, error, volverAEntrar, faltaPinMesa, entrarConPinDeMesa } = useLiveRoom();
  const [entrando, setEntrando] = useState(false);

  if (avisoConexion === 'sesion' || avisoConexion === 'fuera') {
    const sesion = avisoConexion === 'sesion';
    return (
      <div role="alert" style={{ ...barra, backgroundColor: 'var(--panel-color)' }}>
        <AlertCircle size={18} aria-hidden="true" style={{ color: 'var(--danger-color)', flexShrink: 0, marginTop: '1px' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={titulo}>{sesion ? t('connection.sessionEndedTitle') : t('connection.notInRoomTitle')}</p>
          <p style={texto}>{sesion ? t('connection.sessionEndedChair') : error || t('connection.errors.network')}</p>
        </div>
        <button
          type="button"
          disabled={entrando}
          onClick={async () => {
            if (faltaPinMesa) return entrarConPinDeMesa();
            setEntrando(true);
            await volverAEntrar();
            setEntrando(false);
          }}
          style={{
            flexShrink: 0,
            alignSelf: 'center',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            backgroundColor: 'var(--btn-bg)',
            color: 'var(--btn-text)',
            border: 'none',
            borderRadius: 'var(--border-radius, 6px)',
            padding: '0.45rem 0.8rem',
            fontWeight: '700',
            fontSize: '0.8rem',
            cursor: entrando ? 'wait' : 'pointer'
          }}
        >
          {sesion ? <LogIn size={14} aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
          {entrando ? t('ui.connecting') : faltaPinMesa ? t('liveRoom.enterWithPin') : sesion ? t('connection.reenter') : t('connection.retry')}
        </button>
      </div>
    );
  }

  if (avisoConexion === 'reconectando') {
    return (
      <div role="status" aria-live="polite" style={barra}>
        <WifiOff size={18} aria-hidden="true" style={{ color: 'var(--warning-color)', flexShrink: 0, marginTop: '1px' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={titulo}>{t('connection.reconnectingTitle')}</p>
          <p style={texto}>{role === 'chair' ? t('connection.reconnectingChair') : t('connection.reconnectingParticipant')}</p>
        </div>
      </div>
    );
  }

  return null;
}
