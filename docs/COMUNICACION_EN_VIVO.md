# Cómo se comunica OpenMUN en vivo

Guía para cualquier persona del equipo: organización, Mesas y desarrollo. Describe el único modelo que hay: el backend de `backend/luax`. El frontend necesita `VITE_LUAX_API_URL` (en desarrollo, `node backend/luax/scripts/dev.js` y `VITE_LUAX_API_URL=http://127.0.0.1:3005`).

## En una frase

Cada persona tiene **una sola conexión** con el servidor, y **el servidor es quien guarda y cambia el estado de cada comité**. Nadie se comunica directamente con otra persona: todo pasa por el servidor, que reenvía a cada uno solo lo que le corresponde ver.

```mermaid
flowchart LR
  M1[Mesa 1] <--> S((Servidor OpenMUN))
  M2[Mesa 2] <--> S
  SEC[Mesa privada] <--> S
  D1[Delegación A] <--> S
  D2[Delegación B] <--> S
  ORG[Organización / Staff] <--> S
  S --> DB[(PostgreSQL)]
```

## El único canal

1. **Entrar (una vez).** La persona se identifica por HTTP: con su código personal, o con un PIN o contraseña compartidos. El servidor le da una sesión de 8 horas. Mientras el dispositivo está conectado, el servidor la **renueva solo**: una sede que entró a la vez no se queda fuera a la vez ocho horas después. Una sesión sin usar caduca 8 horas después de su último uso. La sesión se guarda en la pestaña, así que **recargar la página no saca a nadie**; cerrar la pestaña, sí.
2. **Todo lo demás, por la misma conexión.** El navegador abre una conexión Socket.IO con esa sesión. Por ella pide cosas (`rpc`) y recibe avisos (`luax-state`, `luax-message`, `conf-event`).

No hay otro camino con el backend nuevo:

- En Online, las pestañas de un mismo navegador **no** se sincronizan entre ellas: cada una habla con el servidor, también «Mesa privada» y la de Staff que abre la Mesa. Las pestañas de la Mesa solo se dicen en qué sala están.
- En Local no hay servidor, y ahí sí se hablan: ver «Mesa privada».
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

### Una votación, de principio a fin

1. La Mesa pulsa **«Abrir votación»** (o empieza el pase de lista, que la abre). El comité pasa al modo «Votando»: sale en la pantalla de sala y en los móviles de las delegaciones, que solo pueden votar mientras está abierta.
2. En el **pase de lista** la sala ve a quién le toca. Por dónde va es parte del estado: cambiar de pestaña no lo pierde y dos presidentes ven lo mismo. A **mano alzada** se cuentan manos, sin apuntar el voto a ninguna delegación.
3. **«Cerrar votación»** apunta el resultado en `historicoVotaciones` (privado de la Mesa y la organización; se ve en Info → Votaciones y en el acta), lo enseña en la sala y en los móviles y vuelve al modo de antes. «Ir a siguiente tema», empezar otra votación o cambiar de modo con todos los votos emitidos también lo apuntan.

Las reglas son de cada comité, no de la ONU, y **la Mesa tiene la última palabra**:

- «Resultado» deja aprobar o rechazar digan lo que digan los votos. Se ve como «Decisión de la Mesa» en todas partes y se puede deshacer.
- «Mínimo a favor» pide un número de votos además de la mayoría (9 en algunos Consejos de Seguridad). Vacío no pide nada.
- Una delegación puede marcarse como **observadora** en su ficha: habla y vota lo procedimental, pero no lo sustantivo.

### Varias Mesas a la vez

Un comité puede tener varias Mesas conectadas (cuatro o las que haga falta). Todas trabajan a la vez: el servidor aplica las acciones en orden de llegada, una tras otra, y todas acaban viendo lo mismo. Lo que se pulsa dos veces, o dos personas a la vez, ocurre **una sola vez**:

- «Siguiente orador», «Ceder tiempo» y «Siguiente orador del caucus» llevan el orador al que se refieren; «Siguiente tema», el tema en el que se pulsó.
- Mover o reordenar en una lista lleva el elemento que se movió, no solo su posición: si otra Mesa cambió la lista mientras tanto, se mueve el correcto.
- Aprobar la propuesta de enmienda de una delegación la pasa a las enmiendas una vez.
- **Enmiendas:** el servidor aplica cada enmienda aceptada al texto que tiene en ese momento, así que dos Mesas que aceptan dos enmiendas a la vez las ven ambas en el texto. Si el texto que cambia una enmienda ya no está en la cláusula (otra enmienda lo cambió), sigue pendiente con un aviso. Deshacer una enmienda devuelve solo su cláusula; si otra enmienda o una edición posterior cambió esa cláusula, hay que deshacer primero esa.
- Editar, borrar o añadir una cláusula cambia solo esa cláusula.
- Cada votación tiene su ronda: un voto que llega después de que la Mesa reinicie la votación no cuenta en la nueva.

### Deshacer

Ctrl+Z (o el botón de la barra, o Ctrl+K) deshace lo último que hizo **esa** pestaña en el debate; Ctrl+Mayús+Z lo rehace. Un gesto es una sola cosa aunque sean varias acciones: «siguiente orador» devuelve a la delegación, la lista y el reloj.

- No se vuelve a una foto antigua: cada acción guarda su **parche inverso** (qué cambió y cómo estaba) y solo se aplica a lo que sigue como esa acción lo dejó. Si otra Mesa añadió a Kenia después de que tú vaciaras la lista, al deshacer vuelve la lista y Kenia sigue en ella. Si no queda nada que devolver, lo dice.
- El reloj sigue como si nada si nadie lo ha tocado desde entonces. Si lo han tocado, vuelve parado y con el tiempo que quedaba.
- En una sala, el navegador solo manda *qué* acciones deshacer. El parche lo guarda y lo aplica el servidor (las últimas 60 acciones), y queda en el registro como una acción más: tras un reinicio el resultado es el mismo.
- Se puede deshacer lo que cambia listas, asistencia, mociones, votos y resoluciones ([`DESHACIBLES`](../backend/luax/src/shared/deshacer.mjs)). Las notas, las puntuaciones y las peticiones de las delegaciones no.

### Si una Mesa cierra la pestaña, o no hay ninguna

La sala sigue funcionando. Las delegaciones pueden votar, pedir la palabra y proponer enmiendas, y Mesa privada puede aprobar solicitudes y registrar votos. Cuando una Mesa vuelve a entrar, recibe el estado actual.

### Lo que pide una delegación

- Un turno de palabra, una moción o un punto quedan **«Esperando a la Mesa»** en la pantalla de quien lo pidió, también si recarga. Puede **Retirar** cada uno mientras nadie lo atienda.
- La Mesa ve primero lo que lleva más tiempo esperando. Volver a pedir lo mismo lo cambia, pero conserva el puesto.
- Al decidir la Mesa, solo esa delegación lo sabe: «Aceptada», «No aceptada» o «Respondida por nota». Si entró en una lista, su tarjeta dice cuántas delegaciones van antes.
- El servidor lo manda como `MY_REQUESTS` a los dispositivos de esa delegación; las solicitudes de las demás nunca les llegan.

### Sin conexión durante un momento

- Todas las pantallas muestran arriba **«Sin conexión con el servidor. Reintentando…»** y qué pasa con lo que se envía; al volver, «Conexión recuperada».
- Todo lo que hace una Mesa espera en una cola, se envía en orden y no sale de ella hasta que el servidor responde. La cola se guarda en ese navegador: ni recargar la página sin conexión ni que la petición se pierda a medio camino borra nada. Lo del debate se guarda 12 horas; lo puntuado, 7 días.
- Cada acción lleva la hora a la que se hizo: un turno pausado sin conexión se para en ese segundo, no cuando vuelve la wifi. Si mientras tanto otra Mesa movió el reloj, queda como está en la sala y se avisa a quien envió la orden vieja.
- El servidor reconoce las acciones que ya aplicó (cada una lleva su identificador): reenviar una no pasa dos veces de orador.
- Si la Mesa recarga sin conexión, sigue viendo su comité y vuelve a entrar en la sala sola en cuanto hay red.
- Un voto, una solicitud de palabra o una propuesta de enmienda de una delegación **sin conexión no se envían**, y la pantalla lo dice: hay que repetirlo al volver. «Voto registrado» y «Enviada a la Mesa» solo aparecen cuando el servidor lo tiene.
- Un reinicio del servidor no saca a nadie: las sesiones siguen y cada pantalla vuelve a entrar sola.

