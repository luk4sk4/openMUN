import i18n from '../languages/index.js';
import React, { useEffect, useState } from 'react';
import { Globe, Users, Shield, Landmark, Flag, Layers, Briefcase } from 'lucide-react';

// Avisos de la conferencia: el único tipo de aviso que hay. El servidor decide quién lee cada uno
// (backend/luax/src/realtime/handlers/notices.js); aquí solo se ponen nombres a los destinos, se
// arman las opciones del selector y se recuerda qué avisos ha enviado o descartado esta persona.

// Destinos de toda la conferencia. SECRETARIA y ORGANIZACION son la organización (rol org), no la
// Secretaría de un comité.
export const CODIGOS_DESTINO = {
  GLOBAL: 'GLOBAL',
  SECRETARIA: 'SECRETARIA',
  STAFF_ALL: 'STAFF_ALL',
  CHAIRS_ALL: 'CHAIRS_ALL'
};

// Destinos de un rol en un comité: <prefijo><id del comité>. El orden importa: SECRETARIA_COMITE_
// va antes que cualquier comprobación de SECRETARIA.
const PREFIJOS_ROL_COMITE = ['CHAIR_', 'STAFF_COMITE_', 'SECRETARIA_COMITE_', 'BACKROOM_', 'DELEGADOS_'];

const ROLES_ORGANIZACION = ['secretaria', 'organizacion', 'admin', 'org'];
export const esRolOrganizacion = rol => ROLES_ORGANIZACION.includes(String(rol || '').trim().toLowerCase());

/**
 * Separa un código de destino en { comite, prefijo }. comite es null en los destinos de toda la
 * conferencia; prefijo es null cuando el aviso va a todo el comité.
 */
export const desglosarDestino = (codigo) => {
  const raw = codigo == null ? '' : String(codigo).trim();
  const upper = raw.toUpperCase();
  if (!raw || ['GLOBAL', 'ALL', 'TODOS', 'SECRETARIA', 'ORGANIZACION', 'STAFF_ALL', 'CHAIRS_ALL'].includes(upper)) {
    return { comite: null, prefijo: null };
  }
  const prefijo = PREFIJOS_ROL_COMITE.find(p => upper.startsWith(p));
  return prefijo
    ? { comite: raw.slice(prefijo.length).toLowerCase(), prefijo }
    : { comite: raw.toLowerCase(), prefijo: null };
};

const nombreComite = (comiteId, comites = []) =>
  (comites || []).find(c => String(c?.id).toLowerCase() === String(comiteId).toLowerCase())?.nombre || comiteId;

// Opciones de un comité concreto, en el orden en que se ofrecen.
const opcionesDeComite = (comiteId) => [
  { value: comiteId, label: i18n.t('avisos.optCommitteeAll') },
  { value: `DELEGADOS_${comiteId}`, label: i18n.t('avisos.optCommitteeDelegates') },
  { value: `CHAIR_${comiteId}`, label: i18n.t('avisos.optCommitteeChair') },
  { value: `SECRETARIA_COMITE_${comiteId}`, label: i18n.t('avisos.optCommitteeSecretariat') },
  { value: `STAFF_COMITE_${comiteId}`, label: i18n.t('avisos.optCommitteeStaff') },
  { value: `BACKROOM_${comiteId}`, label: i18n.t('avisos.optCommitteeBackroom') }
];

/**
 * Grupos de destinos que puede elegir quien envía: [{ label, options: [{ value, label }] }].
 * Quien pertenece a un comité (Mesa, Secretaría, Staff de sala) solo puede escribir a su comité o a
 * toda la conferencia; la organización y el Staff de toda la conferencia, a cualquier comité.
 *
 * @param {Array} comites - Comités de la conferencia
 * @param {string|null} comiteId - Comité de quien envía (null si no está en ninguno)
 */
