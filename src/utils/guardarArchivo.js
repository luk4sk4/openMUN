// Guardar en el ordenador un archivo hecho en el navegador.
export function guardarArchivo(contenido, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const limpio = texto => String(texto || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
// «Puntuacion_Consejo_de_Seguridad_2026-12-24.csv»
export const nombreDeArchivo = (que, comite, extension) =>
  [limpio(que), limpio(comite), new Date().toISOString().slice(0, 10)].filter(Boolean).join('_') + '.' + extension;