### Los profesores (Faculty Advisors)

La organización da acceso a cada profesor en «Equipos / Faculty Advisors» → **Acceso de Faculty**: crea su código personal y copia un mensaje con un enlace. El profesor lo abre en su propio ordenador o móvil, con el código ya escrito, pulsa «Entrar» y ve solo a su equipo. El código se muestra una vez; si se pierde, **Nuevo código** lo cambia y el anterior deja de funcionar. **Quitar acceso** le saca al momento. El enlace lleva el código detrás de `#`, una parte que el navegador no envía al servidor ni deja en sus registros.

### Cuando una sesión termina

Quien sale a propósito (**Salir** de una sala, bloquear el panel de organización, eliminar la sesión) la termina también en el servidor: nadie puede seguir usándola desde ese ordenador. Si otra pestaña usa la misma sesión, termina al salir de la última.

El servidor cierra una sesión cuando caduca, cuando la Mesa o la organización desconecta a alguien, o cuando cambia el código, PIN o contraseña con el que entró. Quien participa vuelve a la pantalla de entrada con la explicación. Una Mesa sigue en su panel con un aviso fijo («lo que hagas ya no llega a la sala») y el botón **Volver a entrar**.

Una Mesa que recarga la página con la sala en vivo vuelve a entrar sola, también en una sala rápida. «Salir de la sala» saca solo a esa Mesa: las delegaciones siguen conectadas y pueden votar y pedir la palabra. Para cerrarles el paso al final de la jornada, desactiva solicitudes y votación en «Ajustes y permisos».

## El cronómetro

Hay **un solo cronómetro por comité**, compartido por todas las Mesas. El servidor no envía la hora cada segundo. Guarda un **punto de partida**: cuánto tiempo quedaba, si estaba en marcha y a qué hora se fijó. Cada pantalla calcula el tiempo restante con su propio reloj.

- Iniciar, pausar, sumar o restar tiempo, reiniciar y pasar al siguiente orador son acciones como las demás: las hace cualquier Mesa, y todas las pantallas se ponen al día.
- Cada aviso del servidor lleva su hora, para que un móvil con el reloj desajustado cuente igual que los demás.
- Activar una moción de caucus prepara el cronómetro del caucus para todos (parado, con los tiempos de la moción).
- El cronómetro de la lista general (GSL) y el del caucus son independientes: un cambio en uno no mueve el otro.
- Cada pantalla muestra en todo momento el reloj compartido, no una cuenta propia: una pestaña en segundo plano o un portátil que se suspendió vuelven con el tiempo correcto, e iniciar o pausar no envía los segundos de esa pantalla.
- Ceder el tiempo mueve el reloj de toda la sala: a la Mesa, se reinicia para el siguiente orador; a otra delegación, sigue corriendo con lo que quedaba.
- La **pantalla de sala** (menú de herramientas o Ctrl+K) abre otra ventana para el proyector con ese mismo reloj, quién habla, los siguientes y la votación. Es la misma página dibujada en dos ventanas: si se cierra o recarga el panel de la Mesa, se cierra también.
- Cada **delegación** ve siempre, bajo la barra, quién habla, el tiempo y cuánto falta para su turno.
- Solo quien pulsa «iniciar» ve la pregunta de «¿nueva sesión de debate?»; las demás Mesas ven el reloj en marcha sin preguntas.

## Qué ve cada persona

