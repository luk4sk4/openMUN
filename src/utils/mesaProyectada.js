// La pestaña principal de la Mesa suele estar en el proyector: un aviso suyo lo lee toda la sala, así que
// no puede decir lo que es solo para algunas delegaciones. «Mesa privada» (?mode=secretariat), sí.
export const mesaProyectada = role => role === 'chair' && new URLSearchParams(window.location.search).get('mode') !== 'secretariat';
