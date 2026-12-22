// A second window that this page draws in (a React portal): the floating timer and the room screen.
// It gets the page's styles, follows its theme, and closes with it.
function copiarTema(doc) {
  const origen = document.documentElement;
  const raiz = doc.documentElement;
  raiz.style.cssText = origen.style.cssText;
  raiz.className = origen.className;
  raiz.lang = origen.lang;
  const tema = origen.getAttribute('data-theme');
  if (tema) raiz.setAttribute('data-theme', tema); else raiz.removeAttribute('data-theme');
  doc.body.className = document.body.className;
}

// Returns { contenedor, cerrar }. alCerrar is called once, whoever closes the window.
export function prepararVentana(win, { titulo, alCerrar }) {
  const doc = win.document;
  doc.title = titulo;
  for (const hoja of document.querySelectorAll('link[rel="stylesheet"], style')) doc.head.appendChild(hoja.cloneNode(true));
  copiarTema(doc);
  Object.assign(doc.body.style, { margin: '0', padding: '0', overflow: 'hidden' });

  // The page's theme can change, and a component seen for the first time brings its own styles.
  const tema = new MutationObserver(() => copiarTema(doc));
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'lang'] });
  tema.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const estilos = new MutationObserver(cambios => {
    for (const { addedNodes } of cambios) for (const nodo of addedNodes) {
      if (nodo.matches?.('link[rel="stylesheet"], style')) doc.head.appendChild(nodo.cloneNode(true));
    }
  });
  estilos.observe(document.head, { childList: true });

  const contenedor = doc.createElement('div');
  Object.assign(contenedor.style, { width: '100vw', height: '100vh', boxSizing: 'border-box' });
  doc.body.replaceChildren(contenedor);

  let abierta = true;
  const terminar = () => {
    if (!abierta) return;
    abierta = false;
    tema.disconnect();
    estilos.disconnect();
    window.removeEventListener('pagehide', cerrar);
    alCerrar();
  };
  const cerrar = () => { terminar(); win.close(); };
  win.addEventListener('pagehide', terminar);
  window.addEventListener('pagehide', cerrar);
  return { contenedor, cerrar };
}
