# Resultados de carga

Registro de las pruebas de carga contra el servidor desplegado en LUAX, hechas desde fuera, a través de Nginx y TLS. La prueba es [`backend/luax/test/load/load.test.js`](../backend/luax/test/load/load.test.js) y el plan que la extendió es [WS2](superpowers/plans/2026-11-28-ws2-load-two-conferences.md).

## Qué comprueba

Cada persona simulada entra con su código personal, abre su conexión en vivo y entra en su comité. Después, en la misma ventana de 10 s:

- toda la Mesa envía dos acciones de debate por segundo;
- cada delegación vota y manda una nota;
- el staff modera todas las notas;
- una décima parte de las delegaciones pide la palabra y otra décima se resincroniza;
- la organización publica avisos y el staff de conferencia crea tareas.

La prueba pasa solo si se cumplen todas estas condiciones:

- Cada persona recibe exactamente lo que le toca ver: nada se pierde, nada llega dos veces y no llega nada de otra conferencia ni de otro comité. Este último control lo hace [`checks.js`](../backend/luax/test/load/checks.js) con cada mensaje recibido.
- La copia del estado de cada comité que cada persona reconstruye llega a la última revisión del servidor.
- Se cumplen los límites de tiempo:
  - acciones en vivo (entrar, votar, pedir la palabra, acciones de la Mesa, recibir el estado): p95 ≤ 1,5 s;
  - acciones guardadas (notas, moderación, avisos, tareas, listas): p95 ≤ 3 s;
  - cualquier acción: p99 ≤ 5 s.

El preset de dos conferencias ([`two-conferences.env`](../backend/luax/test/load/two-conferences.env), decisión D1) son 2 × (10 de organización + 10 de staff de conferencia + 10 comités × (100 delegaciones + 2 de Mesa + 3 de staff)) = **2.140 personas**.

## Cómo repetirla

Desde un PC que no sea LUAX (la máquina que genera la carga no puede ser el servidor), en `backend/luax`, y solo contra pruebas:

```powershell
$env:LOAD_TARGET='https://pruebasapi.openmun.app'; $env:LOAD_ADMIN_PASSWORD='<contraseña de admin de pruebas>'; npm run test:load:twoconf
```

- Antes, comprobar que producción no tiene tráfico en vivo: el panel `/admin`, o en LUAX `ss -Htn state established '( sport = :3005 )' | wc -l`.
- `LOAD_ADMIN_PASSWORD` es el `ADMIN_PASSWORD` del `.env` de la release de pruebas. Con ella, la prueba lee CPU, memoria y bucle de eventos del servidor cada 5 s; sin ella solo mide desde los clientes. La prueba nunca la imprime.
- `LOAD_ACTIVITY_WINDOW_MS=0` hace que todos actúen en el mismo instante, unas 100 veces más denso que una sesión real, para medir el margen.
- `LOAD_SOAK_MINUTES=60` añade una hora de rondas, una por minuto, con un 10 % de la gente saliendo y volviendo a entrar en cada una.
- El portátil no puede suspenderse durante la prueba: cerrar la tapa la invalida.

**Limpieza.** Cada ejecución crea las conferencias `load-<id de la ejecución>-1` y `-2`; el id se imprime al empezar. Al terminar, en LUAX, dentro de una transacción y comprobando los recuentos antes y después:

```sql
BEGIN;
SELECT count(*) FROM conferencias WHERE id LIKE 'load-%';
DELETE FROM conferencias WHERE id LIKE 'load-%';  -- arrastra comités, perfiles, sesiones, mensajes y tareas
COMMIT;
```

## Registro

Generador en todas las ejecuciones: el PC del responsable (Windows 11, 20 hilos, 16 GB) en su conexión doméstica, con una sola IP pública, como una sede (D4). Lanza 18 hilos de clientes. Servidor: release `pruebas.45998b1ff08c` (mismo backend que `main`), PM2 `openmun-pruebas-api` en un solo proceso de Node, base `openmun_pruebas_45998b1ff08c`. LUAX tiene 2 OCPU y 12 GB.

