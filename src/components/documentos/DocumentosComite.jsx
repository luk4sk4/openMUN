import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen, FileText, ScrollText, Download, Trash2, CheckCircle2, ChevronDown, ChevronRight, Search, HardDrive, AlertCircle,
  FileSignature, Eye, EyeOff, Scale, PenLine
} from 'lucide-react';
import ZonaArchivo, { BotonArchivo } from './ZonaArchivo';
import ResolucionFila from './ResolucionFila';
import MinimoAvales from './MinimoAvales';
import { ayuda, botonSecundario, campo, fila, mismaDelegacion, pastilla } from './estilos';
import { resolucionSeAbre } from '../../hooks/useResolucionesComite';
import { useConfirm } from '../../context/ConfirmContext';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import {
  LIMITES_POR_DEFECTO, MAXIMO_GUIAS, avalarResolucion, borrarDocumento, cambiarVisibilidad, descargarDocumento, documentosDisponibles, fijarMinimoAvales,
  listarDocumentos, problemaArchivo, revisarDocumento, subirDocumento, tamanoLegible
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
const subtitulo = { margin: 0, fontSize: '0.84rem', fontWeight: '700', color: 'var(--text-color)' };
const etiquetaCampo = { display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.76rem', fontWeight: '700' };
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
    <span style={{ ...pastilla, backgroundColor: estilo.bg, color: estilo.color }}>
      {(estado === 'aprobado' || estado === 'aprobada') && <CheckCircle2 size={12} aria-hidden="true" />}
      {texto}
    </span>
  );
}

// Pública o privada: icono y texto, nunca solo color.
function Visibilidad({ publico, texto }) {
  const Icono = publico ? Eye : EyeOff;
  return (
    <span style={{ ...pastilla, backgroundColor: 'transparent', color: publico ? 'var(--text-color)' : 'var(--muted-text)' }}>
      <Icono size={12} aria-hidden="true" /> {texto}
    </span>
  );
}

