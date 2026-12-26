// El idioma con el que se abre la página: el que se eligió aquí o, la primera vez, el primero que
// entendemos de los que pide el navegador. Los buscadores piden inglés, pero el título y la descripción
// de index.html están en español: a ellos se les da la página en ese idioma.
export function elegirIdioma(disponibles, guardado, { languages = [], userAgent = '' } = {}) {
  if (disponibles.includes(guardado)) return guardado;
  if (/bot|crawl|spider|preview/i.test(userAgent)) return 'es';
  return languages.map(codigo => String(codigo).slice(0, 2).toLowerCase()).find(codigo => disponibles.includes(codigo)) || 'es';
}
