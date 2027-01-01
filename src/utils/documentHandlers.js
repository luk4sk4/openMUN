import i18n from '../languages/index.js';
import { reconstruirTextoResolucion } from './resolutionUtils';
// The pdf.js worker ships with the app (same origin), so reading PDFs never depends on a CDN.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
// Funciones de utilidad para importación y exportación de resoluciones y documentos
// Las librerías pesadas (docx, jspdf, mammoth, pdfjs-dist) se importan dinámicamente on-demand para optimizar el tiempo de carga inicial.


// El título de un documento no es una cláusula: se separa del texto, o acabaría de preámbulo. Un encabezado que
// abre una parte de la resolución («CLÁUSULAS PREAMBULATORIAS», «Artículo 1») o que sigue en la línea de abajo
// («LA ASAMBLEA GENERAL,») se queda donde está.
const NO_ES_TITULO = /^(?:cl[aá]usula|secci[oó]n|pre[aá]mbul|preamb|antecedentes|considerando|operativ|art[ií]culo|article|art\.|\d)|[,;:]$/i;
const juntar = texto => texto.replace(/\s+/g, ' ').trim();
const textoDe = nodo => nodo.type === 'text' ? nodo.value : (nodo.children || []).map(textoDe).join('');

// El primer párrafo de un Word, si lleva el estilo «Título» o «Título 1» (en el archivo, siempre en inglés).
async function tituloDeWord(mammoth, arrayBuffer) {
  let titulo = '';
  // Sin el mapa de estilos que puede traer el archivo: no hace falta, y uno preparado dejaba la pestaña congelada.
  await mammoth.convertToHtml({ arrayBuffer }, { includeEmbeddedStyleMap: false, transformDocument: documento => {
    const primero = documento.children.find(nodo => textoDe(nodo).trim());
    if (/^(?:title|heading 1)$/i.test(primero?.styleName || '')) titulo = textoDe(primero).trim();
    return documento;
  } });
  return NO_ES_TITULO.test(titulo) ? '' : titulo;
}

// Los PDF que genera openMUN (descargarResolucionPdf) se reconocen por su pie de página.
const PIE_DE_OPENMUN = /^(?:Página|Page) \d+ (?:de|of) \d+ • .*OpenMUN$/;
const CUERPO_TITULO = 14; // el del título en esos PDF; el resto va a 10,5 o menos

/**
 * Extrae texto de archivos .txt, .md, .docx y .pdf
 * @param {File} file 
 * @returns {Promise<{ texto: string, nombre: string, titulo?: string }>} titulo: el que lleva escrito el documento
 */
