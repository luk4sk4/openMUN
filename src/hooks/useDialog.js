import { useEffect, useRef } from 'react';

// Keyboard behaviour shared by every modal dialog, after the WAI-ARIA dialog pattern: focus moves
// in when it opens, Tab stays inside, Escape closes only the dialog on top, and focus goes back to
// where it was. Not <dialog>.showModal(): its top layer would hide the notices (.toast-region).
//
//   const dialogRef = useDialog(isOpen, onClose);
//   <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="…">
//
// Without onClose (an operation in progress) Escape does nothing. A field with data-autofocus gets the
// focus as soon as the dialog opens: with a delay, the first letters typed after the shortcut are lost.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const abiertos = [];

// Where Tab goes when it would leave the dialog; null lets the browser move focus itself.
export function siguienteFoco(lista, actual, atras) {
  if (!lista.length) return null;
  const i = lista.indexOf(actual);
  if (atras) return i <= 0 ? lista[lista.length - 1] : null;
  return i === lista.length - 1 ? lista[0] : null;
}

export function useDialog(isOpen, onClose) {
  const ref = useRef(null);
  const cerrar = useRef(onClose);
  useEffect(() => { cerrar.current = onClose; });

  useEffect(() => {
    const dialogo = ref.current;
    if (!isOpen || !dialogo) return undefined;
    const anterior = document.activeElement;
    abiertos.push(dialogo);
    if (!dialogo.hasAttribute('tabindex')) dialogo.tabIndex = -1;
    if (!dialogo.contains(anterior)) (dialogo.querySelector('[data-autofocus]') || dialogo).focus({ preventScroll: true });

    const alPulsar = e => {
      if (e.defaultPrevented || abiertos[abiertos.length - 1] !== dialogo) return;
      if (e.key === 'Escape') {
        if (!cerrar.current) return;
        e.preventDefault();
        cerrar.current();
      } else if (e.key === 'Tab') {
        const visibles = [...dialogo.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length);
        const destino = visibles.length ? siguienteFoco(visibles, document.activeElement, e.shiftKey) : dialogo;
        // A click on empty space leaves focus outside: the next Tab brings it back.
        const fuera = !dialogo.contains(document.activeElement);
        if (!destino && !fuera) return;
        e.preventDefault();
        (destino || visibles[0]).focus();
      }
    };
    document.addEventListener('keydown', alPulsar);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      abiertos.splice(abiertos.indexOf(dialogo), 1);
      const enfocado = document.activeElement;
      if ((!enfocado || enfocado === document.body || dialogo.contains(enfocado)) && anterior?.isConnected) {
        anterior.focus?.({ preventScroll: true });
      }
    };
  }, [isOpen]);

  return ref;
}

export default useDialog;