export const obtenerGruposDestino = (comites = [], comiteId = null) => {
  const conferencia = {
    label: i18n.t('avisos.groupConference'),
    options: [
      { value: 'GLOBAL', label: i18n.t('avisos.optConference') },
      { value: 'SECRETARIA', label: i18n.t('avisos.optOrganization') },
      { value: 'STAFF_ALL', label: i18n.t('avisos.optAllStaff') },
      { value: 'CHAIRS_ALL', label: i18n.t('avisos.optAllChairs') }
    ]
  };
  if (comiteId) {
    const id = String(comiteId).toLowerCase();
    return [
      { label: i18n.t('avisos.groupMyCommittee', { v0: nombreComite(id, comites) }), options: opcionesDeComite(id) },
      conferencia
    ];
  }
  return [
    conferencia,
    ...(comites || []).filter(c => c?.id).map(c => {
      const id = String(c.id).toLowerCase();
      return { label: c.nombre || id, options: opcionesDeComite(id) };
    })
  ];
};

const TONOS = {
  accent: { badgeBg: 'var(--accent-soft)', badgeColor: 'var(--accent-color)', badgeBorder: 'var(--subborder-color)' },
  info: { badgeBg: 'var(--info-soft)', badgeColor: 'var(--info-color)', badgeBorder: 'var(--subborder-color)' },
  warning: { badgeBg: 'var(--warning-soft)', badgeColor: 'var(--warning-color)', badgeBorder: 'var(--subborder-color)' },
  success: { badgeBg: 'var(--success-soft)', badgeColor: 'var(--success-color)', badgeBorder: 'var(--subborder-color)' },
  danger: { badgeBg: 'var(--danger-soft)', badgeColor: 'var(--danger-color)', badgeBorder: 'var(--subborder-color)' }
};

/**
 * Nombre legible, icono y colores (con su etiqueta, nunca solo color) del destino de un aviso.
 *
 * @param {string} codigo - El destino guardado en el aviso (`comite_id`)
 * @param {Array} comites - Comités de la conferencia
 */
export const obtenerEtiquetaDestino = (codigo, comites = []) => {
  const upper = codigo == null ? '' : String(codigo).trim().toUpperCase();
  const con = (label, icon, tono) => ({ label, shortLabel: label, icon, ...TONOS[tono] });

  if (!upper || ['GLOBAL', 'ALL', 'TODOS'].includes(upper)) return con(i18n.t('ui.entireConference'), Globe, 'accent');
  if (upper === 'SECRETARIA' || upper === 'ORGANIZACION') return con(i18n.t('avisos.targetOrganization'), Shield, 'info');
  if (upper === 'STAFF_ALL') return con(i18n.t('ui.allStaff2'), Users, 'warning');
  if (upper === 'CHAIRS_ALL') return con(i18n.t('ui.allChairs2'), Landmark, 'success');

  const { comite, prefijo } = desglosarDestino(codigo);
  const v0 = nombreComite(comite, comites);
  switch (prefijo) {
    case 'CHAIR_': return con(i18n.t('ui.chairOf3', { v0 }), Landmark, 'success');
    case 'STAFF_COMITE_': return con(i18n.t('avisos.targetCommitteeStaff', { v0 }), Users, 'warning');
    case 'SECRETARIA_COMITE_': return con(i18n.t('avisos.targetCommitteeSecretariat', { v0 }), Layers, 'info');
    case 'BACKROOM_': return con(i18n.t('avisos.targetCommitteeBackroom', { v0 }), Briefcase, 'info');
    case 'DELEGADOS_': return con(i18n.t('avisos.targetCommitteeDelegates', { v0 }), Flag, 'accent');
    default: return con(i18n.t('avisos.targetCommitteeAll', { v0 }), Globe, 'accent');
  }
};

/**
 * Nombre legible de quien envía. El servidor manda su rol ('organizacion', 'chair', 'staff',
 * 'secretariat', 'backroom', 'delegate'); los avisos antiguos traían un texto libre.
 */
