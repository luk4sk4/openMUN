// Rows of a CSV or TSV text (RFC 4180): only double quotes quote, and only when they open the cell,
// so «Côte d'Ivoire» is one cell. "" inside quotes is a quote; a quoted cell may hold line breaks.
export function leerCSV(texto, separador = ',') {
  const filas = [];
  let fila = [];
  let celda = '';
  let entreComillas = false;
  const cerrarCelda = () => { fila.push(celda.trim()); celda = ''; };
  const cerrarFila = () => { cerrarCelda(); filas.push(fila); fila = []; };
  const t = String(texto || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entreComillas) {
      if (c !== '"') celda += c;
      else if (t[i + 1] === '"') { celda += '"'; i++; }
      else entreComillas = false;
    } else if (c === '"' && celda.trim() === '') { celda = ''; entreComillas = true; }
    else if (c === separador) cerrarCelda();
    else if (c === '\n') cerrarFila();
    else celda += c;
  }
  if (celda || fila.length) cerrarFila();
  return filas.filter(f => f.some(Boolean));
}