| Fecha (UTC) | Ejecución | Prueba | Resultado | Peor p95 en vivo | Peor p95 guardado | Peor p99 | Servidor (pico) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 28 nov 20:28 | `20261128202832` | Preset, ventana de 10 s | **Pasa** | entrar al comité 1.317 ms | crear tarea 930 ms | entrar al comité 3.022 ms | CPU 80 % de un núcleo, RSS 277 MB, bucle p99 86 ms |
| 28 nov 20:34 | `20261128203418` | Preset, ventana de 10 s | **Pasa** | entrar al comité 1.126 ms | nota 250 ms | entrar al comité 2.169 ms | CPU 91 %, RSS 331 MB, bucle p99 124 ms |
| 28 nov 20:35 | `20261128203506` | Preset, todos a la vez | Sin pérdidas ni fugas; fuera de tiempos | recibir el voto 5.746 ms | nota 5.749 ms | nota 6.580 ms | CPU 83 % (media 47 %), RSS 323 MB, bucle p99 775 ms |
| 28 nov 20:36 | `20261128203622` | Preset + 5 min de rondas, reinicio de PM2 tras el minuto 2 | Reinicio superado; el minuto siguiente falla (ver abajo) | — | — | — | RSS 367 MB antes del reinicio |
| 28 nov 20:44 | `20261128204446` | Preset + 60 min de rondas | Interrumpida en el minuto 27: 828 caídas de red antes del minuto 4 | — | — | — | RSS 153–180 MB del minuto 4 al 27 |
| 28 nov 21:21 | `20261128212108` | Preset + 60 min de rondas | Interrumpida en el minuto 8: caída masiva a mitad del minuto 2 | — | — | — | RSS 188–261 MB |
| 28 nov 21:32 | `20261128213253` | Preset + 60 min de rondas | 21 de 23 minutos limpios; atascada en el 24 al morir unas 350 conexiones | — | — | — | RSS 296 MB en el minuto 10, 308 MB en el 23 |
| 28 nov 22:45 y 22:52 | `20261128224502`, `20261128225235` | Preset (repetición para la línea base) | Interrumpidas: la red del generador ya no estaba bien (entrar a los comités tardó 28–37 s y hubo `ping timeout` antes de la actividad; el servidor seguía sin carga) | — | — | — | — |

### Preset con la ventana de 10 s (las dos ejecuciones que pasan)

2.140 personas conectadas a la vez durante toda la prueba, con 0 fallos: ningún mensaje perdido, duplicado ni de otra conferencia o comité.

- Entrada: 2.140 inicios de sesión en 3,6 s, 2.140 conexiones en 4,2–4,4 s y 2.500 entradas a comités (incluidos los 40 que siguen los 10 comités de su conferencia) en 4,9–5,3 s.
- p95 / p99 de la primera ejecución (la segunda, en general, igual o mejor):

| Acción | p95 | p99 |
| --- | --- | --- |
| Iniciar sesión | 485 ms | 1.374 ms |
| Conectar | 1.195 ms | 1.594 ms |
| Entrar al comité | 1.317 ms | 3.022 ms |
| Votar | 167 ms | 368 ms |
| Acción de la Mesa | 175 ms | 321 ms |
| Recibir el estado (cada acción de la Mesa, en cada pantalla) | 539 ms | 706 ms |
| Recibir el propio voto | 571 ms | 741 ms |
| Enviar nota | 730 ms | 1.123 ms |
| Moderar nota | 289 ms | 1.482 ms |
| Crear tarea | 930 ms | 971 ms |

El margen más estrecho es **entrar al comité**: 1,1–1,3 s de p95 frente a 1,5 s de límite, porque 2.140 personas entran en pocos segundos, de 200 en 200. Durante la actividad el servidor usó entre el 71 % y el 79 % de un núcleo de media, con picos del 80–91 %. El proceso de Node es uno solo, así que ese núcleo es el techo real.

### Todos a la vez (margen)

Con `LOAD_ACTIVITY_WINDOW_MS=0`, las 2.000 delegaciones votan y mandan nota en el mismo instante. No se pierde ni se duplica nada, y nada llega a quien no debe. Los tiempos sí se salen:

- enviar nota y recibir el propio voto llegan a 5,7 s de p95;
- las listas de avisos y tareas, a 5,7 s;
- el bucle de eventos del servidor, a 775 ms de p99.

La CPU media fue solo del 47 %: el cuello está en la escritura de notas en la base de datos, no en el cálculo. Una sesión real reparte esos actos en segundos o minutos.

### Reinicio del servidor durante la carga

Prueba hecha como en la tarea 4, paso 3. Al terminar el minuto 2 de rondas se ejecutó `pm2 restart openmun-pruebas-api` (20:38:35 UTC). Volvió en 3 s.

