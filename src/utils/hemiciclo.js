// Dónde va cada escaño en el dibujo de una cámara. Devuelve un punto { x, y } por escaño, en el orden de
// los grupos, y el radio del punto. Es geometría propia y corta: parliament-svg y d3-parliament-chart traen
// D3 u otras dependencias y no dibujan ni las dos bancadas de los Comunes ni el sentido del voto.
export const ANCHO = 800;
export const ALTO = 400;

// Doce colores que se distinguen entre sí sobre el tema claro y el oscuro. Son datos de cada grupo, como los de las plantillas.
export const COLORES = Object.freeze(['#d0312d', '#2f6fb5', '#3f8f4f', '#e08a1e', '#7a52a3', '#20a5b8', '#c2569a', '#8a6a3b', '#5a6b7d', '#b9a21f', '#1f7a6d', '#a34b2a']);
const HEX = /^#[0-9a-f]{6}$/i;
/** El color de cada grupo, por id: el suyo o, si no trae (los estados de un senado), uno de la paleta distinto del de sus vecinos. */
export const coloresDe = grupos => new Map(grupos.map((g, i) => [g.id, HEX.test(g.color) ? g.color : COLORES[i % COLORES.length]]));
/**
 * Dónde va el código de cada grupo del hemiciclo, por id: por fuera del arco, en medio de la parte que ocupan sus
 * escaños. Quien tiene tan pocos que su código pisaría el anterior se queda sin él.
 */
export function bordesDe(grupos, radio) {
  const total = grupos.reduce((suma, g) => suma + g.escanos, 0);
  const r = ALTO - 28 + radio + 14;
  const bordes = new Map();
  let van = 0;
  let ultimo = -Infinity;
  for (const g of grupos) {
    const angulo = Math.PI * (van + g.escanos / 2) / total;
    van += g.escanos;
    if (!g.escanos || (angulo - ultimo) * r < 24) continue;
    ultimo = angulo;
    bordes.set(g.id, { x: ANCHO / 2 - r * Math.cos(angulo), y: ALTO - 2 - radio - r * Math.sin(angulo) });
  }
  return bordes;
}

function semicirculo(n) {
  // Por encima de 900 (la Asamblea Popular china tiene 2.980), tantas filas como pide la separación entre puntos.
  const filas = n > 900 ? Math.ceil(Math.sqrt(n * 0.27)) : n > 600 ? 14 : n > 400 ? 12 : n > 300 ? 10 : n > 200 ? 9 : n > 90 ? 6 : n > 12 ? 4 : 1;
  const R = ALTO - 28;
  const interior = filas === 1 ? R * 0.8 : R * 0.42;
  const radios = Array.from({ length: filas }, (_, i) => filas === 1 ? interior : interior + (R - interior) * i / (filas - 1));
  const suma = radios.reduce((a, b) => a + b, 0);
  let quedan = n;
  const hueco = filas === 1 ? Math.PI * interior / Math.max(n, 1) : (R - interior) / (filas - 1);
  const radio = Math.min(filas === 1 ? 26 : 13, hueco * 0.4);
  const puntos = radios.flatMap((r, i) => {
    const k = i === filas - 1 ? quedan : Math.min(quedan, Math.round(n * r / suma));
    quedan -= k;
    return Array.from({ length: k }, (_, j) => ({ angulo: k === 1 ? Math.PI / 2 : Math.PI * j / (k - 1), r }));
  }).sort((a, b) => a.angulo - b.angulo || b.r - a.r)
    .map(({ angulo, r }) => ({ x: ANCHO / 2 - r * Math.cos(angulo), y: ALTO - 2 - radio - r * Math.sin(angulo) }));
  return { puntos, radio };
}

// Los Comunes: el Gobierno enfrente de los demás, cada bancada llena por columnas para que cada partido quede junto.
function bancadas(n, enGobierno) {
  const mayor = Math.max(enGobierno, n - enGobierno, 1);
  let paso = 34;
  while (paso > 6 && Math.ceil(mayor / Math.floor((ANCHO - 20) / paso)) * paso > ALTO / 2 - 45) paso -= 0.5;
  const filas = Math.max(1, Math.floor((ALTO / 2 - 45) / paso));
  const banco = (cuantos, arriba) => {
    const columnas = Math.ceil(cuantos / filas);
    const x0 = (ANCHO - (columnas - 1) * paso) / 2;
    return Array.from({ length: cuantos }, (_, i) => {
      const y = paso / 2 + 4 + (i % filas) * paso;
      return { x: x0 + Math.floor(i / filas) * paso, y: arriba ? ALTO / 2 - 45 - y + paso / 2 : ALTO / 2 + 45 + y - paso / 2 };
    });
  };
  return { puntos: [...banco(enGobierno, false), ...banco(n - enGobierno, true)], radio: paso * 0.4 };
}

