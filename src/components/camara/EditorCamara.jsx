import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ArrowDownWideNarrow, ChevronDown, ClipboardPaste, Copy, ImagePlus, Landmark, Plus, Trash2, UserRound, X } from 'lucide-react';
import { useConfirm } from '../../context/ConfirmContext';
import { useSession } from '../../context/SessionContext';
import { useAvisoSalir } from '../../hooks/useAvisoSalir';
import { useDialog } from '../../hooks/useDialog';
import { DISPOSICIONES, MAX_HABILIDADES } from '../../../backend/luax/src/shared/camara.mjs';
import { existePropia, guardarPropia } from '../../plantillas/comites/propias';
import { borradorDe, cambiosDe, camaraDe, CLASES_MAYORIA, colorLibre, conIguales, conTotal, duplicar, erroresDe, esParte, grupoNuevo, leerLista, mismosEscanos, mover, nuevaClave, paisesDeBorrador, sonPaises, totalDe, totalMiembros, votosDeMayoria } from '../../utils/camaraPropia';
import { imagenDePersonaje } from '../../utils/flags';
import { sugerirPaises } from '../../utils/paises';
import CountryFlag from '../common/CountryFlag';
import { DibujoCamara } from './Hemiciclo';
import { Campo, Orden } from './piezasEditor';
import { textosEditor } from './textosEditor';
import './editor-camara.css';

// Una foto, un escudo o una casa en lugar de las siglas sobre su color.
function Imagen({ g, nombre, tx, onCambiar }) {
  const [mala, setMala] = useState(false);
  const archivo = useRef(null);
  const propia = /^data:image\/(?!svg)/.test(g.bandera);
  const elegir = async e => {
    const [elegido] = e.target.files;
    e.target.value = '';
    if (!elegido) return;
    try { onCambiar({ bandera: await imagenDePersonaje(elegido) }); setMala(false); } catch { setMala(true); }
  };
  return (
    <div className="editor-imagen">
      {propia && <img src={g.bandera} alt="" />}
      <button type="button" className="camara-boton" onClick={() => archivo.current.click()}><ImagePlus size={14} aria-hidden="true" />{tx(propia ? 'cambiarImagen' : 'subirImagen')}</button>
      {propia && <button type="button" className="camara-boton" onClick={() => onCambiar({ bandera: '' })}>{tx('quitarImagen')}</button>}
      <input ref={archivo} type="file" accept="image/*" hidden aria-label={tx('de', { campo: tx('imagen'), nombre })} onChange={elegir} />
      {mala && <p className="editor-error" role="alert">{tx('imagenMala')}</p>}
    </div>
  );
}

