import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { useDialog } from '../../hooks/useDialog';
import { mayoriasDe, MAX_VOTOS, votosDe } from '../../utils/votacion';
import CountryFlag from '../common/CountryFlag';

/** Cuántos votos vale cada delegación: los escaños de un partido, los senadores de un estado… Los pone la Mesa. */
export default function RepartoVotosModal({ onClose }) {
  const { t } = useTranslation();
  const { paises, asignarVotos } = useSession();
  // Solo lo que se ha tocado: si otra Mesa cambia a los demás mientras tanto, se queda como lo dejó.
  const [cambios, setCambios] = useState({});
  const dialogRef = useDialog(true, onClose);
  const valor = p => cambios[p.id] ?? String(votosDe(p));
  const total = paises.reduce((suma, p) => suma + (Number(valor(p)) || 0), 0);
  const { simple, dosTercios } = mayoriasDe(total);

  const guardar = e => {
    e.preventDefault();
    asignarVotos(Object.fromEntries(paises.filter(p => p.id in cambios).map(p => [p.id, Number(cambios[p.id])])));
    onClose();
  };

  // En el cuerpo de la página: dentro de su tarjeta, la barra de arriba le taparía el título en un móvil.
  return createPortal(
    <div className="vote-share-backdrop" onClick={onClose}>
      <form ref={dialogRef} className="vote-share" role="dialog" aria-modal="true" aria-labelledby="vote-share-title"
        onClick={e => e.stopPropagation()} onSubmit={guardar}>
        <header>
          <div>
            <h3 id="vote-share-title">{t('voting.shareTitle')}</h3>
            <p>{t('voting.shareHint')}</p>
          </div>
          <button type="button" className="vote-share-close" onClick={onClose} aria-label={t('common.close')}><X size={18} /></button>
        </header>
        <ul>
          {paises.map(p => (
            <li key={p.id}>
              <label>
                <CountryFlag country={p} bandera={p.bandera} nombre={p.nombre} size="sm" />
                <span>{p.nombre}</span>
                <input type="number" inputMode="numeric" min="1" max={MAX_VOTOS} step="1" required value={valor(p)}
                  aria-label={t('voting.shareOf', { name: p.nombre })} onFocus={e => e.target.select()}
                  onChange={e => setCambios(previos => ({ ...previos, [p.id]: e.target.value }))} />
              </label>
            </li>
          ))}
        </ul>
        <footer>
          <p role="status">{t('voting.shareTotal', { total, simple, twoThirds: dosTercios })}</p>
          <div>
            <button type="button" onClick={() => setCambios(Object.fromEntries(paises.map(p => [p.id, '1'])))}>{t('voting.shareEqual')}</button>
            <button type="submit" className="vote-share-save">{t('common.save')}</button>
          </div>
        </footer>
      </form>
    </div>,
    document.body
  );
}
