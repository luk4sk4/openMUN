// Crea un comité de la conferencia con su código de sala, su PIN de Mesa y su lista de delegaciones.
// Lo usan el formulario de Secretaría y la importación de una hoja.
import conferenceService from './conferenceService.js';
import { codigoComite } from '../utils/codigoComite.js';
import { normalizarBandera } from '../utils/flags.js';
import { conVeto } from '../utils/paises.js';

export const delegacionesNuevas = (nombres, comite) => conVeto(nombres.map(nombre => ({ nombre, bandera: normalizarBandera('', nombre) })), comite);

export const pinDeMesa = () => Array.from(crypto.getRandomValues(new Uint32Array(6)), n => String(n % 10)).join('');

/** usados: los códigos de los comités que ya hay. Sin pin, se genera uno: todo comité tiene PIN de Mesa. */
export async function crearComiteNuevo(conferenciaId, { nombre, pin = '', paises = [] }, usados = []) {
  const pinMesa = pin || pinDeMesa();
  const datos = {
    comision: nombre,
    nombreComite: nombre,
    paises: delegacionesNuevas(paises, nombre).map(pais => ({ id: `pais_${crypto.randomUUID().slice(0, 13)}`, estatus: 'Ausente', ...pais })),
    agendaSesion: {},
    oradoresCola: [],
    oradoresCaucus: [],
    mociones: [],
    tipoSesion: 'formal'
  };
  const ocupados = [...usados];
  for (let intento = 0; ; intento++) {
    const id = codigoComite(conferenciaId, nombre, ocupados);
    try {
      const respuesta = await conferenceService.crearOActualizarComite(conferenciaId, { id, nombre, pin_mesa: pinMesa, datos_json: datos });
      return { id: respuesta?.comiteId || id, nombre, pin: pinMesa, datos };
    } catch (error) {
      // Los códigos son únicos entre todas las conferencias: el de otra se salta.
      if (error?.status !== 409 || intento >= 4) throw error;
      ocupados.push(id);
    }
  }
}