export const obtenerEtiquetaEmisor = (emisor) => {
  const rol = String(emisor || '').trim().toLowerCase();
  if (!rol || esRolOrganizacion(rol)) return i18n.t('avisos.targetOrganization');
  const claves = { chair: 'avisos.senderChair', mesa: 'avisos.senderChair', staff: 'avisos.senderStaff', staff_global: 'avisos.senderStaff',
    secretariat: 'avisos.senderSecretariat', backroom: 'avisos.senderBackroom', delegate: 'avisos.senderDelegate' };
  return claves[rol] ? i18n.t(claves[rol]) : emisor;
};

/** Fecha y hora de un aviso en el idioma de la interfaz (o el texto tal cual si no es una fecha). */
export const formatearFechaAviso = (creadoEn) => {
  if (!creadoEn) return '';
  const fecha = new Date(creadoEn);
  if (Number.isNaN(fecha.getTime())) return String(creadoEn);
  try {
    return fecha.toLocaleString(i18n.language || undefined, { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return fecha.toLocaleString();
  }
};

const estiloEtiqueta = (tono) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.25rem',
  fontSize: '0.74rem',
  fontWeight: '800',
  padding: '0.12rem 0.5rem',
  borderRadius: 'var(--border-radius, 6px)',
  backgroundColor: tono.badgeBg,
  color: tono.badgeColor,
  border: `1px solid ${tono.badgeBorder}`,
  marginRight: '0.45rem',
  letterSpacing: '0.02em',
  verticalAlign: 'baseline'
});

/**
 * Muestra el texto de un aviso. Si empieza por `[Para X]` (avisos antiguos), X se muestra como
 * etiqueta; si se da un destino, se antepone su nombre.
 *
 * @param {string} mensaje - El texto del aviso
 * @param {string} comiteId - Destino guardado en el aviso, si se quiere mostrar delante
 * @param {Array} comites - Comités de la conferencia
 */
export const formatearMensajeAviso = (mensaje, comiteId = null, comites = []) => {
  if (!mensaje || typeof mensaje !== 'string') return mensaje;

  const match = mensaje.match(/^(\[(?:Para|PARA|para)\s+([^\]]+)\])\s*(.*)/s);
  if (match) {
    const [, , targetName, contenidoRestante] = match;
    const targetClean = targetName.trim();
    const targetLower = targetClean.toLowerCase();
    let tono = TONOS.accent;
    if (targetLower.includes('urgente') || targetLower.includes('alerta') || targetLower.includes('seguridad')) tono = TONOS.danger;
    else if (targetLower.includes('staff') || targetLower.includes('logistica') || targetLower.includes('logística')) tono = TONOS.warning;
    else if (targetLower.includes('secretar') || targetLower.includes('organizac') || targetLower.includes('presidencia')) tono = TONOS.info;

    return (
      <div style={{ display: 'inline', wordBreak: 'break-word' }}>
        <span style={estiloEtiqueta(tono)}>
          <span style={{ opacity: 0.75, fontWeight: '600' }}>{i18n.t('ui.to')}</span>
          <span>{targetClean}</span>
        </span>
        <span>{contenidoRestante}</span>
      </div>
    );
  }

  if (comiteId && !['GLOBAL', 'ALL', 'TODOS'].includes(String(comiteId).toUpperCase())) {
    const meta = obtenerEtiquetaDestino(comiteId, comites);
    return (
      <div style={{ display: 'inline', wordBreak: 'break-word' }}>
        <span style={estiloEtiqueta(meta)}>
          <span style={{ opacity: 0.75, fontWeight: '600' }}>{i18n.t('ui.to')}</span>
          <span>{meta.shortLabel}</span>
        </span>
        <span>{mensaje}</span>
      </div>
    );
  }

  return <span>{mensaje}</span>;
};

// ── AVISOS PROPIOS (QUIÉN LO ENVIÓ) ──
export const STORAGE_MIS_AVISOS = 'openmun_mis_avisos';
export const STORAGE_AVISOS_IGNORADOS = 'openmun_descartados_avisos';

