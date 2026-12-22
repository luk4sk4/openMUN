// Restaurar en el servidor los comités de una copia de seguridad, sin React ni red propia para poder
// probarlo solo. Cuenta como restaurado únicamente lo que el servidor aceptó.
//
// comites: [{ id, nombre, pin_mesa, tipo_sesion, topico_actual, datos, mensajes }]
// propios: ids de los comités que la conferencia ya tiene en el servidor.
// crear, actualizar, restaurarHistorial: las llamadas al servidor (se rechazan con un error con status).
// confirmarReemplazo(nombres): pregunta una vez si se reemplaza el contenido de los que ya existen.
// Devuelve { restaurados: [{ ...comite, id }], conservados: [nombre], fallidos: [{ nombre, error, soloHistorial? }] }.
export async function restaurarComites(comites, { propios, crear, actualizar, restaurarHistorial, confirmarReemplazo }) {
  const resultado = { restaurados: [], conservados: [], fallidos: [] };
  const existentes = new Set([...propios].map(id => String(id).toLowerCase()));
  const repetidos = comites.filter(c => existentes.has(c.id));
  const reemplazar = repetidos.length > 0 && await confirmarReemplazo(repetidos.map(c => c.nombre));

  let sinServidor = null; // sesión terminada o sin conexión: las siguientes fallarían igual
  for (const comite of comites) {
    const { id, nombre, pin_mesa = null, tipo_sesion, topico_actual, datos, mensajes } = comite;
    const existe = existentes.has(id);
    if (existe && !reemplazar) {
      resultado.conservados.push(nombre);
      continue;
    }
    if (sinServidor) {
      resultado.fallidos.push({ nombre, error: sinServidor });
      continue;
    }
    let idFinal = id;
    try {
      if (existe) await actualizar(id, { nombre, tipo_sesion, topico_actual, datos_json: datos });
      else idFinal = (await crear({ id, nombre, pin_mesa, datos_json: datos }))?.comiteId || id;
    } catch (error) {
      resultado.fallidos.push({ nombre, error });
      if (!error?.status || [401, 503].includes(error.status)) sinServidor = error;
      continue;
    }
    resultado.restaurados.push({ ...comite, id: idFinal });
    if (mensajes === undefined) continue;
    try {
      await restaurarHistorial(idFinal, mensajes);
    } catch (error) {
      resultado.fallidos.push({ nombre, error, soloHistorial: true });
    }
  }
  return resultado;
}

// Los comités que se muestran. Los guardados en este navegador completan los datos de los que tiene el
// servidor; solo aparecen por sí mismos mientras el servidor aún no ha dado su lista (guardados que el
// servidor nunca aceptó, o que otra persona borró, no son comités).
export function comitesGuardadosVigentes(guardados, delServidor, resumenCargado) {
  if (!Array.isArray(guardados)) return [];
  if (!resumenCargado) return guardados;
  const ids = new Set(delServidor.map(c => String(c?.id || '').toLowerCase().trim()));
  return guardados.filter(c => ids.has(String(c?.id || '').toLowerCase().trim()));
}

// Lo que el editor de un comité tiene que guardar, o null si no se ha cambiado nada.
// inicial y actual: { nombre, tipo_sesion, datos }; pin: undefined si no se toca.
export function cambiosDelComite(inicial, actual, pin) {
  const datos = Object.fromEntries(Object.entries(actual.datos).filter(([clave, valor]) =>
    clave !== 'pin_mesa' && (!inicial?.datos || JSON.stringify(valor ?? null) !== JSON.stringify(inicial.datos[clave] ?? null))));
  const hayDatos = Object.keys(datos).length > 0;
  if (inicial && !hayDatos && pin === undefined && inicial.nombre === actual.nombre && inicial.tipo_sesion === actual.tipo_sesion) return null;
  return { nombre: actual.nombre, tipo_sesion: actual.tipo_sesion, pin_mesa: pin, ...(hayDatos && { datos_json: datos }) };
}
