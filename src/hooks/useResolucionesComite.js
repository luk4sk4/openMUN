import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../context/SessionContext';
import { useLiveRoom } from '../context/LiveRoomContext';
import { useConfirm } from '../context/ConfirmContext';
import { mensajeErrorServidor } from '../utils/mensajesServidor';
import { extraerTextoDeArchivo, generarResolucionDocx } from '../utils/documentHandlers';
import { parsearResolucion } from '../utils/resolutionUtils';
import { borrarDocumento, comiteDeLaSala, documentosDisponibles, leerDocumento, listarDocumentos, subirDocumento } from '../services/documentos';

// El controlador solo sabe leer el texto de Word moderno y PDF.
const SE_PUEDE_ABRIR = /\.(docx|pdf)$/i;
export const resolucionSeAbre = doc => SE_PUEDE_ABRIR.test(doc?.nombre || '');

// Une los borradores de «Resoluciones» (archivos del comité en el servidor) con el controlador de
// enmiendas (estado de la sesión en vivo):
//   · abrir(doc): lee el borrador y lo pone en el controlador, sin las enmiendas del texto anterior.
//     Devuelve true si lo abrió y false si no; con { lanzar: true } un fallo lanza su mensaje.
//   · guardar(): sube el texto consolidado del controlador como un borrador nuevo en «Resoluciones». Si el
//     abierto ya era una copia guardada así y nadie la ha firmado, la nueva ocupa su sitio.
// El controlador recuerda de qué borrador viene (enmiendasSesion.documentoOrigen) para que ambas
// partes lo señalen.
export default function useResolucionesComite({ listar = true } = {}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { enmiendasSesion, setEnmiendasSesion } = useSession();
  const { roomId } = useLiveRoom() || {};
  const { comiteId, conferenciaId } = comiteDeLaSala(roomId);
  const disponible = documentosDisponibles(comiteId, conferenciaId);
  const [resoluciones, setResoluciones] = useState([]);
  const [ocupado, setOcupado] = useState(null);
  const [error, setError] = useState(null);
  const sesionRef = useRef(enmiendasSesion);
  sesionRef.current = enmiendasSesion;

  const cargar = useCallback(async () => {
    if (!disponible) return;
    try {
      const resultado = await listarDocumentos(comiteId, conferenciaId);
      setResoluciones((resultado?.documentos || []).filter(d => d.tipo === 'resolucion'));
      setError(null);
    } catch (err) {
      setError(mensajeErrorServidor(err, t));
    }
  }, [disponible, comiteId, conferenciaId, t]);

  useEffect(() => {
    if (!listar) return undefined;
    cargar();
    const alCambiar = (e) => {
      if (!e.detail?.comiteId || e.detail.comiteId === comiteId) cargar();
    };
    window.addEventListener('openmun_documentos_actualizados', alCambiar);
    return () => window.removeEventListener('openmun_documentos_actualizados', alCambiar);
  }, [listar, cargar, comiteId]);

  // Otro texto en el controlador: las enmiendas eran del anterior y se van con él, así que se pregunta.
  const confirmarCambio = useCallback(titulo => {
    const { articulos = [], enmiendas = [] } = sesionRef.current || {};
    if (!articulos.length && !enmiendas.length) return true;
    return confirm({
      title: t('amendmentsSync.replaceTitle'),
      message: t('amendmentsSync.replaceMessage', { v0: titulo }),
      confirmText: t('amendmentsSync.open'),
      cancelText: t('common.cancel', 'Cancelar'),
      type: 'warning'
    });
  }, [confirm, t]);
  const poner = useCallback((titulo, texto, documentoOrigen = null) => setEnmiendasSesion({
    tituloProyecto: titulo, textoResolucion: texto, articulos: parsearResolucion(texto), enmiendas: [], documentoOrigen
  }), [setEnmiendasSesion]);

  const abrir = useCallback(async (doc, { lanzar = false } = {}) => {
    const fallo = (mensaje) => {
      if (lanzar) throw new Error(mensaje);
      setError(mensaje);
      return false;
    };
    if (!resolucionSeAbre(doc)) return fallo(t('amendmentsSync.unsupported'));
    if (sesionRef.current?.documentoOrigen?.id !== doc.id && !await confirmarCambio(doc.titulo || doc.nombre)) return false;
    setOcupado('abrir:' + doc.id);
    setError(null);
    try {
      const archivo = await leerDocumento(comiteId, conferenciaId, doc);
      const { texto } = await extraerTextoDeArchivo(archivo);
      if (!texto?.trim()) throw new Error(t('ui.couldNotExtractFileTextOrTheDocumentIsEmpty'));
      const copia = sesionRef.current?.documentoOrigen?.id === doc.id && sesionRef.current.documentoOrigen.copia === true;
      poner(doc.titulo || doc.nombre, texto, { id: doc.id, titulo: doc.titulo || doc.nombre, ...(copia && { copia }) });
      return true;
    } catch (err) {
      return fallo(mensajeErrorServidor(err, t));
    } finally {
      setOcupado(null);
    }
  }, [comiteId, conferenciaId, confirmarCambio, poner, t]);

  const guardar = useCallback(async () => {
    const actual = sesionRef.current || {};
    const base = (actual.tituloProyecto || '').trim() || t('ui.draftResolution');
    // Con enmiendas aceptadas ya no es el texto que se firmó: el título lo dice, para no confundirlos.
    const enmendado = (actual.enmiendas || []).some(e => e.estado === 'aceptada') && !base.endsWith(t('amendmentsSync.amendedTitle', { v0: '' }));
    const titulo = enmendado ? t('amendmentsSync.amendedTitle', { v0: base }) : base;
    const copia = actual.documentoOrigen?.copia ? actual.documentoOrigen.id : null;
    setOcupado('guardar');
    setError(null);
    try {
      const blob = await generarResolucionDocx({ titulo, articulos: actual.articulos || [], textoRaw: actual.textoResolucion || '' });
      const nombre = `${titulo.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'resolucion'}.docx`;
      const file = new File([blob], nombre, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      const doc = await subirDocumento(comiteId, conferenciaId, { tipo: 'resolucion', file, nombre, titulo: titulo.slice(0, 200) });
      setEnmiendasSesion({ ...sesionRef.current, documentoOrigen: { id: doc.id, titulo: doc.titulo || titulo, copia: true } });
      // La nueva ya está a salvo: si la anterior no se puede quitar, sobra un borrador y no se pierde nada.
      if (copia) {
        const { documentos = [] } = await listarDocumentos(comiteId, conferenciaId).catch(() => ({}));
        const anterior = documentos.find(d => d.id === copia);
        if (anterior?.estado === 'borrador' && !anterior.avales?.length) await borrarDocumento(comiteId, conferenciaId, copia).catch(() => {});
      }
      await cargar();
      return doc;
    } catch (err) {
      setError(mensajeErrorServidor(err, t));
      return null;
    } finally {
      setOcupado(null);
    }
  }, [comiteId, conferenciaId, cargar, setEnmiendasSesion, t]);

  return {
    disponible,
    resoluciones,
    ocupado,
    error,
    limpiarError: () => setError(null),
    documentoOrigen: enmiendasSesion?.documentoOrigen || null,
    abrir,
    // Un texto que no es de «Resoluciones» (un archivo del equipo, el ejemplo). Devuelve si se cambió.
    async sustituir(titulo, texto) {
      if (!await confirmarCambio(titulo)) return false;
      poner(titulo, texto);
      return true;
    },
    guardar,
    recargar: cargar
  };
}
