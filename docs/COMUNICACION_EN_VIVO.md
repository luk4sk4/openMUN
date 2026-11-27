# Cómo se comunica OpenMUN en vivo

Guía para cualquier persona del equipo: organización, Mesas, Secretaría y desarrollo. Describe el backend nuevo (`backend/luax`, activo cuando el frontend se construye con `VITE_LUAX_API_URL`).

## En una frase

Cada persona tiene **una sola conexión** con el servidor, y **el servidor es quien guarda y cambia el estado de cada comité**. Nadie se comunica directamente con otra persona: todo pasa por el servidor, que reenvía a cada uno solo lo que le corresponde ver.

```mermaid
flowchart LR
  M1[Mesa 1] <--> S((Servidor OpenMUN))
  M2[Mesa 2] <--> S
  SEC[Secretaría] <--> S
  D1[Delegación A] <--> S
  D2[Delegación B] <--> S
  ORG[Organización / Staff] <--> S
  S --> DB[(PostgreSQL)]
```

## El único canal

1. **Entrar (una vez).** La persona se identifica por HTTP: con su código personal, o con un PIN o contraseña compartidos. El servidor le da una sesión que dura 8 horas.
2. **Todo lo demás, por la misma conexión.** El navegador abre una conexión Socket.IO con esa sesión. Por ella pide cosas (`rpc`) y recibe avisos (`luax-state`, `luax-message`, `conf-event`).

No hay otro camino con el backend nuevo:

- Las pestañas de un mismo navegador **no** se sincronizan entre ellas. Cada pestaña habla con el servidor, también la «Secretaría Local» y el «Staff Local».
- Las Mesas **no** se reenvían nada entre sí, ni a las delegaciones.
- HTTP solo se usa para iniciar sesión y para descargar o restaurar el historial de un comité.

Lo que el navegador guarda en `localStorage` es una copia para mostrar algo rápido al recargar. Al conectarse, manda la versión del servidor.

## Quién decide el estado del debate: el servidor

El estado de un comité es todo lo que se ve en sala: delegaciones y asistencia, listas de oradores, mociones, votación, agenda, proyecto de resolución, enmiendas, solicitudes de palabra y cronómetro. El servidor lo guarda en memoria y en la base de datos. **Solo cambia cuando el servidor aplica una acción**, con las mismas reglas para todos: [`backend/luax/src/shared/debate.mjs`](../backend/luax/src/shared/debate.mjs).

### Ejemplo: una Mesa añade un orador

1. La Mesa pulsa «+ Francia». Su pantalla lo muestra al instante, porque el navegador aplica la misma regla.
2. El navegador envía la acción `agregarOrador` al servidor.
3. El servidor la aplica a la copia oficial y la reparte a **todo el comité**, también a quien la envió.
4. Si el servidor la rechaza (por ejemplo, porque esa persona no tiene permiso), la pantalla vuelve a la versión del servidor.

### Ejemplo: una delegación vota

1. La delegación pulsa «A favor».
2. El servidor apunta el voto **a nombre de la delegación de esa sesión**, diga lo que diga el mensaje: nadie puede votar por otra delegación.
3. Todo el comité ve el voto en su siguiente actualización.

### Varias Mesas a la vez

Un comité puede tener varias Mesas conectadas (cuatro o las que haga falta). Todas trabajan a la vez: el servidor aplica las acciones en orden de llegada, una tras otra, y todas acaban viendo lo mismo. «Siguiente orador» lleva el orador que se está despidiendo. Si dos Mesas lo pulsan a la vez, la lista avanza una sola vez.

### Si una Mesa cierra la pestaña, o no hay ninguna

La sala sigue funcionando. Las delegaciones pueden votar, pedir la palabra y proponer enmiendas, y la Secretaría puede aprobar solicitudes y registrar votos. Cuando una Mesa vuelve a entrar, recibe el estado actual.

### Sin conexión durante un momento

Las acciones de una Mesa o de la Secretaría se guardan en cola y se envían, en orden, al volver la conexión. Un voto de una delegación sin conexión no se guarda: hay que volver a votar.

## El cronómetro

Hay **un solo cronómetro por comité**, compartido por todas las Mesas y la Secretaría. El servidor no envía la hora cada segundo. Guarda un **punto de partida**: cuánto tiempo quedaba, si estaba en marcha y a qué hora se fijó. Cada pantalla calcula el tiempo restante con su propio reloj.

- Iniciar, pausar, sumar o restar tiempo, reiniciar y pasar al siguiente orador son acciones como las demás: las hace cualquier Mesa o la Secretaría, y todas las pantallas se ponen al día.
- Cada aviso del servidor lleva su hora, para que un móvil con el reloj desajustado cuente igual que los demás.
- Activar una moción de caucus prepara el cronómetro del caucus para todos (parado, con los tiempos de la moción).
- El cronómetro de la lista general (GSL) y el del caucus son independientes: un cambio en uno no mueve el otro.

## Qué ve cada persona

| Rol | Recibe del estado del debate | Además |
|---|---|---|
| Mesa | Todo | Registro de intervenciones e histórico de mociones |
| Organización | Todo, en cualquier comité de su conferencia | Registro de intervenciones e histórico de mociones |
| Secretaría | Todo lo público | — |
| Staff | Todo lo público | Las notas de delegaciones pendientes, para aprobarlas o rechazarlas |
| Delegación | Todo lo público (listas, votación, cronómetro, enmiendas, solicitudes) | — |

