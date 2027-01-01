import i18n from '../languages/index.js';
import { normalizarSesionesDebate } from './debateSessions.js';
import { sanitizeString as baseSanitizeString } from './sanitizeInput.js';
import { normalizeSpeakerNote } from './speakerNotes.js';
import { normalizarPuntuacion, puntuacionDeOtraVersion } from '../../backend/luax/src/shared/puntuacion.mjs';
import { normalizarCamara } from '../../backend/luax/src/shared/camara.mjs';
/**
 * sessionValidator.js
 * Validador robusto de archivos de sesión JSON para OpenMUN.
 * Comprueba sintaxis, estructura requerida y tipos de datos antes de importar
 * para prevenir errores de ejecución, inyecciones XSS y roturas de estado.
 */

export const SESSION_STORAGE_KEYS = [
  'openmun_tipo_sesion',
  'openmun_paises',
  'openmun_oradores',
  'openmun_oradores_caucus',
  'openmun_intervenciones',
  'openmun_mociones',
  'openmun_historico_mociones',
  'openmun_historico_enmiendas',
  'openmun_historico_votaciones',
  'openmun_puntuacion',
  'openmun_caucus',
  'openmun_votacion',
  'openmun_camara',
  'openmun_agenda',
  'openmun_comite',
  'openmun_enmiendas',
  'sesion_activa.json',
  'openmun_crisis_eventos',
  'openmun_crisis_reloj',
  'openmun_cronometros',
  'openmun_reloj_debate',
  'openmun_oradores_historial',
  'openmun_cronometro_enmiendas',
  'openmun_mesa_activa',
  'openmun_notes',
  'openmun_notas_oradores',
  'openmun_historico_discursos_extra',
  'openmun_historico_preguntas_extra',
  'openmun_historico_tiempo_extra',
  'openmun_announcements',
  'openmun_enmiendas_propuestas',
  'openmun_room_settings',
  'openmun_last_country',
  'openmun_current_comite_id',
  'openmun_current_comite_nombre',
  'openmun_current_conf_id',
  'openmun_descartados_avisos',
  'openmun_mis_avisos',
  'openmun_user_role',
  'openmun_last_room_id',
  'openmun_active_conference',
  'openmun_cloud_active_comite',
  'openmun_cloud_propias',
  'openmun_cloud_account',
  'openmun_conf_comites'
];

/**
 * Limpia los datos de la sesión anterior en localStorage y sessionStorage
 * @param {Array<string>} conservarKeys - Claves que no deben ser eliminadas (opcional)
 * Quien entra en otro comité usa dejarComite (almacen.js), que antes guarda una copia.
 */
export function limpiarDatosSesionPrevia(conservarKeys = [], almacen = localStorage) {
  const toKeep = new Set(conservarKeys);
  SESSION_STORAGE_KEYS.forEach(k => {
    if (!toKeep.has(k)) {
      try {
        almacen.removeItem(k);
      } catch (e) {
        console.warn('Error eliminando clave de almacenamiento:', k, e);
      }
    }
  });
  try {
    sessionStorage.removeItem('openmun_descartados_avisos');
    sessionStorage.removeItem('openmun_notes');
    sessionStorage.removeItem('openmun_pase_asistencia');
  } catch {}
}

export const ALLOWED_STORAGE_KEYS = new Set([
  'openmun_paises',
  'openmun_oradores',
  'openmun_oradores_caucus',
  'openmun_intervenciones',
  'openmun_mociones',
  'openmun_historico_mociones',
  'openmun_historico_enmiendas',
  'openmun_historico_votaciones',
  'openmun_puntuacion',
  'openmun_caucus',
  'openmun_votacion',
  'openmun_camara',
  'openmun_agenda',
  'openmun_comite',
  'openmun_enmiendas',
  'openmun_crisis_eventos',
  'openmun_crisis_reloj',
  'openmun_notes',
  'openmun_notas_oradores',
  'openmun_historico_discursos_extra',
  'openmun_historico_preguntas_extra',
  'openmun_historico_tiempo_extra',
  'openmun_room_settings',
  'openmun_config',
  'openmun_tipo_sesion',
  'openmun_announcements',
  'openmun_timer_dual_active'
]);