// Una mesa redonda: anillos completos, con sitio en medio para el recuento.
function anillos(n) {
  let paso = Math.min(52, 2 * Math.PI * 160 / Math.max(n, 1));
  let radios;
  // Un solo anillo mientras los puntos se distingan; después, los que hagan falta.
  if (paso >= 26) radios = [160];
  else for (paso = 26; ; paso -= 0.5) {
    radios = [];
    for (let r = ALTO / 2 - 4 - paso * 0.4; r >= 92; r -= paso) radios.push(r);
    if (paso <= 2 || radios.reduce((suma, r) => suma + Math.floor(2 * Math.PI * r / paso), 0) >= n) break;
  }
  const suma = radios.reduce((a, b) => a + b, 0);
  let quedan = n;
  const puntos = radios.flatMap((r, i) => {
    const k = i === radios.length - 1 ? quedan : Math.min(quedan, Math.round(n * r / suma));
    quedan -= k;
    return Array.from({ length: k }, (_, j) => ({ angulo: 2 * Math.PI * j / k, r }));
  }).sort((a, b) => a.angulo - b.angulo || b.r - a.r)
    .map(({ angulo, r }) => ({ x: ANCHO / 2 + r * Math.sin(angulo), y: ALTO / 2 - r * Math.cos(angulo) }));
  return { puntos, radio: paso * 0.4 };
}

// Un aula: filas mirando a la mesa. Se llena por columnas para que cada grupo quede junto.
function aula(n) {
  const alto = ALTO - 130;
  const columnas = Math.max(1, Math.ceil(Math.sqrt(n * 2.4)));
  const filas = Math.max(1, Math.ceil(n / columnas));
  const paso = Math.min(48, alto / filas, (ANCHO - 20) / columnas);
  const x0 = (ANCHO - (Math.ceil(n / filas) - 1) * paso) / 2;
  const y0 = (alto - (filas - 1) * paso) / 2 + 2;
  return { puntos: Array.from({ length: n }, (_, i) => ({ x: x0 + Math.floor(i / filas) * paso, y: y0 + (i % filas) * paso })), radio: paso * 0.4 };
}

// grupos: [{ id, escanos, bloque }]. Los puntos de cada uno, por id.
export function asientos(grupos, disposicion) {
  const total = grupos.reduce((suma, g) => suma + g.escanos, 0);
  const enfrentada = disposicion === 'enfrentada';
  const gobierno = g => (g.bloque || '') === (grupos[0]?.bloque || '');
  const orden = enfrentada ? [...grupos.filter(gobierno), ...grupos.filter(g => !gobierno(g))] : grupos;
  const { puntos, radio } = enfrentada
    ? bancadas(total, grupos.filter(gobierno).reduce((suma, g) => suma + g.escanos, 0))
    : (disposicion === 'circulo' ? anillos : disposicion === 'aula' ? aula : semicirculo)(total);
  const porGrupo = new Map();
  let i = 0;
  for (const g of orden) porGrupo.set(g.id, puntos.slice(i, i += g.escanos));
  return { porGrupo, radio };
}

const n1 = n => Math.round(n * 10) / 10;
export const trazo = (puntos, r) => puntos.map(({ x, y }) => `M${n1(x - r)} ${n1(y)}a${n1(r)} ${n1(r)} 0 1 0 ${n1(2 * r)} 0a${n1(r)} ${n1(r)} 0 1 0 ${n1(-2 * r)} 0`).join('');

// Los segundos de cada grupo: iguales, o un suelo para todos y el resto según los escaños. Se redondea hacia
// abajo para que la suma nunca pase del total que ha puesto la Mesa.
export function repartirTiempo(escanos, total, modo) {
  const n = escanos.length;
  if (!n || !(total > 0)) return escanos.map(() => 0);
  const paso = total / n >= 120 ? 30 : 5;
  const abajo = segundos => Math.max(paso, Math.floor(segundos / paso) * paso);
  const suma = escanos.reduce((a, b) => a + b, 0);
  if (modo !== 'escanos' || !suma) return escanos.map(() => abajo(total / n));
  const suelo = Math.min(300, total / n / 3);
  return escanos.map(e => abajo(suelo + (total - suelo * n) * e / suma));
}