| Rol | Recibe del estado del debate | Además |
|---|---|---|
| Mesa | Todo | Registro de intervenciones, históricos de mociones y enmiendas, puntuación y ajustes |
| Organización | Todo, en cualquier comité de su conferencia | Lo mismo que la Mesa |
| Mesa privada (rol `secretariat`) | Todo | Lo mismo que la Mesa |
| Staff | Todo lo público, sin cambiarlo: las listas, el caucus y el tipo de sesión los lleva la Mesa | Las notas de delegaciones pendientes, para aprobarlas o rechazarlas |
| Backroom | Todo lo público | La sala de crisis |
| Delegación | Todo lo público (listas, votación, cronómetro, mociones y enmiendas ya aceptadas) | — |

Lo que una delegación escribe a la Mesa (turnos por aprobar, puntos, mociones y propuestas de enmienda) solo lo reciben la Mesa, Mesa privada y la organización. Las demás delegaciones, Staff y Backroom no lo reciben en ningún mensaje; una moción o una enmienda pasa a ser pública cuando se acepta.

## Mensajería: notas y avisos

En «Mensajería» todos los roles ven lo mismo: **Notas** y **Avisos**.

**Notas** (dentro de un comité): cada persona recibe las que escribe y las dirigidas a ella: a su rol, a su delegación o a toda la sala. Si la Mesa activa «Aprobación de Staff», las notas de las delegaciones esperan a que Staff las apruebe; hasta entonces solo las ven quien las escribió y Staff.

La Mesa y Mesa privada son una sola mesa con dos pantallas: lo que se escribe a cualquiera de las dos llega a ambas, y lo que una contesta se ve también en la otra. Vale igual para los avisos a la Mesa (`CHAIR_<id>`, `CHAIRS_ALL`, `SECRETARIA_COMITE_<id>`), y el permiso «Notas a la Mesa» cubre a las dos.

**Avisos:** hay un solo tipo. Los envían la organización, la Mesa y Staff, y van a:

| Destino | Código |
|---|---|
| Toda la conferencia | `GLOBAL` |
| La organización | `SECRETARIA` (es el rol de organización, no «Mesa privada») |
| Todas las Mesas o todo el Staff | `CHAIRS_ALL`, `STAFF_ALL` |
| Todo un comité | `<id del comité>` |
| Un rol de un comité | `CHAIR_<id>`, `SECRETARIA_COMITE_<id>`, `STAFF_COMITE_<id>`, `BACKROOM_<id>`, `DELEGADOS_<id>` |

Quien está en un comité solo puede enviar a su comité o a destinos de toda la conferencia. Retiran un aviso la organización, quien lo envió y la Mesa (o Mesa privada) del comité al que iba. El servidor manda cada aviso solo a quien puede verlo y la pantalla lo añade al momento: no se vuelven a pedir cada pocos segundos. Los antiguos «avisos de sala» son ahora avisos a un comité.

Las contraseñas, los PIN y las notas privadas de la Mesa no salen nunca del servidor hacia las delegaciones.

**Sala de crisis:** el servidor guarda la crisis de cada comité: los sucesos, los que están preparados o programados, el reloj simulado y lo que está en pantalla. La llevan la Mesa y el Backroom, cada uno desde su dispositivo, y todos ven lo mismo y la misma hora. Cada suceso va a toda la sala (banner, noticiero y pestaña Crisis de las delegaciones) o solo a las delegaciones implicadas, que lo ven marcado como privado y pueden responder al gabinete. El gabinete ve cuántas delegaciones lo han recibido. Los sucesos programados salen solos a su hora, aunque nadie del Backroom esté conectado. Quien entra tarde ve todo lo anterior. Sin sala en vivo, la Mesa puede llevar la crisis en su navegador y, al abrir la sala, pasar esos sucesos a ella.

## Qué avisos manda el servidor

| Nombre técnico | Qué lleva | A quién |
|---|---|---|
| Respuesta a `rpc` | El resultado de lo que pidió esa persona | Solo a quien lo pidió |
| `luax-state` | Los cambios del estado del comité. Con mucha actividad, los cambios del último segundo van juntos en un solo aviso | A quien está en el comité |
| `luax-message` | Notas, cambios de la sala de crisis, quién entra y sale | Solo a quien puede verlo |
| `conf-event` | Avisos de conferencia, checklist, cambios de comités y perfiles | Según el rol y el comité |