function Grupo({ g, i, n, b, tx, error, abierto, onAbrir, onCambiar, onMover, onQuitar, onDuplicar, nuevo }) {
  const nombre = g.nombre.trim() || tx('sinNombre', { n: i + 1 });
  const campo = clave => tx('de', { campo: tx(clave), nombre });
  const poder = (clave, cambios) => onCambiar({ habilidades: g.habilidades.map(h => (h.clave === clave ? { ...h, ...cambios } : h)) });
  const recursos = b.recursos.filter(r => r.nombre.trim());
  return (
    <li className="editor-grupo" data-error={Boolean(error)}>
      <div className="editor-fila" data-escanos={b.parlamento}>
        <input type="color" value={g.color} onChange={e => onCambiar({ color: e.target.value })} aria-label={campo('color')} title={tx('color')} />
        <input className="editor-nombre" value={g.nombre} maxLength={120} placeholder={tx('nombre')} aria-label={campo('nombre')} aria-invalid={['errorNombre', 'errorRepetido'].includes(error)} aria-describedby={error ? `error-${g.id}` : undefined} autoFocus={nuevo} onChange={e => onCambiar({ nombre: e.target.value })} />
        <input className="editor-siglas" value={g.siglas} maxLength={5} placeholder={tx('siglas')} aria-label={campo('siglas')} onChange={e => onCambiar({ siglas: e.target.value })} />
        {b.parlamento && <input className="editor-escanos" type="number" inputMode="numeric" min="1" max="1000" step="1" value={g.escanos} placeholder={g.observador ? '—' : '1'} disabled={g.observador} title={g.observador ? tx('observa') : tx('escanos')}
          aria-label={campo('escanos')} aria-invalid={error === 'errorEscanos'} aria-describedby={error ? `error-${g.id}` : undefined} onFocus={e => e.target.select()} onChange={e => onCambiar({ escanos: e.target.value, peso: undefined })} />}
        <input className="editor-bloque" value={g.bloque} maxLength={120} list="editor-bloques" placeholder={tx(b.parlamento ? 'bloque' : 'bando')} aria-label={campo(b.parlamento ? 'bloque' : 'bando')} onChange={e => onCambiar({ bloque: e.target.value })} />
        <div className="editor-acciones">
          <button type="button" aria-expanded={abierto} onClick={onAbrir} aria-label={campo('detalles')} title={tx('detalles')}><ChevronDown size={15} aria-hidden="true" /></button>
          <Orden tx={tx} nombre={nombre} i={i} n={n} onMover={onMover} onQuitar={onQuitar} />
        </div>
      </div>
      {error && <p className="editor-error" id={`error-${g.id}`}>{tx(error)}</p>}
      {abierto && (
        <div className="editor-detalle">
          <div className="editor-suelto">
            <Imagen g={g} nombre={nombre} tx={tx} onCambiar={onCambiar} />
            <button type="button" className="camara-boton" onClick={onDuplicar}><Copy size={14} aria-hidden="true" />{tx('duplicar')}</button>
            <label className="editor-casilla"><input type="checkbox" checked={Boolean(g.observador)} onChange={e => onCambiar({ observador: e.target.checked })} />{tx('observa')}</label>
            <label className="editor-casilla"><input type="checkbox" checked={Boolean(g.veto)} onChange={e => onCambiar({ veto: e.target.checked })} />{tx('veto')}</label>
          </div>
          {b.personajes && <><div className="editor-campos">
            <Campo etiqueta={tx('cargo')}><input value={g.cargo} maxLength={120} aria-label={campo('cargo')} onChange={e => onCambiar({ cargo: e.target.value })} /></Campo>
            {!b.parlamento && <Campo etiqueta={tx('votos')} ancho="corto"><input type="number" inputMode="numeric" min="1" max="1000" value={g.escanos} placeholder="1" aria-label={campo('votos')} onChange={e => onCambiar({ escanos: e.target.value })} /></Campo>}
          </div>
          <fieldset><legend>{tx('poderes')}</legend>
            {g.habilidades.map((h, j) => (
              <div key={h.clave} className="editor-poder">
                <textarea rows={2} maxLength={400} value={h.texto} placeholder={tx('poderEj')} aria-label={tx('de', { campo: tx('poder', { n: j + 1 }), nombre })} onChange={e => poder(h.clave, { texto: e.target.value })} />
                <Campo etiqueta={tx('usos')} ancho="corto"><input type="number" inputMode="numeric" min="0" max="99" value={h.usos} placeholder="∞" aria-label={tx('de', { campo: `${tx('usos')} ${j + 1}`, nombre })} onChange={e => poder(h.clave, { usos: e.target.value })} /></Campo>
                <button type="button" className="editor-icono" onClick={() => onCambiar({ habilidades: g.habilidades.filter(x => x !== h) })} aria-label={`${tx('quitar')}: ${tx('poder', { n: j + 1 })}`}><Trash2 size={15} aria-hidden="true" /></button>
              </div>
            ))}
            {g.habilidades.length > 0 && <p className="editor-ayuda">{tx('usosAyuda')}</p>}
            {g.habilidades.length < MAX_HABILIDADES && <button type="button" className="camara-boton" onClick={() => onCambiar({ habilidades: [...g.habilidades, { clave: nuevaClave('h'), texto: '', usos: '1', gastados: 0 }] })}><Plus size={14} aria-hidden="true" />{tx('anadirPoder')}</button>}
          </fieldset>
          <fieldset><legend>{tx('recursosDe')}</legend>
            {recursos.length ? <div className="editor-campos">{recursos.map(r => (
              <Campo key={r.id} etiqueta={r.nombre} ancho="corto"><input type="number" inputMode="numeric" step="1" value={g.recursos[r.id] ?? ''} placeholder="0" aria-label={tx('de', { campo: r.nombre, nombre })} onChange={e => onCambiar({ recursos: { ...g.recursos, [r.id]: e.target.value } })} /></Campo>
            ))}</div> : <p className="editor-ayuda">{tx('sinRecursos')}</p>}
          </fieldset></>}
        </div>
      )}
    </li>
  );
}

// Una cifra que mueve a toda la lista: se aplica al salir de la casilla o con Intro, no a cada tecla.
function Cifra({ etiqueta, valor, error, onAplicar }) {
  const [texto, setTexto] = useState(null);
  const [mal, setMal] = useState(false);
  const aplicar = () => {
    if (texto === null) return;
    const vale = texto === valor || onAplicar(Number(texto));
    setMal(!vale);
    if (vale) setTexto(null);
  };
  return (
    <Campo etiqueta={etiqueta} ancho="corto">
      <input type="number" inputMode="numeric" min="1" step="1" value={texto ?? valor} placeholder="—" aria-invalid={mal} onFocus={e => e.target.select()}
        onChange={e => { setTexto(e.target.value); setMal(false); }} onBlur={aplicar} onKeyDown={e => { if (e.key === 'Enter') aplicar(); }} />
      {mal && <span className="editor-error" role="alert">{error}</span>}
    </Campo>
  );
}

