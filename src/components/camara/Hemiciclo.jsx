import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Minus, X } from 'lucide-react';
import { mayoriaActiva } from '../../../backend/luax/src/shared/camara.mjs';
import { admiteAbstencion, estaEnSala, mayoriasDe, puedeVotar, resultadoVotacion, votosDe } from '../../utils/votacion';
import { ALTO, ANCHO, asientos, bordesDe, coloresDe, trazo } from '../../utils/hemiciclo';
import { normalizarBandera } from '../../utils/flags';
import './camara.css';

// El código de un estado, que se reconoce por su bandera. La insignia de un partido es una imagen y no lo tiene.
const codigoDe = p => {
  const iso = normalizarBandera(p.bandera, p.nombre);
  return /^[a-z]{2}$/.test(iso) && iso !== 'un' ? iso.toUpperCase() : '';
};
export const sentidoDe = (votos, p) => (votos?.[p.id] ?? votos?.[p.nombre] ?? '').replace('_derechos', '');

/**
 * Un punto por voto, del color de su grupo. El sentido se ve en la forma, no solo en el color: lleno a favor,
 * hueco en contra, pequeño en abstención y tenue sin votar.
 * marca(p): 'favor' | 'contra' | 'abstencion' | otra cosa. centro: el número grande; pie: su texto.
 */
export function DibujoCamara({ paises, disposicion, marca, centro, pie, descripcion }) {
  const forma = paises.map(p => `${p.id}:${votosDe(p)}:${p.bloque || ''}`).join('|');
  // El dibujo solo cambia con el reparto, no con cada voto.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { porGrupo, radio } = useMemo(() => asientos(paises.map(p => ({ id: p.id, escanos: votosDe(p), bloque: p.bloque })), disposicion), [forma, disposicion]);
  const colores = coloresDe(paises);
  // El recuento va donde el dibujo deja sitio: en medio de las dos bancadas y de la mesa redonda, abajo en los demás.
  const enMedio = disposicion === 'enfrentada' || disposicion === 'circulo';
  const conCodigo = enMedio || disposicion === 'aula' ? [] : paises.map(p => [p.id, codigoDe(p)]).filter(([, codigo]) => codigo);
  const bordes = conCodigo.length ? bordesDe(paises.map(p => ({ id: p.id, escanos: votosDe(p) })), radio) : null;
  const codigos = conCodigo.filter(([id]) => bordes.has(id));
  return (
    <svg className={`camara-dibujo is-${disposicion}`} viewBox={codigos.length ? `-24 -30 ${ANCHO + 48} ${ALTO + 30}` : `0 0 ${ANCHO} ${ALTO}`} role="img" aria-label={descripcion}>
      {paises.map(p => {
        const sentido = marca(p);
        const d = trazo(porGrupo.get(p.id) || [], sentido === 'abstencion' ? radio * 0.45 : sentido === 'contra' ? radio * 0.78 : radio);
        return (
          <path key={p.id} d={d} data-voto={sentido || 'nada'} style={{ '--grupo': colores.get(p.id), strokeWidth: Math.max(1.5, radio * 0.4) }}>
            <title>{`${p.nombre} · ${votosDe(p)}`}</title>
          </path>
        );
      })}
      {codigos.map(([id, codigo]) => <text key={id} {...bordes.get(id)} className="camara-codigo">{codigo}</text>)}
      <text x={ANCHO / 2} y={enMedio ? ALTO / 2 + 10 : ALTO - (disposicion === 'aula' ? 44 : 62)} className="camara-numero">{centro}</text>
      <text x={ANCHO / 2} y={enMedio ? ALTO / 2 + 34 : ALTO - 26} className="camara-pie">{pie}</text>
    </svg>
  );
}