- **Lo que se comprobó y funciona:**
  - las 2.140 personas volvieron en el minuto 3 con su sesión anterior, sin volver a iniciar sesión, y nadie quedó fuera;
  - ningún comité volvió a una revisión anterior: no se perdió ninguna acción confirmada;
  - la ronda del minuto 3 terminó con 0 fallos.
- **Lo que falló:** en la ronda del minuto 4, 27 delegaciones perdieron la conexión por `ping timeout` visto desde el cliente. Sus votos y su salida rompieron después las comprobaciones de revisión y de presencia de todos los que compartían sala con ellas (2.129 fallos en ese minuto). El servidor no registró errores, su bucle de eventos no pasó de 241 ms y la carga de LUAX era inferior a 1.
- **Causa:** la red del generador, no el servidor (siguiente apartado). Tras la reconexión masiva, el NAT de la operadora tenía que guardar a la vez las 2.140 conexiones muertas y las 2.140 nuevas.

### Una hora de rondas: sin terminar por la red del generador

Se intentó tres veces desde el PC del responsable. Las tres se cortaron por caídas de conexión que el servidor no provocó:

- **Primer intento:** entre los minutos 3 y 4 se cayeron 828 conexiones a la vez, sin reinicio de PM2 ni recarga de Nginx.
- **Segundo intento:** cayó la mayoría a mitad del minuto 2.
- **Tercer intento:**
  - 21 de los primeros 23 minutos salieron limpios, con las 2.140 personas.
  - En el minuto 22, dos personas de staff de conferencia se quedaron una revisión por detrás en un comité durante los 60 s de espera. El minuto siguiente salió limpio.
  - En el minuto 24 murieron unas 350 conexiones, y las peticiones del propio generador se quedaron colgadas sobre conexiones que ya no existían.

Mientras tanto, en el servidor:

- ningún error en el registro de PM2 ni en el de Nginx;
- el bucle de eventos por debajo de 250 ms;
- la tabla de conexiones del kernel con 5.805 entradas de 262.144;
- `TCPAbortOnTimeout` sin moverse: el servidor nunca dio una conexión por perdida por falta de respuesta.

**La red del generador.** Pasa por el NAT de la operadora (CGNAT): los saltos que siguen al router de casa son direcciones privadas (10.0.0.0/8 y 172.16.0.0/12), así que la IP pública se comparte en la operadora. Ese NAT limita y recicla las sesiones de cada cliente. Encaja con todo lo visto:

- caídas masivas a los pocos minutos de abrir miles de conexiones y de renovar un 10 % cada minuto;
- `ping timeout` vistos desde el cliente;
- conexiones que se quedan sin respuesta;
- nada en el servidor.

Para una sede real, la consecuencia es esta: **una sede con miles de dispositivos detrás de una línea doméstica con CGNAT puede sufrir esos mismos cortes**, aunque el servidor vaya sobrado. Conviene una línea con IP pública propia, o repartir la gente en varias redes.

**Memoria.** No hay veredicto de una hora:

- En el tercer intento, el RSS pasó de 296 MB en el minuto 10 a 308 MB en el 23, unos 0,9 MB por minuto. Encaja con las 214 sesiones nuevas que la rotación crea cada minuto: cada nuevo inicio de sesión deja viva la sesión anterior 8 h (`sessionLifetime`), con un máximo de 60.000 en memoria.
- En el primer intento, con la misma rotación, el RSS se quedó entre 153 y 180 MB desde el minuto 4 hasta el 27.
- Entre ejecuciones seguidas, el proceso de pruebas subió de unos 155 MB a unos 300 MB. En ese momento acumulaba unas 33.000 sesiones de las pruebas, y los comités de la ejecución anterior seguían cargados (se descargan 10 minutos después de quedarse vacíos).

Con la rotación del 10 % por minuto, ese crecimiento previsto puede pasar por sí solo del margen del 15 % en una hora. Para cerrar la tarea 4, la hora de rondas tiene que lanzarse desde una máquina sin CGNAT, por ejemplo una VM en la nube en otra región, y con el proceso de pruebas recién reiniciado.

### Incidencias del propio arnés (corregidas)

- **15:35 UTC.** 256 de las 2.140 conexiones se abrieron y el servidor las cerró a los 45 s sin que llegaran a entrar (el `connectTimeout` de Socket.IO), probablemente por la misma red. La prueba esperaba solo `connect` o `connect_error`, así que se quedó colgada. Ahora también termina con `disconnect` y con un límite de 90 s, y lo informa como fallo. No volvió a pasar al entrar en ninguna de las ejecuciones siguientes.
- **15:56 UTC.** Los identificadores de comité eran `k1-c01`…, y en la base de pruebas ya existían de la ejecución anterior (los comités tienen identificador global). Ahora son `load-<ejecución>-<n>-c01`.
- **16:00 UTC.** El portátil se suspendió con la ejecución en marcha (tapa cerrada) y la prueba caducó al despertar. No cuenta.

