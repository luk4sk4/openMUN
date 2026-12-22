// Applying amendments to a draft resolution. Shared by the browser and the server, so the server
// works out the amended text itself from the committee's current text: two chairs accepting two
// amendments at the same moment both end up in the text, in the order the server received them.
// No translations or clocks here: the browser passes its labels (etiquetas) and the action id.

export const ETIQUETAS_RESOLUCION = Object.freeze({
  suprimida: '[CLÁUSULA SUPRIMIDA]',
  articulo: 'Artículo {n}.',
  operativas: '---\n\n### CLÁUSULAS OPERATIVAS'
});

const etiquetasDe = etiquetas => {
  const value = etiquetas && typeof etiquetas === 'object' ? etiquetas : {};
  const pick = key => typeof value[key] === 'string' && value[key] && value[key].length <= 200 ? value[key] : ETIQUETAS_RESOLUCION[key];
  return { suprimida: pick('suprimida'), articulo: pick('articulo'), operativas: pick('operativas') };
};
const etiquetaArticulo = (etiquetas, n) => etiquetas.articulo.replace('{n}', String(n));

export function normalizarEspacios(str) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// Where the text of an amendment stands in a clause: { inicio, fin }, or null when it is no longer
// there. Only spaces and line endings may differ; anything else (a similar text, other case, other
// punctuation) is another text, and the amendment must not be applied to it.
function buscarTexto(base, original) {
  const orig = String(original || '').trim();
  if (!orig) return null;
  const exacto = base.indexOf(orig);
  if (exacto !== -1) return { inicio: exacto, fin: exacto + orig.length };
  const patron = normalizarEspacios(orig).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ \\t]+').replace(/\n/g, '(?:\\r\\n|\\r|\\n)');
  const match = new RegExp(patron).exec(base);
  return match && { inicio: match.index, fin: match.index + match[0].length };
}

// The clause with that text replaced, or null when the text is no longer there. The new text is
// joined, never passed to String.replace, which would read "$&" or "$'" in it as a pattern.
function reemplazar(base, original, propuesto) {
  const lugar = buscarTexto(base, original);
  return lugar && base.slice(0, lugar.inicio) + propuesto + base.slice(lugar.fin);
}

// Replace text inside a clause, tolerating differences in line endings and spaces. A text that is
// not in the clause leaves it as it was; with no original text, the proposal replaces the clause.
export function reemplazarTextoConTolerancia(textoBase = '', textoOriginal = '', textoPropuesto = '') {
  if (!textoOriginal || !textoOriginal.trim()) return textoPropuesto;
  const base = String(textoBase || '');
  return reemplazar(base, textoOriginal, String(textoPropuesto || '').trim()) ?? base;
}

// An amendment that marks a range of a clause applies only to the exact text it was made on.
export function aplicarRangoEnmienda(textoActual, enmienda) {
  const { tipo, rangoTexto, textoPropuesto = '' } = enmienda;
  const { texto, inicio, fin } = rangoTexto || {};
  if (typeof texto !== 'string' || typeof textoActual !== 'string' || textoActual.replace(/\r\n?/g, '\n') !== texto ||
      typeof textoPropuesto !== 'string' ||
      !Number.isInteger(inicio) || !Number.isInteger(fin) ||
      inicio < 0 || inicio > fin || fin > texto.length) return null;

  if (tipo === 'adicion' && textoPropuesto.trim()) return texto.slice(0, fin) + textoPropuesto + texto.slice(fin);
  const fragmento = texto.slice(inicio, fin);
  if (!fragmento.trim()) return null;
  if (tipo === 'supresion') return texto.slice(0, inicio) + texto.slice(fin);
  if (tipo === 'modificacion' && textoPropuesto.trim() && textoPropuesto !== fragmento) {
    return texto.slice(0, inicio) + textoPropuesto + texto.slice(fin);
  }
  return null;
}