function BuscarPais({ tx, idioma, puestos, onElegir }) {
  const [texto, setTexto] = useState('');
  const hallados = texto.trim() ? sugerirPaises(texto, idioma, 12).filter(p => p.iso !== 'un' && !puestos.has(p.iso)).slice(0, 5) : [];
  const elegir = pais => { onElegir(pais); setTexto(''); };
  return (
    <div className="editor-buscar">
      <Campo etiqueta={tx('anadirPais')}><input value={texto} placeholder={tx('anadirPaisEj')} autoComplete="off" onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hallados[0]) elegir(hallados[0]); }} /></Campo>
      {hallados.length > 0 && <div className="editor-chips">{hallados.map(p => <button key={p.iso} type="button" onClick={() => elegir(p)}><CountryFlag bandera={p.iso} nombre={p.nombre} size="sm" />{p.nombre}</button>)}</div>}
    </div>
  );
}

function PegarLista({ b, tx, onAnadir, onCerrar }) {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState(false);
  const soloPersonajes = !b.parlamento;
  const anadir = () => {
    const leidos = leerLista(texto, { personajes: soloPersonajes });
    if (!leidos.length) return setError(true);
    onAnadir(leidos);
  };
  return (
    <div className="editor-pegar">
      <label><span>{tx(soloPersonajes ? 'pegarAyudaPersonajes' : 'pegarAyuda')}</span>
        <textarea rows={6} autoFocus value={texto} placeholder={tx(soloPersonajes ? 'pegarEjPersonajes' : 'pegarEj')} onChange={e => { setTexto(e.target.value); setError(false); }} /></label>
      {error && <p className="editor-error" role="alert">{tx('pegarNada')}</p>}
      <div className="camara-acciones">
        <button type="button" className="camara-boton is-principal" onClick={anadir}>{tx('pegarAnadir')}</button>
        <button type="button" className="camara-boton" onClick={onCerrar}>{tx('cancelar')}</button>
      </div>
    </div>
  );
}

/**
 * La cámara o la crisis de la propia Mesa: sus grupos o personajes y sus reglas, partiendo de cero, de una
 * plantilla ya cargada o de las delegaciones que haya. No cambia nada hasta «Guardar».
 * tipo: con qué se empieza si el comité aún no tiene reglas. seccion y grupo: qué enseñar al abrirlo.
 */