## Línea base antes de WS3

WS3 escribe cada acción de debate (votos, mociones, acciones de la Mesa) en un registro previo de PostgreSQL (esquema 9) antes de confirmarla, con escrituras agrupadas de unos 10–25 ms. Estas son las cifras del código actual para compararlas con la build que una WS2 y WS3. Código: release `pruebas.45998b1ff08c`, mismo backend que `main` en `e035c68`.

**Contra pruebas, por Nginx y TLS** (las dos ejecuciones que pasan, 20:28 y 20:34 UTC):

| Familia | p95 | p99 |
| --- | --- | --- |
| Confirmar un voto (`CAST_VOTE`) | 125–167 ms | 178–368 ms |
| Confirmar una acción de la Mesa (`SESSION_ACTION`) | 159–175 ms | 192–321 ms |
| Confirmar una petición de palabra | 119–145 ms | 169–352 ms |
| Recibir el estado de cada acción de la Mesa | 539–588 ms | 703–706 ms |
| Recibir el propio voto | 565–571 ms | 631–741 ms |
| Entrar al comité | 1.126–1.317 ms | 2.169–3.022 ms |
| Enviar nota (guardada) | 250–730 ms | 331–1.123 ms |
| Moderar nota (guardada) | 209–289 ms | 251–1.482 ms |
| Peor guardada (crear tarea) | 169–930 ms | 173–971 ms |

Servidor durante la ventana de actividad: CPU de media 71–79 % de un núcleo, picos del 80–91 %, RSS de 277–331 MB y bucle de eventos p99 de 86–124 ms. Las filas por segundo que escribe PostgreSQL no se midieron en esas dos ejecuciones. El informe remoto las imprime ahora (filas por segundo en la ventana, espera de conexiones del pool y filas escritas por tabla), pero las dos repeticiones posteriores se cortaron por la red del generador.

**En local** (PGlite, servidor y clientes en el mismo PC sin otra carga, dos ejecuciones hacia las 23:00 UTC del 28 de noviembre). Esta comparación no depende de la red:

| Familia | p95 | p99 |
| --- | --- | --- |
| Confirmar un voto | 10–13 ms | 15–21 ms |
| Confirmar una acción de la Mesa | 20–21 ms | 75–88 ms |
| Confirmar una petición de palabra | 10–12 ms | 12–18 ms |
| Enviar nota | 28–34 ms | 40–56 ms |
| Moderar nota | 29–34 ms | 49–63 ms |
| Recibir el propio voto | 486–488 ms | 506–512 ms |
| Recibir el estado | 512–518 ms | 551–559 ms |

En la ventana de 10 s, el servidor ejecutó 1.835–1.898 sentencias, de las que 1.601–1.664 fueron escrituras:

- unas 1.200 inserciones agrupadas para las 2.000 notas;
- unas 320 actualizaciones agrupadas para las 2.000 moderaciones;
- 80 guardados del estado de debate (unos 4 por comité, por la espera de 3 s) para unas 3.000 acciones de debate.

El servidor usó 0,79–0,84 núcleos, con el bucle de eventos ocupado al 44–48 % y p99 de 28–31 ms. Con el registro previo, las confirmaciones de voto, acción de la Mesa y petición de palabra deberían subir unos 10–25 ms. Las escrituras de la ventana también subirán, según cuántas acciones agrupe cada escritura.

## Esquema 9 frente a esquema 8 (generado desde LUAX)

El 28 de noviembre a las 23:24 y las 23:29 UTC el preset contra `pruebas.457d3165f60d` (esquema 9) falló dos veces desde el PC del responsable, con la huella de su red: entrar a los comités tardó 22–31 s y cientos de clientes cayeron por `ping timeout`. Mientras, el servidor tuvo una media de CPU del 9 %, ningún error y ninguna espera de la base. Para aislar el coste del registro de acciones, la carga se generó desde el propio LUAX (4 hilos de clientes compitiendo con el servidor en sus 2 núcleos), alternando la release de pruebas antigua (`pruebas.45998b1ff08c`, esquema 8, puerto 3011 con su base) y la nueva (`:3007`), directamente contra Node, sin Nginx ni TLS. Registros en `/home/ubuntu/openmun-ab.20261128T233312Z/`.

