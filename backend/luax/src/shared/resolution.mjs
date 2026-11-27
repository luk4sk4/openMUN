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

// Replace text inside a clause, tolerating small differences in line breaks, spaces or case.
export function reemplazarTextoConTolerancia(textoBase = '', textoOriginal = '', textoPropuesto = '') {
  if (!textoOriginal || !textoOriginal.trim()) return textoPropuesto;
  const base = String(textoBase || '');
  const orig = String(textoOriginal || '').trim();
  const prop = String(textoPropuesto || '').trim();

  if (base.includes(orig)) return base.replace(orig, prop);

  const baseLF = base.replace(/\r\n/g, '\n');
  const origLF = orig.replace(/\r\n/g, '\n');
  if (baseLF.includes(origLF)) return baseLF.replace(origLF, prop);

  const baseNorm = normalizarEspacios(base);
  const origNorm = normalizarEspacios(orig);
  if (baseNorm === origNorm) return prop;

  if (origNorm.length > 0 && baseNorm.includes(origNorm)) {
    const palabras = origNorm.split(' ').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (palabras.length > 0) {
      try {
        const regex = new RegExp(palabras.join('\\s+'), 'i');
        if (regex.test(base)) return base.replace(regex, prop);
      } catch {
        // fall through
      }
    }
  }

  if (origNorm.length >= baseNorm.length * 0.75) return prop;

  const origTrimmedPunct = orig.replace(/^[,.;:\s]+|[,.;:\s]+$/g, '');
  if (origTrimmedPunct && base.includes(origTrimmedPunct)) return base.replace(origTrimmedPunct, prop);
  return base;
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

  if (articuloId) {
    const index = articulos.findIndex(a => a.id === articuloId);
    if (index !== -1) {
      const art = { ...articulos[index] };
      const textoActual = art.texto || '';
      if (tipo === 'adicion') {
        const prop = String(textoPropuesto).trim();
        if (!prop) return articulos;
        if (textoOriginal && textoOriginal.trim() && textoActual.includes(textoOriginal.trim())) {
          art.texto = textoActual.replace(textoOriginal.trim(), `${textoOriginal.trim()} ${prop}`);
        } else {
          const sep = textoActual.endsWith('.') || textoActual.endsWith(';') ? ' ' : '. ';
          art.texto = textoActual ? `${textoActual}${sep}${prop}` : prop;
        }
      } else if (tipo === 'supresion') {
        const orig = textoOriginal.trim();
        if (orig && normalizarEspacios(orig) !== normalizarEspacios(textoActual)) {
          art.texto = reemplazarTextoConTolerancia(textoActual, orig, '').replace(/\s+/g, ' ').trim();
        } else {
          art.texto = e.suprimida;
          art.suprimido = true;
        }
      } else if (tipo === 'modificacion') {
        art.texto = reemplazarTextoConTolerancia(textoActual, textoOriginal, textoPropuesto);
      } else return articulos;
      if (art.texto === textoActual && !art.suprimido) return articulos;
      art.modificado = true;
      return articulos.map((a, i) => i === index ? art : a);
    }
  }

  if (tipo === 'adicion') {
    const prop = String(textoPropuesto).trim();
    if (!prop) return articulos;
    const num = articulos.filter(a => !a.esPreambulo).length + 1;
    return [...articulos, { id: 'art_' + (nuevoId || num), numero: num, prefijo: etiquetaArticulo(e, num), texto: prop, modificado: true }];
  }

  if ((tipo === 'modificacion' || tipo === 'supresion') && textoOriginal) {
    const origNorm = normalizarEspacios(textoOriginal);
    const index = articulos.findIndex(art => art.texto &&
      (art.texto.includes(textoOriginal.trim()) || normalizarEspacios(art.texto).includes(origNorm)));
    if (index === -1) return articulos;
    const art = articulos[index];
    const texto = tipo === 'supresion'
      ? reemplazarTextoConTolerancia(art.texto, textoOriginal, '').replace(/\s+/g, ' ').trim()
      : reemplazarTextoConTolerancia(art.texto, textoOriginal, textoPropuesto);
    if (texto === art.texto) return articulos;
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