export async function extraerTextoDeArchivo(file) {
  if (!file) throw new Error(i18n.t('ui.noFileProvided'));

  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const nombreLimpio = file.name.replace(/\.[^/.]+$/, '');

  // 1. Archivos de texto plano (.txt, .md, .text)
  if (['txt', 'md', 'text', 'markdown'].includes(extension)) {
    const texto = await file.text();
    // Uno exportado de aquí empieza por su título, que es también el nombre del archivo.
    const [primera] = texto.trimStart().split('\n', 1);
    return primera.trim() && sanitizarNombreArchivo(primera.trim()) === sanitizarNombreArchivo(nombreLimpio.replace(/ \(\d+\)$/, ''))
      ? { texto: texto.trimStart().slice(primera.length).trimStart(), nombre: nombreLimpio, titulo: primera.trim() } : { texto, nombre: nombreLimpio };
  }

  // 2. Archivos Word (.docx)
  if (extension === 'docx') {
    const mammothModule = await import('mammoth');
    const mammoth = mammothModule.default || mammothModule;
    const arrayBuffer = await file.arrayBuffer();
    const texto = (await mammoth.extractRawText({ arrayBuffer })).value || '';
    const titulo = await tituloDeWord(mammoth, arrayBuffer);
    const resto = titulo && texto.trimStart().startsWith(titulo) ? texto.trimStart().slice(titulo.length).trimStart() : '';
    return resto ? { texto: resto, nombre: nombreLimpio, titulo: juntar(titulo) } : { texto, nombre: nombreLimpio };
  }

  // 3. Archivos PDF (.pdf)
  if (extension === 'pdf') {
    const pdfjsLib = await import('pdfjs-dist');
    if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      } catch (e) {
        console.warn('PDF Worker initialization fallback:', e);
      }
    }
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdfDoc = await loadingTask.promise;
    let fullText = '';
    let titulo = '';

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const escritos = textContent.items.filter(item => item.str?.trim());
      if (PIE_DE_OPENMUN.test(escritos.at(-1)?.str)) {
        const propios = new Set([escritos.at(-1)]);
        if (pageNum === 1) {
          const fin = escritos.findIndex(item => Math.round(item.transform[0]) !== CUERPO_TITULO);
          const lineas = escritos.slice(0, fin);
          lineas.forEach(item => propios.add(item));
          titulo = juntar(lineas.map(item => item.str).join(' '));
          // El título está impreso en mayúsculas; las propiedades del archivo lo guardan como se escribió.
          const original = juntar((await pdfDoc.getMetadata()).info?.Title || '');
          if (original.toUpperCase() === titulo) titulo = original;
        }
        textContent.items = textContent.items.filter(item => !propios.has(item));
      }

      let lastY = null;
      let pageText = '';

      for (const item of textContent.items) {
        if ('str' in item) {
          // Detectar saltos de línea basados en cambio de coordenada Y
          if (lastY !== null && Math.abs(item.transform[5] - lastY) > 5) {
            pageText += '\n';
          } else if (pageText.length > 0 && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
            pageText += ' ';
          }
          pageText += item.str;
          lastY = item.transform[5];
        }
      }

      fullText += (pageNum > 1 ? '\n\n' : '') + pageText.trim();
    }

    return { texto: fullText, nombre: nombreLimpio, titulo };
  }

  // Si no coincide con las extensiones anteriores, intentar leer como texto plano por defecto
  try {
    const texto = await file.text();
    return { texto, nombre: nombreLimpio };
  } catch {
    throw new Error(`El formato .${extension} no es compatible. Por favor sube un archivo .docx, .pdf o .txt`);
  }
}

/** La resolución para leerla fuera de aquí: su título y su texto, sin las marcas de negrita. */
export const textoPlanoResolucion = ({ titulo = '', articulos = [], textoRaw = '' }) =>
  [titulo.trim(), (articulos.length ? reconstruirTextoResolucion(articulos) : textoRaw).replace(/\*\*/g, '')].filter(Boolean).join('\n\n');

/**
 * Genera y descarga un archivo .txt con el texto de la resolución
 */
export function descargarResolucionTxt({ titulo = 'resolucion', articulos = [], textoRaw = '' }) {
  const blob = new Blob([textoPlanoResolucion({ titulo, articulos, textoRaw })], { type: 'text/plain;charset=utf-8' });
  triggerDescargaBlob(blob, `${sanitizarNombreArchivo(titulo)}.txt`);
}

/**
 * Genera y descarga un archivo Word (.docx) formal con formato MUN
 */
export async function descargarResolucionDocx(datos) {
  const titulo = datos?.titulo || i18n.t('ui.draftResolution');
  triggerDescargaBlob(await generarResolucionDocx(datos), `${sanitizarNombreArchivo(titulo)}.docx`);
}

/**
 * Genera el archivo Word (.docx) con formato MUN, sin descargarlo
 * @returns {Promise<Blob>}
 */
export async function generarResolucionDocx({ titulo = i18n.t('ui.draftResolution'), articulos = [], textoRaw = '' }) {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    AlignmentType
  } = await import('docx');

  const children = [];

  // Título principal
  children.push(
    new Paragraph({
      children: [new TextRun({ text: titulo, allCaps: true })],
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 300 }
    })
  );

  if (articulos.length > 0) {
    articulos.forEach(art => {
      if (art.esPreambulo) {
        // Encabezado de Preámbulo
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: 'CLÁUSULAS PREAMBULATORIAS',
                bold: true,
                size: 24
              })
            ],
            spacing: { before: 240, after: 120 }
          })
        );

        // Párrafos del preámbulo
        const lineasPreambulo = art.texto.split('\n').filter(l => l.trim().length > 0);
        lineasPreambulo.forEach(lin => {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: lin.trim(),
                  italics: true,
                  size: 22
                })
              ],
              spacing: { after: 120 },
              alignment: AlignmentType.JUSTIFIED
            })
          );
        });
      } else {
        // Cláusulas operativas / Artículos
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: `${art.prefijo || i18n.t('ui.article2', { v0: art.numero })} `,
                bold: true,
                size: 22
              }),
              new TextRun({
                text: art.texto,
                size: 22
              })
            ],
            spacing: { before: 140, after: 140 },
            alignment: AlignmentType.JUSTIFIED
          })
        );
      }
    });
  } else if (textoRaw.trim()) {
    // Si no hay artículos parseados, exportar el texto crudo estructurado
    const parrafos = textoRaw.split('\n\n').filter(p => p.trim().length > 0);
    parrafos.forEach(p => {
      children.push(
        new Paragraph({
          text: p.trim(),
          spacing: { after: 140 },
          alignment: AlignmentType.JUSTIFIED
        })
      );
    });
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: children
      }
    ]
  });

  return Packer.toBlob(doc);
}

