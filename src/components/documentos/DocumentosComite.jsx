import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, FileText, ScrollText, Download, Trash2, CheckCircle2, ChevronDown, ChevronRight, Search, HardDrive, AlertCircle, FileSignature } from 'lucide-react';
import ZonaArchivo from './ZonaArchivo';
import { resolucionSeAbre } from '../../hooks/useResolucionesComite';
import { useConfirm } from '../../context/ConfirmContext';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import {
  LIMITES_POR_DEFECTO, borrarDocumento, descargarDocumento, documentosDisponibles, listarDocumentos,
  problemaArchivo, revisarDocumento, subirDocumento, tamanoLegible
} from '../../services/documentos';

// ── Estilos (tokens del sistema de diseño) ─────────────────────────────────────────────────────
const tarjeta = {
  backgroundColor: 'var(--panel-color)',
  border: '1px solid var(--border-color)',
  borderRadius: 'var(--border-radius, 6px)',
  padding: '1rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.75rem',
  minWidth: 0
};
const titulo = { margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.95rem', fontWeight: '700', color: 'var(--text-color)' };
const ayuda = { margin: 0, fontSize: '0.76rem', color: 'var(--muted-text)', lineHeight: 1.45 };
const fila = {
  display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap',
  padding: '0.6rem 0.7rem', border: '1px solid var(--subborder-color)', borderRadius: 'var(--border-radius, 6px)',
  backgroundColor: 'var(--card-header-bg)', minWidth: 0
};
const botonSecundario = {
  display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: 'transparent',
  border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius, 6px)', color: 'var(--text-color)',
  padding: '0.35rem 0.65rem', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer', flexShrink: 0
};
const campo = {
  width: '100%', boxSizing: 'border-box', padding: '0.5rem 0.65rem', fontSize: '0.84rem', color: 'var(--text-color)',
  backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius, 6px)'
};
const ESTILO_ESTADO = {
  pendiente: { bg: 'var(--warning-soft)', color: 'var(--warning-color)' },
  revisado: { bg: 'var(--accent-soft)', color: 'var(--accent-color)' },
  aprobado: { bg: 'var(--success-soft)', color: 'var(--success-color)' },
  aprobada: { bg: 'var(--success-soft)', color: 'var(--success-color)' },
  borrador: { bg: 'var(--card-header-bg)', color: 'var(--muted-text)' },
  falta: { bg: 'transparent', color: 'var(--muted-text)' }
};

function Estado({ estado, texto }) {
  const estilo = ESTILO_ESTADO[estado] || ESTILO_ESTADO.falta;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.7rem', fontWeight: '800',
      padding: '0.12rem 0.5rem', borderRadius: '100px', border: '1px solid var(--border-color)',
      backgroundColor: estilo.bg, color: estilo.color, whiteSpace: 'nowrap'
    }}>
      {(estado === 'aprobado' || estado === 'aprobada') && <CheckCircle2 size={12} aria-hidden="true" />}
      {texto}
    </span>
  );
}

