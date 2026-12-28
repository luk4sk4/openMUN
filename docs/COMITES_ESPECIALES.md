# Comités que no son de la ONU: parlamentos, crisis y debate

Con las plantillas de parlamentos, crisis históricas y fantasía, OpenMUN deja de servir solo para comités de la ONU. Este documento dice qué herramientas necesitan esos comités, cómo funcionan y qué queda fuera.

## Plan

| Función | Para quién | Por qué hace falta |
|---|---|---|
| Reglas de la cámara | Mesa | Cada cámara aprueba con su mayoría (176, 210, 326…) y en los Comunes no hay abstención |
| Hemiciclo | Mesa, móvil y proyector | Con 10 grupos y 350 escaños, una lista no enseña quién gana |
| Pactos | Mesa y delegaciones | Negociar un parlamento es sumar escaños hasta la mayoría |
| Orden del debate | Mesa | Cada grupo habla un tiempo, igual para todos o según sus escaños |
| Personajes | Mesa y móvil | En una crisis cada persona lleva un cargo, un bando, poderes y recursos, y recibe encargos en privado |
| Cámara y crisis propias | Mesa | Nadie tiene por qué simular una de nuestras plantillas: el Congreso de Brasil o un mundo inventado se escriben en el editor |
| `/debates` («Academic/BP») | Cualquiera, sin sala | Practicar con reloj el debate académico, British Parliamentary, World Schools o un formato propio |
| `/aprender` («Aprende MUN/Debate») | Cualquiera, sin sala | Empezar: cómo va una sesión, mociones, resoluciones y argumentos, con cuestionario y glosario |

Orden de construcción: primero las reglas en el servidor (todo lo demás las lee), luego los widgets de la Mesa, luego móvil y proyector, y al final la página.

**Fuera de esta tanda:** el paso de una ley entre dos cámaras (necesita que dos salas se hablen), `/munes` (hacen falta datos de conferencias reales y con permiso) y `/preparar`.

## Diseño