| p95 (ms) | Esquema 8, pasada 1 | Esquema 8, pasada 2 | Esquema 9, pasada 1 | Esquema 9, pasada 2 |
| --- | --- | --- | --- | --- |
| Voto confirmado | 37 | 46 | 134 | 160 |
| Acción de la Mesa confirmada | 40 | 46 | 136 | 152 |
| Petición de palabra confirmada | 41 | 37 | 134 | 179 |
| Nota guardada | 91 | 116 | 140 | 1.197 |
| El voto llega a la sala | 506 | 510 | 542 | 546 |
| Estado del debate en todas las pantallas | 497 | 500 | 494 | 504 |
| Entrar al comité | 315 | 339 | 276 | 261 |
| CPU media del servidor | 55 % | 52 % | 51 % | 51 % |
| Filas escritas por segundo (media) | 528 | 524 | 1.014 | 957 |
| Resultado | Falla solo el inicio de sesión en frío (p95 2,2 s) | Pasa | Pasa | Pasa |

Las cuatro pasadas: 2.140 personas, 0 pérdidas, 0 duplicados, 0 fugas entre conferencias o comités, ninguna espera del *pool* de la base. El registro escribió 6.800 acciones por pasada. Conclusión: confirmar después de guardar añade unos 100 ms al p95 de las confirmaciones del debate, muy por debajo del límite de 1,5 s, y no cambia lo que ve la sala. El p95 de 1,2 s de las notas en la cuarta pasada (límite de guardado: 3 s) es el único salto. Las notas no pasan por el registro, pero comparten la base con él; conviene vigilarlo en la próxima prueba desde fuera.

Después se borraron las conferencias `load-%` de las dos bases (8 y 4), se reinició `openmun-pruebas-api` y `check-integrity.js` dio 0 violaciones.

## Cómo repetirla contra otra release de pruebas

La prueba no depende de ninguna release: apunta a `https://pruebasapi.openmun.app` y crea sus propias conferencias.

1. Desplegar la build como pruebas, con su propia copia de la base (memoria `pruebas-deploy`: release `pruebas.<sha12>`, base `openmun_pruebas_<sha12>`, PM2 `openmun-pruebas-api` en :3007). Para ver qué release está activa: `pm2 jlist` (su `pm_cwd`); su base es el `DB_NAME` de su `.env`.
2. Comprobar que producción no tiene tráfico y que `LOAD_ADMIN_PASSWORD` es el `ADMIN_PASSWORD` del `.env` de esa release.
3. Lanzar el preset al menos dos veces, con el comando de «Cómo repetirla». Mirar las líneas de progreso: si entrar a los comités tarda más de 20 s, o aparecen `ping timeout` antes de la actividad, la red del generador está mal. Hay que parar y repetir más tarde o desde otra red; no es el servidor.
4. Comparar con la línea base de arriba: las filas de la tabla de tiempos, «Server during activity» (CPU, bucle, `dbRowsPerSecondMean`, `dbPoolWaitingPeak`) y «Rows written to PostgreSQL during the run, per table».
5. En local, en cada build: `npm run test:load:twoconf` sin `LOAD_TARGET`. Comparar las confirmaciones y `statements` / `writeStatements` de «Server during activity».
6. Limpiar las conferencias `load-%` en la base de esa release (SQL de arriba).

## Limpieza e integridad después de las pruebas

- **Limpieza (28 nov, 22:12 UTC).** Una transacción en `openmun_pruebas_45998b1ff08c` borró las 19 conferencias `load-%` de estas pruebas, y con ellas 180 comités, 19.260 perfiles, 32.893 sesiones, 149.064 mensajes y 180 tareas. Quedan los datos propios de pruebas: 4 conferencias, 4 comités, 2 tareas y 1 sesión. Después se reinició `openmun-pruebas-api` para vaciar de memoria las sesiones y los comités borrados; `/readyz` respondió 200.
- **Segunda limpieza (28 nov, 23:05 UTC),** tras las dos repeticiones interrumpidas: 4 conferencias más, con 4.280 perfiles, 4.006 mensajes y 4.284 sesiones.
- **Integridad.** [`check-integrity.js`](superpowers/plans/2026-11-28-ws3-security-integrity.md) (rama `test/security-suite`, commit 5fb7bcb) se ejecutó contra esa base con el `.env` de la release y dio **0 violaciones** las dos veces, tras cada limpieza. Su único aviso: el rol de la aplicación no puede leer la tabla antigua `resoluciones`.

