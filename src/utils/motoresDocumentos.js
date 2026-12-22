// The libraries that read and write Word, PDF and Excel files (over 2 MB) are not part of the first
// load. The chair's panel downloads them once, when the page is idle, so exporting a resolution or
// importing a list also works if the venue's Wi-Fi fails later. Returns how to cancel it.
const MOTORES = [
  () => import('docx'),
  () => import('jspdf'),
  () => import('mammoth'),
  () => import('pdfjs-dist'),
  () => import('xlsx')
];

export function prepararMotoresDocumentos({ espera = 15_000 } = {}) {
  if (typeof window === 'undefined' || !import.meta.env.PROD || navigator.connection?.saveData) return undefined;
  let cancelado = false;
  const enReposo = window.requestIdleCallback || (fn => setTimeout(fn, 200));
  const siguiente = (i) => {
    if (cancelado || i >= MOTORES.length || !navigator.onLine) return;
    enReposo(() => { if (!cancelado) MOTORES[i]().catch(() => {}).then(() => siguiente(i + 1)); });
  };
  const timer = setTimeout(() => siguiente(0), espera);
  return () => { cancelado = true; clearTimeout(timer); };
}
