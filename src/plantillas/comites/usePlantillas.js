import { useEffect, useState } from 'react';

let cargadas = null;

/**
 * Las plantillas de comité, o null mientras llegan. Son datos grandes (delegaciones, insignias,
 * poderes) que solo hacen falta al elegir una: se descargan al enseñar la lista (activo), no al
 * abrir la página. El service worker las guarda en la primera visita, así que también salen sin red.
 */
export function usePlantillas(activo = true) {
  const [plantillas, setPlantillas] = useState(cargadas);
  useEffect(() => {
    if (!activo || plantillas) return undefined;
    let montado = true;
    import('./index.js').then(m => {
      cargadas = m.PLANTILLAS_COMITES;
      if (montado) setPlantillas(cargadas);
    }).catch(() => { if (montado) setPlantillas([]); });
    return () => { montado = false; };
  }, [activo, plantillas]);
  return plantillas;
}

// Las delegaciones de una plantilla, listas para la lista del comité.
export const paisesDePlantilla = plantilla => plantilla.paises.map((p, i) => ({
  id: `preset_${plantilla.id}_${i}_${Date.now()}`,
  nombre: p.nombre,
  bandera: p.bandera,
  veto: Boolean(p.veto),
  // Los votos que vale: los escaños de un partido o de un estado. La Mesa los cambia en «Reparto de votos».
  ...(p.escanos && { escanos: p.escanos }),
  // Quien no tiene voto en la cámara (Argentina en el Consejo de 1982) entra como delegación observadora.
  ...(p.sin_voto && { observador: true }),
  estatus: 'Ausente'
}));
