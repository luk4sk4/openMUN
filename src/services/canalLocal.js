import { reduceDebate } from '../../backend/luax/src/shared/debate.mjs';

// Las pestañas de una misma Mesa en este navegador (la principal, que se suele proyectar, y «Mesa privada»)
// trabajan a la vez sin sala y sin conexión.
//
// En Local, una sola pestaña ordena los cambios, como el servidor en Online: las demás le mandan la acción,
// ella la aplica con las mismas reglas y reparte solo las partes del debate que han cambiado. Así dos
// cambios hechos a la vez quedan en el mismo orden en todas y ninguno se cuenta dos veces. Quien ordena es
// quien tiene el candado (Web Locks): al cerrarse su pestaña, el navegador se lo da a la siguiente.
//
// En Online el canal no lleva el debate: cada pestaña lo recibe del servidor. Solo dice en qué sala está
// la Mesa, con su sesión, para que la pestaña privada entre en ella o salga con la principal.
//
// BroadcastChannel llega a las pestañas de este navegador, no a otro ordenador ni al móvil.
const NOMBRE = 'openmun_mesa';
const RECORDADAS = 500; // acciones aplicadas que se recuerdan, para no repetir una que se vuelve a mandar

export function crearCanalLocal({ abrir, candados }) {
  let modo = 'fuera'; // 'fuera': esta pestaña no es de la Mesa | 'local' | 'sala'
  let medio = null;
  let mesa = null; // { leer, mostrar, alOrdenar }: el debate de esta pestaña (SessionContext)
  let sala = null; // { cid, sesion }
  let ordena = false;
  let soltar = () => {};
  let base = null; // el último estado de quien ordena, sin lo que espera
  let pendientes = [];
  let aplicadas = new Set();
  const oyentes = { sala: () => {}, local: () => {} };

  const decir = (tipo, datos) => medio?.postMessage({ tipo, ...datos });
  const recordar = (id) => {
    aplicadas.add(id);
    if (aplicadas.size > RECORDADAS) aplicadas.delete(aplicadas.values().next().value);
  };
  const mostrar = () => mesa.mostrar(pendientes.reduce(reduceDebate, base));
  const cambiosDe = (previo, siguiente) =>
    Object.fromEntries(Object.keys(siguiente).filter(clave => siguiente[clave] !== previo[clave]).map(clave => [clave, siguiente[clave]]));

  function ordenar(accion) {
    let cambios = {};
    if (!aplicadas.has(accion.id)) {
      recordar(accion.id);
      const previo = mesa.leer();
      const siguiente = reduceDebate(previo, accion);
      cambios = cambiosDe(previo, siguiente);
      if (siguiente !== previo) mesa.mostrar(siguiente);
    }
    decir('cambios', { cambios, ids: [accion.id] });
  }

  function recibir({ data }) {
    if (data.tipo === 'hola' && modo === 'sala') return decir('sala', sala);
    if (data.tipo === 'sala') return modo === 'local' ? oyentes.sala(data) : undefined;
    if (data.tipo === 'local') return modo === 'sala' && data.cid === sala.cid ? oyentes.local() : undefined;
    if (modo !== 'local') return;
    if (ordena) {
      if (data.tipo === 'hola') decir('estado', { estado: mesa.leer() });
      else if (data.tipo === 'accion') ordenar(data.accion);
      else if (data.tipo === 'reemplazo') {
        mesa.mostrar(data.estado);
        decir('estado', { estado: data.estado });
      }
    } else if (data.tipo === 'cambios') {
      data.ids.forEach(recordar);
      pendientes = pendientes.filter(accion => !data.ids.includes(accion.id));
      base = { ...(base || mesa.leer()), ...data.cambios };
      mostrar();
    } else if (data.tipo === 'estado') {
      base = data.estado;
      // Quien ordena acaba de cambiar: puede no haber recibido lo último que se mandó.
      if (data.nuevo) for (const accion of pendientes) decir('accion', { accion });
      mostrar();
    }
  }

  function pedirCandado() {
    const espera = new AbortController();
    soltar = () => espera.abort();
    candados.request(NOMBRE, { signal: espera.signal }, () => new Promise((hecho) => {
      if (espera.signal.aborted) return void hecho();
      soltar = hecho;
      ordena = true;
      // Lo que esperaba ya está a la vista en esta pestaña, y ahora manda ella.
      pendientes = [];
      base = null;
      decir('estado', { estado: mesa.leer(), nuevo: true });
      mesa.alOrdenar?.();
    })).catch(() => { /* se dejó de esperar */ });
  }

  function dejarDeOrdenar() {
    soltar();
    soltar = () => {};
    ordena = false;
    base = null;
    pendientes = [];
  }

  return {
    // mesa: { leer(): estado del debate, mostrar(estado), alOrdenar(): desde ahora ordena esta pestaña }.
    conectar(nueva) { mesa = nueva; },
    // al.sala({ cid, sesion }): la Mesa está en una sala; al.local(): ha salido de ella.
    escuchar(al) { Object.assign(oyentes, al); },
    ponerModo(nuevo, datosSala = null) {
      const misma = modo === nuevo && sala?.cid === datosSala?.cid && sala?.sesion?.token === datosSala?.sesion?.token;
      if (!candados || !abrir || misma) return;
      const antes = modo;
      if (antes === 'local') dejarDeOrdenar();
      modo = nuevo;
      sala = datosSala;
      if (nuevo === 'fuera') {
        medio?.close();
        medio = null;
        return;
      }
      if (!medio) {
        medio = abrir(NOMBRE);
        medio.onmessage = recibir;
      }
      if (nuevo === 'sala') return decir('sala', sala);
      decir('hola');
      pedirCandado();
    },
    // Otra pestaña de esta Mesa ordena los cambios: ella guarda la copia en la nube.
    sigueAOtra: () => modo === 'local' && !ordena,
    // La persona ha sacado a esta Mesa de la sala: sus otras pestañas salen con ella.
    salirDeSala() { if (modo === 'sala') decir('local', { cid: sala.cid }); },
    // Una acción hecha y ya mostrada aquí.
    accion(accion, previo, siguiente) {
      if (modo !== 'local') return;
      if (!ordena) {
        pendientes.push(accion);
        return decir('accion', { accion });
      }
      recordar(accion.id);
      if (siguiente !== previo) decir('cambios', { cambios: cambiosDe(previo, siguiente), ids: [accion.id] });
    },
    // Otra sesión en pantalla (importar, vaciar): sustituye a la de las demás.
    reemplazo(estado) {
      if (modo !== 'local') return;
      if (ordena) return decir('estado', { estado });
      pendientes = [];
      base = estado;
      decir('reemplazo', { estado });
    }
  };
}

// La pestaña privada de la Mesa. Si ya está abierta, el navegador la trae delante en vez de abrir otra.
export const abrirMesaPrivada = () => window.open(`${window.location.origin}${window.location.pathname}?mode=secretariat&local=true`, 'openmun_mesa_privada')?.focus();

const hay = typeof window !== 'undefined' && typeof BroadcastChannel === 'function' && Boolean(navigator.locks);
export const canalLocal = crearCanalLocal(hay ? { abrir: nombre => new BroadcastChannel(nombre), candados: navigator.locks } : {});