export default function EditorCamara({ tipo = 'parlamento', seccion: seccionInicial, grupo, onClose }) {
  const { i18n } = useTranslation();
  const tx = useMemo(() => textosEditor(i18n.language), [i18n.language]);
  const confirm = useConfirm();
  const session = useSession();
  // Lo que había al abrirlo: se envía solo la diferencia, y lo que otra Mesa cambie mientras tanto se queda.
  const [inicial] = useState(() => ({ camara: session.camara, paises: session.paises, nombre: session.nombreComite || '' }));
  const [b, setB] = useState(() => {
    const borrador = { ...borradorDe(inicial.camara, inicial.paises, tipo, inicial.nombre), quitar: [] };
    borrador.situaciones = borrador.situaciones.map(s => ({ ...s, nombre: s.nombre || tx(s.id) }));
    if (!borrador.grupos.length) borrador.grupos = [grupoNuevo()];
    return borrador;
  });
  const [original] = useState(b);
  const [seccion, setSeccion] = useState(seccionInicial || (inicial.paises.length ? 'general' : 'grupos'));
  const [abiertos, setAbiertos] = useState(() => new Set(grupo ? [grupo] : tipo === 'personajes' && !inicial.paises.length ? [b.grupos[0].id] : []));
  const [pegando, setPegando] = useState(false);
  const [recien, setRecien] = useState(null);
  const [avisar, setAvisar] = useState(false);
  const [plantilla, setPlantilla] = useState(null); // { nombre, estado } mientras se guarda una propia
  const cuerpo = useRef(null);

  const cambiar = cambios => setB(previo => ({ ...previo, ...(typeof cambios === 'function' ? cambios(previo) : cambios) }));
  const enLista = (lista, esta, cambios) => cambiar(previo => ({ [lista]: previo[lista].map(x => (esta(x) ? { ...x, ...cambios } : x)) }));
  const total = totalDe(b.grupos);
  const errores = avisar ? erroresDe(b) : [];
  const errorDe = clave => errores.find(e => e.clave === clave)?.error;
  const muestra = b.parlamento ? paisesDeBorrador(b).filter(p => !p.observador).map(p => ({ ...p, escanos: Math.min(1000, Math.max(1, Math.trunc(p.escanos) || 1)) })) : [];
  const nombres = { nombreMayoria: clase => tx(`nombre_${clase}`), nombreSituacion: id => (id === 'detenido' || id === 'fuera' ? tx(id) : '') };
  // En un senado los países son los propios grupos; en una cámara de partidos van aparte.
  const deEstados = b.parlamento && sonPaises(b.grupos);
  const censo = totalMiembros(b.miembros);
  const secciones = [['general', tx('general')], ['grupos', tx(b.parlamento ? 'grupos' : 'personajes')], ...(b.parlamento && !deEstados ? [['paises', tx('miembros')]] : []), ['mayorias', tx('mayorias')], ['fases', tx('fases')], ...(b.personajes ? [['estados', tx('estados')]] : [])];
  const bloques = [...new Set(b.grupos.map(g => g.bloque.trim()).filter(Boolean))];
  const salen = inicial.paises.filter(p => b.quitar.includes(p.id));

  const cerrar = async () => {
    if (b !== original && !await confirm({ title: tx('descartarTitulo'), message: tx('descartarMensaje'), confirmText: tx('descartarSi'), cancelText: tx('descartarNo'), type: 'warning' })) return;
    onClose();
  };
  const dialogRef = useDialog(true, cerrar);
  useAvisoSalir(b !== original);
  const aviso = (type, message) => window.dispatchEvent(new CustomEvent('openmun_toast', { detail: { type, message } }));
  const irA = destino => { setSeccion(destino); cuerpo.current?.scrollTo({ top: 0 }); };
  const faltaAlgo = () => {
    const [primero] = erroresDe(b);
    if (!primero) return false;
    setAvisar(true);
    if (['errorUsos', 'errorRecurso', 'errorEscanos'].includes(primero.error)) setAbiertos(previos => new Set([...previos, primero.clave]));
    irA(primero.seccion);
    // La fila con el error, por si la lista es larga.
    requestAnimationFrame(() => cuerpo.current?.querySelector('[data-error="true"]')?.scrollIntoView({ block: 'center' }));
    return true;
  };
  const guardar = e => {
    e.preventDefault();
    if (faltaAlgo()) return;
    const cambios = cambiosDe(b, { ...inicial, ...nombres });
    session.configurarCamara(cambios);
    const n = cambios.grupos.length;
    aviso('success', tx('guardada', { n: b.parlamento ? tx('total_grupos', { total, n }) : tx('total_personajes', { n }) }));
    // La primera vez, a ver lo que se acaba de crear.
    onClose(!inicial.camara && (b.parlamento ? 'CAMARA' : 'PERSONAJES'));
  };
  const quitarReglas = async () => {
    if (!await confirm({ title: tx('quitarTitulo'), message: tx('quitarMensaje'), confirmText: tx('quitarSi'), cancelText: tx('cancelar'), type: 'warning' })) return;
    session.configurarCamara({ camara: null });
    onClose();
  };
  const guardarPlantilla = () => {
    const nombre = plantilla.nombre.trim();
    if (!nombre) return setPlantilla({ ...plantilla, estado: 'plantillaSinNombre' });
    if (faltaAlgo()) return setPlantilla(null);
    const temas = (session.agendaSesion?.temasPropuestos || []).map(tema => tema?.titulo).filter(Boolean);
    if (!guardarPropia({ nombre, paises: paisesDeBorrador(b), reglas: camaraDe(b, { ...nombres, previa: inicial.camara }), temas })) return setPlantilla({ ...plantilla, estado: 'plantillaNoCabe' });
    setPlantilla(null);
    aviso('success', tx('plantillaLista'));
  };

  const anadirGrupos = nuevos => cambiar(previo => {
    const grupos = previo.grupos.filter(g => g.nombre.trim() || g.cargo || g.escanos || !g.nuevo);
    for (const campos of nuevos) grupos.push(grupoNuevo({ color: colorLibre(grupos.map(g => g.color)), ...campos }));
    return { grupos };
  });
  const anadirUno = () => {
    const nuevo = grupoNuevo({ color: colorLibre(b.grupos.map(g => g.color)) });
    setRecien(nuevo.id);
    if (!b.parlamento) setAbiertos(new Set([nuevo.id]));
    cambiar({ grupos: [...b.grupos, nuevo] });
  };
  const anadirEstado = ({ nombre, iso }) => anadirGrupos([{ nombre, bandera: iso, escanos: mismosEscanos(b.grupos) }]);
  const ponerTotal = n => { const cambios = conTotal(b, n); if (cambios) cambiar(cambios); return Boolean(cambios); };
  const quitarGrupo = g => cambiar(previo => ({ grupos: previo.grupos.filter(x => x.id !== g.id), quitar: g.nuevo ? previo.quitar : [...previo.quitar, g.id] }));
  const devolver = () => cambiar(previo => ({ grupos: [...previo.grupos, ...original.grupos.filter(g => previo.quitar.includes(g.id))], quitar: [] }));

  return createPortal(
    <div className="editor-camara-fondo" onClick={cerrar}>
      <form ref={dialogRef} className="editor-camara camara" role="dialog" aria-modal="true" aria-labelledby="editor-camara-titulo" noValidate onClick={e => e.stopPropagation()} onSubmit={guardar}
        onKeyDown={e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); }}>
        <header>
          <div><h2 id="editor-camara-titulo">{tx(b.parlamento ? 'titulo' : 'tituloCrisis')}</h2>
            <input value={b.comite} maxLength={200} placeholder={tx('comiteEj')} aria-label={tx('comite')} title={tx('comite')} onChange={e => cambiar({ comite: e.target.value })} /></div>
          <button type="button" className="editor-icono" onClick={cerrar} aria-label={tx('cerrar')}><X size={18} aria-hidden="true" /></button>
        </header>
        <nav aria-label={tx('secciones')}>
          {secciones.map(([id, nombre]) => <button key={id} type="button" aria-current={seccion === id ? 'page' : undefined} onClick={() => irA(id)}>{nombre}{errores.some(e => e.seccion === id) && <span className="editor-punto" aria-label={tx('revisa')} />}</button>)}
        </nav>

        <div className="editor-cuerpo" ref={cuerpo}>
          {muestra.length > 0 && ['general', 'grupos', 'paises'].includes(seccion) && !pegando && (
            <div className="editor-muestra"><DibujoCamara paises={muestra} disposicion={b.disposicion} marca={() => 'favor'} centro={total} pie={tx('escanos').toLowerCase()} descripcion={tx('total_grupos', { total, n: muestra.length })} /></div>
          )}

          {seccion === 'general' && <>
            <fieldset data-error={Boolean(errorDe('tipo'))}><legend>{tx('pestanas')}</legend>
              <div className="editor-opciones">
                {[['parlamento', Landmark, 'conCamara', 'conCamaraAyuda'], ['personajes', UserRound, 'conPersonajes', 'conPersonajesAyuda']].map(([clave, Icono, nombre, ayuda]) => (
                  <button key={clave} type="button" aria-pressed={b[clave]} onClick={() => cambiar({ [clave]: !b[clave] })}><Icono size={18} aria-hidden="true" /><span><strong>{tx(nombre)}</strong><small>{tx(ayuda)}</small></span></button>
                ))}
              </div>
              {errorDe('tipo') && <p className="editor-error">{tx('errorTipo')}</p>}
            </fieldset>
            {b.parlamento && <fieldset><legend>{tx('disposicion')}</legend>
              <div className="editor-chips" role="group" aria-label={tx('disposicion')}>
                {DISPOSICIONES.map(d => <button key={d} type="button" aria-pressed={b.disposicion === d} onClick={() => cambiar({ disposicion: d })}>{tx(d)}</button>)}
              </div>
              {b.disposicion === 'enfrentada' && <p className="editor-ayuda">{tx('enfrentadaAyuda')}</p>}
            </fieldset>}
            <fieldset><legend>{tx('voto')}</legend>
              <div className="editor-campos">
                <Campo etiqueta={tx('favor')}><input value={b.favor} maxLength={40} placeholder={tx('favorEj')} onChange={e => cambiar({ favor: e.target.value })} /></Campo>
                <Campo etiqueta={tx('contra')}><input value={b.contra} maxLength={40} placeholder={tx('contraEj')} onChange={e => cambiar({ contra: e.target.value })} /></Campo>
                <Campo etiqueta={tx('desempate')}><input value={b.desempate} maxLength={120} placeholder={tx('desempateEj')} onChange={e => cambiar({ desempate: e.target.value })} /></Campo>
              </div>
              <label className="editor-casilla"><input type="checkbox" checked={b.abstencion} onChange={e => cambiar({ abstencion: e.target.checked })} />{tx('abstencion')}</label>
            </fieldset>
            {b.personajes && <fieldset><legend>{tx('partida')}</legend>
              <div className="editor-campos"><Campo etiqueta={tx('inicio')}><input value={b.inicio} maxLength={120} placeholder={tx('inicioEj')} onChange={e => cambiar({ inicio: e.target.value })} /></Campo></div>
              <Campo etiqueta={tx('apertura')}><textarea rows={5} maxLength={2000} value={b.apertura} placeholder={tx('aperturaEj')} onChange={e => cambiar({ apertura: e.target.value })} /></Campo>
            </fieldset>}
          </>}

          {seccion === 'grupos' && (pegando ? <PegarLista b={b} tx={tx} onCerrar={() => setPegando(false)} onAnadir={leidos => { anadirGrupos(leidos); setPegando(false); }} /> : <>
            <div className="editor-barra">
              <button type="button" className="camara-boton" onClick={anadirUno}><Plus size={14} aria-hidden="true" />{tx(b.parlamento ? 'anadirGrupo' : 'anadirPersonaje')}</button>
              <button type="button" className="camara-boton" onClick={() => setPegando(true)}><ClipboardPaste size={14} aria-hidden="true" />{tx('pegar')}</button>
              {b.parlamento && b.grupos.length > 1 && <button type="button" className="camara-boton" onClick={() => cambiar({ grupos: [...b.grupos].sort((x, y) => (Number(y.escanos) || 1) - (Number(x.escanos) || 1)) })}><ArrowDownWideNarrow size={14} aria-hidden="true" />{tx('ordenar')}</button>}
              <p role="status">{b.parlamento ? tx('total_grupos', { total, n: b.grupos.filter(g => g.nombre.trim()).length }) : tx('total_personajes', { n: b.grupos.filter(g => g.nombre.trim()).length })}</p>
            </div>
            {b.parlamento && muestra.length > 0 && <div className="editor-campos">
              <Cifra etiqueta={tx('totalEscanos')} valor={String(total)} error={tx('errorTotal', { min: muestra.length })} onAplicar={ponerTotal} />
              <Cifra etiqueta={tx('aCadaUno')} valor={mismosEscanos(b.grupos)} error={tx('errorEscanos')} onAplicar={n => { const vale = Number.isSafeInteger(n) && n >= 1 && n <= 1000; if (vale) cambiar({ grupos: conIguales(b.grupos, n) }); return vale; }} />
              {deEstados && <BuscarPais tx={tx} idioma={i18n.language} puestos={new Set(b.grupos.map(g => g.bandera))} onElegir={anadirEstado} />}
            </div>}
            {errorDe('') && <p className="editor-error" data-error="true">{tx(errorDe(''))}</p>}
            <datalist id="editor-bloques">{bloques.map(bloque => <option key={bloque} value={bloque} />)}</datalist>
            <ul className="editor-grupos">
              {b.grupos.map((g, i) => (
                <Grupo key={g.id} g={g} i={i} n={b.grupos.length} b={b} tx={tx} error={errorDe(g.id)} nuevo={recien === g.id} abierto={abiertos.has(g.id)}
                  onAbrir={() => setAbiertos(previos => { const otros = new Set(previos); if (!otros.delete(g.id)) otros.add(g.id); return otros; })}
                  onCambiar={cambios => enLista('grupos', x => x.id === g.id, cambios)} onMover={(j, paso) => cambiar({ grupos: mover(b.grupos, j, paso) })} onQuitar={() => quitarGrupo(g)} onDuplicar={() => cambiar(previo => ({ grupos: duplicar(previo.grupos, previo.grupos.findIndex(x => x.id === g.id)) }))} />
              ))}
            </ul>
            {salen.length > 0 && <p className="editor-salen">{tx('quitados', { lista: salen.map(p => p.nombre).join(', ') })} <button type="button" onClick={devolver}>{tx('volver')}</button></p>}
          </>)}

          {seccion === 'paises' && <>
            <p className="editor-ayuda">{tx('miembrosAyuda')}</p>
            <div className="editor-campos"><BuscarPais tx={tx} idioma={i18n.language} puestos={new Set(b.miembros.map(m => m.bandera))} onElegir={({ nombre, iso }) => cambiar(previo => ({ miembros: [{ clave: nuevaClave('p'), nombre, bandera: iso, escanos: '10' }, ...previo.miembros] }))} /></div>
            {b.miembros.length > 0 && <div className="editor-barra">
              <span role="status">{tx('total_paises', { total: censo, n: b.miembros.length })}{censo !== total && ` · ${tx('enPartidos', { n: total })}`}</span>
              {censo !== total && <button type="button" className="camara-boton is-principal" disabled={!conTotal(b, censo)} onClick={() => ponerTotal(censo)}>{tx('repartir', { n: censo })}</button>}
            </div>}
            <ul className="editor-grupos">
              {b.miembros.map(m => (
                <li key={m.clave} className="editor-grupo" data-error={Boolean(errorDe(m.clave))}>
                  <div className="editor-miembro">
                    <CountryFlag bandera={m.bandera} nombre={m.nombre} size="sm" /><span>{m.nombre}</span>
                    <input className="editor-escanos" type="number" inputMode="numeric" min="1" max="1000" step="1" value={m.escanos} aria-label={tx('de', { campo: tx('escanos'), nombre: m.nombre })} aria-invalid={Boolean(errorDe(m.clave))} onFocus={e => e.target.select()} onChange={e => enLista('miembros', x => x.clave === m.clave, { escanos: e.target.value })} />
                    <button type="button" className="editor-icono" onClick={() => cambiar({ miembros: b.miembros.filter(x => x.clave !== m.clave) })} aria-label={`${tx('quitar')}: ${m.nombre}`} title={tx('quitar')}><Trash2 size={15} aria-hidden="true" /></button>
                  </div>
                  {errorDe(m.clave) && <p className="editor-error">{tx(errorDe(m.clave))}</p>}
                </li>
              ))}
            </ul>
          </>}

          {seccion === 'mayorias' && <>
            <p className="editor-ayuda">{tx('mayoriasAyuda')}</p>
            {!b.mayorias.length && <p className="editor-vacio">{tx('sinMayorias')}</p>}
            <ol className="editor-grupos">
              {b.mayorias.map((m, i) => {
                const nombre = m.nombre.trim() || tx(`nombre_${m.clase}`);
                return (
                  <li key={m.clave} className="editor-grupo" data-error={Boolean(errorDe(m.clave))}>
                    <div className="editor-regla">
                      <Campo etiqueta={tx('nombre')}><input value={m.nombre} maxLength={120} placeholder={tx(`nombre_${m.clase}`)} onChange={e => enLista('mayorias', x => x === m, { nombre: e.target.value })} /></Campo>
                      <Campo etiqueta={tx('clase')}><select value={m.clase} onChange={e => enLista('mayorias', x => x === m, { clase: e.target.value, votos: '' })}>{CLASES_MAYORIA.map(clase => <option key={clase} value={clase}>{tx(`clase_${clase}`)}</option>)}</select></Campo>
                      {esParte(m.clase) ? <output>{tx('votosNecesarios', { n: votosDeMayoria(m, total) })}</output>
                        : <Campo etiqueta={tx(m.clase === 'fija' ? 'minimo' : 'minimoOpcional')} ancho="corto"><input type="number" inputMode="numeric" min="1" max="100000" value={m.votos} aria-invalid={Boolean(errorDe(m.clave))} onChange={e => enLista('mayorias', x => x === m, { votos: e.target.value })} /></Campo>}
                      <Orden tx={tx} nombre={nombre} i={i} n={b.mayorias.length} onMover={(j, paso) => cambiar({ mayorias: mover(b.mayorias, j, paso) })} onQuitar={() => cambiar({ mayorias: b.mayorias.filter(x => x !== m) })} />
                    </div>
                    {errorDe(m.clave) && <p className="editor-error">{tx(errorDe(m.clave))}</p>}
                  </li>
                );
              })}
            </ol>
            {b.mayorias.length < 6 && <button type="button" className="camara-boton" onClick={() => cambiar({ mayorias: [...b.mayorias, { clave: nuevaClave('m'), nombre: '', clase: 'dos_tercios', votos: '' }] })}><Plus size={14} aria-hidden="true" />{tx('anadirMayoria')}</button>}
          </>}

          {seccion === 'fases' && <>
            <p className="editor-ayuda">{tx('fasesAyuda')}</p>
            {!b.turnos.length && <p className="editor-vacio">{tx('sinFases')}</p>}
            <ol className="editor-grupos">
              {b.turnos.map((turno, i) => (
                <li key={turno.clave} className="editor-grupo" data-error={Boolean(errorDe(turno.clave))}>
                  <div className="editor-regla">
                    <Campo etiqueta={tx('nombre')}><input value={turno.nombre} maxLength={120} placeholder={tx('faseEj')} onChange={e => enLista('turnos', x => x === turno, { nombre: e.target.value })} /></Campo>
                    <Campo etiqueta={tx('minutos')} ancho="corto"><input inputMode="text" maxLength={7} value={turno.minutos} placeholder="∞" aria-invalid={errorDe(turno.clave) === 'errorMinutos'} onChange={e => enLista('turnos', x => x === turno, { minutos: e.target.value })} /></Campo>
                    <Campo etiqueta={tx('nota')}><input value={turno.nota} maxLength={120} placeholder={tx('notaEj')} onChange={e => enLista('turnos', x => x === turno, { nota: e.target.value })} /></Campo>
                    <Orden tx={tx} nombre={turno.nombre.trim() || tx('sinNombre', { n: i + 1 })} i={i} n={b.turnos.length} onMover={(j, paso) => cambiar({ turnos: mover(b.turnos, j, paso) })} onQuitar={() => cambiar({ turnos: b.turnos.filter(x => x !== turno) })} />
                  </div>
                  {errorDe(turno.clave) && <p className="editor-error">{tx(errorDe(turno.clave))}</p>}
                </li>
              ))}
            </ol>
            {b.turnos.length < 20 && <button type="button" className="camara-boton" onClick={() => cambiar({ turnos: [...b.turnos, { clave: nuevaClave('t'), nombre: '', minutos: '', nota: '' }] })}><Plus size={14} aria-hidden="true" />{tx('anadirFase')}</button>}
          </>}

          {seccion === 'estados' && b.personajes && <>
            <fieldset><legend>{tx('soloEstados')}</legend>
              <p className="editor-ayuda">{tx('estadosAyuda')}</p>
              {!b.situaciones.length && <p className="editor-vacio">{tx('sinEstados')}</p>}
              {b.situaciones.map((s, i) => (
                <div key={s.id} className="editor-estado">
                  <input value={s.nombre} maxLength={40} placeholder={tx('estadoEj')} aria-label={tx('de', { campo: tx('nombre'), nombre: tx('sinNombre', { n: i + 1 }) })} onChange={e => enLista('situaciones', x => x.id === s.id, { nombre: e.target.value })} />
                  <label className="editor-casilla"><input type="checkbox" checked={s.vota} onChange={e => enLista('situaciones', x => x.id === s.id, { vota: e.target.checked })} />{tx('vota')}</label>
                  <button type="button" className="editor-icono" onClick={() => cambiar({ situaciones: b.situaciones.filter(x => x.id !== s.id) })} aria-label={`${tx('quitar')}: ${s.nombre || tx('sinNombre', { n: i + 1 })}`}><Trash2 size={15} aria-hidden="true" /></button>
                </div>
              ))}
              {b.situaciones.length < 8 && <button type="button" className="camara-boton" onClick={() => cambiar({ situaciones: [...b.situaciones, { id: nuevaClave('s'), nombre: '', vota: false }] })}><Plus size={14} aria-hidden="true" />{tx('anadirEstado')}</button>}
            </fieldset>
            <fieldset><legend>{tx('recursosDe')}</legend>
              <p className="editor-ayuda">{tx('recursosAyuda')}</p>
              {!b.recursos.length && <p className="editor-vacio">{tx('sinRecursosAun')}</p>}
              {b.recursos.map((r, i) => (
                <div key={r.id} className="editor-estado">
                  <input value={r.nombre} maxLength={40} placeholder={tx('recursoEj')} aria-label={tx('de', { campo: tx('recursosDe'), nombre: tx('sinNombre', { n: i + 1 }) })} onChange={e => enLista('recursos', x => x.id === r.id, { nombre: e.target.value })} />
                  <button type="button" className="editor-icono" onClick={() => cambiar({ recursos: b.recursos.filter(x => x.id !== r.id) })} aria-label={`${tx('quitar')}: ${r.nombre || tx('sinNombre', { n: i + 1 })}`}><Trash2 size={15} aria-hidden="true" /></button>
                </div>
              ))}
              {b.recursos.length < 6 && <button type="button" className="camara-boton" onClick={() => cambiar({ recursos: [...b.recursos, { id: nuevaClave('r'), nombre: '' }] })}><Plus size={14} aria-hidden="true" />{tx('anadirRecurso')}</button>}
            </fieldset>
          </>}
        </div>

        <footer>
          {errores.length > 0 && <p className="editor-error" role="alert">{tx('revisa')} {tx(errores[0].error)}</p>}
          {plantilla ? (
            <div className="editor-plantilla">
              <Campo etiqueta={tx('plantillaNombre')}><input autoFocus maxLength={120} value={plantilla.nombre} onChange={e => setPlantilla({ nombre: e.target.value })}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); guardarPlantilla(); } }} /></Campo>
              <button type="button" className="camara-boton is-principal" onClick={guardarPlantilla}>{tx('plantillaGuardar')}</button>
              <button type="button" className="camara-boton" onClick={() => setPlantilla(null)}>{tx('cancelar')}</button>
              {plantilla.estado ? <p className="editor-error" role="alert">{tx(plantilla.estado)}</p> : existePropia(plantilla.nombre) && <p className="editor-ayuda">{tx('plantillaRepetida')}</p>}
            </div>
          ) : (
            <div className="editor-pie">
              <button type="button" className="camara-boton" onClick={() => setPlantilla({ nombre: b.comite })}>{tx('plantilla')}</button>
              {inicial.camara && <button type="button" className="camara-boton is-peligro" onClick={quitarReglas}>{tx('quitarCamara')}</button>}
              <span />
              <button type="button" className="camara-boton" onClick={cerrar}>{tx('cancelar')}</button>
              <button type="submit" className="camara-boton is-principal">{tx('guardar')}</button>
            </div>
          )}
        </footer>
      </form>
    </div>,
    document.body
  );
}