**Notas entre personas:** cada persona recibe las que escribe y las dirigidas a ella: a su rol, a su delegación o a toda la sala. Las notas de las delegaciones pasan antes por Staff, salvo que la Mesa lo desactive. Hasta que Staff las aprueba, solo las ven quien las escribió y Staff.

Las contraseñas, los PIN y las notas privadas de la Mesa no salen nunca del servidor hacia las delegaciones.

## Qué avisos manda el servidor

| Nombre técnico | Qué lleva | A quién |
|---|---|---|
| Respuesta a `rpc` | El resultado de lo que pidió esa persona | Solo a quien lo pidió |
| `luax-state` | Los cambios del estado del comité. Con mucha actividad, los cambios del último segundo van juntos en un solo aviso | A quien está en el comité |
| `luax-message` | Notas, avisos de sala, quién entra y sale | Solo a quien puede verlo |
| `conf-event` | Avisos de conferencia, checklist, cambios de comités y perfiles | Según el rol y el comité |

## Un comité sin conferencia (sala rápida)

Una Mesa puede abrir una sala en vivo sin haber creado una conferencia: prepara el comité en su navegador y pulsa «Iniciar Sala en Vivo». Su navegador crea en el servidor una conferencia con ese único comité y entra como Mesa. En «Sesión en Vivo», bajo el código de sala, aparecen las **claves de esta sala**. Solo ese navegador las conoce, así que conviene apuntarlas:

| Clave | Para qué sirve |
|---|---|
| **PIN de Mesa** (6 cifras) | Para que entren otras Mesas: en «Unirse a una sala» eligen **Mesa** y escriben el código de sala y el PIN. También sirve para volver a entrar cuando la sesión caduca (8 horas). El navegador que creó la sala lo usa solo. |
| **Código y PIN de organización** | Para abrir el panel de organización de esa conferencia: perfiles personales, avisos y checklist. El botón «Abrir panel de organización» lleva directamente. |

Quién entra y cómo:

- **Delegaciones:** con el código de sala (o el QR), sin contraseña. Eligen su delegación.
- **Otras Mesas:** con el código de sala y el PIN de Mesa. Todas trabajan a la vez, como en una conferencia.
- **Secretaría, Staff y Backroom:** con el código de sala y su contraseña, que aparece en «Sesión en Vivo → Ajustes y Permisos».
- **Todo el debate** funciona igual que en una conferencia: listas, votación, mociones, enmiendas, notas, avisos de sala y cronómetro.

## Contraseñas de Secretaría, Staff y Backroom

- Cada navegador de Mesa genera sus propias contraseñas al azar. Ya no hay contraseñas de serie que cualquiera pudiera adivinar.
- Al iniciar la sala, la Mesa solo fija las contraseñas que el comité **aún no tiene**. Una segunda Mesa no cambia las de la primera ni expulsa a quien ya entró. Si las suyas no son las que están en uso, su panel lo avisa.
- Para cambiarlas a propósito: escribe las nuevas en «Ajustes y Permisos» y pulsa **Aplicar contraseñas**. Quien entró con una contraseña anterior tendrá que volver a entrar con la nueva.

## Lo que no es comunicación en vivo

- **Copia en la nube (Supabase).** Si la Mesa enlaza una cuenta, guarda copias de su sesión en esa cuenta. No interviene en la sala en vivo.
- **Importar una sesión** desde un archivo o desde la nube sí reemplaza el estado del comité en el servidor, para toda la sala.

## Modo antiguo

Mientras el sitio público siga usando el backend anterior (`api.openmun.app`), el frontend conserva el modo antiguo. En ese modo, la Mesa es quien guarda el estado y lo reenvía, y la Secretaría Local se comunica por el propio navegador. Ese modo solo se usa si el frontend se construye **sin** `VITE_LUAX_API_URL`. Se puede retirar después del cambio al backend nuevo.

## Para desarrollo: dónde está cada cosa

| Qué | Dónde |
|---|---|
| Reglas del debate y del cronómetro (servidor y navegador) | [`backend/luax/src/shared/debate.mjs`](../backend/luax/src/shared/debate.mjs) |
| Aplicar acciones, guardar y repartir cambios | [`backend/luax/src/realtime/debate.js`](../backend/luax/src/realtime/debate.js) |
| Comandos de comité (votos, solicitudes, notas…) | [`backend/luax/src/realtime/handlers/committee.js`](../backend/luax/src/realtime/handlers/committee.js) |
| Quién puede hacer qué | [`backend/luax/src/services/policy.js`](../backend/luax/src/services/policy.js) |
| Conexión del navegador | [`src/services/luaxGateway.js`](../src/services/luaxGateway.js), [`src/services/luaxRealtime.js`](../src/services/luaxRealtime.js) |
| Estado del debate en la interfaz | [`src/context/SessionContext.jsx`](../src/context/SessionContext.jsx) |

Pruebas: `npm test` en `backend/luax` comprueba cada acción para cada rol y que dos Mesas trabajan a la vez. `npm run test:load` conecta a 5.192 personas a la vez y comprueba que todas terminan viendo exactamente el mismo estado que el servidor.