## Un comité sin conferencia (sala rápida)

Una Mesa puede abrir una sala en vivo sin haber creado una conferencia: prepara el comité en su navegador y pulsa «Online». Se le pregunta «¿Quieres crear una conferencia para pasar a Online?» y, si acepta, su navegador crea en el servidor una conferencia con ese único comité y entra como Mesa. La barra dice entonces «Online · Conferencia propia». En «Sala en vivo» aparecen las **claves de esta sala**. Las guarda ese navegador y, si la Mesa tiene una cuenta en la nube, también cada copia que guarda (ver «Guardar la sesión online»); conviene apuntarlas igualmente:

| Clave | Para qué sirve |
|---|---|
| **PIN de Mesa** (6 cifras) | Para que entren otras Mesas: en «Unirse a una sala» eligen **Mesa** y escriben el código de sala y el PIN. También sirve para volver a entrar cuando la sesión caduca. El navegador que creó la sala lo usa solo. |
| **Código y PIN de organización** | Para abrir el panel de organización de esa conferencia: perfiles personales, avisos y checklist. El botón «Abrir panel de organización» lleva directamente. |

Quién entra y cómo:

- **Delegaciones:** con el código de sala (o el QR), sin contraseña. Eligen su delegación.
- **Otras Mesas:** con el código de sala y el PIN de Mesa. Todas trabajan a la vez, como en una conferencia.
- **Mesa privada en otro dispositivo, Staff y Backroom:** con el código de sala y su contraseña, que aparece en «Sala en vivo → Ajustes y permisos».
- **Mesa privada en una tablet o un móvil:** «Sala en vivo» enseña un QR que abre la sala con ese rol ya elegido; el QR no lleva la contraseña. Mientras está abierta, la pantalla no se apaga sola, y al volver a ella tras un rato apartada se comprueba la conexión y, si había caducado, se conecta de nuevo.
- **Todo el debate** funciona igual que en una conferencia: listas, votación, mociones, enmiendas, notas, avisos de sala y cronómetro.

El código de sala son 6 caracteres al azar (`MUN-` y seis letras o cifras): no se puede adivinar probando. Conferencia y comité se crean juntos en el servidor; si el código ya existiera, la Mesa recibe uno nuevo. Las claves se olvidan en ese navegador 30 días después de su último uso, o al pulsar «Eliminar sesión».

La pregunta sale siempre que el comité no es de ninguna conferencia, aunque el navegador recuerde otra que se abrió antes (`entradaDeMesa`, en `src/services/luaxRealtime.js`). No sale a la Mesa de un comité que ya está en el servidor: si su sesión terminó, «Online» le ofrece «Entrar con el PIN de Mesa», que abre «Unirse a una sala» con su código ya escrito.

## Comités de una conferencia: el PIN de Mesa

Al crear un comité en el panel de organización, si el PIN de Mesa se deja vacío se genera uno de 6 cifras y se muestra **una sola vez**, con el código de sala, para dárselo a la Mesa. Sin PIN, la Mesa solo podría entrar con la sesión de la organización, que se quedaría en su portátil con todos los permisos, y no podría volver a entrar al caducar su sesión. Los PIN nuevos tienen al menos 6 caracteres (Mesa) y 8 (organización). Cada comité del panel tiene «Copiar enlace» para compartir su sala.

## Documentos del comité

Cada comité tiene un panel **Documentos** (pestaña en la vista de delegación, menú de Mesa privada, botón en las herramientas de la Mesa y pestaña en el editor de comités de la organización). Los archivos se guardan en el servidor, no en el navegador, y se suben arrastrándolos a la zona o con el botón. Se admiten PDF, Word (.docx, .doc) y OpenDocument (.odt).

