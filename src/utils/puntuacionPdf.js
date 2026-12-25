import { THEME } from './committeeReportGenerator.js';
import { nombreElemento, proponerPremios } from './puntuacion.js';
import { textosDe } from './puntuacionExport.js';

// La puntuación en PDF: un resumen con la clasificación y una ficha por delegación, con el estilo del
// acta del comité. Con soloComentarios, solo las fichas de quien tiene algún comentario, sin notas:
// una hoja que se puede dar a cada delegación.

// Las fuentes de serie de un PDF solo tienen los caracteres de Europa occidental. Lo demás se escribe
// sin su tilde («ş» → «s») y lo que no tiene letra parecida, con «?»: si no, saldría la línea entera rota.
const SUELTOS = { ı: 'i', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', '\u2212': '-', '\u202f': ' ', '\u2009': ' ' };
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const vale = c => c === '\n' || (c >= ' ' && c <= '~') || (c >= '\u00a0' && c <= '\u00ff') || EXTRA.includes(c);
export const imprimible = texto => Array.from(String(texto ?? ''), (c) => {
  if (vale(c)) return c;
  const parecido = SUELTOS[c] ?? c.normalize('NFKD').replace(/\p{M}/gu, '');
  return parecido === '' ? '' : [...parecido].every(vale) ? parecido : '?';
}).join('');

const MARGEN = 40;

export async function puntuacionPDF(calculo, opciones) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const { t, soloComentarios = false, comite = '', idioma = 'es' } = opciones;
  const { quien, sesion, origen } = textosDe(calculo, opciones);
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const util = ancho - 2 * MARGEN;
  const cifras = new Intl.NumberFormat(idioma, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const libre = new Intl.NumberFormat(idioma, { maximumFractionDigits: 2 });
  const nota = n => (n === null || n === undefined ? '—' : cifras.format(n));
  let y = 0;

  const letra = (tamano, color = THEME.textMain, grosor = 'normal') => {
    doc.setFont('helvetica', grosor);
    doc.setFontSize(tamano);
    doc.setTextColor(...color);
  };
  const cortar = (texto, w) => doc.splitTextToSize(imprimible(texto), w);
  const cabecera = (titulo) => {
    doc.setFillColor(...THEME.surfaceWarm);
    doc.rect(0, 0, ancho, 62, 'F');
    doc.setFillColor(...THEME.primary);
    doc.rect(0, 62, ancho, 2, 'F');
    letra(9, THEME.primary, 'bold');
    doc.text('OPENMUN', MARGEN, 24);
    letra(8, THEME.textMuted);
    doc.text(cortar([comite, new Date().toLocaleDateString(idioma)].filter(Boolean).join(' · '), util - 70)[0], ancho - MARGEN, 24, { align: 'right' });
    letra(14, THEME.textMain, 'bold');
    doc.text(cortar(titulo, util)[0], MARGEN, 47);
    y = 88;
  };
  const caber = (altura, titulo) => {
    if (y + altura <= alto - 48) return false;
    doc.addPage();
    cabecera(titulo);
    return true;
  };
  const apartado = (texto, titulo) => {
    caber(48, titulo);
    letra(10, THEME.accent, 'bold');
    doc.text(imprimible(texto), MARGEN, y);
    y += 18;
  };
  const parrafo = (texto, titulo, tamano = 9, color = THEME.textMain) => {
    letra(tamano, color);
    for (const linea of cortar(texto, util)) {
      if (caber(tamano + 4, titulo)) letra(tamano, color);
      doc.text(linea, MARGEN, y);
      y += tamano + 4;
    }
  };
  // columnas: [[texto, ancho, 'left' | 'right']]
  const tabla = (columnas, filas, titulo) => {
    const x = columnas.map((_, i) => MARGEN + columnas.slice(0, i).reduce((total, c) => total + c[1], 0));
    const poner = (celdas, i0) => celdas.forEach((lineas, i) => {
      const [, w, lado] = columnas[i];
      lineas.forEach((linea, n) => doc.text(linea, lado === 'right' ? x[i] + w - 4 : x[i] + 4, i0 + n * 11, { align: lado || 'left' }));
    });
    const titulos = () => {
      doc.setFillColor(...THEME.headerDark);
      doc.rect(MARGEN, y - 11, util, 17, 'F');
      letra(7.5, THEME.white, 'bold');
      poner(columnas.map(([texto, w]) => cortar(texto, w - 8).slice(0, 1)), y);
      y += 19;
    };
    caber(40, titulo);
    titulos();
    for (const fila of filas) {
      letra(8.5);
      const celdas = fila.map((celda, i) => cortar(celda, columnas[i][1] - 8));
      const altura = Math.max(...celdas.map(c => c.length)) * 11 + 5;
      if (caber(altura, titulo)) titulos();
      letra(8.5);
      poner(celdas, y);
      doc.setDrawColor(...THEME.subborder);
      doc.line(MARGEN, y + altura - 11, MARGEN + util, y + altura - 11);
      y += altura;
    }
    y += 12;
  };

  if (soloComentarios) {
    const conComentario = calculo.delegaciones.filter(f => f.comentarios.length);
    cabecera(conComentario[0]?.nombre ?? t('scoring.export.comments'));
    if (!conComentario.length) parrafo(t('scoring.ui.noComments'), '');
    conComentario.forEach((ficha, i) => {
      if (i) { doc.addPage(); cabecera(ficha.nombre); }
      for (const { texto } of ficha.comentarios) { parrafo(texto, ficha.nombre, 11); y += 10; }
    });
  } else {
    const titulo = t('scoring.ui.title');
    const { pesoRubrica } = calculo.ajustes;
    const puestos = new Map(calculo.clasificacion.map(c => [c.id, c.puesto + (c.empate ? '=' : '')]));
    const fichas = new Map(calculo.delegaciones.map(f => [f.id, f]));
    const enOrden = [...calculo.clasificacion.map(c => fichas.get(c.id)), ...calculo.delegaciones.filter(f => !f.clasifica)];
    cabecera(titulo);
    tabla([[t('scoring.export.rank'), 44], [t('scoring.export.delegation'), util - 44 - 60 - 60 - 74 - 60 - 82], [t('scoring.export.final'), 60, 'right'], [t('scoring.export.rubric'), 60, 'right'],
      [t('scoring.ui.participationShort'), 74, 'right'], [t('scoring.export.criteria'), 60, 'right'], [t('scoring.export.status'), 82]],
    enOrden.map(f => [puestos.get(f.id) ?? '', f.nombre, nota(f.final), nota(f.rubrica), nota(f.participacion), `${f.criteriosConNota}/${f.criteriosQuePesan}`, t('scoring.status.' + f.estado)]), titulo);
    const premios = proponerPremios(calculo).filter(p => p.decidido);
    if (premios.length) {
      apartado(t('scoring.ui.awardsTitle'), titulo);
      for (const p of premios) {
        const premio = calculo.premios.find(x => x.id === p.id);
        parrafo(`${nombreElemento('premios', premio, t)}: ${fichas.get(p.decidido)?.nombre ?? t('scoring.removedDelegation')}${premio.m ? ` (${premio.m})` : ''}`, titulo);
      }
      y += 8;
    }
    apartado(t('scoring.ui.howItCounts'), titulo);
    parrafo(t('scoring.ui.balance', { rubric: pesoRubrica, participation: 100 - pesoRubrica }), titulo);
    parrafo(calculo.criterios.map(c => `${nombreElemento('criterios', c, t)} (${t('scoring.export.weight', { n: libre.format(c.p) })})`).join(' · '), titulo);
    parrafo(t('scoring.ui.operationNote'), titulo, 8, THEME.textMuted);

    for (const ficha of enOrden) {
      doc.addPage();
      cabecera(ficha.nombre);
      letra(20, THEME.textMain, 'bold');
      doc.text(nota(ficha.final), MARGEN, y + 8);
      const x = MARGEN + doc.getTextWidth(nota(ficha.final)) + 14;
      letra(9, THEME.textMuted);
      doc.text(imprimible([puestos.has(ficha.id) && `${t('scoring.export.rank')} ${puestos.get(ficha.id)}`, t('scoring.status.' + ficha.estado),
        `${t('scoring.export.rubric')} ${nota(ficha.rubrica)}`, `${t('scoring.export.participation')} ${nota(ficha.participacion)}`].filter(Boolean).join(' · ')), x, y + 6);
      y += 34;
      apartado(t('scoring.export.rubric'), ficha.nombre);
      tabla([[t('scoring.export.criterion'), 170], [t('scoring.export.weightColumn'), 44, 'right'], [t('scoring.export.score'), 50, 'right'], [t('scoring.export.scores'), util - 264]],
        ficha.criterios.map((c, i) => [nombreElemento('criterios', calculo.criterios[i], t), libre.format(c.peso), nota(c.nota),
          c.sesiones.map(x => `${sesion(x.s)}: ${x.notas.map(n => `${quien(n.a)} ${libre.format(n.nota)}`).join(', ')}`).join('\n')]), ficha.nombre);
      const hechos = ficha.tipos.filter(x => x.automaticas || x.aMano);
      if (hechos.length) {
        apartado(t('scoring.export.participation'), ficha.nombre);
        tabla([[t('scoring.export.type'), util - 240], [t('scoring.export.automatic'), 80, 'right'], [t('scoring.export.byHand'), 80, 'right'], [t('scoring.export.points'), 80, 'right']],
          hechos.map(x => [nombreElemento('tipos', calculo.tipos.find(tipo => tipo.id === x.id), t), String(x.automaticas), String(x.aMano), libre.format(x.puntos)]), ficha.nombre);
      }
      if (ficha.comentarios.length) {
        apartado(t('scoring.export.comments'), ficha.nombre);
        for (const c of ficha.comentarios) { parrafo(`${origen(c.s)}, ${quien(c.a)}: ${c.texto}`, ficha.nombre); y += 4; }
      }
    }
  }

  const paginas = doc.getNumberOfPages();
  for (let n = 1; n <= paginas; n++) {
    doc.setPage(n);
    letra(7.5, THEME.textMuted);
    if (!soloComentarios) doc.text(imprimible(t('scoring.ui.confidential')), MARGEN, alto - 24);
    if (!soloComentarios) doc.text(`${n} / ${paginas}`, ancho - MARGEN, alto - 24, { align: 'right' });
  }
  return doc.output('arraybuffer');
}