## Hallazgos para el backend

- **`notices.list` recorre todos los mensajes de la conferencia.** Filtra por `tipo_aviso`, pero el único índice de `mensajes` es `(conferencia_id, destino_tipo, destino_rol, destino_id, creado_en)`. Las notas de los delegados viven en la misma tabla, así que cada consulta de avisos lee todas las notas de la conferencia, y su coste crece con la sesión. En la ronda local con PGlite fue la consulta más cara: 160 ms de media. Arreglo propuesto, fuera de esta rama: un índice parcial `ON mensajes(conferencia_id, creado_en DESC, id DESC) WHERE tipo_aviso IS NOT NULL`. **Hecho en diciembre (esquema 13), ver abajo.**

## Optimización de diciembre de 2026

Rama `perf/server-capacity`, 3 de diciembre. Primero se midió en local: PC del responsable (Node 24, 20 hilos), servidor en su propio proceso y PGlite en su propio hilo, con la prueba por defecto (5.192 personas en una conferencia de 23 comités, ventana de actividad de 10 s). Antes y después en la misma máquina y con el mismo comando. Después se repitió en LUAX: ver «Resultado en LUAX» más abajo.

### Dónde se iba el tiempo

El perfil de CPU del servidor durante la ventana de actividad (`LOAD_PROFILE_DIR`) daba esto:

- **43 %** en `writev`: una llamada al sistema por cada mensaje y cada destinatario.
- Alrededor del 20 % en la lógica de OpenMUN. Casi todo era aplicar votos, porque cada voto volvía a limpiar y comparar el objeto entero de votos de la sala.
- El resto, en Socket.IO y engine.io: preparar, encolar y leer los mensajes.

Contando las escrituras de la ventana, el 69 % eran **notas** (206.000 de 298.000), por delante del estado del debate (67.000). El motivo: las 20 personas de staff de conferencia siguen los 23 comités, y las notas para moderar se agrupaban cada 50 ms y por comité. Cada una recibía hasta unos 900 mensajes por segundo. Además, cuando varios mensajes esperaban en la cola de una conexión, engine.io los enviaba con una escritura por mensaje.

### Cambios

| Cambio | Dónde | Efecto |
| --- | --- | --- |
| Lo que espera en la cola de una conexión sale en una sola escritura | `src/realtime/transport.js` | En la prueba, 50 mensajes seguidos pasan de 50 escrituras a 1–3 (`test/transport.test.js`) |
| Codificar sin buscar binarios | `src/realtime/transport.js` | El servidor nunca envía binarios; los paquetes quedan idénticos |
| Notas agrupadas cada 250 ms (antes 50), la primera tras un rato de calma al momento | `handlers/committee.js` | Las escrituras de notas bajan de 206.000 a 51.000 |
| Las notas para varios roles se reparten por sala de rol | `handlers/committee.js` | El staff recibe un solo mensaje por ventana, con las pendientes y las aprobadas juntas |
| Presencia agrupada cada 250 ms (antes 100) | `handlers/committee.js` | Avisos de presencia durante la llegada: de 50.900 escrituras a 17.400 |
| Limpiar y comparar solo lo que cambió | `services/committeeState.js`, `realtime/debate.js`, `shared/debate.mjs` | Un voto ya no limpia dos veces los votos de toda la sala; una prueba de propiedades comprueba que el resultado es idéntico |
| Índice parcial de avisos (esquema 13) | `src/db/notices-index.sql` | Con 100.000 notas en la conferencia, leer los avisos pasa de 12 ms a 1,3 ms |

Si una nota cambia de estado mientras su copia anterior espera en la ventana, esa copia sale antes. Así nadie ve el estado nuevo antes que el viejo.

### Resultado en local

| Medida (ventana de actividad) | Antes | Después |
| --- | --- | --- |
| Escrituras a sockets | 298.000 | 142.000 |
| Tiempo de CPU del hilo principal (perfil) | 6,0 s | 3,7 s |
| Bucle de eventos ocupado (4 ejecuciones de cada) | 52–58 % | 35–43 % |
| CPU del proceso, con PGlite | 1,06 núcleos | 0,62–0,74 núcleos |
| Llegada (5.192 entradas): segundos con el servidor ocupado | ~7 s | ~5 s |
| Votar, p95 | 77 ms | 33–61 ms |
| El estado llega a cada pantalla, p95 | 938 ms | 894–969 ms (es la espera de agrupación de 1 s, a propósito) |