| Documento | Cuántos | Quién lo sube | Quién lo ve | Tamaño máximo |
|---|---|---|---|---|
| **Guía de estudio** | Una por comité; subir otra la reemplaza | Mesa u organización | Toda la conferencia | 25 MB |
| **Documento de posición** | Uno por delegación; cada versión nueva reemplaza la anterior | La propia delegación, o la Mesa en su nombre | Esa delegación, la Mesa y la organización | 5 MB |
| **Corrección de la Mesa** | Una por delegación (la última) | Mesa u organización | La delegación y quien revisa | 10 MB |
| **Resolución** | Borradores (hasta 10 a la vez); la Mesa aprueba una | Delegaciones, Mesa u organización | Todo el comité y la organización | 5 MB |

Cómo se revisa un documento de posición: la Mesa lo abre en su lista, escribe un comentario y lo marca como **revisado** o **aprobado**; si quiere, sube el archivo corregido. La delegación ve el estado, el comentario y la corrección en su panel y sube una nueva versión, que reemplaza a la anterior y vuelve a quedar **pendiente de revisión**.

Si una delegación entrega su documento por otro medio (correo, papel), la Mesa pulsa **Añadir** en su fila y lo sube a su nombre: queda pendiente de revisión, la delegación lo ve en su panel como **Añadido por la Mesa** y puede subir después una versión nueva. Para uno que ya existe está **Sustituir por uno recibido**. Si la delegación envía el suyo mientras tanto, el servidor avisa y no sustituye nada.

Cómo se apoya un borrador de resolución: cada delegación puede **patrocinarlo** (lo apoya como autora) o **firmarlo** (pide que se debata, sin comprometer su voto) desde su móvil, y cambiar de idea mientras sea borrador. Quien lo sube consta como patrocinador. Cada borrador muestra cuántas firmas tiene de las que necesita y, al llegar, **Lista para presentar**; toda la sala lo ve en uno o dos segundos. El mínimo es el 20 % de las delegaciones presentes hasta que la Mesa, la Secretaría o la organización ponen otro número. Es una ayuda para contar: la Mesa puede aprobar un borrador con menos firmas, tras confirmarlo.

Cuánto duran: la guía, los documentos de posición, sus correcciones y la resolución aprobada se conservan con el comité, es decir, un año desde la última actividad de la conferencia. Los borradores de resolución que no se aprueban se borran un mes después de su último cambio. Cada conferencia tiene hasta 2 GB para documentos; el panel de la Mesa y de la organización muestra cuánto lleva usado.

## Mesa privada

La Mesa tiene tres pantallas, y usa las que quiera:

- **La principal**, con todo. Es la que se suele proyectar.
- **Pantalla de sala**, si prefiere proyectar solo quién habla, el tiempo y la votación.
- **Mesa privada**, para los chairs mientras otra se proyecta: el debate, la puntuación, las solicitudes, los mensajes, la votación y el comité. En «Mensajes» están los del comité (notas) y los de la conferencia (avisos); en Local explica que necesitan una sala.

Mesa privada se abre de dos maneras:

| Dónde | Cómo | Con quién habla |
|---|---|---|
| Otra pestaña del mismo navegador | Menú de la Mesa → «Mesa privada», con sala o sin ella | Es la misma Mesa: en Local, con la otra pestaña; en Online, con el servidor y la misma sesión |
| Otro ordenador o un móvil | Código de sala, rol «Mesa privada» y su contraseña, o su código personal | Con el servidor. Necesita Online: el navegador no puede hablar con otro dispositivo sin él |

**En Local** (`src/services/canalLocal.js`) una sola pestaña ordena los cambios, como hace el servidor en Online. Las demás le mandan cada acción por `BroadcastChannel`; ella la aplica y reparte lo que ha cambiado. Si se cierra, el navegador pasa el turno a la siguiente (un candado de Web Locks). Cuando la Mesa pasa a Online o vuelve a Local, su pestaña privada va con ella.

La contraseña de Mesa privada da acceso a la puntuación: es solo para los chairs.

## Contraseñas de Mesa privada, Staff y Backroom