/**
 * Genera y descarga un archivo PDF formal con formato MUN
 */
export async function descargarResolucionPdf({ titulo = i18n.t('ui.draftResolution'), articulos = [], textoRaw = '' }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    unit: 'pt',
    format: 'letter'
  });
  doc.setProperties({ title: titulo });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 54; // 0.75 in
  const maxLineWidth = pageWidth - margin * 2;
  let cursorY = margin;

  const agregarNuevaPaginaSiEsNecesario = (espacioRequerido = 30) => {
    if (cursorY + espacioRequerido > pageHeight - margin) {
      doc.addPage();
      cursorY = margin;
      return true;
    }
    return false;
  };

  // Encabezado de la página
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const tituloLineas = doc.splitTextToSize(titulo.toUpperCase(), maxLineWidth);
  tituloLineas.forEach(linea => {
    agregarNuevaPaginaSiEsNecesario(25);
    doc.text(linea, pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 18;
  });

  cursorY += 10;
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.75);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 16;

  if (articulos.length > 0) {
    articulos.forEach(art => {
      if (art.esPreambulo) {
        agregarNuevaPaginaSiEsNecesario(30);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(60, 60, 60);
        doc.text(i18n.t('ui.preambulatoryClauses3'), margin, cursorY);
        cursorY += 14;

        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9.5);
        doc.setTextColor(40, 40, 40);

        const lineasPreambulo = art.texto.split('\n').filter(l => l.trim().length > 0);
        lineasPreambulo.forEach(lp => {
          const splitLines = doc.splitTextToSize(lp.trim(), maxLineWidth);
          splitLines.forEach(l => {
            agregarNuevaPaginaSiEsNecesario(14);
            doc.text(l, margin, cursorY);
            cursorY += 13;
          });
          cursorY += 5;
        });
        cursorY += 8;
      } else {
        // Artículo Operativo
        agregarNuevaPaginaSiEsNecesario(24);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(20, 20, 20);

        const prefijo = art.prefijo || i18n.t('ui.article2', { v0: art.numero });
        const textoCompleto = `${prefijo} ${art.texto}`;
        const splitLines = doc.splitTextToSize(textoCompleto, maxLineWidth);

        splitLines.forEach((linea, idx) => {
          agregarNuevaPaginaSiEsNecesario(14);
          if (idx === 0) {
            // Primera línea con negrita en el prefijo si es posible
            doc.setFont('helvetica', 'normal');
            doc.text(linea, margin, cursorY);
          } else {
            doc.setFont('helvetica', 'normal');
            doc.text(linea, margin, cursorY);
          }
          cursorY += 13;
        });
        cursorY += 7;
      }
    });
  } else if (textoRaw.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 30, 30);
    const splitLines = doc.splitTextToSize(textoRaw, maxLineWidth);
    splitLines.forEach(linea => {
      agregarNuevaPaginaSiEsNecesario(14);
      doc.text(linea, margin, cursorY);
      cursorY += 13;
    });
  }

  // Pie de página con numeración
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(
      i18n.t('ui.pageOfGeneratedByOpenmun', { v0: i, v1: totalPages }),
      pageWidth / 2,
      pageHeight - 25,
      { align: 'center' }
    );
  }

  doc.save(`${sanitizarNombreArchivo(titulo)}.pdf`);
}

/**
 * Función auxiliar para disparar la descarga de un Blob en el navegador
 */
function triggerDescargaBlob(blob, nombreArchivo) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Limpia el nombre del archivo para que sea seguro en el sistema operativo
 */
function sanitizarNombreArchivo(nombre = 'documento') {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_\-\.]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'resolucion_openmun';
}
