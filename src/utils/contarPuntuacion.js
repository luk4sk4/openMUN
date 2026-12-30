// Cuántas notas y ticks hay en una puntuación, para avisar antes de sustituirla.
export function contarPuntuacion(puntuacion) {
  const notas = Object.values(puntuacion?.hojas || {}).reduce((total, hoja) => total + (hoja.s || []).reduce((n, parte) => n + (parte.v?.length || 0) + (parte.c ? 1 : 0), 0), 0);
  const ticks = Object.keys(puntuacion?.marcas || {}).length;
  return { notas, ticks, total: notas + ticks };
}