- Cada navegador de Mesa genera sus propias contraseñas al azar. Ya no hay contraseñas de serie que cualquiera pudiera adivinar.
- Al iniciar la sala, la Mesa solo fija las contraseñas que el comité **aún no tiene**. Una segunda Mesa no cambia las de la primera ni expulsa a quien ya entró. Si las suyas no son las que están en uso, su panel lo avisa.
- Para cambiarlas a propósito: escribe las nuevas en «Ajustes y permisos» y pulsa **Aplicar contraseñas**. Quien entró con una contraseña anterior tendrá que volver a entrar con la nueva.

## Guardar la sesión online

Hay dos sitios online, y no se pisan:

- **La sala en vivo** (comité de una conferencia o sala rápida): el servidor guarda cada cambio al aplicarlo. Mientras la Mesa está en la sala no hace falta nada más.
- **La cuenta en la nube** (un nombre y una contraseña, aparte de cualquier conferencia): copias con nombre de la sesión de la Mesa.
  - **Sin sala en vivo**, la copia se guarda sola unos segundos después de cada cambio: es lo único que guarda online un comité que solo está en el navegador.
  - **En la sala en vivo**, no se guarda sola (ya guarda el servidor): «Guardar copia» guarda una cuando la Mesa quiere.
  - Al abrir una sala rápida con la cuenta conectada se guarda una copia en seguida. Las copias de un comité con sala rápida llevan sus claves: al cargar una en otro ordenador, la Mesa vuelve a su sala (que sigue en el servidor) con «Entrar en la sala».
  - Cargar una copia estando en la sala **reemplaza la sala para todos**: el aviso lo dice, y si el servidor no la recibe la pantalla lo indica.

Fuera de esto, la sesión se guarda en el navegador (`localStorage`) y se puede descargar o cargar como archivo. La organización descarga toda la conferencia en «Copia de seguridad». OpenMUN no envía correos ni se conecta con Google Drive.

## Para desarrollo: dónde está cada cosa

| Qué | Dónde |
|---|---|
| Reglas del debate y del cronómetro (servidor y navegador) | [`backend/luax/src/shared/debate.mjs`](../backend/luax/src/shared/debate.mjs) |
| Aplicar acciones, guardar y repartir cambios | [`backend/luax/src/realtime/debate.js`](../backend/luax/src/realtime/debate.js) |
| Comandos de comité (votos, solicitudes, notas…) | [`backend/luax/src/realtime/handlers/committee.js`](../backend/luax/src/realtime/handlers/committee.js) |
| Quién puede hacer qué | [`backend/luax/src/services/policy.js`](../backend/luax/src/services/policy.js) |
| Conexión del navegador | [`src/services/luaxGateway.js`](../src/services/luaxGateway.js), [`src/services/luaxRealtime.js`](../src/services/luaxRealtime.js), [`src/services/liveRoom.js`](../src/services/liveRoom.js) |
| Sala en vivo en la interfaz | [`src/context/LiveRoomContext.jsx`](../src/context/LiveRoomContext.jsx), [`src/components/modals/LiveRoomModal.jsx`](../src/components/modals/LiveRoomModal.jsx), [`src/components/live/`](../src/components/live/) |
| Reloj que dibujan todos los cronómetros | [`src/hooks/useRelojDebate.js`](../src/hooks/useRelojDebate.js) |
| Pantalla de sala y línea de la delegación | [`src/components/room/`](../src/components/room/), [`src/utils/estadoSala.js`](../src/utils/estadoSala.js) |
| Avisos | [`backend/luax/src/realtime/handlers/notices.js`](../backend/luax/src/realtime/handlers/notices.js), [`src/services/avisos.js`](../src/services/avisos.js) |
| Estado del debate en la interfaz | [`src/context/SessionContext.jsx`](../src/context/SessionContext.jsx) |

Si la Mesa **cambia el nombre de una delegación**, quien la representa sigue en ella con el nombre nuevo, y con ella sus documentos, sus firmas y su código personal.

Pruebas: `npm test` en `backend/luax` comprueba cada acción para cada rol y que dos Mesas trabajan a la vez. `npm run test:load` conecta a 5.192 personas a la vez y comprueba que todas terminan viendo exactamente el mismo estado que el servidor.