Las dos versiones pasan la prueba completa: 0 pérdidas, 0 duplicados y 0 fugas. El preset de dos conferencias (2.140 personas, comités de 105) mejora menos (bucle del 20 % al 16 %), porque la ganancia crece con el tamaño de las salas y con el staff que sigue todos los comités.

Con todo a la vez (`LOAD_ACTIVITY_WINDOW_MS=0`), las dos versiones fallan el límite de votar (unos 2 s de p95) con el bucle de eventos ocupado solo al 24 %. En local, ahí el freno es PGlite, de un solo hilo, que escribe el registro de acciones y las notas. En LUAX, con PostgreSQL real, la ejecución de noviembre mostró lo contrario: el freno era la CPU de Node.

### Producción frente a `mejora/plantillas-comites`, en local (28 de diciembre)

`npm run test:load` (5.192 personas, PGlite), las dos versiones en el mismo PC y alternadas. Las cuatro pasan, y también una quinta ejecución previa de la rama.

| Medida | Producción (`8635b81`) | Rama (`c772b17`) |
| --- | --- | --- |
| Bucle de eventos ocupado | 63 / 64 % | 42 / 64 % |
| CPU del proceso, núcleos | 0,99 / 1,04 | 0,79 / 1,11 |
| Votar, p95 | 130 / 114 ms | 93 / 113 ms |
| Acción de la Mesa, p95 | 225 / 165 ms | 125 / 123 ms |
| El estado llega a cada pantalla, p95 | 1.000 / 943 ms | 910 / 987 ms |

La rama no es más lenta que producción. Las dos salen peor que en la tabla de arriba, así que esa diferencia es del PC de ese día y no de la rama. Aquí no hay red ni PostgreSQL real: no explica por qué votar tardó más contra pruebas el 27 de diciembre.

### Resultado en LUAX

Mismo día, contra `pruebasapi.openmun.app`. «Antes» es la release de producción de ese momento (`8bfb9f4`, Node 20.20.2). «Después» es esta rama en Node 24.14.0, instalado junto al Node del sistema (ver el README del backend). El generador corrió en el PC del responsable, a través de Nginx y TLS, como un usuario real.

**Dos conferencias, 2.140 personas (`npm run test:load:twoconf`).** Las dos versiones pasan.

| Medida | Antes | Después |
| --- | --- | --- |
| CPU del proceso, media / pico | 72,6 % / 96,3 % | 59,9 % / 64,5 % |
| Bucle de eventos, p99 | 164 ms | 51 ms |
| Votar, p95 | 248 ms | 124 ms |
| El voto llega a cada pantalla, p95 | 568 ms | 538 ms |
| Enviar nota, p95 | 257 ms | 640 ms |

La respuesta a enviar una nota empeora en la cola (la mediana mejora, de 113 a 50 ms). Lo más probable es que cada respuesta espere detrás del envío agrupado de 250 ms, que ahora es más grande. Sigue dentro del límite; queda anotado para mirarlo.

**Una conferencia, 5.192 personas (`npm run test:load`).** Las dos versiones fallan, pero por motivos distintos.

| Medida | Antes | Después | Después + espera de 10 s en la base de datos |
| --- | --- | --- | --- |
| Votar, p95 | 13,8 s | 5,0 / 6,1 s | 4,5 s |
| El estado llega a cada pantalla, p95 | 6,5 s | 8,7 / 11,5 s | 10,0 s |
| Desconectados por ping | 92 | 2 / 3 | 2 |
| Errores 500 del servidor | 0 | 0 / 32 | 0 |
| Bucle de eventos, p99 | 513 ms | 323 / 542 ms | 202 ms |
| Peticiones esperando conexión a PostgreSQL, pico | 159 | 0 / 137 | 46 |

Lo que se aprendió de estas ejecuciones:

