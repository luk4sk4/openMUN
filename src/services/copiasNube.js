import { guardarComite } from './cloudService.js';

// Qué copias de la nube son de la sesión que hay en pantalla: las que este navegador ha abierto o creado con
// ella. Solo esas se sustituyen sin preguntar; otra con el mismo nombre puede ser de otro comité o de otro
// portátil con la misma cuenta. Se guarda por nombre, que es como el servidor las distingue.
const CLAVE = 'openmun_cloud_propias';
const ABIERTA = 'openmun_cloud_active_comite'; // la que se abrió o guardó a mano: ahí sigue el autoguardado
const propias = () => {
  let lista = [];
  try { lista = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* lista dañada */ }
  const abierta = localStorage.getItem(ABIERTA);
  return [...(Array.isArray(lista) ? lista : []), ...(abierta ? [abierta] : [])];
};
export const esCopiaPropia = nombre => propias().includes(nombre);
export function apuntarCopia(nombre) {
  if (esCopiaPropia(nombre)) return;
  try { localStorage.setItem(CLAVE, JSON.stringify([...new Set([...propias(), nombre])])); } catch { /* vale preguntar de más */ }
}

let sesion = 0;
let automaticos = 0;
let cola = Promise.resolve();

// Otra sesión en pantalla, u otra cuenta: nada de lo guardado hasta ahora es suyo.
export function olvidarCopias() {
  sesion++;
  localStorage.removeItem(CLAVE);
  localStorage.removeItem(ABIERTA);
}

// Guarda de una en una: la segunda tiene que saber que la primera ya creó la copia. Los modos:
//   'auto'       el autoguardado: sustituye solo lo propio. Si detrás espera otro más nuevo, o la sesión ya
//                es otra, no guarda nada y devuelve null.
//   'propia'     lo mismo, pedido por la Mesa: se guarda siempre.
//   'nueva'      una copia nueva: no sustituye ninguna, ni propia.
//   'sustituir'  la Mesa ya ha dicho que sí.
// Si hay una copia que no puede sustituir, falla con error.yaExiste y la deja como estaba.
export function guardarCopia(nombre, datos, modo, enviar = guardarComite) {
  const deSesion = sesion;
  const turno = modo === 'auto' ? ++automaticos : 0;
  const guardado = cola.then(async () => {
    if (turno && (turno !== automaticos || deSesion !== sesion)) return null;
    const soloNuevo = modo === 'nueva' || (modo !== 'sustituir' && !esCopiaPropia(nombre));
    try {
      const copia = await enviar(nombre, datos, { soloNuevo });
      if (deSesion === sesion) apuntarCopia(nombre);
      return copia;
    } catch (error) {
      if (turno && deSesion !== sesion) return null; // ya no es asunto de la sesión que hay en pantalla
      throw error;
    }
  });
  cola = guardado.catch(() => {});
  return guardado;
}

// El color de cada estado del guardado: se usa como --info-color, --info-soft…
export const tonoNube = estado => ({ syncing: 'info', error: 'danger', conflict: 'warning' })[estado] || 'success';
