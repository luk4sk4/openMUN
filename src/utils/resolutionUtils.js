import i18n from '../languages/index.js';
import * as compartido from '../../backend/luax/src/shared/resolution.mjs';
// Utilidades para análisis, modificación y reconstrucción de resoluciones y enmiendas MUN

// Aplicar enmiendas y reconstruir el texto son reglas compartidas con el servidor
// (backend/luax/src/shared/resolution.mjs); aquí se les pasan las etiquetas del idioma de la interfaz.
export const normalizarEspacios = compartido.normalizarEspacios;
export const reemplazarTextoConTolerancia = compartido.reemplazarTextoConTolerancia;
export const aplicarRangoEnmienda = compartido.aplicarRangoEnmienda;

export const etiquetasResolucion = () => ({
  suprimida: i18n.t('ui.clauseDeleted'),
  articulo: i18n.t('ui.article2', { v0: '{n}' }),
  operativas: i18n.t('ui.operativeClauses4')
});

function romanoAEntero(str) {
  const romanMap = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  const s = String(str || '').toLowerCase().trim();
  if (!/^[ivxlcdm]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const curr = romanMap[s[i]];
    const next = romanMap[s[i + 1]];
    if (next && curr < next) {
      total -= curr;
    } else {
      total += curr;
    }
  }
  return total > 0 ? total : null;
}