- **Nginx rechazaba la entrada en masa.** Con `burst=2500`, 2.017 de las 5.192 entradas recibieron 429, porque todo el generador sale de una sola dirección, como un colegio. Las dos versiones se midieron después con `burst=6000` (`deploy/api.nginx.conf`, `deploy/pruebasapi.nginx.conf`).
- **La base de datos fallaba a los 2 s.** En la segunda ejecución de «después», 32 operaciones (`committee.get`, `notices.list`, `checklist.list`…) dieron 500. Esperaban más de 2 s por una de las 20 conexiones, y el cliente `pg` se rendía. La app espera 15 s una respuesta, así que ahora la petición espera hasta 10 s (`src/config/db.js`). En la ejecución siguiente: 0 errores del servidor, con un pico de 46 peticiones en cola.
- **El freno ya no es Node, es la máquina.** Durante la actividad, `top` en LUAX muestra los dos núcleos llenos (0,5 % libre): Nginx usa 60–85 % de un núcleo (TLS y reenvío de websockets), Node 55–80 % y PostgreSQL 25–40 %. Node solo usó un 17 % de media. Antes, el bucle de Node llegaba a 513 ms y se caían 92 personas; ahora, 2. Las esperas de varios segundos vienen de la máquina entera y de la red del generador, que sale por la conexión doméstica con CGNAT.
- **Generar la carga dentro de LUAX no vale para 5.192.** El generador se come los dos núcleos y el servidor recibe 0,44 núcleos. Para 2.140 sí sirvió: antes falla (entrada p95 2,2 s, votar 478 ms, bucle p99 168 ms) y después pasa (votar 100 ms, bucle p99 45 ms). Node 24 frente a Node 20, mismo código: entrar al comité 254 ms frente a 350, votar 91 ms frente a 100.

### Lo que queda

- **Más gente a la vez necesita más máquina.** Con 5.192 personas actuando en los mismos 10 s, LUAX (2 OCPU) llena los dos núcleos entre Nginx, Node y PostgreSQL. Repartir los comités entre varios procesos de Node no ayuda ahí: no quedan núcleos libres. Compensa si LUAX pasa a 4 OCPU o más. Cambiar el tamaño de la máquina es decisión del responsable.
- **Repartida en un minuto**, la prueba de noviembre ya pasaba con 5.192 en Node 20 con el código anterior. No se ha repetido con esta rama.

## Repetición del 27 de diciembre de 2026

Preset de dos conferencias (2.140 personas) contra `pruebas.95c04c24cd17` (rama `mejora/nueva-sesion-manual`, esquema 16, Node 24), dos veces desde el PC del responsable, por wifi. **Es la versión que está en pruebas, no la de producción** (`final.8635b817c802`, esquema 14). CPU y memoria se leyeron por SSH cada 2 s, sin `LOAD_ADMIN_PASSWORD`, así que falta el bucle de eventos.

| Medida | 3 dic, «Después» | 27 dic, pasada 1 (`20261227190046`) | 27 dic, pasada 2 (`20261227190510`) |
| --- | --- | --- | --- |
| Resultado | Pasa | Falla: 6 personas caídas por `ping timeout` | Falla solo por conectar; 0 pérdidas, duplicados y fugas |
| Conectar, p95 (límite 1,5 s) | — | 3.260 ms | 2.665 ms |
| Entrar al comité, p95 | — | 6.638 ms | 1.115 ms |
| Votar, p95 | 124 ms | 376 ms | 411 ms |
| El voto llega a cada pantalla, p95 | 538 ms | 723 ms | 742 ms |
| Enviar nota, p95 | 640 ms | 350 ms | 392 ms |
| CPU de Node en la actividad, media / pico | 60 % / 65 % | 69 % / 85 % | 67 % / 73 % |
| Máquina entera, pico | — | 83 % | 83 % |
| Memoria (RSS), pico | — | 324 MB | 369 MB |

- **La pasada 1 no mide el servidor.** Entrar a los comités tardó 27,5 s con LUAX al 10 % de CPU o menos en 9 de las 14 muestras de ese rato, y tres personas cayeron antes de la actividad: la huella de red mala de «Cómo repetirla contra otra release».
- **Conectar es lento por el camino, no por falta de máquina.** Durante las conexiones, LUAX estaba al 15–37 %. Justo después de la prueba, 11 de 20 conexiones nuevas desde el PC tardaron 1 s de más (lo que espera TCP para repetir un primer paquete perdido), mientras github.com e isonomia.es iban bien; en la ronda siguiente, ninguna. Desde el propio LUAX, 1 ms. Encaja con el CGNAT de la línea, aunque no está demostrado.
- **Votar va unas tres veces más lento que el 3 de diciembre y Node trabaja algo más.** Con esta red no se puede separar cuánto es de la línea y cuánto de la versión nueva. Para saberlo hay que repetirla desde una máquina sin CGNAT, con las dos versiones.
- **Producción**, en la misma máquina, respondió a `/readyz` en 28 ms o menos durante las dos pasadas, sin errores.

Al terminar se borraron las conferencias `load-%` de la base de pruebas: las cuatro de ese día y una del 3 de diciembre que había quedado.