const fecha = (valor, idioma) => {
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(idioma || undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const mismaDelegacion = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Documentos de un comité para el rol que lo abre:
//   · Guía de estudio: la sube la Mesa o la organización; la ve toda la conferencia.
//   · Documento de posición: lo sube cada delegación; la Mesa lo revisa (comentario, estado y, si
//     quiere, un archivo corregido) y la delegación sube una nueva versión que reemplaza la anterior.
//   · Resoluciones: borradores de delegaciones o de la Mesa; la Mesa aprueba una, que se conserva
//     con el comité. Los borradores no aprobados se borran un mes después de su último cambio.
//     En el panel de la Mesa, cada borrador se puede abrir en el controlador de enmiendas
//     (onAbrirEnControlador), que señala el que tiene abierto (documentoEnControlador).
export default function DocumentosComite({ comiteId, conferenciaId, rol, pais = null, paises = [], onAbrirEnControlador = null, documentoEnControlador = null }) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const [datos, setDatos] = useState({ documentos: [], limites: LIMITES_POR_DEFECTO, cuota: null });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const [abierta, setAbierta] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [tituloResolucion, setTituloResolucion] = useState('');
  const [comentarios, setComentarios] = useState({});

  const esMesa = rol === 'chair' || rol === 'org' || rol === 'secretariat';
  const revisa = esMesa || rol === 'secretariat';
  const esDelegacion = rol === 'delegate';
  const disponible = documentosDisponibles() && Boolean(comiteId);

  const cargar = useCallback(async () => {
    if (!disponible) return;
    try {
      const resultado = await listarDocumentos(comiteId, conferenciaId);
      setDatos({
        documentos: Array.isArray(resultado?.documentos) ? resultado.documentos : [],
        limites: { ...LIMITES_POR_DEFECTO, ...(resultado?.limites || {}) },
        cuota: resultado?.cuota || null
      });
      setError(null);
    } catch (err) {
      setError(mensajeErrorServidor(err, t));
    } finally {
      setCargando(false);
    }
  }, [disponible, comiteId, conferenciaId, t]);

  useEffect(() => {
    setCargando(true);
    cargar();
    const alCambiar = (e) => {
      if (!e.detail?.comiteId || e.detail.comiteId === comiteId) cargar();
    };
    window.addEventListener('openmun_documentos_actualizados', alCambiar);
    return () => window.removeEventListener('openmun_documentos_actualizados', alCambiar);
  }, [cargar, comiteId]);

  const avisar = (texto) => {
    setAviso(texto);
    setTimeout(() => setAviso(actual => (actual === texto ? null : actual)), 4000);
  };

  // Ejecuta una acción con su indicador de espera y un mensaje claro si falla.
  const accion = async (clave, fn, exito) => {
    setOcupado(clave);
    setError(null);
    try {
      await fn();
      if (exito) avisar(exito);
      await cargar();
      return true;
    } catch (err) {
      setError(mensajeErrorServidor(err, t));
      return false;
    } finally {
      setOcupado(null);
    }
  };

  const subir = (clave, tipo, archivo, extra = {}, exito) => {
    const problema = problemaArchivo(archivo, datos.limites[tipo], t);
    if (problema) {
      setError(problema);
      return Promise.resolve(false);
    }
    return accion(clave, () => subirDocumento(comiteId, conferenciaId, { tipo, file: archivo, nombre: archivo.name, ...extra }), exito);
  };

  const descargar = (doc) => accion('bajar:' + doc.id, () => descargarDocumento(comiteId, conferenciaId, doc));

  const abrirEnControlador = async (doc) => {
    setOcupado('controlador:' + doc.id);
    setError(null);
    try {
      await onAbrirEnControlador(doc);
    } catch (err) {
      setError(err?.message || mensajeErrorServidor(err, t));
    } finally {
      setOcupado(null);
    }
  };

  const borrar = async (doc, pregunta) => {
    const ok = await confirm({
      title: t('documents.deleteTitle'),
      message: pregunta,
      confirmText: t('documents.delete'),
      cancelText: t('common.cancel', 'Cancelar'),
      type: 'danger'
    });
    if (ok) await accion('borrar:' + doc.id, () => borrarDocumento(comiteId, conferenciaId, doc.id), t('documents.deleted'));
  };

  const documentos = datos.documentos;
  const guia = documentos.find(d => d.tipo === 'guia') || null;
  const posiciones = documentos.filter(d => d.tipo === 'posicion');
  const correcciones = documentos.filter(d => d.tipo === 'correccion');
  const resoluciones = documentos.filter(d => d.tipo === 'resolucion')
    .sort((a, b) => (a.estado === 'aprobada' ? -1 : b.estado === 'aprobada' ? 1 : String(a.subidoEn).localeCompare(String(b.subidoEn))));

  const textoEstado = estado => ({
    pendiente: t('documents.status.pending'),
    revisado: t('documents.status.reviewed'),
    aprobado: t('documents.status.approved'),
    aprobada: t('documents.status.approvedResolution'),
    borrador: t('documents.status.draft')
  }[estado] || estado);

  const detalle = doc => [tamanoLegible(doc.tamano), doc.version > 1 ? t('documents.version', { v0: doc.version }) : null, fecha(doc.actualizadoEn || doc.subidoEn, i18n.language)]
    .filter(Boolean).join(' · ');

  const botonBajar = (doc, texto) => (
    <button type="button" style={botonSecundario} disabled={ocupado === 'bajar:' + doc.id} onClick={() => descargar(doc)}
      aria-label={`${texto || t('documents.download')}: ${doc.nombre}`}>
      <Download size={13} aria-hidden="true" /> {texto || t('documents.download')}
    </button>
  );

  // Lista de delegaciones para quien revisa: las del comité y cualquier documento de otra.
  const delegaciones = useMemo(() => {
    const nombres = paises.map(p => (typeof p === 'string' ? p : p?.nombre)).filter(Boolean);
    for (const doc of posiciones) if (!nombres.some(n => mismaDelegacion(n, doc.pais))) nombres.push(doc.pais);
    const q = busqueda.trim().toLowerCase();
    return nombres.filter(n => !q || n.toLowerCase().includes(q)).sort((a, b) => a.localeCompare(b, 'es'));
  }, [paises, posiciones, busqueda]);

  if (!disponible) {
    return <p style={ayuda}>{t('documents.needsServer')}</p>;
  }

  const miPosicion = esDelegacion && pais ? posiciones.find(d => mismaDelegacion(d.pais, pais)) : null;
  const miCorreccion = esDelegacion && pais ? correcciones.find(d => mismaDelegacion(d.pais, pais)) : null;
  const enviados = posiciones.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0 }}>
      {(error || aviso) && (
        <p role={error ? 'alert' : 'status'} style={{
          margin: 0, display: 'flex', gap: '0.45rem', alignItems: 'flex-start', fontSize: '0.8rem', lineHeight: 1.45,
          color: 'var(--text-color)', backgroundColor: error ? 'var(--danger-soft)' : 'var(--success-soft)',
          border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius, 6px)', padding: '0.55rem 0.75rem'
        }}>
          {error ? <AlertCircle size={15} aria-hidden="true" style={{ color: 'var(--danger-color)', flexShrink: 0, marginTop: '1px' }} />
            : <CheckCircle2 size={15} aria-hidden="true" style={{ color: 'var(--success-color)', flexShrink: 0, marginTop: '1px' }} />}
          <span>{error || aviso}</span>
        </p>
      )}

      {cargando && <p style={ayuda}>{t('documents.loading')}</p>}

      {/* ── Guía de estudio ── */}
      <section style={tarjeta} aria-labelledby={`docs-guia-${comiteId}`}>
        <div>
          <h3 id={`docs-guia-${comiteId}`} style={titulo}><BookOpen size={17} aria-hidden="true" style={{ color: 'var(--accent-color)' }} /> {t('documents.guide.title')}</h3>
          <p style={{ ...ayuda, marginTop: '0.25rem' }}>{t('documents.guide.help')}</p>
        </div>
        {guia ? (
          <div style={fila}>
            <FileText size={16} aria-hidden="true" style={{ color: 'var(--muted-text)', flexShrink: 0 }} />
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <div style={{ fontWeight: '700', fontSize: '0.84rem', overflowWrap: 'anywhere' }}>{guia.nombre}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{detalle(guia)}</div>
            </div>
            {botonBajar(guia)}
            {esMesa && (
              <button type="button" style={botonSecundario} onClick={() => borrar(guia, t('documents.guide.deleteConfirm'))}
                aria-label={`${t('documents.delete')}: ${guia.nombre}`}>
                <Trash2 size={13} aria-hidden="true" /> {t('documents.delete')}
              </button>
            )}
          </div>
        ) : !cargando && <p style={ayuda}>{t('documents.guide.none')}</p>}
        {esMesa && (
          <ZonaArchivo
            etiqueta={guia ? t('documents.guide.replace') : t('documents.guide.upload')}
            limite={datos.limites.guia}
            ocupado={ocupado === 'guia'}
            onArchivo={(archivo) => subir('guia', 'guia', archivo, {}, t('documents.guide.uploaded'))}
          />
        )}
      </section>

      {/* ── Documentos de posición ── */}
      <section style={tarjeta} aria-labelledby={`docs-posicion-${comiteId}`}>
        <div>
          <h3 id={`docs-posicion-${comiteId}`} style={titulo}><FileText size={17} aria-hidden="true" style={{ color: 'var(--accent-color)' }} /> {t('documents.position.title')}</h3>
          <p style={{ ...ayuda, marginTop: '0.25rem' }}>{esDelegacion ? t('documents.position.helpDelegate') : t('documents.position.helpChair')}</p>
        </div>

        {esDelegacion && !pais && <p style={ayuda}>{t('documents.position.chooseDelegation')}</p>}

        {esDelegacion && pais && (
          <>
            {miPosicion ? (
              <div style={{ ...fila, alignItems: 'flex-start' }}>
                <FileText size={16} aria-hidden="true" style={{ color: 'var(--muted-text)', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: '700', fontSize: '0.84rem', overflowWrap: 'anywhere' }}>{miPosicion.nombre}</span>
                    <Estado estado={miPosicion.estado} texto={textoEstado(miPosicion.estado)} />
                  </div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{detalle(miPosicion)}</span>
                  {miPosicion.comentario && (
                    <div style={{ fontSize: '0.8rem', lineHeight: 1.45, borderLeft: '2px solid var(--accent-color)', paddingLeft: '0.6rem', whiteSpace: 'pre-wrap' }}>
                      <strong>{t('documents.position.chairComment')}</strong> {miPosicion.comentario}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {botonBajar(miPosicion)}
                  {miCorreccion && botonBajar(miCorreccion, t('documents.position.downloadCorrection'))}
                  <button type="button" style={botonSecundario} onClick={() => borrar(miPosicion, t('documents.position.deleteOwnConfirm'))}
                    aria-label={`${t('documents.delete')}: ${miPosicion.nombre}`}>
                    <Trash2 size={13} aria-hidden="true" /> {t('documents.delete')}
                  </button>
                </div>
              </div>
            ) : !cargando && <p style={ayuda}>{t('documents.position.notSent')}</p>}
            <ZonaArchivo
              etiqueta={miPosicion ? t('documents.position.uploadNew') : t('documents.position.upload')}
              ayuda={miPosicion ? t('documents.position.replaceHelp', { v0: miPosicion.version, v1: tamanoLegible(datos.limites.posicion) }) : undefined}
              limite={datos.limites.posicion}
              ocupado={ocupado === 'posicion'}
              onArchivo={(archivo) => subir('posicion', 'posicion', archivo, {}, t('documents.position.uploaded'))}
            />
          </>
        )}

        {revisa && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: '700' }}>
                {t('documents.position.summary', { v0: enviados, v1: Math.max(enviados, paises.length) })}
              </span>
              {delegaciones.length > 8 || busqueda ? (
                <label style={{ position: 'relative', flex: '1 1 200px', maxWidth: '320px' }}>
                  <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{t('documents.position.search')}</span>
                  <Search size={14} aria-hidden="true" style={{ position: 'absolute', left: '0.55rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-text)' }} />
                  <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={t('documents.position.search')}
                    style={{ ...campo, paddingLeft: '1.9rem' }} />
                </label>
              ) : null}
            </div>
            {delegaciones.length === 0 && !cargando && <p style={ayuda}>{t('documents.position.noDelegations')}</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {delegaciones.map(nombre => {
                const doc = posiciones.find(d => mismaDelegacion(d.pais, nombre));
                const correccion = correcciones.find(d => mismaDelegacion(d.pais, nombre));
                const expandida = abierta === nombre && doc;
                const comentario = comentarios[nombre] ?? doc?.comentario ?? '';
                return (
                  <div key={nombre} style={{ ...fila, flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <button type="button" disabled={!doc} onClick={() => setAbierta(expandida ? null : nombre)} aria-expanded={Boolean(expandida)}
                        style={{ ...botonSecundario, border: 'none', padding: '0.2rem', cursor: doc ? 'pointer' : 'default', opacity: doc ? 1 : 0.4 }}
                        aria-label={`${t('documents.position.review')}: ${nombre}`}>
                        {expandida ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
                      </button>
                      <span style={{ fontWeight: '700', fontSize: '0.84rem', flex: '1 1 140px', minWidth: 0, overflowWrap: 'anywhere' }}>{nombre}</span>
                      {doc ? <Estado estado={doc.estado} texto={`${doc.version > 1 ? t('documents.version', { v0: doc.version }) + ' · ' : ''}${textoEstado(doc.estado)}`} />
                        : <Estado estado="falta" texto={t('documents.position.missing')} />}
                      {doc && botonBajar(doc)}
                    </div>
                    {expandida && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', paddingLeft: '1.6rem' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{doc.nombre} · {detalle(doc)}</span>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.76rem', fontWeight: '700' }}>
                          {t('documents.position.commentLabel')}
                          <textarea rows={3} maxLength={4000} value={comentario} onChange={(e) => setComentarios(prev => ({ ...prev, [nombre]: e.target.value }))}
                            placeholder={t('documents.position.commentPlaceholder')} style={{ ...campo, resize: 'vertical', fontWeight: 400 }} />
                        </label>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {['revisado', 'aprobado', 'pendiente'].map(estado => (
                            <button key={estado} type="button" disabled={ocupado === 'revisar:' + doc.id}
                              onClick={() => accion('revisar:' + doc.id, () => revisarDocumento(comiteId, conferenciaId, { id: doc.id, estado, comentario }), t('documents.position.reviewSaved', { v0: nombre }))}
                              style={estado === 'revisado' ? { ...botonSecundario, backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)', border: 'none' } : botonSecundario}>
                              {estado === 'revisado' ? t('documents.position.markReviewed') : estado === 'aprobado' ? t('documents.position.markApproved') : t('documents.position.markPending')}
                            </button>
                          ))}
                        </div>
                        {esMesa && (
                          <ZonaArchivo
                            compacta
                            etiqueta={correccion ? t('documents.position.replaceCorrection') : t('documents.position.uploadCorrection')}
                            ayuda={t('documents.position.correctionHelp', { v0: tamanoLegible(datos.limites.correccion) })}
                            limite={datos.limites.correccion}
                            ocupado={ocupado === 'correccion:' + nombre}
                            onArchivo={(archivo) => subir('correccion:' + nombre, 'correccion', archivo, { pais: nombre }, t('documents.position.correctionUploaded', { v0: nombre }))}
                          />
                        )}
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {correccion && botonBajar(correccion, t('documents.position.downloadCorrection'))}
                          {esMesa && (
                            <button type="button" style={botonSecundario} onClick={() => borrar(doc, t('documents.position.deleteConfirm', { v0: nombre }))}>
                              <Trash2 size={13} aria-hidden="true" /> {t('documents.delete')}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {!esDelegacion && !revisa && <p style={ayuda}>{t('documents.position.privateNote')}</p>}
      </section>

      {/* ── Resoluciones ── */}
      <section style={tarjeta} aria-labelledby={`docs-resolucion-${comiteId}`}>
        <div>
          <h3 id={`docs-resolucion-${comiteId}`} style={titulo}><ScrollText size={17} aria-hidden="true" style={{ color: 'var(--accent-color)' }} /> {t('documents.resolutions.title')}</h3>
          <p style={{ ...ayuda, marginTop: '0.25rem' }}>{t('documents.resolutions.help')}</p>
        </div>
        {resoluciones.length === 0 && !cargando && <p style={ayuda}>{t('documents.resolutions.none')}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {resoluciones.map(doc => {
            const propia = esDelegacion && pais && mismaDelegacion(doc.pais, pais);
            return (
              <div key={doc.id} style={fila}>
                <ScrollText size={16} aria-hidden="true" style={{ color: 'var(--muted-text)', flexShrink: 0 }} />
                <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: '700', fontSize: '0.84rem', overflowWrap: 'anywhere' }}>{doc.titulo || doc.nombre}</span>
                    <Estado estado={doc.estado} texto={textoEstado(doc.estado)} />
                    {documentoEnControlador === doc.id && (
                      <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--accent-color)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                        <FileSignature size={12} aria-hidden="true" /> {t('amendmentsSync.inController')}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                    {(doc.pais || t('documents.resolutions.byChair'))} · {detalle(doc)}
                  </div>
                </div>
                {botonBajar(doc)}
                {onAbrirEnControlador && resolucionSeAbre(doc) && (
                  <button type="button" style={botonSecundario} disabled={Boolean(ocupado)} onClick={() => abrirEnControlador(doc)}
                    aria-label={`${t('amendmentsSync.openInController')}: ${doc.titulo || doc.nombre}`}>
                    <FileSignature size={13} aria-hidden="true" /> {t('amendmentsSync.openInController')}
                  </button>
                )}
                {revisa && (
                  <button type="button" disabled={ocupado === 'revisar:' + doc.id}
                    onClick={() => accion('revisar:' + doc.id, () => revisarDocumento(comiteId, conferenciaId, { id: doc.id, estado: doc.estado === 'aprobada' ? 'borrador' : 'aprobada' }),
                      doc.estado === 'aprobada' ? t('documents.resolutions.unapproved') : t('documents.resolutions.approvedMsg', { v0: doc.titulo || doc.nombre }))}
                    style={doc.estado === 'aprobada' ? botonSecundario : { ...botonSecundario, backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)', border: 'none' }}>
                    {doc.estado === 'aprobada' ? t('documents.resolutions.unapprove') : <><CheckCircle2 size={13} aria-hidden="true" /> {t('documents.resolutions.approve')}</>}
                  </button>
                )}
                {(esMesa || (propia && doc.estado !== 'aprobada')) && (
                  <button type="button" style={botonSecundario} onClick={() => borrar(doc, t('documents.resolutions.deleteConfirm', { v0: doc.titulo || doc.nombre }))}
                    aria-label={`${t('documents.delete')}: ${doc.titulo || doc.nombre}`}>
                    <Trash2 size={13} aria-hidden="true" /> {t('documents.delete')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {(revisa || (esDelegacion && pais)) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.76rem', fontWeight: '700' }}>
              {t('documents.resolutions.titleLabel')}
              <input value={tituloResolucion} maxLength={200} onChange={(e) => setTituloResolucion(e.target.value)}
                placeholder={t('documents.resolutions.titlePlaceholder')} style={{ ...campo, fontWeight: 400 }} />
            </label>
            <ZonaArchivo
              etiqueta={t('documents.resolutions.upload')}
              ayuda={tituloResolucion.trim() ? undefined : t('documents.resolutions.titleFirst')}
              limite={datos.limites.resolucion}
              deshabilitada={!tituloResolucion.trim()}
              ocupado={ocupado === 'resolucion'}
              onArchivo={async (archivo) => {
                if (await subir('resolucion', 'resolucion', archivo, { titulo: tituloResolucion.trim() }, t('documents.resolutions.uploaded'))) setTituloResolucion('');
              }}
            />
          </div>
        )}
      </section>

      {datos.cuota && (
        <p style={{ ...ayuda, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <HardDrive size={14} aria-hidden="true" />
          {t('documents.quota', { v0: tamanoLegible(datos.cuota.usado), v1: tamanoLegible(datos.cuota.total) })}
        </p>
      )}
    </div>
  );
}
