import React, { useId, useState } from 'react';
import { ChevronDown, UserRound } from 'lucide-react';
import { ASIENTO, LIMITES_PUNTUACION } from '../../../backend/luax/src/shared/puntuacion.mjs';

function PonerNombre({ datos, alTerminar }) {
  const { t, puntuador, avisar } = datos;
  const id = useId();
  const [nombre, setNombre] = useState(puntuador.evaluador.n);
  return (
    <form className="pt-linea" onSubmit={(e) => {
      e.preventDefault();
      if (nombre.trim() && avisar(puntuador.nombrarEvaluador(nombre))) alTerminar?.();
    }}>
      <label htmlFor={id}>{t('scoring.ui.yourName')}</label>
      <input id={id} value={nombre} maxLength={LIMITES_PUNTUACION.nombre} autoComplete="off" onChange={e => setNombre(e.target.value)} />
      <button type="submit" className="pt-boton" disabled={!nombre.trim()}>{t('common.save')}</button>
    </form>
  );
}

// Quién puntúa desde este navegador. Con perfil personal lo pone el servidor y no se cambia.
export default function Evaluador({ datos }) {
  const { t, calculo, puntuador, avisar, yo } = datos;
  const [abierto, setAbierto] = useState(false);
  const [luego, setLuego] = useState(false);
  const { n, perfil } = puntuador.evaluador;
  const nombre = n || t('scoring.chairWithoutName');
  const otros = calculo.evaluadores.filter(e => e.id !== yo && ASIENTO.test(e.id));
  const cambiar = (id) => {
    document.activeElement?.blur(); // un comentario a medias se guarda con quien lo escribió
    if (avisar(puntuador.usarAsiento(id))) setAbierto(false);
  };
  if (perfil) return <p className="pt-evaluador pt-tenue"><UserRound size={14} aria-hidden="true" /> {t('scoring.ui.scoringAs', { name: nombre })}</p>;
  return (
    <div className="pt-evaluador">
      <button type="button" className="pt-enlace" aria-expanded={abierto} onClick={() => setAbierto(v => !v)}>
        <UserRound size={14} aria-hidden="true" /> <span>{t('scoring.ui.scoringAs', { name: nombre })}</span> <ChevronDown size={14} aria-hidden="true" />
      </button>
      {!abierto && !n && !luego && (
        <div className="pt-aviso">
          <PonerNombre datos={datos} />
          <button type="button" className="pt-enlace" onClick={() => setLuego(true)}>{t('scoring.ui.notNow')}</button>
        </div>
      )}
      {abierto && (
        <div className="pt-aviso">
          <PonerNombre key={yo} datos={datos} alTerminar={() => setAbierto(false)} />
          {otros.length > 0 && <p className="pt-ayuda">{t('scoring.ui.continueAs')}</p>}
          <div className="pt-fila">
            {otros.map(e => <button key={e.id} type="button" className="pt-boton" onClick={() => cambiar(e.id)}>{e.n || t('scoring.chairWithoutName')}</button>)}
            <button type="button" className="pt-boton" onClick={() => cambiar()}>{t('scoring.ui.anotherPerson')}</button>
          </div>
          <p className="pt-ayuda">{t('scoring.ui.seatNote')}</p>
        </div>
      )}
    </div>
  );
}
