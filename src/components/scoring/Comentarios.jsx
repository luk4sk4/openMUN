import React, { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { cambiarPuntuarUi, usePuntuarUi } from '../../hooks/usePuntuarUi';
import { nombreEvaluador } from '../../utils/puntuacion';
import CountryFlag from '../common/CountryFlag';
import EmptyState from '../common/EmptyState';
import { sinAcentos } from './usePuntuacion';

export function ComentarioPuesto({ comentario: { a, s, texto }, datos }) {
  const { t, calculo, origenComentario } = datos;
  return <blockquote className="pt-comentario"><p>{texto}</p><footer className="pt-tenue">{nombreEvaluador(calculo, a, t)} · {origenComentario(s)}</footer></blockquote>;
}

// Los comentarios de todas las delegaciones, también los de las que ya no están en la lista.
export default function Comentarios({ datos, alAbrir }) {
  const { t, calculo, origenComentario } = datos;
  const { ocultas } = usePuntuarUi();
  const [origen, setOrigen] = useState('');
  const [autor, setAutor] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const nombreDe = ficha => ficha.nombre ?? t('scoring.removedDelegation');
  const conComentarios = [...calculo.delegaciones, ...calculo.eliminadas].filter(f => f.comentarios.length);
  const todos = conComentarios.flatMap(f => f.comentarios);

  if (!todos.length) return <EmptyState icon={MessageSquareText} title={t('scoring.ui.noComments')} description={t('scoring.ui.commentsHint')} />;
  if (ocultas) {
    return (
      <div className="pt-aviso">
        <p>{t('scoring.ui.commentsHidden')}</p>
        <button type="button" className="pt-boton" onClick={() => cambiarPuntuarUi({ ocultas: false })}>{t('scoring.ui.showComments')}</button>
      </div>
    );
  }

  const origenes = [...new Set([...todos].sort((x, y) => x.s - y.s).map(c => origenComentario(c.s)))];
  const autores = calculo.evaluadores.filter(e => todos.some(c => c.a === e.id));
  // Si el último de una sesión o de una persona se borra, su filtro deja de existir.
  const deOrigen = origenes.includes(origen) ? origen : '';
  const deAutor = autores.some(e => e.id === autor) ? autor : '';
  const q = sinAcentos(busqueda);
  const vistas = conComentarios.map((ficha) => {
    const porNombre = sinAcentos(nombreDe(ficha)).includes(q);
    return { ficha, comentarios: ficha.comentarios.filter(c => (!deOrigen || origenComentario(c.s) === deOrigen) && (!deAutor || c.a === deAutor)
      && (porNombre || sinAcentos(c.texto).includes(q))) };
  }).filter(v => v.comentarios.length);
  const ids = vistas.map(v => v.ficha.id);

  return <>
    <div className="pt-barra">
      <select aria-label={t('scoring.ui.commentsFrom')} value={deOrigen} onChange={e => setOrigen(e.target.value)}>
        <option value="">{t('scoring.ui.allComments')}</option>
        {origenes.map(x => <option key={x} value={x}>{x}</option>)}
      </select>
      {autores.length > 1 && (
        <select aria-label={t('scoring.export.evaluator')} value={deAutor} onChange={e => setAutor(e.target.value)}>
          <option value="">{t('scoring.ui.allChairs')}</option>
          {autores.map(e => <option key={e.id} value={e.id}>{nombreEvaluador(calculo, e.id, t)}</option>)}
        </select>
      )}
      <p className="pt-tenue" role="status">{t('scoring.ui.commentCount', { count: vistas.reduce((n, v) => n + v.comentarios.length, 0) })}</p>
      <input type="search" className="pt-buscador" aria-label={t('scoring.ui.searchComments')} placeholder={t('scoring.ui.searchComments')} value={busqueda} onChange={e => setBusqueda(e.target.value)} />
    </div>
    {vistas.map(({ ficha, comentarios }) => (
      <section key={ficha.id} className="pt-comentarios-de">
        <h3>
          <button type="button" className="pt-enlace" onClick={() => alAbrir(ficha.id, ids)}>
            {ficha.pais && <CountryFlag country={ficha.pais} size="xs" />}<span>{nombreDe(ficha)}</span>
          </button>
        </h3>
        {comentarios.map(c => <ComentarioPuesto key={c.a + c.s} comentario={c} datos={datos} />)}
      </section>
    ))}
    {!vistas.length && <p className="pt-ayuda">{t('scoring.ui.commentsFilterEmpty')}</p>}
  </>;
}