/**
 * Sanea cadenas de texto eliminando scripts ejecutables y protocolos peligrosos,
 * limitando además la longitud para prevenir ataques de denegación de servicio en memoria.
 */
export function sanitizeString(str, maxLength = 50000) {
  if (typeof str !== 'string') return '';
  return baseSanitizeString(str, maxLength)
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/javascript\s*:/gi, '');
}

/**
 * Sanea recursivamente un objeto o array para neutralizar intentos de Prototype Pollution
 * (__proto__, constructor, prototype) y sanear cadenas de texto anidadas.
 */
export function deepSanitize(val, depth = 0) {
  if (depth > 20) return null;
  if (val === null || typeof val !== 'object') {
    if (typeof val === 'string') {
      return sanitizeString(val);
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map(item => deepSanitize(item, depth + 1));
  }
  const cleanObj = {};
  for (const [k, v] of Object.entries(val)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
      continue;
    }
    cleanObj[k] = deepSanitize(v, depth + 1);
  }
  return cleanObj;
}

const texto = (valor, max) => sanitizeString(typeof valor === 'number' ? String(valor) : valor, max);
const TIPOS_SESION = new Set(['formal', 'informal', 'receso', 'votacion']);

// Las delegaciones de una copia, vengan de donde vengan. Las banderas propias son imágenes (base64),
// así que no se recortan como un texto corto.
function normalizarPaises(paises, estatusPorDefecto, ajustes) {
  // Los comités antiguos no tienen ids: su nombre hace de id (así se puntúan y votan), y tiene que ser el
  // mismo cada vez que se lee la copia.
  const veces = new Map();
  for (const p of paises) if (p && typeof p === 'object') veces.set(p.nombre, (veces.get(p.nombre) || 0) + 1);
  const ids = new Set(paises.map(p => texto(p?.id, 100)));
  const porNombre = p => (veces.get(p.nombre) === 1 && typeof p.nombre === 'string' && p.nombre.length <= 100 && !ids.has(p.nombre) ? texto(p.nombre, 100) : '');
  const extras = ajustes?.discursosExtra || {};
  return paises.filter(p => p && typeof p === 'object').map((p, idx) => {
    const id = texto(p.id, 100) || porNombre(p) || `pais_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
    const dados = [p.discursos, p.discursosDados].map(n => (n === null || n === '' ? NaN : Number(n))).find(Number.isFinite);
    return {
      ...p,
      id,
      nombre: texto(p.nombre, 200) || texto(p.name, 200) || i18n.t('ui.delegation', { v0: idx + 1 }),
      bandera: texto(p.bandera, 300000) || texto(p.flag, 300000) || '🌐',
      veto: Boolean(p.veto ?? p.tieneVeto),
      estatus: texto(p.estatus, 50) || estatusPorDefecto,
      equipo: texto(p.equipo, 150) || texto(p.team || p.colegio || p.escuela || p.institucion, 150),
      delegado: texto(p.delegado, 150) || texto(p.delegate, 150),
      // La copia guarda el total, con los ajustes a mano dentro; el histórico los vuelve a sumar.
      discursos: dados === undefined ? undefined : Math.max(0, dados - (Number(extras[`TODOS_${id}`]) || 0)),
      mediaNotas: Number.isFinite(Number(p.mediaNotas ?? NaN)) ? Number(p.mediaNotas) : undefined
    };
  });
}

// Lo que trae una copia, sea un valor o el texto JSON que guardaba localStorage.
const leerValor = valor => {
  if (typeof valor !== 'string') return valor;
  try { return JSON.parse(valor); } catch { return undefined; }
};
const listaDe = valor => (Array.isArray(valor) ? valor : []);

// Un JSON que solo trae delegaciones (y quizá el nombre del comité) es una lista, no un comité entero:
// usarlo cambia la lista y no borra el debate ni la puntuación. norm: lo que leyó normalizarDatosComite.
export function esSoloLista(json, norm) {
  let datos;
  try { datos = typeof json === 'string' ? JSON.parse(json) : json; } catch { return false; }
  if (datos?.localStorageSnapshot || /^openmun_/.test(datos?.tipo || '')) return false;
  const { agendaSesion: agenda } = norm;
  const listas = [norm.registroIntervenciones, norm.mociones, norm.historicoMociones, norm.oradoresCola, norm.oradoresCaucus,
    norm.historicoEnmiendas, norm.historicoVotaciones, norm.notasOradores, norm.notes, norm.eventosCrisis, norm.enmiendasSesion?.articulos,
    agenda?.temasPropuestos, agenda?.ordenDia, agenda?.sesionesDebate];
  return !norm.puntuacion && !agenda?.establecida && !agenda?.temaActual && !listas.some(lista => lista?.length);
}

export function validateSessionJSON(rawInput) {
  let parsed = null;

  // 1. Validar sintaxis JSON si viene como texto
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return {
        valid: false,
        errorType: 'EMPTY_CONTENT',
        message: i18n.t('ui.theFileIsEmpty')
      };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (syntaxErr) {
      return {
        valid: false,
        errorType: 'SYNTAX_ERROR',
        message: i18n.t('ui.jsonSyntaxError', { v0: syntaxErr.message })
      };
    }
  } else if (rawInput && typeof rawInput === 'object') {
    parsed = rawInput;
  } else {
    return {
      valid: false,
      errorType: 'INVALID_TYPE',
      message: i18n.t('ui.theContentIsNotAValidJsonObject')
    };
  }

  // 2. Comprobar que sea un objeto plano (no null ni array de primer nivel)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      errorType: 'NOT_AN_OBJECT',
      message: i18n.t('ui.theFileMustBeAJsonObjectContainingSessionData')
    };
  }

  // 3. Descartar explícitamente formatos ajenos conocidos (ComfyUI workflows, etc.)
  if (
    parsed.last_node_id !== undefined ||
    parsed.last_link_id !== undefined ||
    (Array.isArray(parsed.nodes) && parsed.nodes.some(n => n && (n.widgets_values !== undefined || n.pos !== undefined)))
  ) {
    return {
      valid: false,
      errorType: 'NOT_OPENMUN_SESSION',
      message: i18n.t('ui.theFileUsesAnUnsupportedFormatComfyuiWorkflowRatherThan')
    };
  }

  // 4. Comprobar si tiene claves representativas de openMUN y sanear snapshot
  const rawSnapshot = parsed.localStorageSnapshot && typeof parsed.localStorageSnapshot === 'object'
    ? parsed.localStorageSnapshot
    : {};

  const snapshot = {};
  for (const [key, value] of Object.entries(rawSnapshot)) {
    if (key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
      if (ALLOWED_STORAGE_KEYS.has(key) || (key.startsWith('openmun_') && !key.includes('__'))) {
        snapshot[key] = typeof value === 'string' ? sanitizeString(value) : deepSanitize(value);
      }
    }
  }

  const hasExplicitBackupTag = parsed.tipo === 'openmun_full_backup' || parsed.tipo === 'openmun_session';
  const hasSnapshotKey = Object.keys(snapshot).some(k => k.startsWith('openmun_'));
  const hasPrefixedKey = Object.keys(parsed).some(k => k.startsWith('openmun_'));

  const directSessionKeys = [
    'paises',
    'oradoresCola',
    'oradoresGSL',
    'oradoresCaucus',
    'registroIntervenciones',
    'intervenciones',
    'mociones',
    'historicoMociones',
    'historicoEnmiendas',
    'historicoVotaciones',
    'puntuacion',
    'caucusActivo',
    'votacionSesion',
    'agendaSesion',
    'enmiendasSesion',
    'proyectoResolucion',
    'resolucion',
    'alertasCrisis',
    'eventosCrisis',
    'crisisEventos',
    'relojCrisis',
    'relojSimulacion',
    'notes',
    'openmun_notes',
    'notasOradores',
    'speakerNotes',
    'openmun_notas_oradores',
    'ajustesHistorico',
    'camara',
    'openmun_historico_discursos_extra'
  ];

  const hasDirectSessionKey = directSessionKeys.some(k => k in parsed);

  // Validar si 'config' o 'openmun_config' es una configuración real de OpenMUN
  const rawConfig = parsed.config || parsed.openmun_config || snapshot.openmun_config;
  let hasValidOpenMunConfig = false;
  if (rawConfig) {
    try {
      const cfgObj = typeof rawConfig === 'string' ? JSON.parse(rawConfig) : rawConfig;
      if (cfgObj && typeof cfgObj === 'object' && !Array.isArray(cfgObj)) {
        if (cfgObj.layouts && typeof cfgObj.layouts === 'object' && !Array.isArray(cfgObj.layouts)) {
          hasValidOpenMunConfig = true;
        } else if (cfgObj.theme && typeof cfgObj.theme === 'object' && (cfgObj.theme.backgroundColor || cfgObj.theme.primaryColor)) {
          hasValidOpenMunConfig = true;
        } else if (cfgObj.accessibility && typeof cfgObj.accessibility === 'object' && (cfgObj.accessibility.themeMode !== undefined || cfgObj.accessibility.dyslexiaMode !== undefined)) {
          hasValidOpenMunConfig = true;
        }
      }
    } catch {
      hasValidOpenMunConfig = false;
    }
  }

  const hasComiteKey = typeof parsed.nombreComite === 'string' || typeof parsed.comision === 'string';

  const isRecognizedSession = hasExplicitBackupTag || hasSnapshotKey || hasDirectSessionKey || hasPrefixedKey || (hasComiteKey && hasValidOpenMunConfig) || hasValidOpenMunConfig;

  if (!isRecognizedSession) {
    return {
      valid: false,
      errorType: 'NOT_OPENMUN_SESSION',
      message: i18n.t('toast.invalidSessionFormatDesc')
    };
  }

  // 5. Validar y sanear estructuras internas para evitar crashes
  const sanitized = deepSanitize(parsed) || {};
  sanitized.localStorageSnapshot = snapshot;

  // Modo de debate
  const rawTipo = sanitized.tipoSesion || sanitized.tipo_sesion || snapshot.openmun_tipo_sesion;
  sanitized.tipoSesion = TIPOS_SESION.has(rawTipo) ? rawTipo : undefined;

  // Países
  const rawPaises = sanitized.paises || snapshot.openmun_paises;
  if (rawPaises !== undefined) {
    if (!Array.isArray(rawPaises)) {
      return {
        valid: false,
        errorType: 'CORRUPT_PAISES',
        message: i18n.t('ui.theCountryListPaisesMustBeAnArray')
      };
    }
    // Asegurar que cada país tenga al menos un identificador y nombre válidos
    sanitized.paises = normalizarPaises(rawPaises, 'Presente', sanitized.ajustesHistorico || snapshot.openmun_ajustes_historico);
  }

  // Las reglas de la cámara, con sus límites; una copia sin ellas es de un comité que no las tiene.
  if (sanitized.camara !== undefined || snapshot.openmun_camara !== undefined) sanitized.camara = normalizarCamara(leerValor(sanitized.camara ?? snapshot.openmun_camara));

  // Oradores
  const rawOradores = sanitized.oradoresCola || sanitized.oradoresGSL || snapshot.openmun_oradores;
  if (rawOradores !== undefined && !Array.isArray(rawOradores)) {
    return {
      valid: false,
      errorType: 'CORRUPT_ORADORES',
      message: i18n.t('ui.theSpeakersListOradorescolaMustBeAnArray')
    };
  }

  // Caucus Oradores
  const rawCaucusOradores = sanitized.oradoresCaucus || snapshot.openmun_oradores_caucus;
  if (rawCaucusOradores !== undefined && !Array.isArray(rawCaucusOradores)) {
    return {
      valid: false,
      errorType: 'CORRUPT_CAUCUS_ORADORES',
      message: i18n.t('ui.theCaucusSpeakersListMustBeAnArray')
    };
  }

  // Caucus Activo
  const rawCaucus = sanitized.caucusActivo || snapshot.openmun_caucus;
  if (rawCaucus !== undefined && (typeof rawCaucus !== 'object' || rawCaucus === null || Array.isArray(rawCaucus))) {
    return {
      valid: false,
      errorType: 'CORRUPT_CAUCUS',
      message: i18n.t('ui.theActiveCaucusConfigurationMustBeAnObject')
    };
  }

  // Votación
  const rawVotacion = sanitized.votacionSesion || snapshot.openmun_votacion;
  if (rawVotacion !== undefined && (typeof rawVotacion !== 'object' || rawVotacion === null || Array.isArray(rawVotacion))) {
    return {
      valid: false,
      errorType: 'CORRUPT_VOTACION',
      message: i18n.t('ui.theVotingStateMustBeAValidObject')
    };
  }

  // Proyecto de Resolución y Enmiendas
  const rawEnmiendas = sanitized.enmiendasSesion || sanitized.proyectoResolucion || sanitized.resolucion || snapshot.openmun_enmiendas;
  if (rawEnmiendas !== undefined && (typeof rawEnmiendas !== 'object' || rawEnmiendas === null || Array.isArray(rawEnmiendas))) {
    return {
      valid: false,
      errorType: 'CORRUPT_ENMIENDAS',
      message: i18n.t('ui.theAmendmentAndDraftResolutionStructureMustBeAValid')
    };
  }

  // Puntuación de las delegaciones. Una copia de un comité sin ella es anterior: la deja vacía.
  const rawPuntuacion = leerValor(sanitized.puntuacion ?? sanitized.openmun_puntuacion ?? snapshot.openmun_puntuacion);
  if (puntuacionDeOtraVersion(rawPuntuacion)) {
    return { valid: false, errorType: 'NEWER_SCORING', message: i18n.t('scoring.errors.version') };
  }
  if (rawPuntuacion != null || rawPaises !== undefined) {
    sanitized.puntuacion = normalizarPuntuacion(rawPuntuacion);
    sanitized.historicoEnmiendas = listaDe(leerValor(sanitized.historicoEnmiendas ?? sanitized.openmun_historico_enmiendas ?? snapshot.openmun_historico_enmiendas));
    sanitized.historicoVotaciones = listaDe(leerValor(sanitized.historicoVotaciones ?? snapshot.openmun_historico_votaciones));
  } else {
    delete sanitized.puntuacion;
    delete sanitized.historicoEnmiendas;
    delete sanitized.historicoVotaciones;
  }
  // Ya leídas arriba y con sus límites: el texto original no se guarda tal cual en este navegador.
  for (const clave of ['openmun_puntuacion', 'openmun_historico_enmiendas']) {
    delete sanitized[clave];
    delete snapshot[clave];
  }

  // Configuración de Layouts / Widgets
  if (rawConfig !== undefined) {
    try {
      const parsedConfig = typeof rawConfig === 'string' ? JSON.parse(rawConfig) : rawConfig;
      if (parsedConfig && typeof parsedConfig === 'object' && !Array.isArray(parsedConfig)) {
        // Asegurar que layouts sea un objeto válido si existe
        if (parsedConfig.layouts && (typeof parsedConfig.layouts !== 'object' || Array.isArray(parsedConfig.layouts))) {
          return {
            valid: false,
            errorType: 'CORRUPT_CONFIG_LAYOUTS',
            message: i18n.t('ui.theSessionLayoutConfigurationIsDamaged')
          };
        }
        if (parsedConfig.layouts || parsedConfig.theme || parsedConfig.accessibility) {
          sanitized.config = parsedConfig;
        } else {
          delete sanitized.config;
        }
      } else {
        delete sanitized.config;
      }
    } catch {
      return {
        valid: false,
        errorType: 'CORRUPT_CONFIG',
        message: i18n.t('ui.theInterfaceConfigurationConfigCouldNotBeRead')
      };
    }
  }

  return {
    valid: true,
    data: sanitized
  };
}

/**
 * normalizarDatosComite
 * Desempaqueta y normaliza exhaustivamente el estado completo de un comité
 * admitiendo cualquier estructura (datos_json anidado, backups completos, snapshots o presets).
 */
export function normalizarDatosComite(rawInput, fallbackNombre = '') {
  if (!rawInput) return null;

  let obj = rawInput;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj.trim());
    } catch {
      return null;
    }
  }

  if (!obj || typeof obj !== 'object') return null;
  obj = deepSanitize(obj) || {};

  // 1. Desempaquetar si viene envuelto en datos_json, datos, state o tabla comites
  let inner = obj;
  if (obj.datos_json) {
    if (typeof obj.datos_json === 'string') {
      try { inner = { ...obj, ...JSON.parse(obj.datos_json) }; } catch { inner = obj; }
    } else if (typeof obj.datos_json === 'object') {
      inner = { ...obj, ...obj.datos_json };
    }
  } else if (obj.datos && typeof obj.datos === 'object') {
    inner = { ...obj, ...obj.datos };
  } else if (obj.state && typeof obj.state === 'object') {
    inner = { ...obj, ...obj.state };
  }

  const snapshot = inner.localStorageSnapshot && typeof inner.localStorageSnapshot === 'object'
    ? inner.localStorageSnapshot
    : {};

  // 2. Extraer nombre de comisión/comité
  const rawNombre = inner.comision || inner.nombreComite || inner.nombre || inner.name || snapshot.openmun_comite || fallbackNombre || i18n.t('ui.munCommittee');
  const cleanNombre = sanitizeString(typeof rawNombre === 'string' ? rawNombre.trim() : i18n.t('ui.munCommittee'), 200);

  // 3. Extraer y normalizar lista de países / delegaciones
  let rawPaises = inner.paises || inner.delegaciones || inner.countries || snapshot.openmun_paises;
  if (typeof rawPaises === 'string') {
    try { rawPaises = JSON.parse(rawPaises); } catch { rawPaises = []; }
  }
  if (!Array.isArray(rawPaises)) rawPaises = [];

  // 4. Extraer Agenda
  let rawAgenda = inner.agendaSesion || inner.agenda || snapshot.openmun_agenda;
  if (typeof rawAgenda === 'string') {
    try { rawAgenda = JSON.parse(rawAgenda); } catch { rawAgenda = {}; }
  }
  if (!rawAgenda || typeof rawAgenda !== 'object' || Array.isArray(rawAgenda)) {
    rawAgenda = {};
  }
  const agendaNormalizada = {
    establecida: Boolean(rawAgenda.establecida),
    temaActual: typeof rawAgenda.temaActual === 'string' ? rawAgenda.temaActual : (rawAgenda.tema || rawAgenda.topico || ''),
    temasPropuestos: Array.isArray(rawAgenda.temasPropuestos) ? rawAgenda.temasPropuestos : (Array.isArray(rawAgenda.temas) ? rawAgenda.temas : []),
    ordenDia: Array.isArray(rawAgenda.ordenDia) ? rawAgenda.ordenDia : (Array.isArray(rawAgenda.agenda) ? rawAgenda.agenda : [])
  };

  agendaNormalizada.sesionesDebate = normalizarSesionesDebate(rawAgenda.sesionesDebate);
  agendaNormalizada.ultimaActividadDebate = Number.isSafeInteger(rawAgenda.ultimaActividadDebate) && rawAgenda.ultimaActividadDebate > 0 ? rawAgenda.ultimaActividadDebate : null;

  // 5. Oradores y Listas
  let rawOradores = inner.oradoresCola || inner.oradoresGSL || snapshot.openmun_oradores;
  if (typeof rawOradores === 'string') {
    try { rawOradores = JSON.parse(rawOradores); } catch { rawOradores = []; }
  }
  const oradoresCola = Array.isArray(rawOradores) ? rawOradores : [];

  let rawCaucusOradores = inner.oradoresCaucus || snapshot.openmun_oradores_caucus;
  if (typeof rawCaucusOradores === 'string') {
    try { rawCaucusOradores = JSON.parse(rawCaucusOradores); } catch { rawCaucusOradores = []; }
  }
  const oradoresCaucus = Array.isArray(rawCaucusOradores) ? rawCaucusOradores : [];

  // 6. Registro de Intervenciones
  let rawIntervenciones = inner.registroIntervenciones || inner.intervenciones || snapshot.openmun_intervenciones;
  if (typeof rawIntervenciones === 'string') {
    try { rawIntervenciones = JSON.parse(rawIntervenciones); } catch { rawIntervenciones = []; }
  }
  const registroIntervenciones = Array.isArray(rawIntervenciones) ? rawIntervenciones : [];

  // 7. Mociones e Histórico
  let rawMociones = inner.mociones || snapshot.openmun_mociones;
  if (typeof rawMociones === 'string') {
    try { rawMociones = JSON.parse(rawMociones); } catch { rawMociones = []; }
  }
  const mociones = Array.isArray(rawMociones) ? rawMociones : [];

  let rawHistorico = inner.historicoMociones || snapshot.openmun_historico_mociones;
  if (typeof rawHistorico === 'string') {
    try { rawHistorico = JSON.parse(rawHistorico); } catch { rawHistorico = []; }
  }
  const historicoMociones = Array.isArray(rawHistorico) ? rawHistorico : [];

  const historicoEnmiendas = listaDe(leerValor(inner.historicoEnmiendas ?? snapshot.openmun_historico_enmiendas));
  const historicoVotaciones = listaDe(leerValor(inner.historicoVotaciones ?? snapshot.openmun_historico_votaciones));
  const puntuacion = normalizarPuntuacion(leerValor(inner.puntuacion ?? snapshot.openmun_puntuacion));

  // 8. Caucus Activo
  let rawCaucus = inner.caucusActivo || inner.caucus || snapshot.openmun_caucus;
  if (typeof rawCaucus === 'string') {
    try { rawCaucus = JSON.parse(rawCaucus); } catch { rawCaucus = null; }
  }
  const caucusActivo = (rawCaucus && typeof rawCaucus === 'object' && !Array.isArray(rawCaucus)) ? rawCaucus : null;

  // 9. Votación de Sesión
  let rawVotacion = inner.votacionSesion || inner.votacion || snapshot.openmun_votacion;
  if (typeof rawVotacion === 'string') {
    try { rawVotacion = JSON.parse(rawVotacion); } catch { rawVotacion = null; }
  }
  const votacionSesion = (rawVotacion && typeof rawVotacion === 'object' && !Array.isArray(rawVotacion)) ? rawVotacion : null;

  // 10. Proyecto de Resolución y Enmiendas
  let rawEnmiendas = inner.enmiendasSesion || inner.proyectoResolucion || inner.resolucion || snapshot.openmun_enmiendas;
  if (typeof rawEnmiendas === 'string') {
    try { rawEnmiendas = JSON.parse(rawEnmiendas); } catch { rawEnmiendas = null; }
  }
  let enmiendasSesion = null;
  if (rawEnmiendas && typeof rawEnmiendas === 'object' && !Array.isArray(rawEnmiendas)) {
    enmiendasSesion = {
      tituloProyecto: rawEnmiendas.tituloProyecto || rawEnmiendas.titulo || i18n.t('ui.draftResolutionARes791'),
      textoResolucion: rawEnmiendas.textoResolucion || rawEnmiendas.texto || '',
      articulos: Array.isArray(rawEnmiendas.articulos) ? rawEnmiendas.articulos : [],
      enmiendas: Array.isArray(rawEnmiendas.enmiendas) ? rawEnmiendas.enmiendas : []
    };
  }

  // 11. Crisis
  let rawEventosCrisis = inner.eventosCrisis || inner.alertasCrisis || inner.crisisEventos || inner.crisis || snapshot.openmun_crisis_eventos;
  if (typeof rawEventosCrisis === 'string') {
    try { rawEventosCrisis = JSON.parse(rawEventosCrisis); } catch { rawEventosCrisis = []; }
  }
  const eventosCrisis = Array.isArray(rawEventosCrisis) ? rawEventosCrisis : [];

  let rawRelojCrisis = inner.relojCrisis || inner.relojSimulacion || inner.reloj || snapshot.openmun_crisis_reloj;
  if (typeof rawRelojCrisis === 'string') {
    try { rawRelojCrisis = JSON.parse(rawRelojCrisis); } catch { rawRelojCrisis = null; }
  }
  const relojCrisis = (rawRelojCrisis && typeof rawRelojCrisis === 'object' && !Array.isArray(rawRelojCrisis)) ? rawRelojCrisis : null;

  // 12. Notas, Notas de Oradores, Ajustes de Sala y Configuración
  let rawNotes = inner.notes || inner.openmun_notes || snapshot.openmun_notes;
  if (typeof rawNotes === 'string') {
    try { rawNotes = JSON.parse(rawNotes); } catch { rawNotes = []; }
  }
  const allNotes = Array.isArray(rawNotes) ? rawNotes : [];
  const legacySpeakerNotes = allNotes.filter(n => n && n.type === 'speaker_annotation');
  const notes = allNotes.filter(n => !n || n.type !== 'speaker_annotation');

  let rawSpeakerNotes = inner.notasOradores || inner.speakerNotes || inner.openmun_notas_oradores || snapshot.openmun_notas_oradores;
  if (typeof rawSpeakerNotes === 'string') {
    try { rawSpeakerNotes = JSON.parse(rawSpeakerNotes); } catch { rawSpeakerNotes = []; }
  }
  const combinedSpeakerNotes = [
    ...(Array.isArray(rawSpeakerNotes) ? rawSpeakerNotes : []),
    ...legacySpeakerNotes
  ];
  const seenNoteIds = new Set();
  const notasOradores = [];
  for (const item of combinedSpeakerNotes) {
    const normalized = normalizeSpeakerNote(item);
    if (normalized && !seenNoteIds.has(normalized.id)) {
      seenNoteIds.add(normalized.id);
      notasOradores.push(normalized);
    }
  }

  let rawRoomSettings = inner.roomSettings || inner.openmun_room_settings || snapshot.openmun_room_settings;
  if (typeof rawRoomSettings === 'string') {
    try { rawRoomSettings = JSON.parse(rawRoomSettings); } catch { rawRoomSettings = null; }
  }
  const roomSettings = (rawRoomSettings && typeof rawRoomSettings === 'object' && !Array.isArray(rawRoomSettings)) ? rawRoomSettings : null;

  let rawConfig = inner.config || inner.openmun_config || snapshot.openmun_config;
  if (typeof rawConfig === 'string') {
    try { rawConfig = JSON.parse(rawConfig); } catch { rawConfig = null; }
  }
  const config = (rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig)) ? rawConfig : null;

  // 12.1 Ajustes de Histórico (discursosExtra, preguntasExtra, tiempoExtra)
  let rawAjustes = inner.ajustesHistorico || snapshot.openmun_ajustes_historico;
  if (typeof rawAjustes === 'string') {
    try { rawAjustes = JSON.parse(rawAjustes); } catch { rawAjustes = null; }
  }
  const ajustesHistorico = (rawAjustes && typeof rawAjustes === 'object' && !Array.isArray(rawAjustes)) ? rawAjustes : {
    discursosExtra: snapshot.openmun_historico_discursos_extra ? (typeof snapshot.openmun_historico_discursos_extra === 'string' ? JSON.parse(snapshot.openmun_historico_discursos_extra) : snapshot.openmun_historico_discursos_extra) : {},
    preguntasExtra: snapshot.openmun_historico_preguntas_extra ? (typeof snapshot.openmun_historico_preguntas_extra === 'string' ? JSON.parse(snapshot.openmun_historico_preguntas_extra) : snapshot.openmun_historico_preguntas_extra) : {},
    tiempoExtra: snapshot.openmun_historico_tiempo_extra ? (typeof snapshot.openmun_historico_tiempo_extra === 'string' ? JSON.parse(snapshot.openmun_historico_tiempo_extra) : snapshot.openmun_historico_tiempo_extra) : {}
  };

  // 13. Tipo de Sesión
  const rawTipo = inner.tipoSesion || inner.tipo_sesion || snapshot.openmun_tipo_sesion || 'formal';
  const tipoSesion = typeof rawTipo === 'string' ? rawTipo : 'formal';

  // 14. PIN de mesa
  const pin_mesa = inner.pin_mesa || inner.pinMesa || obj.pin_mesa || null;

  return {
    comision: cleanNombre,
    nombreComite: cleanNombre,
    tipoSesion,
    pin_mesa,
    paises: normalizarPaises(rawPaises, 'Ausente', ajustesHistorico),
    agendaSesion: agendaNormalizada,
    oradoresCola,
    oradoresCaucus,
    registroIntervenciones,
    mociones,
    historicoMociones,
    historicoEnmiendas,
    historicoVotaciones,
    puntuacion,
    caucusActivo,
    votacionSesion,
    proyectoResolucion: enmiendasSesion,
    enmiendasSesion,
    eventosCrisis,
    relojCrisis,
    notes,
    notasOradores,
    ajustesHistorico,
    camara: normalizarCamara(leerValor(inner.camara ?? snapshot.openmun_camara)),
    roomSettings,
    config
  };
}

