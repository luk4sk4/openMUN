// Qué hacer cuando se publica una versión nueva con la página abierta. Recargarla sola borraría lo que
// alguien esté escribiendo, así que con la página a la vista se avisa con un botón; solo se recarga por
// su cuenta cuando nadie la mira y no hay nada a medias.
//
// recargar, avisar: las acciones. oculta(), ocupada(): cómo está la página. alOcultarse(f): llama a f
// cada vez que la página pasa a segundo plano.
export function crearVersionNueva({ recargar, avisar, oculta, ocupada, alOcultarse }) {
  let pendiente = false;
  const intentar = () => {
    if (!pendiente || !oculta() || ocupada()) return false;
    recargar();
    return true;
  };
  alOcultarse(intentar);
  return function versionNueva() {
    if (pendiente) return;
    pendiente = true;
    if (!intentar()) avisar();
  };
}

// Recuerda los campos en los que se ha escrito y dice si alguno sigue en pantalla con texto.
export function seguirEscritura(documento) {
  const escritos = new Set();
  documento.addEventListener('input', evento => {
    const campo = evento.target;
    if (campo?.isContentEditable || campo?.tagName === 'TEXTAREA' || campo?.tagName === 'INPUT') escritos.add(campo);
  }, true);
  return () => {
    for (const campo of escritos) {
      if (!campo.isConnected) escritos.delete(campo);
      else if (String(campo.value ?? campo.textContent ?? '').trim()) return true;
    }
    return false;
  };
}