// The clauses with the amendment applied. Returns the same array when it cannot be applied.
// nuevoId names a clause the amendment adds.
export function aplicarEnmiendaAArticulos(articulos = [], enmienda = {}, { etiquetas, nuevoId } = {}) {
  const e = etiquetasDe(etiquetas);
  if (enmienda.rangoTexto != null) {
    const articulo = articulos.find(a => a.id === enmienda.articuloId);
    const texto = aplicarRangoEnmienda(articulo?.texto, enmienda);
    if (texto === null) return articulos;
    const suprimido = enmienda.tipo === 'supresion' && !texto.trim();
    return articulos.map(a => a === articulo ? { ...a, texto: suprimido ? e.suprimida : texto, modificado: true, suprimido } : a);
  }

  const { tipo, articuloId, textoOriginal = '', textoPropuesto = '' } = enmienda;

  const orig = String(textoOriginal || '').trim();
  const sinTexto = texto => reemplazar(texto, orig, '')?.replace(/\s+/g, ' ').trim() ?? null;

  if (articuloId) {
    // An amendment to a clause that is gone is not applied to another one.
    const index = articulos.findIndex(a => a.id === articuloId);
    if (index === -1) return articulos;
    const textoActual = articulos[index].texto || '';
    let texto = null;
    let suprimido = false;
    if (tipo === 'adicion') {
      const prop = String(textoPropuesto).trim();
      if (!prop) return articulos;
      const lugar = buscarTexto(textoActual, orig);
      if (lugar) texto = `${textoActual.slice(0, lugar.fin)} ${prop}${textoActual.slice(lugar.fin)}`;
      else if (!orig) {
        const sep = textoActual.endsWith('.') || textoActual.endsWith(';') ? ' ' : '. ';
        texto = textoActual ? `${textoActual}${sep}${prop}` : prop;
      }
    } else if (tipo === 'supresion') {
      suprimido = !orig || normalizarEspacios(orig) === normalizarEspacios(textoActual);
      texto = suprimido ? e.suprimida : sinTexto(textoActual);
    } else if (tipo === 'modificacion') {
      texto = orig ? reemplazar(textoActual, orig, String(textoPropuesto || '').trim()) : textoPropuesto;
    }
    if (texto === null || (texto === textoActual && !suprimido)) return articulos;
    return articulos.map((a, i) => i === index ? { ...a, texto, modificado: true, ...(suprimido && { suprimido }) } : a);
  }

  if (tipo === 'adicion') {
    const prop = String(textoPropuesto).trim();
    if (!prop) return articulos;
    const num = articulos.filter(a => !a.esPreambulo).length + 1;
    return [...articulos, { id: 'art_' + (nuevoId || num), numero: num, prefijo: etiquetaArticulo(e, num), texto: prop, modificado: true }];
  }

  if ((tipo === 'modificacion' || tipo === 'supresion') && orig) {
    const index = articulos.findIndex(art => art.texto && buscarTexto(art.texto, orig));
    if (index === -1) return articulos;
    const { texto: textoActual } = articulos[index];
    const texto = tipo === 'supresion' ? sinTexto(textoActual) : reemplazar(textoActual, orig, String(textoPropuesto || '').trim());
    if (texto === textoActual) return articulos;
    return articulos.map((a, i) => i === index ? { ...a, texto, modificado: true } : a);
  }
  return articulos;
}

// The full text of a resolution from its clauses: the preamble as it is, then each operative
// clause with its heading.
export function reconstruirTextoResolucion(articulos = [], etiquetas) {
  if (!articulos || articulos.length === 0) return '';
  const e = etiquetasDe(etiquetas);
  const partes = [];
  const preambulo = articulos.find(a => a.esPreambulo);
  const operativos = articulos.filter(a => !a.esPreambulo);
  if (preambulo && preambulo.texto) partes.push(preambulo.texto.trim());
  if (operativos.length > 0) {
    const tieneCabeceraOperativa = preambulo && /CL[AÁ]USULAS OPERATIVAS|OPERATIVE CLAUSES/i.test(preambulo.texto);
    if (preambulo && !tieneCabeceraOperativa) partes.push(e.operativas);
    for (const op of operativos) {
      const prefijo = op.prefijo ? op.prefijo.trim() : etiquetaArticulo(e, op.numero);
      const textoLimpio = (op.texto || '').trim();
      const prefijoSinPunto = prefijo.replace(/[.:]$/, '');
      const regexPrefijo = new RegExp(`^(?:\\*\\*|#+)?\\s*${prefijoSinPunto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\.:\\*\\s]*`, 'i');
      partes.push(regexPrefijo.test(textoLimpio) ? textoLimpio : `**${prefijo}** ${textoLimpio}`);
    }
  }
  return partes.join('\n\n');
}
