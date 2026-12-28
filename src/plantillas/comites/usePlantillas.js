import { useEffect, useMemo, useState } from 'react';
import { escanosDe } from '../../../backend/luax/src/shared/camara.mjs';
import { leerPropias, PROPIAS_CAMBIAN } from './propias.js';

let cargadas = null;

/**
 * Las plantillas de comité, o null mientras llegan. Son datos grandes (delegaciones, insignias,
 * poderes) que solo hacen falta al elegir una: se descargan al enseñar la lista (activo), no al
 * abrir la página. El service worker las guarda en la primera visita, así que también salen sin red.
 * Las de quien usa el navegador (propias.js) van delante.
 */
export function usePlantillas(activo = true) {
  const [plantillas, setPlantillas] = useState(cargadas);
  const [propias, setPropias] = useState(leerPropias);
  useEffect(() => {
    const releer = () => setPropias(leerPropias());
    // Otra pestaña del mismo navegador avisa con 'storage'; esta, con su propio aviso.
    window.addEventListener(PROPIAS_CAMBIAN, releer);
    window.addEventListener('storage', releer);
    return () => { window.removeEventListener(PROPIAS_CAMBIAN, releer); window.removeEventListener('storage', releer); };
  }, []);
  useEffect(() => {
    if (!activo || plantillas) return undefined;
    let montado = true;
    import('./index.js').then(m => {
      cargadas = m.PLANTILLAS_COMITES;
      if (montado) setPlantillas(cargadas);
    }).catch(() => { if (montado) setPlantillas([]); });
    return () => { montado = false; };
  }, [activo, plantillas]);
  return useMemo(() => plantillas && [...propias, ...plantillas], [propias, plantillas]);
}

// Las delegaciones de una plantilla, listas para la lista del comité.
export const paisesDePlantilla = plantilla => plantilla.paises.map((p, i) => ({
  id: `preset_${plantilla.id}_${i}_${Date.now()}`,
  nombre: p.nombre,
  bandera: p.bandera,
  veto: Boolean(p.veto),
  // Los votos que vale: los escaños de un partido o de un estado. La Mesa los cambia en «Reparto de votos».
  ...(p.escanos && { escanos: p.escanos }),
  // Lo que enseñan el hemiciclo y las fichas de personajes.
  ...Object.fromEntries(['siglas', 'color', 'bloque', 'cargo', 'poderes', 'habilidades', 'recursos'].filter(campo => p[campo]).map(campo => [campo, p[campo]])),
  // Quien no tiene voto en la cámara (Argentina en el Consejo de 1982) entra como delegación observadora.
  ...(p.sin_voto && { observador: true }),
  estatus: 'Ausente'
}));

// Las reglas de su cámara, como las guarda el comité (normalizarCamara), o null en un comité de la ONU.
export function camaraDePlantilla({ id, reglas, panel, paises = [], camara, terminos, turnos, apertura, inicio, inicio_texto: inicioTexto }) {
  // Una plantilla propia ya las guarda como las usa el comité.
  if (reglas) return reglas;
  if (!camara) return null;
  const { sin_abstencion: sinAbstencion, ...propias } = camara;
  return { ...propias, sinAbstencion, tipo: panel?.includes('personajes') ? 'personajes' : 'parlamento', plantilla: id, terminos, turnos, apertura, inicio: inicioTexto || inicio,
    escanos: escanosDe(paises.map(p => ({ escanos: p.escanos, observador: p.sin_voto }))) };
}

// Lo que se envía al comité para usarla entera, con estas delegaciones (o con las que la Mesa haya retocado).
export const cargaDePlantilla = (plantilla, paises = paisesDePlantilla(plantilla)) => ({
  paises, camara: camaraDePlantilla(plantilla), temas: plantilla.temas, nombre: plantilla.nombre
});
