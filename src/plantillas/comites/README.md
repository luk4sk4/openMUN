# Plantillas de comité

Un archivo JSON por comité, para las que vienen con openMUN. Las que escribe cada Mesa en el editor viven en su navegador (`propias.js`) y no pasan por aquí. Para añadir uno: créalo en su carpeta, impórtalo en `index.js` dentro de su grupo y pasa `npm run test:web`.

La app usa hoy `nombre`, `descripcion`, `categoria`, `aviso` y, de cada delegación, `nombre`, `bandera`, `veto`, `escanos` (los votos que vale; la Mesa los cambia en «Reparto de votos») y `sin_voto` (entra como observadora: no vota lo sustantivo). El resto de campos ya está escrito para los widgets de parlamento y de crisis.

| Campo | Qué es |
| --- | --- |
| `en` | `nombre`, `descripcion` y `categoria` en inglés, para las de organismos. Los países se traducen solos; `en.paises` es para los que no están en el catálogo (la URSS) |
| `aviso` | Obligatorio si usa una obra con derechos o un escenario inventado |
| `inicio` / `inicio_texto` | Fecha de partida, real o de ficción |
| `apertura` | Situación inicial que lee la mesa |
| `camara` | `disposicion` (`hemiciclo`, `enfrentada`, `circulo`), `total` de votos, `mayorias` y, si hay, `partidos`, `miembros` (los países que eligen la cámara y cuántos escaños cada uno), `salas`, `vacantes`, `desempate` |
| `turnos` | Turnos de palabra en segundos; `0` es sin límite |
| `temas`, `panel` | Temas para empezar y widgets recomendados |
| `pareja` | Id de la otra cámara, en los sistemas de dos |
| `fecha_reparto`, `nota`, `fuentes` | De qué día son los escaños, qué se ha simplificado y de dónde sale |

De cada delegación: `siglas` (únicas en el comité), `cargo`, `bloque`, `poderes`, `escanos`, `color` y `sin_voto`.

`bandera` es un código ISO o una insignia SVG con las siglas. Usa la insignia cuando no haya bandera, o cuando la de entonces fuera claramente otra (la URSS, la Alemania de enero de 1919). Sin `bandera`, la app muestra la de la ONU.
