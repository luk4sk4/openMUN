import { luaxAccess } from './luaxAccess.js';

// Documentos de un comité: guías de estudio (hasta diez, públicas o privadas), documentos de
// posición (uno por delegación, público o privado; la corrección de la Mesa sustituye su archivo),
// resoluciones (borradores; una aprobada), normas especiales del comité (opcionales) y las normas de
// toda la conferencia, que llegan con la lista de cualquier comité.
// Los archivos viajan por HTTP; listar, revisar, cambiar la visibilidad y borrar, por la conexión de la sala.
export const TIPOS_DOCUMENTO = Object.freeze(['guia', 'posicion', 'correccion', 'resolucion', 'normas', 'normas_comite']);
export const MAXIMO_GUIAS = 10;
export const ACEPTA_DOCUMENTOS = '.pdf,.docx,.doc,.odt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text';
const EXTENSIONES = /\.(pdf|docx|doc|odt)$/i;

// Límites por defecto; el servidor envía los suyos con la lista.
export const LIMITES_POR_DEFECTO = Object.freeze({
  guia: 25 * 1024 * 1024,
  posicion: 5 * 1024 * 1024,
  correccion: 10 * 1024 * 1024,
  resolucion: 5 * 1024 * 1024,
  normas: 25 * 1024 * 1024,
  normas_comite: 25 * 1024 * 1024
});

// Hay documentos cuando este navegador tiene abierta la sala del comité en el servidor. En Local no los
// hay: pedirlos solo mostraría «la sesión ha caducado».
export const documentosDisponibles = (comiteId, conferenciaId) => Boolean(comiteId && luaxAccess?.socketSession(comiteId, conferenciaId));

export function tamanoLegible(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const redondo = (valor, decimales) => Number(valor.toFixed(decimales)).toString();
  if (bytes < 1024 * 1024 * 1024) return `${redondo(bytes / (1024 * 1024), bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${redondo(bytes / (1024 * 1024 * 1024), 1)} GB`;
}

// Comprobación previa en el navegador (el servidor vuelve a comprobarlo todo): tipo y tamaño.
export function problemaArchivo(file, limite, t) {
  if (!file) return t('documents.errors.noFile');
  if (!EXTENSIONES.test(file.name || '')) return t('documents.errors.type');
  if (Number.isFinite(limite) && file.size > limite) return t('documents.errors.size', { v0: tamanoLegible(limite) });
  if (file.size === 0) return t('documents.errors.empty');
  return null;
}

export const listarDocumentos = (comiteId, conferenciaId) => luaxAccess.listDocuments(comiteId, conferenciaId);
export const subirDocumento = (comiteId, conferenciaId, datos) => luaxAccess.uploadDocument(comiteId, conferenciaId, datos);
export const revisarDocumento = (comiteId, conferenciaId, datos) => luaxAccess.reviewDocument(comiteId, conferenciaId, datos);
// { id, publico } para una guía o un documento de posición; { tipo: 'posicion', publico } para todos.
export const cambiarVisibilidad = (comiteId, conferenciaId, datos) => luaxAccess.setDocumentVisibility(comiteId, conferenciaId, datos);
// Patrocinar ('patrocina'), firmar ('firma') o retirar (null) un borrador de resolución.
export const avalarResolucion = (comiteId, conferenciaId, id, tipo) => luaxAccess.endorseDocument(comiteId, conferenciaId, { id, tipo });
// Firmas necesarias para presentar un borrador; null vuelve al mínimo automático.
export const fijarMinimoAvales = (comiteId, conferenciaId, minimo) => luaxAccess.setEndorsementThreshold(comiteId, conferenciaId, minimo);
export const borrarDocumento = (comiteId, conferenciaId, id) => luaxAccess.deleteDocument(comiteId, conferenciaId, id);

// Descarga el archivo con la sesión de la sala y lo guarda con su nombre.
export async function descargarDocumento(comiteId, conferenciaId, documento) {
  const { blob, nombre } = await luaxAccess.downloadDocument(comiteId, conferenciaId, documento.id);
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre || documento.nombre || 'documento';
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Comité y conferencia de la sala que la Mesa tiene abierta en el panel.
export function comiteDeLaSala(roomId) {
  const guardado = clave => (typeof window !== 'undefined' ? localStorage.getItem(clave) : null);
  return {
    comiteId: (guardado('openmun_current_comite_id') || roomId || '').toLowerCase(),
    conferenciaId: guardado('openmun_current_conf_id') || null
  };
}

// Descarga un documento sin guardarlo en el equipo, como archivo para leerlo en el navegador.
export async function leerDocumento(comiteId, conferenciaId, documento) {
  const { blob, nombre } = await luaxAccess.downloadDocument(comiteId, conferenciaId, documento.id);
  const archivo = nombre || documento.nombre || 'documento';
  return new File([blob], archivo, { type: blob.type || documento.mime || '' });
}