const REGEX_CABECERA_PREAMBULO = /^(?:#+\s*|\*{1,2}|_{1,2})?\s*(?:CL[AÁ]USULAS\s+PREAMBULATORIAS|SECCI[OÓ]N\s+PREAMBULAR|PRE[AÁ]MBULO|PREAMBLE|ANTECEDENTES|CONSIDERANDO|P[AÁ]RRAFOS\s+PREAMBULATORIOS|PREAMBULATORY\s+(?:CLAUSES|PARAGRAPHS|SECTION))\b/i;
const REGEX_CABECERA_OPERATIVAS = /^(?:#+\s*|\*{1,2}|_{1,2})?\s*(?:CL[AÁ]USULAS\s+(?:OPERATIVAS|RESOLUTIVAS|DISPOSITIVAS)|SECCI[OÓ]N\s+(?:OPERATIVA|RESOLUTIVA)|OPERATIVE\s+(?:CLAUSES|SECTION|PARAGRAPHS)|DISPOSITIVAS|RESUELVE:|DECLARA:|ACUERDA:|HA RESUELTO:|DECIDE:)\b/i;

const REGEX_VERBO_OPERATIVO = /^(?:(?:\*\*|\*|#+|_{1,2})\s*)?(Decide|Condena|Insta|Exhorta|Recomienda|Pide|Solicita|Afirma|Aprueba|Autoriza|Confirma|Declara|Designa|Enfatiza|Expresa|Llama|Proclama|Reafirma|Reconoce|Resuelve|Subraya|Toma nota|Invita|Reitera|Felicita|Lamenta|Recuerda|Determina|Exige|Instruye|Establece|Condemns|Decides|Declares|Encourages|Endorses|Emphasizes|Expresses|Invites|Notes|Recommends|Reminds|Requests|Resolves|Stresses|Urges|Calls upon|Affirms|Approves|Authorizes|Congratulates|Deplores|Designates|Draws attention|Proclaims|Reaffirms|Supports|Takes note|Transmits|Trusts|Demands|Establishes)(?:(?:\*\*|\*|_{1,2}))?\b(.*)/i;

const REGEX_SUBINCISO = /^\s*(?:[a-z]\)|\([a-z]\)|\([0-9]+\)|[0-9]+\.[0-9]+|[ivxlcdm]+\)|\([ivxlcdm]+\)|[-•*+])\s+/i;

// Las resoluciones suelen llegar en Markdown (**Artículo 1.** *Insta* ...). El texto de cada cláusula es
// texto plano: las enmiendas miden sus selecciones sobre él y las exportaciones lo copian tal cual. Por eso
// se quitan las marcas de énfasis y se conservan las palabras. Un asterisco o guion bajo suelto se queda.
const REGEX_ENFASIS = [
  /\*\*(?=[^\s*])(.+?)(?<=[^\s*])\*\*/g,
  /(?<![\p{L}\p{N}_])__(?=[^\s_])(.+?)(?<=[^\s_])__(?![\p{L}\p{N}_])/gu,
  /\*(?=[^\s*])(.+?)(?<=[^\s*])\*/g,
  /(?<![\p{L}\p{N}_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\p{L}\p{N}_])/gu
];
const quitarEnfasis = linea => REGEX_ENFASIS.reduce((texto, regex) => texto.replace(regex, '$1'), linea);
const REGEX_METADATOS = /^(?:#+\s*|\*{1,2}|_{1,2})?\s*(?:Comit[eé]|Tema|T[oó]pico|Patrocinadores|Firmantes|Pa[íi]ses\s+Firmantes|Sponsors|Signatories|Topic|Committee|Draft Resolution|Proyecto de Resoluci[oó]n|Asunto)(?:\*{1,2}|_{1,2})?:\s*|^(?:#+\s*)?(?:PROYECTO DE RESOLUCI[OÓ]N|DRAFT RESOLUTION)\b|^---+\s*$/i;

/**
 * Parsea un texto de resolución completo en cláusulas preambulatorias y operativas
 * con alta tolerancia a diferentes estilos de redacción MUN.
 */
export function parsearResolucion(textoCompleto = '') {
  if (!textoCompleto || !textoCompleto.trim()) return [];

  const lineas = textoCompleto.split(/\r?\n/);
  const articulos = [];
  let buffer = [];
  let numArticulo = 1;
  let enPreambulo = true;
  let textoPreambulo = [];
  let prefijoActual = '';

  const flushBuffer = () => {
    if (buffer.length > 0) {
      articulos.push({
        id: `art_${numArticulo - 1}`,
        numero: numArticulo - 1,
        prefijo: prefijoActual || i18n.t('ui.article2', { v0: numArticulo - 1 }),
        texto: buffer.join('\n').trim()
      });
      buffer = [];
    }
  };

  const flushPreambulo = () => {
    if (textoPreambulo.length > 0) {
      const contenido = textoPreambulo.join('\n').trim();
      if (contenido) {
        articulos.push({
          id: 'preambulo',
          numero: 0,
          prefijo: i18n.t('ui.preambleBackground'),
          texto: contenido,
          esPreambulo: true
        });
      }
      textoPreambulo = [];
    }
  };

  for (let i = 0; i < lineas.length; i++) {
    const linea = quitarEnfasis(lineas[i]);
    const lineaTrim = linea.trim();
    if (!lineaTrim) {
      if (!enPreambulo && buffer.length > 0) buffer.push('');
      else if (enPreambulo && textoPreambulo.length > 0) textoPreambulo.push('');
      continue;
    }

    // Omitir líneas de metadatos o separadores al inicio si aún estamos en preámbulo vacío
    if (enPreambulo && textoPreambulo.length === 0 && REGEX_METADATOS.test(lineaTrim)) {
      continue;
    }

    // Omitir líneas separadoras de markdown (--- o ***)
    if (/^(?:---+|\*\*\*+|___+)\s*$/.test(lineaTrim)) {
      continue;
    }

    // Cabeceras de preámbulo explícitas
    if (REGEX_CABECERA_PREAMBULO.test(lineaTrim)) {
      enPreambulo = true;
      continue;
    }

    // Cabeceras operativas explícitas (mayúsculas, minúsculas, markdown, sin acento)
    if (REGEX_CABECERA_OPERATIVAS.test(lineaTrim)) {
      flushPreambulo();
      flushBuffer();
      enPreambulo = false;
      continue;
    }

    // Si es un subinciso sangrado dentro de un artículo, mantenerlo dentro del buffer
    if (!enPreambulo && buffer.length > 0 && REGEX_SUBINCISO.test(lineaTrim)) {
      buffer.push(linea);
      continue;
    }

    // Comprobar si la línea inicia un nuevo artículo operativo
    let matchNumero = null;
    let restoTexto = '';
    let prefijoDetectado = '';

    // Patrón 1: "Artículo 1.", "Art. 1:", "Cláusula 1", "Operative Clause 1", "OP 1:", "OP1.", "Párrafo 1"
    const mArt = lineaTrim.match(/^(?:(?:\*\*|\*|#+|_{1,2})\s*)?(?:Article|Art[ií]culo|Art\.|Cl[aá]usula|Clause|Operative Clause|OP\b|OP\.|P[aá]rrafo Operativo|P[aá]rrafo|P[aá]r\.)\s*([0-9]+|[IVXLCDM]+)[\.:\*\s\)\-]*(.*)/i);
    if (mArt) {
      const rawNum = mArt[1];
      const parsedNum = /^\d+$/.test(rawNum) ? parseInt(rawNum, 10) : (romanoAEntero(rawNum) || numArticulo);
      matchNumero = parsedNum;
      prefijoDetectado = i18n.t('ui.article2', { v0: rawNum });
      restoTexto = mArt[2] || '';
    } else {
      // Patrón 2: Número arábigo al inicio: "1.", "**1.**", "1)", "1.-", "1: "
      const mNum = lineaTrim.match(/^(?:(?:\*\*|\*|#+|_{1,2})\s*)?(\d+)[\.\)\-:]\s*(?:\*\*|\*|_{1,2})?\s*(.*)/) ||
                   lineaTrim.match(/^(?:(?:\*\*|\*|#+|_{1,2})\s*)?(\d+)(?:\*\*|\*|_{1,2})[\.\)\-:]\s*(.*)/);
      if (mNum && (mNum[2].trim().length > 0 || !enPreambulo)) {
        matchNumero = parseInt(mNum[1], 10);
        prefijoDetectado = i18n.t('ui.article2', { v0: matchNumero });
        restoTexto = mNum[2] || '';
      } else {
        // Patrón 3: Número romano al inicio: "I.", "**I.**", "II)"
        const mRom = lineaTrim.match(/^(?:(?:\*\*|\*|#+|_{1,2})\s*)([IVXLCDM]+)[\.\)\-:]\s*(?:\*\*|\*|_{1,2})?\s*(.*)/i) ||
                     lineaTrim.match(/^([IVXLCDM]{1,6})[\.\)\-:]\s+(.*)/i);
        if (mRom && romanoAEntero(mRom[1])) {
          matchNumero = romanoAEntero(mRom[1]);
          prefijoDetectado = i18n.t('ui.article2', { v0: mRom[1].toUpperCase() });
          restoTexto = mRom[2] || '';
        } else {
          // Patrón 4: Verbo operativo MUN (permite transicionar a operativo incluso sin cabecera)
          const mVerbo = lineaTrim.match(REGEX_VERBO_OPERATIVO);
          if (mVerbo) {
            matchNumero = numArticulo;
            prefijoDetectado = i18n.t('ui.article2', { v0: numArticulo });
            restoTexto = lineaTrim;
          }
        }
      }
    }

    if (matchNumero !== null) {
      if (enPreambulo) {
        flushPreambulo();
        enPreambulo = false;
      } else {
        flushBuffer();
      }

      numArticulo = matchNumero + 1;
      prefijoActual = prefijoDetectado;
      if (restoTexto.trim()) {
        buffer.push(restoTexto.trim());
      }
    } else if (enPreambulo) {
      textoPreambulo.push(linea);
    } else {
      buffer.push(linea);
    }
  }

  if (enPreambulo) {
    flushPreambulo();
  }
  flushBuffer();

  // Si sólo quedó un preámbulo pero no hay cabecera explícita de preámbulo y hay varios párrafos
  if (articulos.length === 1 && articulos[0].esPreambulo) {
    const txt = articulos[0].texto;
    const tieneCabeceraPreambulo = REGEX_CABECERA_PREAMBULO.test(textoCompleto);
    const parrafos = txt.split(/\n\s*\n/).filter(p => p.trim().length > 0);
    if (!tieneCabeceraPreambulo && parrafos.length > 1) {
      return parrafos.map((p, idx) => ({
        id: `art_${idx + 1}`,
        numero: idx + 1,
        prefijo: i18n.t('ui.article2', { v0: idx + 1 }),
        texto: p.trim()
      }));
    }
  }

  // Fallback si no hay artículos reconocidos
  if (articulos.length === 0 && textoCompleto.trim().length > 0) {
    const parrafos = textoCompleto.split(/\n\s*\n/).filter(p => p.trim().length > 0);
    return parrafos.map((p, idx) => ({
      id: `art_${idx + 1}`,
      numero: idx + 1,
      prefijo: i18n.t('ui.article2', { v0: idx + 1 }),
      texto: p.trim()
    }));
  }

  return articulos;
}

export function reconstruirTextoResolucion(articulos = []) {
  return compartido.reconstruirTextoResolucion(articulos, etiquetasResolucion());
}

export function enmiendaLista(articulo, borrador) {
  if (!borrador) return false;
  if (articulo) return articulo.id === borrador.articuloId && aplicarRangoEnmienda(articulo.texto, borrador) !== null;
  return !borrador.rangoTexto && borrador.tipo === 'adicion' && !!borrador.textoPropuesto.trim();
}

// La enmienda del comité que salió de lo que propuso una delegación (el servidor le da otro id), si la Mesa la admitió.
const DE_LA_PROPUESTA = ['paisProponente', 'tipo', 'articuloId', 'textoOriginal', 'textoPropuesto', 'justificacion'];
export const enmiendaDePropuesta = (propuesta, enmiendas = []) =>
  enmiendas.find(e => DE_LA_PROPUESTA.every(campo => (e?.[campo] ?? '') === (propuesta?.[campo] ?? ''))) || null;

export function aplicarEnmiendaAArticulos(articulos = [], enmienda = {}) {
  return compartido.aplicarEnmiendaAArticulos(articulos, enmienda, {
    etiquetas: etiquetasResolucion(),
    nuevoId: `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
  });
}
