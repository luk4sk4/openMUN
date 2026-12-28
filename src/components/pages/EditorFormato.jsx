import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Download, Plus, Upload, X } from 'lucide-react';
import { useConfirm } from '../../context/ConfirmContext';
import { useAvisoSalir } from '../../hooks/useAvisoSalir';
import { useDialog } from '../../hooks/useDialog';
import { LIMITES, reloj } from '../../debates/formatos';
import { archivoDe, borradorFormato, discursoNuevo, equipoNuevo, erroresFormato, formatoDe, leerArchivo, totalSegundos } from '../../debates/borrador';
import { mover } from '../../utils/camaraPropia';
import { Campo, Orden } from '../camara/piezasEditor';
import '../camara/camara.css';
import '../camara/editor-camara.css';
import './editor-formato.css';

const pon = (texto, datos) => texto.replace(/\{(\w+)\}/g, (_, d) => datos[d] ?? '');

/**
 * Los tiempos, los turnos y los equipos de un formato. No cambia nada hasta «Guardar».
 * formato: { id, nombre, reglas, propio, ajustado }, o { nuevo: true, reglas, nombre: '' } para crear otro.
 * bases: [[id, nombre, reglas]], de las que puede partir uno nuevo.
 */
export default function EditorFormato({ formato, bases, textos, onGuardar, onRestaurar, onBorrar, onClose }) {
  const tx = (clave, datos = {}) => pon(textos.editor[clave] ?? clave, datos);
  const confirm = useConfirm();
  const { nuevo, propio, ajustado } = formato;
  const conNombre = Boolean(nuevo || propio);
  const [b, setB] = useState(() => borradorFormato(formato.reglas, textos, formato.nombre));
  const [original] = useState(b);
  const [base, setBase] = useState(formato.id);
  const [seccion, setSeccion] = useState(nuevo ? 'general' : 'discursos');
  const [abierto, setAbierto] = useState(null);
  const [todos, setTodos] = useState('');
  const [avisar, setAvisar] = useState(false);
  const [archivoMalo, setArchivoMalo] = useState(false);
  const cuerpo = useRef(null);
  const archivo = useRef(null);

  const cambiar = cambios => setB(previo => ({ ...previo, ...cambios }));
  const enLista = (lista, i, cambios) => setB(previo => ({ ...previo, [lista]: previo[lista].map((x, k) => (k === i ? { ...x, ...cambios } : x)) }));
  const errores = avisar ? erroresFormato(b, { propio: conNombre }) : [];
  const errorDe = clave => errores.find(e => e.clave === clave)?.error;
  const falla = de => (errorDe(de) ? <p className="editor-error">{tx(errorDe(de))}</p> : null);

  const cerrar = async () => {
    if (b !== original && !await confirm({ title: tx('descartarTitulo'), message: tx('descartarMensaje'), confirmText: tx('descartarSi'), cancelText: tx('descartarNo'), type: 'warning' })) return;
    onClose();
  };
  const dialogRef = useDialog(true, cerrar);
  useAvisoSalir(b !== original);
  // Partir de otro formato cambia todo lo escrito: se pregunta si ya se había tocado algo (el nombre se conserva).
  const [partida, setPartida] = useState(b);
  const partirDe = async (id, reglasBase, nombre) => {
    const tocado = JSON.stringify({ ...b, nombre: '' }) !== JSON.stringify({ ...partida, nombre: '' });
    if (tocado && !await confirm({ title: tx('partirTitulo'), message: tx('partirMensaje'), confirmText: tx('partirSi'), cancelText: tx('descartarNo'), type: 'warning' })) return;
    const nueva = borradorFormato(reglasBase, textos, nombre ?? b.nombre);
    setBase(id); setB(nueva); setPartida(nueva);
  };
  const irA = destino => { setSeccion(destino); cuerpo.current?.scrollTo({ top: 0 }); };
  const reglas = () => {
    const [primero] = erroresFormato(b, { propio: conNombre });
    if (!primero) return formatoDe(b, textos);
    setAvisar(true);
    irA(primero.seccion);
    requestAnimationFrame(() => cuerpo.current?.querySelector('[data-error="true"], .editor-error')?.scrollIntoView({ block: 'center' }));
    return null;
  };
  const guardar = e => {
    e.preventDefault();
    const listas = reglas();
    if (listas) onGuardar(listas, b.nombre.trim());
  };
  const descargar = () => {
    const listas = reglas();
    if (!listas) return;
    const nombre = b.nombre.trim() || formato.nombre;
    const url = URL.createObjectURL(new Blob([archivoDe(nombre, listas)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `${nombre.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importar = async e => {
    const [elegido] = e.target.files;
    e.target.value = '';
    if (!elegido) return;
    const leido = elegido.size < 1_000_000 ? leerArchivo(await elegido.text()) : null;
    setArchivoMalo(!leido);
    if (leido) await partirDe('', leido.reglas, leido.nombre);
  };
  const quitarEquipo = i => setB(previo => ({ ...previo, equipos: previo.equipos.filter((_, k) => k !== i), orden: previo.orden.map(d => (d.equipo === previo.equipos[i].id ? { ...d, equipo: '' } : d)) }));
  const texto = (clave, max, extra) => <input value={b[clave]} maxLength={max} aria-invalid={Boolean(errorDe(clave))} onChange={e => cambiar({ [clave]: e.target.value })} {...extra} />;

  return createPortal(
    <div className="editor-camara-fondo" onClick={cerrar}>
      <form ref={dialogRef} className="editor-camara editor-formato camara" role="dialog" aria-modal="true" aria-labelledby="editor-formato-titulo" noValidate onClick={e => e.stopPropagation()} onSubmit={guardar}
        onKeyDown={e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); }}>
        <header>
          <div><h2 id="editor-formato-titulo">{nuevo ? tx('tituloNuevo') : tx('titulo', { nombre: formato.nombre })}</h2><p>{tx('ayuda')}</p></div>
          <button type="button" className="editor-icono" onClick={cerrar} aria-label={tx('cerrar')}><X size={18} aria-hidden="true" /></button>
        </header>
        <nav aria-label={tx('secciones')}>
          {['general', 'equipos', 'discursos'].map(id => <button key={id} type="button" aria-current={seccion === id ? 'page' : undefined} onClick={() => irA(id)}>{tx(id)}{errores.some(e => e.seccion === id) && <span className="editor-punto" aria-label={tx('revisa')} />}</button>)}
        </nav>

        <div className="editor-cuerpo" ref={cuerpo}>
          {errores.length > 0 && <p className="editor-error" role="alert">{tx('revisa')}</p>}
          {seccion === 'general' && (
            <>
              {nuevo && (
                <fieldset><legend>{tx('partir')}</legend>
                  <div className="editor-chips">
                    {bases.map(([id, nombre, suyas]) => <button key={id} type="button" aria-pressed={base === id} onClick={() => partirDe(id, suyas)}>{nombre}</button>)}
                    <button type="button" onClick={() => archivo.current.click()}><Upload size={14} aria-hidden="true" /> {tx('importar')}</button>
                    <input ref={archivo} type="file" accept=".json,application/json" hidden onChange={importar} />
                  </div>
                  {archivoMalo && <p className="editor-error" role="alert">{tx('archivoMalo')}</p>}
                </fieldset>
              )}
              {conNombre && <div><Campo etiqueta={tx('nombre')}>{texto('nombre', 60, { placeholder: tx('nombreEj') })}</Campo>{falla('nombre')}</div>}
              <fieldset><legend>{tx('tiempos')}</legend>
                <p className="editor-ayuda">{tx('tiemposAyuda')}</p>
                <div className="editor-campos">
                  {['preparacion', 'abre', 'final'].map(clave => <Campo key={clave} etiqueta={tx(clave)}>{texto(clave, 7, { inputMode: 'text' })}</Campo>)}
                </div>
                {['preparacion', 'abre', 'final'].some(errorDe) && <p className="editor-error">{tx('errorTiempo')}</p>}
              </fieldset>
              <fieldset><legend>{tx('puntos')}</legend>
                <div className="editor-campos">
                  <Campo etiqueta={tx('nombrePunto')}>{texto('nombrePunto', 60, { placeholder: textos.puntoDe[formato.id] || textos.punto })}</Campo>
                  <Campo etiqueta={tx('punto')}>{texto('punto', 3, { inputMode: 'numeric' })}</Campo>
                </div>
                {falla('punto')}
              </fieldset>
              <fieldset><legend>{tx('notas')}</legend>
                <div className="editor-campos">
                  <Campo etiqueta={tx('min')} ancho="corto"><input inputMode="numeric" maxLength={4} value={b.min} aria-invalid={Boolean(errorDe('notas'))} onChange={e => cambiar({ min: e.target.value })} /></Campo>
                  <Campo etiqueta={tx('max')} ancho="corto"><input inputMode="numeric" maxLength={4} value={b.max} aria-invalid={Boolean(errorDe('notas'))} onChange={e => cambiar({ max: e.target.value })} /></Campo>
                </div>
                {falla('notas')}
              </fieldset>
            </>
          )}

          {seccion === 'equipos' && (
            <>
              <ul className="editor-grupos">
                {b.equipos.map((equipo, i) => (
                  <li key={equipo.id} className="editor-grupo" data-error={Boolean(errorDe(equipo.id))}>
                    <div className="editor-estado">
                      <input value={equipo.nombre} maxLength={60} placeholder={tx('equipoEj')} aria-label={tx('equipoN', { n: i + 1 })} aria-invalid={Boolean(errorDe(equipo.id))} onChange={e => enLista('equipos', i, { nombre: e.target.value })} />
                      <Orden tx={tx} nombre={equipo.nombre || tx('equipoN', { n: i + 1 })} i={i} n={b.equipos.length} fijo={b.equipos.length <= LIMITES.equipos[0]} onMover={(k, paso) => cambiar({ equipos: mover(b.equipos, k, paso) })} onQuitar={() => quitarEquipo(i)} />
                    </div>
                    {falla(equipo.id)}
                  </li>
                ))}
              </ul>
              {b.equipos.length < LIMITES.equipos[1] && <button type="button" className="camara-boton" onClick={() => cambiar({ equipos: [...b.equipos, equipoNuevo()], puntos: [...b.puntos, '0'] })}><Plus size={14} aria-hidden="true" />{tx('anadirEquipo')}</button>}
              <fieldset><legend>{tx('reparto')}</legend>
                <label className="editor-casilla"><input type="checkbox" checked={b.reparte} onChange={e => cambiar({ reparte: e.target.checked })} />{tx('reparte')}</label>
                {b.reparte && <div className="editor-campos">{b.equipos.map((e, k) => (
                  <Campo key={e.id} etiqueta={tx('puesto', { n: k + 1 })} ancho="corto"><input inputMode="numeric" maxLength={4} value={b.puntos[k] ?? '0'} onChange={ev => cambiar({ puntos: b.equipos.map((_, j) => (j === k ? ev.target.value : b.puntos[j] ?? '0')) })} /></Campo>
                ))}</div>}
                {falla('puntos')}
              </fieldset>
            </>
          )}

          {seccion === 'discursos' && (
            <>
              <div className="editor-barra">
                <label className="formato-todos"><span>{tx('todos')}</span><input value={todos} maxLength={7} placeholder="7:00" onChange={e => setTodos(e.target.value)} /></label>
                <button type="button" className="camara-boton" disabled={!todos.trim()} onClick={() => cambiar({ orden: b.orden.map(d => ({ ...d, tiempo: todos })) })}>{tx('poner')}</button>
                <p role="status">{tx('total', { n: b.orden.length, total: reloj(totalSegundos(b)) })}</p>
              </div>
              {falla('orden')}
              <ol className="editor-grupos">
                {b.orden.map((d, i) => {
                  const nombre = d.nombre.trim() || tx('discursoN', { n: i + 1 });
                  const error = errorDe(d.clave);
                  return (
                    <li key={d.clave} className="editor-grupo" data-error={Boolean(error)}>
                      <div className="formato-fila">
                        <span className="debates-num" aria-hidden="true">{i + 1}</span>
                        <input className="formato-tiempo" value={d.tiempo} maxLength={7} aria-label={tx('tiempoDe', { n: i + 1, nombre })} aria-invalid={error === 'errorTiempo'} onFocus={e => e.target.select()} onChange={e => enLista('orden', i, { tiempo: e.target.value })} />
                        <input className="formato-nombre" value={d.nombre} maxLength={80} placeholder={tx('discursoEj')} aria-label={tx('nombreDe', { n: i + 1 })} aria-invalid={error === 'errorNombre'} onChange={e => enLista('orden', i, { nombre: e.target.value })} />
                        <select className="formato-equipo" value={d.equipo} aria-label={tx('equipoDe', { n: i + 1, nombre })} aria-invalid={error === 'errorEquipo'} onChange={e => enLista('orden', i, { equipo: e.target.value })}>
                          {!d.equipo && <option value="">{tx('elige')}</option>}
                          {b.equipos.map((e, k) => <option key={e.id} value={e.id}>{e.nombre || tx('equipoN', { n: k + 1 })}</option>)}
                        </select>
                        <div className="editor-acciones">
                          <button type="button" aria-expanded={abierto === d.clave} aria-label={tx('detallesDe', { n: i + 1, nombre })} title={tx('detalles')} onClick={() => setAbierto(abierto === d.clave ? null : d.clave)}><ChevronDown size={15} aria-hidden="true" /></button>
                          <Orden tx={tx} nombre={`${i + 1}, ${nombre}`} i={i} n={b.orden.length} onMover={(k, paso) => cambiar({ orden: mover(b.orden, k, paso) })} onQuitar={() => cambiar({ orden: b.orden.filter(x => x !== d) })} />
                        </div>
                      </div>
                      {error && <p className="editor-error">{tx(error)}</p>}
                      {abierto === d.clave && (
                        <div className="editor-detalle">
                          <Campo etiqueta={tx('tarea')}><textarea rows={2} maxLength={400} value={d.tarea} onChange={e => enLista('orden', i, { tarea: e.target.value })} /></Campo>
                          <label className="editor-casilla"><input type="checkbox" checked={d.puntos} onChange={e => enLista('orden', i, { puntos: e.target.checked })} />{tx('admite')}</label>
                          <label className="editor-casilla"><input type="checkbox" checked={d.mitad} onChange={e => enLista('orden', i, { mitad: e.target.checked })} />{tx('mitad')}</label>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {b.orden.length < LIMITES.discursos[1] && <button type="button" className="camara-boton" onClick={() => cambiar({ orden: [...b.orden, discursoNuevo(b)] })}><Plus size={14} aria-hidden="true" />{tx('anadirDiscurso')}</button>}
            </>
          )}
        </div>

        <footer><div className="editor-pie">
          {ajustado && <button type="button" className="camara-boton" onClick={onRestaurar}>{tx('restaurar')}</button>}
          {propio && <button type="button" className="camara-boton is-peligro" onClick={onBorrar}>{tx('borrar')}</button>}
          <button type="button" className="camara-boton" onClick={descargar}><Download size={14} aria-hidden="true" />{tx('descargar')}</button>
          <span />
          <button type="button" className="camara-boton" onClick={cerrar}>{tx('cancelar')}</button>
          <button type="submit" className="camara-boton is-principal">{tx('guardar')}</button>
        </div></footer>
      </form>
    </div>,
    document.body
  );
}
