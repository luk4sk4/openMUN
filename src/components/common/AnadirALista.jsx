import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Search } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { useColas } from '../../hooks/useColas';
import { figuraAusente, filtrarDelegaciones } from '../../utils/paises';
import CountryFlag from './CountryFlag';

const MAX_SUGERENCIAS = 30;
const nombreDe = o => typeof o === 'string' ? o : o?.nombre;

// Buscar una delegación y añadirla a una cola ('GSL' o 'DEBATE'): Intro añade la primera que sale.
export default function AnadirALista({ destino, placeholder }) {
  const { t } = useTranslation();
  const { paises, oradoresCola, oradoresCaucus } = useSession();
  const { addToast } = useToast();
  const { agregar } = useColas();
  const [busqueda, setBusqueda] = useState('');
  const enCola = (destino === 'GSL' ? oradoresCola : oradoresCaucus).map(nombreDe);
  const encontradas = busqueda.trim() ? filtrarDelegaciones(paises, busqueda) : [];
  const libres = encontradas.filter(p => !enCola.includes(p.nombre));

  const anadir = pais => {
    agregar(pais, destino);
    setBusqueda('');
  };
  const alPulsar = e => {
    if (e.key === 'Escape' && busqueda) {
      e.stopPropagation();
      setBusqueda('');
    }
    if (e.key !== 'Enter' || !encontradas.length) return;
    e.preventDefault();
    const [primera] = encontradas;
    const puesto = enCola.indexOf(primera.nombre) + 1;
    if (puesto) addToast(t('timers.alreadyInList', { country: primera.nombre, position: puesto }), 'info');
    else anadir(primera);
  };

  return (
    <div className="anadir-a-lista" onKeyDown={e => { if (e.key === 'Escape') alPulsar(e); }}>
      <label className="anadir-a-lista-campo">
        <Search size={15} aria-hidden="true" />
        <input type="text" placeholder={placeholder} aria-label={placeholder} value={busqueda} onChange={e => setBusqueda(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') alPulsar(e); }} />
      </label>
      {busqueda.trim() && (
        <div className="anadir-a-lista-opciones">
          {!libres.length && <p>{t('countries.noMatchingResults')}</p>}
          {libres.slice(0, MAX_SUGERENCIAS).map(p => (
            <button key={p.id || p.nombre} type="button" onClick={() => anadir(p)}>
              <CountryFlag bandera={p.bandera} nombre={p.nombre} size="sm" />
              <span>{p.nombre}</span>
              {figuraAusente(paises, p.nombre) && <small className="etiqueta-ausente">{t('timers.absent')}</small>}
              <Plus size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
