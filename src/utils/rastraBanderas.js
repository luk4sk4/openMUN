// La rastra de banderas de la portada: avanza por una curva dejando una bandera a cada paso y se borra por
// donde empezó. Mientras se borra sale la siguiente, por otra curva y con otras banderas, sin fin.
// Solo anima transform y opacity (Web Animations). poner(elemento, bandera) pinta cada una.
const PASO = 95, VIDA = 2300; // ms: entre bandera y bandera, y lo que dura cada una
const barajar = lista => lista.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

// Puntos a la misma distancia sobre una onda que cabe en la caja, con el giro de la curva en cada uno.
export function trazar(ancho, alto, w, azar = Math.random) {
  const h = w * 0.75, margen = w * 0.62, hueco = w * 1.16;
  const ondas = 0.85 + azar() * 0.75, fase = azar() * Math.PI * 2;
  const amplitud = Math.max(0, (alto - h) / 2 - w * 0.12), largo = ancho - margen * 2;
  // La onda se estira hasta tocar arriba y abajo, empiece donde empiece.
  const onda = Array.from({ length: 301 }, (_, i) => Math.sin(fase + i / 300 * ondas * Math.PI * 2));
  const min = Math.min(...onda), max = Math.max(...onda);
  const linea = onda.map((v, i) => [margen + largo * i / 300, alto / 2 + ((v - min) / (max - min) * 2 - 1) * amplitud]);
  const metros = linea.reduce((m, p, i) => [...m, i ? m[i - 1] + Math.hypot(p[0] - linea[i - 1][0], p[1] - linea[i - 1][1]) : 0], []);
  const n = Math.floor(metros[300] / hueco) + 1, sobra = (metros[300] - (n - 1) * hueco) / 2;
  return Array.from({ length: n }, (_, k) => {
    const i = Math.min(299, Math.max(1, metros.findIndex(m => m >= sobra + k * hueco)));
    const dx = linea[i + 1][0] - linea[i - 1][0], dy = linea[i + 1][1] - linea[i - 1][1], d = Math.hypot(dx, dy);
    return { x: linea[i][0], y: linea[i][1], ux: dx / d, uy: dy / d, giro: Math.atan(dy / dx) * 180 / Math.PI * 0.6 };
  });
}

export function iniciarRastra(caja, banderas, poner) {
  const quieta = matchMedia('(prefers-reduced-motion: reduce)');
  const vivas = new Set();
  let mazo = [], parada = false;
  const siguiente = () => { if (!mazo.length) mazo = barajar(banderas); return mazo.pop(); };
  const pasada = () => {
    const { clientWidth: ancho, clientHeight: alto } = caja;
    if (!ancho || !alto) return;
    const w = Math.round(Math.min(52, Math.max(30, alto * 0.3)));
    const puntos = trazar(ancho, alto, w), n = puntos.length;
    puntos.forEach((p, i) => {
      const el = document.createElement('i');
      el.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${w * 0.75}px;margin:${-w * 0.375}px 0 0 ${-w / 2}px`;
      poner(el, siguiente());
      caja.append(el);
      const en = (atras, escala) => `translate(${p.x + p.ux * atras}px,${p.y + p.uy * atras}px) rotate(${p.giro}deg) scale(${escala})`;
      if (quieta.matches) { el.style.transform = en(0, 1); return; }
      // La cabeza sale despacio, corre por el centro y frena al llegar.
      const u = n > 1 ? i / (n - 1) : 0, salida = (u + 0.05 * Math.sin(u * Math.PI * 2)) * (n - 1) * PASO;
      const vida = el.animate([
        { transform: en(-w * 0.45, 0.72), opacity: 0, easing: 'cubic-bezier(.22,1,.36,1)' },
        { transform: en(0, 1), opacity: 1, offset: 0.17 },
        { transform: en(0, 1), opacity: 1, offset: 0.89, easing: 'cubic-bezier(.4,0,1,1)' },
        { transform: en(w * 0.3, 0.8), opacity: 0 }
      ], { duration: VIDA, delay: salida, fill: 'both' });
      vivas.add(vida);
      // Cuando se ha borrado la mitad, la siguiente ya sale por la izquierda: nunca se queda vacío.
      vida.onfinish = () => { vivas.delete(vida); el.remove(); if (i === n >> 1) pasada(); };
      if (parada) vida.pause();
    });
  };
  const limpiar = () => { vivas.forEach(v => v.cancel()); vivas.clear(); caja.replaceChildren(); };
  const empezar = () => { limpiar(); pasada(); };
  // Al cambiar de tamaño se traza otra vez, cuando la ventana ya está quieta.
  let medida = '', rehacer;
  const ojo = new ResizeObserver(() => {
    const nueva = `${caja.clientWidth}x${caja.clientHeight}`;
    if (nueva === medida) return;
    clearTimeout(rehacer); rehacer = setTimeout(empezar, medida ? 200 : 0);
    medida = nueva;
  });
  ojo.observe(caja); quieta.addEventListener('change', empezar);
  return {
    parar(si) { parada = si; vivas.forEach(v => (si ? v.pause() : v.play())); },
    quitar() { ojo.disconnect(); quieta.removeEventListener('change', empezar); clearTimeout(rehacer); limpiar(); }
  };
}