const fecha = (valor, idioma) => {
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(idioma || undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

// Documentos de un comité para el rol que lo abre:
//   · Normas de la conferencia: un archivo para toda la conferencia; lo sube la organización.
//     Normas especiales del comité: opcionales, un archivo; lo sube la organización o la Mesa.
//   · Guías de estudio: hasta diez; la Mesa o la organización las suben y deciden si son públicas
//     (las ve el comité) o privadas (solo Mesa y organización).
//   · Documento de posición: lo sube cada delegación; la Mesa lo revisa (comentario, estado y, si
//     quiere, un archivo corregido que sustituye al de la delegación) y decide si es público (lo ve
//     todo el comité) o privado. Si la delegación lo entregó por correo o en mano, la Mesa lo añade en
//     su nombre y así consta. La delegación sube una nueva versión que reemplaza la anterior.
//   · Resoluciones: borradores de delegaciones o de la Mesa, que las delegaciones patrocinan o
//     firman hasta reunir el mínimo para presentarse (informativo); la Mesa aprueba una, que se conserva
//     con el comité. Los borradores no aprobados se borran un mes después de su último cambio.
//     En el panel de la Mesa, cada borrador se puede abrir en el controlador de enmiendas
//     (onAbrirEnControlador), que señala el que tiene abierto (documentoEnControlador).
// El servidor decide qué llega a cada rol; aquí solo se muestra lo recibido y las acciones permitidas.
export default function DocumentosComite({ comiteId, conferenciaId, rol, pais = null, paises = [], onAbrirEnControlador = null, documentoEnControlador = null }) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const [datos, setDatos] = useState({ documentos: [], limites: LIMITES_POR_DEFECTO, cuota: null, avales: null });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const [abierta, setAbierta] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [tituloResolucion, setTituloResolucion] = useState('');
  const [tituloGuia, setTituloGuia] = useState('');
  const [guiaPublica, setGuiaPublica] = useState(true);
  const [comentarios, setComentarios] = useState({});

  const esMesa = rol === 'chair' || rol === 'org' || rol === 'secretariat';
  const revisa = esMesa;
  const esOrg = rol === 'org';
  const subeNormasComite = rol === 'org' || rol === 'chair';
  const esDelegacion = rol === 'delegate';
  const disponible = documentosDisponibles(comiteId, conferenciaId);

  const ultimaPeticion = useRef(0);
  const cargar = useCallback(async () => {
    if (!disponible) return;
    // Con muchas firmas seguidas hay varias peticiones a la vez: solo cuenta la última.
    const peticion = ++ultimaPeticion.current;
    try {
      const resultado = await listarDocumentos(comiteId, conferenciaId);
      if (peticion !== ultimaPeticion.current) return;
      setDatos({
        documentos: Array.isArray(resultado?.documentos) ? resultado.documentos : [],
        limites: { ...LIMITES_POR_DEFECTO, ...resultado?.limites },
        cuota: resultado?.cuota || null,
        avales: resultado?.avales || null // sin él, un servidor que aún no lleva firmas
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
    // Sin comité en el aviso: cambiaron las normas de la conferencia, que se ven desde cualquiera.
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

  // Ejecuta una acción con su indicador de espera y un mensaje claro si falla. `exito` puede ser
  // una función que recibe el resultado de la acción.
  const accion = async (clave, fn, exito) => {
    setOcupado(clave);
    setError(null);
    try {
      const resultado = await fn();
      const mensaje = typeof exito === 'function' ? exito(resultado) : exito;
      if (mensaje) avisar(mensaje);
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
    const limite = datos.limites[tipo === 'posicion' && extra.pais ? 'correccion' : tipo];
    const problema = problemaArchivo(archivo, limite, t);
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

  // Su error se muestra en la propia fila: en un móvil, el aviso general queda fuera de la pantalla.
  const avalar = async (doc, tipo) => {
    try {
      await avalarResolucion(comiteId, conferenciaId, doc.id, tipo);
      return null;
    } catch (err) {
      return mensajeErrorServidor(err, t);
    } finally {
      await cargar();
    }
  };

  // Por debajo del mínimo de firmas se puede aprobar igual, tras confirmarlo.
  const aprobar = async (doc) => {
    const aprobada = doc.estado === 'aprobada';
    const firmas = doc.avales?.length || 0;
    if (!aprobada && datos.avales && firmas < datos.avales.minimo) {
      const ok = await confirm({
        title: t('documents.endorsements.approveTitle'),
        message: t('documents.endorsements.approveBelow', { v0: doc.titulo || doc.nombre, v1: firmas, count: datos.avales.minimo }),
        confirmText: t('documents.endorsements.approveAnyway'),
        cancelText: t('common.cancel', 'Cancelar'),
        type: 'warning'
      });
      if (!ok) return;
    }
    await accion('revisar:' + doc.id, () => revisarDocumento(comiteId, conferenciaId, { id: doc.id, estado: aprobada ? 'borrador' : 'aprobada' }),
      aprobada ? t('documents.resolutions.unapproved') : t('documents.resolutions.approvedMsg', { v0: doc.titulo || doc.nombre }));
  };

  // El documento que una delegación entregó por correo o en mano: consta a su nombre. Lleva la versión que
  // la Mesa tiene delante, para que el servidor no sustituya una que la delegación acabe de enviar.
  const anadirRecibido = (nombre, doc, archivo) => subir('recibido:' + nombre, 'posicion', archivo,
    { pais: nombre, recibido: true, version: doc?.version ?? 0 }, t('documents.position.receivedUploaded', { v0: nombre }));

  // Quién subió un documento de posición, cuando no fue la propia delegación.
  const autoria = (doc) => {
    if (!doc.subidoPorRol || doc.subidoPorRol === 'delegate') return null;
    if (!doc.recibido) return t('documents.position.correctedByChair');
    return doc.subidoPorRol === 'org' ? t('documents.position.addedByOrg') : t('documents.position.addedByChair');
  };

  const visibilidad = (doc, publico, mensaje) =>
    accion('ver:' + doc.id, () => cambiarVisibilidad(comiteId, conferenciaId, { id: doc.id, publico }), mensaje);

  const todasLasPosiciones = (publico) => accion('ver:posiciones', () => cambiarVisibilidad(comiteId, conferenciaId, { tipo: 'posicion', publico }),
    (resultado) => {
      const n = Number(resultado?.cambiados) || 0;
      if (!n) return t('documents.position.nothingChanged');
      return publico ? t('documents.position.madeAllPublic', { v0: n }) : t('documents.position.madeAllPrivate', { v0: n });
    });

  const documentos = datos.documentos;
  const normas = documentos.find(d => d.tipo === 'normas') || null;
  const normasComite = documentos.find(d => d.tipo === 'normas_comite') || null;
  const guias = documentos.filter(d => d.tipo === 'guia');
  const posiciones = documentos.filter(d => d.tipo === 'posicion');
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
      aria-label={`${texto || t('documents.download')}: ${doc.titulo || doc.nombre}`}>
      <Download size={13} aria-hidden="true" /> {texto || t('documents.download')}
    </button>
  );

  const botonBorrar = (doc, pregunta) => (
    <button type="button" style={botonSecundario} disabled={ocupado === 'borrar:' + doc.id} onClick={() => borrar(doc, pregunta)}
      aria-label={`${t('documents.delete')}: ${doc.titulo || doc.nombre}`}>
      <Trash2 size={13} aria-hidden="true" /> {t('documents.delete')}
    </button>
  );

  // Una fila con el nombre del archivo, su detalle, pastillas opcionales y sus acciones.
  const filaArchivo = (doc, { icono: Icono = FileText, nombre, pastillas = null, acciones = null }) => (
    <div key={doc.id} style={fila}>
      <Icono size={16} aria-hidden="true" style={{ color: 'var(--muted-text)', flexShrink: 0 }} />
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: '700', fontSize: '0.84rem', overflowWrap: 'anywhere' }}>{nombre || doc.nombre}</span>
          {pastillas}
        </div>
        <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', overflowWrap: 'anywhere' }}>
          {nombre && nombre !== doc.nombre ? `${doc.nombre} · ` : ''}{detalle(doc)}
        </div>
      </div>
      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
        {botonBajar(doc)}
        {acciones}
      </div>
    </div>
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
  const posicionesPublicas = esDelegacion ? posiciones.filter(d => d.publico && !(pais && mismaDelegacion(d.pais, pais))) : [];
  const enviados = posiciones.length;
  const verNormas = Boolean(normas) || esOrg;
  const verNormasComite = Boolean(normasComite) || subeNormasComite;
  const textoVisibilidadGuia = publico => (publico ? t('documents.visibility.publicF') : t('documents.visibility.privateF'));
  const textoVisibilidadPosicion = publico => (publico ? t('documents.visibility.publicM') : t('documents.visibility.privateM'));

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

      {/* ── Normas (de la conferencia y, si las hay, especiales del comité) ── */}
      {!cargando && (verNormas || verNormasComite) && (
        <section style={tarjeta} aria-labelledby={`docs-normas-${comiteId}`}>
          <h3 id={`docs-normas-${comiteId}`} style={titulo}><Scale size={17} aria-hidden="true" style={{ color: 'var(--accent-color)' }} /> {t('documents.rules.title')}</h3>
          {verNormas && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div>
                <h4 style={subtitulo}>{t('documents.rules.conference')}</h4>
                <p style={{ ...ayuda, marginTop: '0.2rem' }}>{t('documents.rules.conferenceHelp')}</p>
              </div>
              {normas ? filaArchivo(normas, {
                icono: Scale,
                acciones: esOrg && botonBorrar(normas, t('documents.rules.conferenceDeleteConfirm'))
              }) : <p style={ayuda}>{t('documents.rules.conferenceNone')}</p>}
              {esOrg && (
                <ZonaArchivo
                  compacta
                  etiqueta={normas ? t('documents.rules.conferenceReplace') : t('documents.rules.conferenceUpload')}
                  limite={datos.limites.normas}
                  ocupado={ocupado === 'normas'}
                  onArchivo={(archivo) => subir('normas', 'normas', archivo, {}, t('documents.rules.conferenceUploaded'))}
                />
              )}
            </div>
          )}
          {verNormasComite && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', ...(verNormas && { borderTop: '1px solid var(--subborder-color)', paddingTop: '0.75rem' }) }}>
              <div>
                <h4 style={subtitulo}>{t('documents.rules.special')}</h4>
                <p style={{ ...ayuda, marginTop: '0.2rem' }}>{t('documents.rules.specialHelp')}</p>
              </div>
              {normasComite ? filaArchivo(normasComite, {
                icono: Scale,
                acciones: subeNormasComite && botonBorrar(normasComite, t('documents.rules.specialDeleteConfirm'))
              }) : <p style={ayuda}>{t('documents.rules.specialNone')}</p>}
              {subeNormasComite && (
                <ZonaArchivo
                  compacta
                  etiqueta={normasComite ? t('documents.rules.specialReplace') : t('documents.rules.specialUpload')}
                  limite={datos.limites.normas_comite}
                  ocupado={ocupado === 'normas_comite'}
                  onArchivo={(archivo) => subir('normas_comite', 'normas_comite', archivo, {}, t('documents.rules.specialUploaded'))}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* ── Guías de estudio ── */}
      <section style={tarjeta} aria-labelledby={`docs-guia-${comiteId}`}>
        <div>
          <h3 id={`docs-guia-${comiteId}`} style={titulo}><BookOpen size={17} aria-hidden="true" style={{ color: 'var(--accent-color)' }} /> {t('documents.guide.title')}</h3>
          <p style={{ ...ayuda, marginTop: '0.25rem' }}>{esMesa ? t('documents.guide.help', { v0: MAXIMO_GUIAS }) : t('documents.guide.helpMember')}</p>
        </div>
        {guias.length === 0 && !cargando && <p style={ayuda}>{t('documents.guide.none')}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {guias.map(guia => filaArchivo(guia, {
            icono: BookOpen,
            nombre: guia.titulo || guia.nombre,
            pastillas: esMesa && <Visibilidad publico={guia.publico} texto={textoVisibilidadGuia(guia.publico)} />,
            acciones: esMesa && (
              <>
                <button type="button" style={botonSecundario} disabled={ocupado === 'ver:' + guia.id}
                  onClick={() => visibilidad(guia, !guia.publico, guia.publico
                    ? t('documents.guide.madePrivate', { v0: guia.titulo || guia.nombre })
                    : t('documents.guide.madePublic', { v0: guia.titulo || guia.nombre }))}
                  aria-label={`${guia.publico ? t('documents.guide.makePrivate') : t('documents.guide.makePublic')}: ${guia.titulo || guia.nombre}`}>
                  {guia.publico ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                  {guia.publico ? t('documents.guide.makePrivate') : t('documents.guide.makePublic')}
                </button>
                {botonBorrar(guia, t('documents.guide.deleteConfirm', { v0: guia.titulo || guia.nombre }))}
              </>
            )
          }))}
        </div>
        {esMesa && (guias.length >= MAXIMO_GUIAS ? <p style={ayuda}>{t('documents.guide.full', { v0: MAXIMO_GUIAS })}</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label style={{ ...etiquetaCampo, flex: '1 1 220px' }}>
                {t('documents.guide.titleLabel')}
                <input value={tituloGuia} maxLength={200} onChange={(e) => setTituloGuia(e.target.value)}
                  placeholder={t('documents.guide.titlePlaceholder')} style={{ ...campo, fontWeight: 400 }} />
              </label>
              <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem', flex: '1 1 220px' }}>
                <legend style={{ fontSize: '0.76rem', fontWeight: '700', padding: 0, marginBottom: '0.3rem' }}>{t('documents.visibility.label')}</legend>
                {[true, false].map(opcion => (
                  <label key={String(opcion)} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input type="radio" name={`guia-visibilidad-${comiteId}`} checked={guiaPublica === opcion} onChange={() => setGuiaPublica(opcion)}
                      style={{ accentColor: 'var(--btn-bg)', margin: 0 }} />
                    {opcion ? t('documents.guide.publicOption') : t('documents.guide.privateOption')}
                  </label>
                ))}
              </fieldset>
            </div>
            <ZonaArchivo
              etiqueta={t('documents.guide.upload')}
              limite={datos.limites.guia}
              ocupado={ocupado === 'guia'}
              onArchivo={async (archivo) => {
                const extra = { publico: guiaPublica, ...(tituloGuia.trim() && { titulo: tituloGuia.trim() }) };
                if (await subir('guia', 'guia', archivo, extra, t('documents.guide.uploaded'))) setTituloGuia('');
              }}
            />
          </div>
        ))}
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
                    <Visibilidad publico={miPosicion.publico} texto={textoVisibilidadPosicion(miPosicion.publico)} />
                  </div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                    {detalle(miPosicion)}
                    {autoria(miPosicion) && (
                      <> · <PenLine size={11} aria-hidden="true" style={{ verticalAlign: '-1px' }} /> {autoria(miPosicion)}</>
                    )}
                  </span>
                  {miPosicion.comentario && (
                    <div style={{ fontSize: '0.8rem', lineHeight: 1.45, borderLeft: '2px solid var(--accent-color)', paddingLeft: '0.6rem', whiteSpace: 'pre-wrap' }}>
                      <strong>{t('documents.position.chairComment')}</strong> {miPosicion.comentario}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {botonBajar(miPosicion)}
                  {botonBorrar(miPosicion, t('documents.position.deleteOwnConfirm'))}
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

        {posicionesPublicas.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', borderTop: '1px solid var(--subborder-color)', paddingTop: '0.75rem' }}>
            <div>
              <h4 style={subtitulo}>{t('documents.position.publicOthers')}</h4>
              <p style={{ ...ayuda, marginTop: '0.2rem' }}>{t('documents.position.publicOthersHelp')}</p>
            </div>
            {posicionesPublicas.map(doc => filaArchivo(doc, { nombre: doc.pais }))}
          </div>
        )}

        {revisa && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: '700', flex: '1 1 200px' }}>
                {t('documents.position.summary', { v0: enviados, v1: Math.max(enviados, paises.length) })}
              </span>
              {enviados > 0 && (
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button type="button" style={botonSecundario} disabled={ocupado === 'ver:posiciones'} onClick={() => todasLasPosiciones(true)}>
                    <Eye size={13} aria-hidden="true" /> {t('documents.position.allPublic')}
                  </button>
                  <button type="button" style={botonSecundario} disabled={ocupado === 'ver:posiciones'} onClick={() => todasLasPosiciones(false)}>
                    <EyeOff size={13} aria-hidden="true" /> {t('documents.position.allPrivate')}
                  </button>
                </div>
              )}
            </div>
            {delegaciones.length > 8 || busqueda ? (
              <label style={{ position: 'relative', maxWidth: '320px' }}>
                <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{t('documents.position.search')}</span>
                <Search size={14} aria-hidden="true" style={{ position: 'absolute', left: '0.55rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-text)' }} />
                <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={t('documents.position.search')}
                  style={{ ...campo, paddingLeft: '1.9rem' }} />
              </label>
            ) : null}
            {delegaciones.length === 0 && !cargando && <p style={ayuda}>{t('documents.position.noDelegations')}</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {delegaciones.map(nombre => {
                const doc = posiciones.find(d => mismaDelegacion(d.pais, nombre));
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
                      {doc ? (
                        <>
                          <Estado estado={doc.estado} texto={`${doc.version > 1 ? t('documents.version', { v0: doc.version }) + ' · ' : ''}${textoEstado(doc.estado)}`} />
                          <Visibilidad publico={doc.publico} texto={textoVisibilidadPosicion(doc.publico)} />
                        </>
                      ) : <Estado estado="falta" texto={t('documents.position.missing')} />}
                      {doc ? botonBajar(doc) : (
                        <BotonArchivo etiqueta={t('documents.position.add')} descripcion={t('documents.position.addFor', { v0: nombre })} estilo={botonSecundario}
                          ocupado={ocupado === 'recibido:' + nombre} onArchivo={(archivo) => anadirRecibido(nombre, null, archivo)} />
                      )}
                    </div>
                    {expandida && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', paddingLeft: '1.6rem' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', overflowWrap: 'anywhere' }}>
                          {doc.nombre} · {detalle(doc)}
                          {autoria(doc) && ` · ${autoria(doc)}`}
                        </span>
                        <label style={etiquetaCampo}>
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
                        <ZonaArchivo
                          compacta
                          etiqueta={t('documents.position.uploadCorrection')}
                          ayuda={t('documents.position.correctionHelp', { v0: tamanoLegible(datos.limites.correccion) })}
                          limite={datos.limites.correccion}
                          ocupado={ocupado === 'correccion:' + nombre}
                          onArchivo={(archivo) => subir('correccion:' + nombre, 'posicion', archivo, { pais: nombre }, t('documents.position.correctionUploaded', { v0: nombre }))}
                        />
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button type="button" style={botonSecundario} disabled={ocupado === 'ver:' + doc.id}
                            onClick={() => visibilidad(doc, !doc.publico, doc.publico
                              ? t('documents.position.madePrivate', { v0: nombre }) : t('documents.position.madePublic', { v0: nombre }))}>
                            {doc.publico ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                            {doc.publico ? t('documents.position.makePrivate') : t('documents.position.makePublic')}
                          </button>
                          <BotonArchivo etiqueta={t('documents.position.replaceReceived')} descripcion={`${t('documents.position.replaceReceived')}: ${nombre}`}
                            estilo={botonSecundario} ocupado={ocupado === 'recibido:' + nombre} onArchivo={(archivo) => anadirRecibido(nombre, doc, archivo)} />
                          {botonBorrar(doc, t('documents.position.deleteConfirm', { v0: nombre }))}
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
          {datos.avales && !esMesa && <p style={{ ...ayuda, marginTop: '0.4rem' }}>{t('documents.endorsements.help', { count: datos.avales.minimo })}</p>}
          {datos.avales && esDelegacion && !pais && resoluciones.length > 0 && <p style={{ ...ayuda, marginTop: '0.4rem' }}>{t('documents.endorsements.chooseDelegation')}</p>}
        </div>
        {datos.avales && esMesa && (
          <MinimoAvales avales={datos.avales} ocupado={ocupado === 'minimo'}
            onGuardar={minimo => accion('minimo', () => fijarMinimoAvales(comiteId, conferenciaId, minimo),
              minimo === null ? t('documents.endorsements.minimumNowAutomatic') : t('documents.endorsements.minimumSaved', { count: minimo }))} />
        )}
        {resoluciones.length === 0 && !cargando && <p style={ayuda}>{t('documents.resolutions.none')}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {resoluciones.map(doc => {
            const propia = esDelegacion && pais && mismaDelegacion(doc.pais, pais);
            return (
              <ResolucionFila
                key={doc.id}
                doc={doc}
                detalle={detalle(doc)}
                minimo={datos.avales?.minimo ?? null}
                sinPasarLista={Boolean(datos.avales?.automatico && !datos.avales.presentes)}
                pais={pais}
                onAvalar={esDelegacion && pais ? tipo => avalar(doc, tipo) : null}
                pastillas={<>
                  <Estado estado={doc.estado} texto={textoEstado(doc.estado)} />
                  {documentoEnControlador === doc.id && (
                    <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--accent-color)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                      <FileSignature size={12} aria-hidden="true" /> {t('amendmentsSync.inController')}
                    </span>
                  )}
                </>}
                acciones={<>
                  {botonBajar(doc)}
                  {onAbrirEnControlador && resolucionSeAbre(doc) && (
                    <button type="button" style={botonSecundario} disabled={Boolean(ocupado)} onClick={() => abrirEnControlador(doc)}
                      aria-label={`${t('amendmentsSync.openInController')}: ${doc.titulo || doc.nombre}`}>
                      <FileSignature size={13} aria-hidden="true" /> {t('amendmentsSync.openInController')}
                    </button>
                  )}
                  {revisa && (
                    <button type="button" disabled={ocupado === 'revisar:' + doc.id} onClick={() => aprobar(doc)}
                      style={doc.estado === 'aprobada' ? botonSecundario : { ...botonSecundario, background: 'var(--btn-bg)', color: 'var(--btn-text)', border: 'none' }}>
                      {doc.estado === 'aprobada' ? t('documents.resolutions.unapprove') : <><CheckCircle2 size={13} aria-hidden="true" /> {t('documents.resolutions.approve')}</>}
                    </button>
                  )}
                  {(esMesa || (propia && doc.estado !== 'aprobada')) && botonBorrar(doc, t('documents.resolutions.deleteConfirm', { v0: doc.titulo || doc.nombre }))}
                </>}
              />
            );
          })}
        </div>
        {(revisa || (esDelegacion && pais)) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={etiquetaCampo}>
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
