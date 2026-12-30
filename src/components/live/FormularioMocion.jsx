import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Vote } from 'lucide-react';
import VentanaPeticion from './VentanaPeticion';

// Cada tipo, con los tiempos que propone de entrada. El valor es el que guarda la Mesa; se muestra traducido.
const TIPOS = {
  'Caucus Moderado': { minutos: 10, segundos: 45 },
  'Caucus No Moderado': { minutos: 15 },
  'Consulta General': { minutos: 10 },
  'Tour de Table': { segundos: 45 },
  Personalizada: {}
};
const FORMATOS = [['votacion', 'motions.customFormatVoteOnly'], ['tiempo', 'motions.customFormatTotalTime'], ['turnos', 'motions.customFormatSpeakers']];
const VARIANTES = [['Estándar', 'sessionValues.Estándar'], ['Cadena / Ping-Pong', 'sessionValues.Ping-Pong'], ['Moderada por el Proponente', 'sessionValues.Moderada por el Proponente']];

function Opciones({ titulo, valor, opciones, onCambio }) {
  return (
    <div className="live-field" role="radiogroup" aria-label={titulo}>
      <span className="live-label">{titulo}</span>
      <div className="live-choices">
        {opciones.map(([id, nombre]) => (
          <button key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => onCambio(id)}>{nombre}</button>
        ))}
      </div>
    </div>
  );
}

// Un tiempo, con los habituales a mano. Lo escrito se ajusta a los límites al terminar, no a media cifra.
function Tiempo({ titulo, unidad, valor, onCambio, min, max, habituales }) {
  const [texto, setTexto] = useState(null);
  const terminar = () => {
    if (texto !== null && Number(texto)) onCambio(Math.min(max, Math.max(min, Math.round(Number(texto)))));
    setTexto(null);
  };
  return (
    <div className="live-field">
      <label className="live-field">
        <span className="live-label">{titulo}</span>
        <span className="live-input-row">
          <input className="live-input" type="number" inputMode="numeric" min={min} max={max} value={texto ?? valor}
            onChange={e => setTexto(e.target.value)} onBlur={terminar} onKeyDown={e => { if (e.key === 'Enter') terminar(); }} />
          <span className="live-help">{unidad}</span>
        </span>
      </label>
      <div className="live-choices">
        {habituales.map(n => <button key={n} type="button" aria-pressed={valor === n} onClick={() => { setTexto(null); onCambio(n); }}>{n}</button>)}
      </div>
    </div>
  );
}

// Proponer una moción a la Mesa desde el dispositivo de una delegación. Lo escrito sigue ahí si se cierra sin enviar.
export default function FormularioMocion({ abierta, onCerrar, pais, onPedir }) {
  const { t } = useTranslation();
  const [tipo, setTipo] = useState('Caucus Moderado');
  const [nombre, setNombre] = useState('');
  const [formato, setFormato] = useState('votacion');
  const [variante, setVariante] = useState('Estándar');
  const [posicion, setPosicion] = useState('Primero');
  const [tema, setTema] = useState('');
  const [minutos, setMinutos] = useState(TIPOS['Caucus Moderado'].minutos);
  const [segundos, setSegundos] = useState(TIPOS['Caucus Moderado'].segundos);

  const propia = tipo === 'Personalizada';
  const moderado = tipo === 'Caucus Moderado';
  const consulta = tipo === 'Consulta General';
  const conTotal = propia ? formato !== 'votacion' : tipo !== 'Tour de Table';
  const conTurnos = propia ? formato === 'turnos' : moderado || tipo === 'Tour de Table';
  const falta = propia ? !nombre.trim() && t('motions.missingName') : moderado && !tema.trim() && t('motions.missingTopic');

  const elegirTipo = nuevo => {
    setTipo(nuevo);
    if (TIPOS[nuevo].minutos) setMinutos(TIPOS[nuevo].minutos);
    if (TIPOS[nuevo].segundos) setSegundos(TIPOS[nuevo].segundos);
  };
  const enviar = async () => {
    const enviada = await onPedir('MOTION', {
      country: pais,
      tipo: propia ? nombre.trim() : consulta ? `${tipo} (${variante})` : tipo,
      varianteConsulta: consulta ? variante : '',
      posicionProponente: posicion,
      tema: tema.trim() || nombre.trim(),
      tiempoTotal: conTotal ? minutos * 60 : 0,
      tiempoOrador: conTurnos ? segundos : 0,
      ...(propia && { personalizada: true })
    });
    if (enviada) {
      setTema('');
      setNombre('');
    }
    return enviada;
  };

  return (
    <VentanaPeticion abierta={abierta} onCerrar={onCerrar} titulo={t('ui.proposeDebateMotion')} icon={Vote} enviar={t('ui.sendMotionToTheChair')} falta={falta} onEnviar={enviar}>
      <Opciones titulo={t('motions.motionType')} valor={tipo} onCambio={elegirTipo}
        opciones={Object.keys(TIPOS).map(id => [id, t(id === 'Personalizada' ? 'motions.customMotion' : `sessionValues.${id}`)])} />
      {propia && (
        <>
          <label className="live-field">
            <span className="live-label">{t('motions.customName')}</span>
            <input className="live-input" maxLength={80} placeholder={t('motions.customNamePlaceholder')} value={nombre} onChange={e => setNombre(e.target.value)} />
          </label>
          <Opciones titulo={t('motions.customFormat')} valor={formato} onCambio={setFormato} opciones={FORMATOS.map(([id, texto]) => [id, t(texto)])} />
          {formato === 'votacion' && <p className="live-help">{t('motions.customVoteOnlyHint')}</p>}
        </>
      )}
      <label className="live-field">
        <span className="live-label">{t('motions.topic')}{moderado ? ' *' : ` ${t('common.optional')}`}</span>
        <input className="live-input" placeholder={t('motions.topicPlaceholder')} value={tema} onChange={e => setTema(e.target.value)} />
      </label>
      {moderado && (
        <Opciones titulo={t('motions.speakerTurn')} valor={posicion} onCambio={setPosicion}
          opciones={[['Primero', t('motions.speakFirst')], ['Ultimo', t('motions.speakLast')]]} />
      )}
      {consulta && <Opciones titulo={t('motions.consultationMode')} valor={variante} onCambio={setVariante} opciones={VARIANTES.map(([id, texto]) => [id, t(texto)])} />}
      {(conTotal || conTurnos) && (
        <div className="live-times">
          {conTotal && <Tiempo titulo={t('motions.totalDuration')} unidad="min" valor={minutos} onCambio={setMinutos} min={1} max={90} habituales={[5, 10, 15, 20]} />}
          {conTurnos && <Tiempo titulo={t('motions.speakerDuration')} unidad="s" valor={segundos} onCambio={setSegundos} min={10} max={300} habituales={[30, 45, 60, 90]} />}
        </div>
      )}
      {conTotal && conTurnos && <p className="live-help">{t('motions.fitsSpeakers', { count: Math.floor(minutos * 60 / segundos) })}</p>}
    </VentanaPeticion>
  );
}