// El recuento de una votación, sobre el dibujo: lo que ven la Mesa, los móviles y el proyector.
export default function Hemiciclo({ paises, camara, sesion }) {
  const { t } = useTranslation();
  const r = resultadoVotacion(paises, sesion);
  const favor = camara.etiquetas?.favor || t('voting.inFavor');
  const contra = camara.etiquetas?.contra || t('voting.against');
  const mayoria = camara.mayorias[mayoriaActiva(camara, sesion)];
  const vota = p => (puedeVotar(p, sesion) && !sesion?.manos ? sentidoDe(sesion?.votos, p) : '');
  const falta = r.requeridos - r.favor;
  const empate = r.favor > 0 && r.favor === r.contra && !r.porMinimo && !r.decidida && camara.desempate ? t('chamber.tieBreak', { name: camara.desempate }) : '';
  const estado = empate && r.estado === 'rechazada' ? empate : ['aprobada', 'rechazada', 'vetada'].includes(r.estado) ? t(`roomScreen.result.${r.estado}`)
    : !r.emitidos ? ''
    // Sin una cifra fija no hay a dónde llegar: se dice quién gana y por cuánto.
    : sesion?.tipoMayoria === 'relativa' && !r.porMinimo ? (r.favor === r.contra ? empate || t('chamber.tie')
      : t('chamber.ahead', { side: r.favor > r.contra ? favor : contra, count: Math.abs(r.favor - r.contra) }))
    : sesion?.tipoMayoria === 'consensus' ? t('voting.consensus')
    : falta > 0 ? t('chamber.missing', { count: falta, total: r.requeridos }) : t('chamber.reached', { total: r.requeridos });
  const barra = [['favor', r.favor, favor], ['abstencion', r.abstencion, t('voting.abstention')], ['pendientes', r.pendientes, t('voting.pending')], ['contra', r.contra, contra]]
    .filter(([clave]) => clave !== 'abstencion' || admiteAbstencion(sesion));
  const total = Math.max(1, r.asistentes);
  return (
    <div className="camara-recuento">
      <DibujoCamara paises={paises} disposicion={camara.disposicion} marca={vota} centro={r.favor} pie={favor}
        descripcion={barra.map(([, votos, nombre]) => `${nombre}: ${votos}`).join('. ')} />
      <div className="camara-barra" aria-hidden="true">
        {barra.map(([clave, votos]) => votos > 0 && <span key={clave} data-voto={clave} style={{ flexGrow: votos / total }} />)}
      </div>
      <ul className="camara-leyenda">
        {barra.map(([clave, votos, nombre]) => (
          <li key={clave} data-voto={clave}>
            {clave === 'favor' ? <Check size={14} aria-hidden="true" /> : clave === 'contra' ? <X size={14} aria-hidden="true" /> : clave === 'abstencion' ? <Minus size={14} aria-hidden="true" /> : null}
            {nombre} <b>{votos}</b>
          </li>
        ))}
      </ul>
      <p className="camara-estado" data-estado={r.estado} role="status">{estado}{mayoria && <span>{estado && ' · '}{mayoria.nombre}</span>}</p>
    </div>
  );
}

// Sumar grupos hasta la mayoría, como los pactómetros. Es una calculadora de quien mira: no cambia nada de la sala.
export function Pactos({ paises, camara, elegidos, onCambiar }) {
  const { t } = useTranslation();
  const colores = coloresDe(paises);
  const total = paises.reduce((suma, p) => suma + votosDe(p), 0);
  const suma = paises.filter(p => elegidos.has(p.id)).reduce((s, p) => s + votosDe(p), 0);
  const conVotos = camara.mayorias.filter(m => m.votos);
  const metas = conVotos.length ? conVotos : [{ nombre: t('chamber.half'), votos: mayoriasDe(total).simple }];
  const cambiar = id => {
    const otros = new Set(elegidos);
    if (!otros.delete(id)) otros.add(id);
    onCambiar(otros);
  };
  return (
    <div className="camara-recuento">
      <DibujoCamara paises={paises} disposicion={camara.disposicion} marca={p => (elegidos.has(p.id) ? 'favor' : '')} centro={suma}
        pie={t('chamber.ofTotal', { total })} descripcion={t('chamber.pactSum', { sum: suma, total })} />
      <ul className="camara-metas" role="status">
        {metas.map(m => (
          <li key={m.nombre} data-llega={suma >= m.votos}>
            {suma >= m.votos ? <Check size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
            {m.nombre}: {suma >= m.votos ? t('chamber.reached', { total: m.votos }) : t('chamber.missing', { count: m.votos - suma, total: m.votos })}
          </li>
        ))}
      </ul>
      <ul className="camara-grupos">
        {[...paises].sort((a, b) => votosDe(b) - votosDe(a)).map(p => (
          <li key={p.id}>
            <button type="button" className="camara-grupo-pacto" aria-pressed={elegidos.has(p.id)} onClick={() => cambiar(p.id)}>
              <i style={{ '--grupo': colores.get(p.id) }} aria-hidden="true" /><span>{p.nombre}</span><b>{votosDe(p)}</b>
              {elegidos.has(p.id) ? <Check size={15} aria-hidden="true" /> : <span className="camara-hueco" />}
            </button>
          </li>
        ))}
      </ul>
      {elegidos.size > 0 && <button type="button" className="camara-boton" onClick={() => onCambiar(new Set())}>{t('chamber.clearPact')}</button>}
    </div>
  );
}

export const ausentes = paises => paises.filter(p => !estaEnSala(p));
