export const LARGO_CODIGO = 16;

// El código que se propone para una conferencia a partir de su nombre: el nombre entero si cabe y, si no,
// sus iniciales con las siglas y los números completos («Harvard National MUN 2026» → hnmun2026).
export function codigoSugerido(nombre) {
  const palabras = nombre.normalize('NFD').replace(/\p{M}/gu, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const entero = palabras.join('').toLowerCase();
  if (entero.length <= LARGO_CODIGO) return entero;
  return palabras.map(palabra => (/^\d+$|^[A-Z0-9]{2,}$/.test(palabra) ? palabra : palabra[0])).join('').toLowerCase().slice(0, LARGO_CODIGO);
}