Parte de las láminas de [OpenMUN: munes, debates, plantillas y preparar](https://claude.ai/artifact/XYKSECFEzvDDEg4JyPMfdf) y de los tokens de [GUIA_DISENO.md](GUIA_DISENO.md). Los colores de los partidos son datos de la plantilla, no del tema.

- **Pestañas «Cámara» y «Personajes».** Aparecen en un comité que las necesita, una o las dos. En los demás no cambia nada.
- **Editor propio.** Se abre desde Comienzo («Crear una cámara», «Crear una crisis» o «Cámara o crisis» sobre un comité que ya existe), desde «Personalizar» en cada widget y desde «Editar» en cada personaje. Cinco partes: General, Grupos o Personajes, Mayorías, Fases, y Estados y recursos. La lista se puede pegar desde una hoja de cálculo.
- **Plantillas propias.** «Guardar como plantilla» las deja en este navegador, en «Mías». Se descargan, se importan y se borran.
- **Hemiciclo.** Un punto por escaño, del color de su grupo. Al votar, el punto cambia de forma además de color: lleno a favor, hueco en contra y pequeño en abstención. Cuatro formas: hemiciclo, bancadas enfrentadas (los Comunes), mesa redonda y filas. Es la votación oficial, no una aparte.
- **Pactos.** En el mismo dibujo se eligen grupos y se ve cuánto falta para la mayoría. No cambia nada de la sala: es una calculadora de cada persona.
- **Orden del debate.** Fases de la plantilla, reparto del tiempo y lista de turnos sobre el reloj y la lista de oradores de siempre, para que el proyector y los móviles los enseñen sin más.
- **Personajes.** Lista por bandos a la izquierda y ficha a la derecha: estado, recursos, poderes (con sus usos) y mensaje privado.
- **Móvil.** Tarjeta «Tu papel» con cargo, bando, estado, recursos y poderes, y pestaña «Cámara» con el hemiciclo y los pactos.
- **`/debates`.** El reloj manda; al lado, el orden de discursos con lo que tiene que hacer cada persona. Con «Ajustar» se cambian tiempos, partes protegidas, puntos, notas, equipos y turnos; con «Crear formato» se escribe otro.
- **`/aprender`.** Una guía para leer, con índice. Cada sección tiene su dirección (`/aprender#mociones`).

## Cómo está hecho

- Las reglas viven en una clave pública nueva del comité, `camara`, que solo escriben la Mesa, la Mesa privada y la organización. La valida `normalizarCamara` en `backend/luax/src/shared/camara.mjs`.
- **Lo propio no tiene un formato aparte.** Una cámara escrita a mano guarda las mismas claves que una de plantilla. `camara` admite además `ambas` (cámara y personajes a la vez), `situaciones` (estados propios, y si votan) y `recursos`; cada delegación, `habilidades` (poderes con usos), `recursos` y `sinVotar`. Lo que ya estaba guardado se lee igual.
- **Cada mayoría dice qué regla es.** `parte` (mitad, tres quintos, dos tercios o tres cuartos del total) se vuelve a calcular cuando cambian los votos o la lista, `fija` es un número que no se mueve y `regla` depende de lo que pase en la sala (más síes que noes, mitad más uno de los presentes, dos tercios de los emitidos, unanimidad). Las plantillas que vienen hechas solo traen la cifra, que sigue a los escaños en proporción.
- `configurarCamara` guarda el editor entero en una acción, y solo envía lo que ha cambiado: un voto, un pase de lista, un recurso o un poder gastado mientras tanto se quedan como estén. `ajustarPersonaje` gasta un uso o mueve un recurso. Las dos se deshacen con Ctrl+Z.
- Editor en `src/components/camara/EditorCamara.jsx`, su lógica en `src/utils/camaraPropia.js` y las plantillas propias en `src/plantillas/comites/propias.js` (`localStorage`, `openmun__plantillas_propias`, 40 como máximo).
- `cargarPlantilla` cambia delegaciones, reglas, votación, agenda y nombre en una sola acción: un Ctrl+Z la deshace entera.
- **El mensaje privado a un personaje** es un suceso de la sala de crisis para una sola delegación. Ese canal ya se envía solo a su destinatario y a quien dirige la crisis (Mesa, Mesa privada, Backroom y organización). El estado del comité lo recibe toda la sala, así que nunca lleva objetivos ni encargos secretos.
- Los poderes sí van en el estado del comité: son públicos, como en la plantilla, y el editor avisa de que no se escriban secretos ahí. La situación de partida la lee toda la sala en su móvil.
- **Imágenes propias.** Un grupo o personaje puede llevar una imagen. Se reduce a 160×120 en el navegador y el editor avisa si entre todas pasan de 700 kB, porque el estado de una sala tiene un límite de 1 MB.
- **Dibujo del hemiciclo:** `src/utils/hemiciclo.js`. Se miraron `parliament-svg` (sin cambios desde 2022, con dependencias) y `d3-parliament-chart` (necesita d3): ninguna dibuja bancadas enfrentadas ni cambia la forma según el voto, y las dos pesan más que el módulo propio.
- **Mayoría simple:** gana quien tiene más votos, así que se enseña «Gana «A favor» por 68» y no una cifra a la que llegar. Un empate en los Comunes lo decide quien diga la plantilla (`desempate`).
- **`/debates`:** reglas en `src/debates/formatos.js`, textos en `src/debates/textos.js` (fuera de `src/languages`, que se descarga en la primera visita) y página en `src/components/pages/DebatesPage.jsx`. Todo se guarda en `localStorage` (`openmun_debates`), que dos pestañas abiertas comparten, con un debate por formato, los ajustes (`ajustes`) y los formatos propios (`propios`). `normalizarFormato` revisa todo lo que se lee de ahí o de un archivo. El editor es `EditorFormato.jsx`. Cambiar solo los minutos deja seguir el debate; cambiar turnos o equipos lo empieza de nuevo, tras preguntar.
- **`/aprender`:** textos en `src/aprender/textos.js`, página en `src/components/pages/AprenderPage.jsx`. No guarda nada.
- **Banderas de época:** las de 1919, 1967 y 1982 salen de dibujos de dominio público de Wikimedia Commons, simplificados. Si la bandera lleva un emblema complejo, se usa sin él o se deja la insignia con siglas (Canadá, Sudáfrica e India de 1919, que sin escudo serían la misma bandera). No se dibuja ningún emblema a mano.

## Qué lo comprueba

- `backend/luax/test/camara.test.js` y `delegations.test.js`: reglas, permisos y votos que el servidor rechaza.
- `src/utils/hemiciclo.test.js`, `src/utils/camaraPropia.test.js`, `src/plantillas/comites/propias.test.js`, `src/debates/*.test.js`, `src/aprender/textos.test.js` y `scripts/committee-templates.test.mjs`.
- En el navegador: `scripts/chamber.browser.mjs`, `scripts/own-chamber.browser.mjs` (la Cámara de Diputados de Brasil desde cero), `scripts/debates.browser.mjs` y `scripts/learn.browser.mjs`, a 1440 y 375 px, en los dos temas.

## Fuentes de `/debates` y `/aprender`

- Académico: reglamentos de la [UC3M, 2026](https://cultura.uc3m.es/wp-content/uploads/2026/03/REGLAMENTO-XVI-TORNEO-NACIONAL-UC3M.docx.pdf) y de la [liga universitaria, 2024](https://cultura.uc3m.es/wp-content/uploads/2024/09/ReglamentoLedu24.pdf). El de la UC3M repite «a favor» en los dos exámenes cruzados; el de la liga confirma que pregunta el equipo contrario.
- British Parliamentary: [Wikipedia](https://en.wikipedia.org/wiki/British_Parliamentary_Style) y [manual del Mundial Universitario (WUDC)](https://debatingunion.ssmu.ca/wp-content/uploads/2023/10/WUDC-Debating-and-Judging-Manual.pdf).
- World Schools: [normas de 2024 de la NSDA](https://www.speechanddebate.org/wp-content/uploads/WS-Norms-2024.docx).
- MUN: [puntos y mociones (Masaryk)](https://mun.fss.muni.cz/media/3805555/points-and-motions.pdf), [reglas de Kennesaw](https://www.kennesaw.edu/conferences/high-school-model-united-nations-conference/docs/rules-of-procedure-2017.pdf), [reglas de MUNBU 2026](https://munbu.bilkent.edu.tr/wp-content/uploads/2026/01/MUNBU26_ROP.pdf) y [cómo escribir una resolución (Valdosta)](https://www.valdosta.edu/academics/mun/documents/nmun-resolution-writting-handout.pdf). No coinciden en qué puntos interrumpen: la guía cuenta lo más común y lo dice.

## Límites conocidos

- Las plantillas y los formatos propios viven en un navegador; para llevarlos a otro se descargan.
- Un grupo vale como mucho 1.000 votos.
- La votación rápida de un tema de agenda cuenta manos, no escaños.
- Por confirmar: el reparto de UPN en el Congreso, el Senado por territorios y «Otros partidos» en los Comunes.
- La bandera de Checoslovaquia de 1919 lleva ya la cuña azul de 1920.
