# Comités que no son de la ONU: parlamentos, crisis y debate

Con las plantillas de parlamentos, crisis históricas y fantasía, OpenMUN deja de servir solo para comités de la ONU. Este documento dice qué herramientas necesitan esos comités, cómo funcionan y qué queda fuera.

## Plan

| Función | Para quién | Por qué hace falta |
|---|---|---|
| Reglas de la cámara | Mesa | Cada cámara aprueba con su mayoría (176, 210, 326…) y en los Comunes no hay abstención |
| Hemiciclo | Mesa, móvil y proyector | Con 10 grupos y 350 escaños, una lista no enseña quién gana |
| Pactos | Mesa y delegaciones | Negociar un parlamento es sumar escaños hasta la mayoría |
| Orden del debate | Mesa | Cada grupo habla un tiempo, igual para todos o según sus escaños |
| Personajes | Mesa y móvil | En una crisis cada persona lleva un cargo, un bando y un poder, y recibe encargos en privado |
| `/debates` | Cualquiera, sin sala | Aprender los formatos British Parliamentary y World Schools y practicarlos con reloj |

Orden de construcción: primero las reglas en el servidor (todo lo demás las lee), luego los widgets de la Mesa, luego móvil y proyector, y al final la página.

**Fuera de esta tanda:** el paso de una ley entre dos cámaras (necesita que dos salas se hablen), `/munes` (hacen falta datos de conferencias reales y con permiso) y `/preparar`.

## Diseño

Parte de las láminas de [OpenMUN: munes, debates, plantillas y preparar](https://claude.ai/artifact/XYKSECFEzvDDEg4JyPMfdf) y de los tokens de [GUIA_DISENO.md](GUIA_DISENO.md). Los colores de los partidos son datos de la plantilla, no del tema.

- **Pestaña «Cámara» o «Personajes».** Solo aparece en un comité que la necesita. En los demás no cambia nada.
- **Hemiciclo.** Un punto por escaño, del color de su grupo. Al votar, el punto cambia de forma además de color: lleno a favor, hueco en contra y pequeño en abstención. La cámara de los Comunes son dos bancadas enfrentadas. Es la votación oficial, no una aparte.
- **Pactos.** En el mismo dibujo se eligen grupos y se ve cuánto falta para la mayoría. No cambia nada de la sala: es una calculadora de cada persona.
- **Orden del debate.** Fases de la plantilla, reparto del tiempo y lista de turnos sobre el reloj y la lista de oradores de siempre, para que el proyector y los móviles los enseñen sin más.
- **Personajes.** Lista por bandos a la izquierda y ficha a la derecha: situación, poder (disponible o usado) y mensaje privado.
- **Móvil.** Tarjeta «Tu papel» con cargo, bando y poder, y pestaña «Cámara» con el hemiciclo y los pactos.
- **`/debates`.** El reloj manda; al lado, el orden de discursos con lo que tiene que hacer cada persona. Debajo, la guía para empezar.

## Cómo está hecho

- Las reglas viven en una clave pública nueva del comité, `camara`, que solo escriben la Mesa, la Mesa privada y la organización. La valida `normalizarCamara` en `backend/luax/src/shared/camara.mjs`.
- `cargarPlantilla` cambia delegaciones, reglas, votación, agenda y nombre en una sola acción: un Ctrl+Z la deshace entera.
- **El mensaje privado a un personaje** es un suceso de la sala de crisis para una sola delegación. Ese canal ya se envía solo a su destinatario y a quien dirige la crisis (Mesa, Mesa privada, Backroom y organización). El estado del comité lo recibe toda la sala, así que nunca lleva objetivos ni encargos secretos.
- Los poderes sí van en el estado del comité: son públicos, como en la plantilla.
- **Dibujo del hemiciclo:** `src/utils/hemiciclo.js`. Se miraron `parliament-svg` (sin cambios desde 2022, con dependencias) y `d3-parliament-chart` (necesita d3): ninguna dibuja bancadas enfrentadas ni cambia la forma según el voto, y las dos pesan más que el módulo propio.
- **Mayoría simple:** gana quien tiene más votos, así que se enseña «Gana «A favor» por 68» y no una cifra a la que llegar. Un empate en los Comunes lo decide quien diga la plantilla (`desempate`).
- **`/debates`:** reglas en `src/debates/formatos.js`, textos en `src/debates/textos.js` (fuera de `src/languages`, que se descarga en la primera visita) y página en `src/components/pages/DebatesPage.jsx`. Todo se guarda en `localStorage` (`openmun_debates`), con un debate por formato.
- **Banderas de época:** las de 1919, 1967 y 1982 salen de dibujos de dominio público de Wikimedia Commons, simplificados. Si la bandera lleva un emblema complejo, se usa sin él o se deja la insignia con siglas (Canadá, Sudáfrica e India de 1919, que sin escudo serían la misma bandera). No se dibuja ningún emblema a mano.

## Qué lo comprueba

- `backend/luax/test/camara.test.js` y `delegations.test.js`: reglas, permisos y votos que el servidor rechaza.
- `src/utils/hemiciclo.test.js`, `src/debates/formatos.test.js` y `scripts/committee-templates.test.mjs`.
- En el navegador: `scripts/chamber.browser.mjs` y `scripts/debates.browser.mjs`, a 1440 y 375 px, en los dos temas.

## Fuentes de `/debates`

- British Parliamentary: [Wikipedia](https://en.wikipedia.org/wiki/British_Parliamentary_Style) y [manual del Mundial Universitario (WUDC)](https://debatingunion.ssmu.ca/wp-content/uploads/2023/10/WUDC-Debating-and-Judging-Manual.pdf).
- World Schools: [normas de 2024 de la NSDA](https://www.speechanddebate.org/wp-content/uploads/WS-Norms-2024.docx).

## Límites conocidos

- La votación rápida de un tema de agenda cuenta manos, no escaños.
- Por confirmar: el reparto de UPN en el Congreso, el Senado por territorios y «Otros partidos» en los Comunes.
- La bandera de Checoslovaquia de 1919 lleva ya la cuña azul de 1920.