const leerLista = (clave) => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(clave);
    const lista = raw ? JSON.parse(raw) : [];
    return Array.isArray(lista) ? lista.map(String) : [];
  } catch {
    return [];
  }
};

const guardarLista = (clave, lista) => {
  try { localStorage.setItem(clave, JSON.stringify(lista)); } catch { /* sin almacenamiento: solo esta vista */ }
};

/** IDs de los avisos que se enviaron desde este navegador. */
export const obtenerAvisosPropios = () => leerLista(STORAGE_MIS_AVISOS);

/** Recuerda que este navegador envió un aviso (para ofrecer retirarlo). */
export const registrarAvisoPropio = (avisoId) => {
  if (!avisoId || typeof window === 'undefined') return;
  const actuales = obtenerAvisosPropios();
  const strId = String(avisoId);
  if (!actuales.includes(strId)) guardarLista(STORAGE_MIS_AVISOS, [...actuales, strId]);
};

/**
 * Si se ofrece retirar un aviso. Coincide con la regla del servidor: la organización, quien lo
 * envió y la Mesa del comité al que iba. El servidor vuelve a comprobarlo.
 *
 * @param {object} aviso - El aviso
 * @param {string} rolActual - Rol de quien mira
 * @param {string|null} comiteActual - Comité de quien mira
 */
export const puedeBorrarAviso = (aviso, rolActual = null, comiteActual = null) => {
  if (!aviso) return false;
  if (esRolOrganizacion(rolActual)) return true;
  if (obtenerAvisosPropios().includes(String(aviso.id ?? aviso))) return true;
  const rol = String(rolActual || '').trim().toLowerCase();
  if ((rol === 'chair' || rol === 'mesa') && comiteActual) {
    const { comite } = desglosarDestino(aviso.comite_id);
    return Boolean(comite) && comite === String(comiteActual).toLowerCase();
  }
  return false;
};

// ── AVISOS DESCARTADOS (OCULTOS SOLO EN ESTE NAVEGADOR, EN localStorage) ──

/** IDs de los avisos que esta persona ha descartado. */
export const obtenerAvisosIgnorados = () => leerLista(STORAGE_AVISOS_IGNORADOS);

/** Oculta un aviso de la vista de esta persona. */
export const ignorarAviso = (avisoId) => {
  if (!avisoId || typeof window === 'undefined') return;
  const strId = String(avisoId);
  const actuales = obtenerAvisosIgnorados();
  if (actuales.includes(strId)) return;
  guardarLista(STORAGE_AVISOS_IGNORADOS, [...actuales, strId]);
  window.dispatchEvent(new CustomEvent('openmun_aviso_ignorado', { detail: { id: strId } }));
};

/** Vuelve a mostrar un aviso descartado. */
export const restaurarAvisoIgnorado = (avisoId) => {
  if (!avisoId || typeof window === 'undefined') return;
  const strId = String(avisoId);
  guardarLista(STORAGE_AVISOS_IGNORADOS, obtenerAvisosIgnorados().filter(id => id !== strId));
  window.dispatchEvent(new CustomEvent('openmun_aviso_restaurado', { detail: { id: strId } }));
};

/** Lista de avisos descartados, al día en todas las pantallas abiertas. */
export const useAvisosIgnorados = () => {
  const [ignorados, setIgnorados] = useState(obtenerAvisosIgnorados);
  useEffect(() => {
    const releer = () => setIgnorados(obtenerAvisosIgnorados());
    window.addEventListener('openmun_aviso_ignorado', releer);
    window.addEventListener('openmun_aviso_restaurado', releer);
    window.addEventListener('openmun_session_cleared', releer);
    return () => {
      window.removeEventListener('openmun_aviso_ignorado', releer);
      window.removeEventListener('openmun_aviso_restaurado', releer);
      window.removeEventListener('openmun_session_cleared', releer);
    };
  }, []);
  return ignorados;
};
