// Abre el editor de la cámara desde cualquier widget. Lo pinta Dashboard, que lo descarga entonces.
//   abrirEditorCamara({ tipo: 'personajes' })            empezar una crisis
//   abrirEditorCamara({ seccion: 'grupos', grupo: id })  la ficha de un personaje
export const EDITAR_CAMARA = 'openmun_editar_camara';
export const abrirEditorCamara = (detalle = {}) => window.dispatchEvent(new CustomEvent(EDITAR_CAMARA, { detail: detalle }));
