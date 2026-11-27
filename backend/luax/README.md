# Backend nuevo de OpenMUN para LUAX

Copia versionable del backend nuevo. El proceso de LUAX y el frontend legado se gestionan por separado. El contrato de sesión y el estado de debate en servidor requieren integrar y probar el cliente antes del corte. Véase el [runbook](../../docs/MIGRACION_LUAX.md).

## Candidato de migración integral (esquema 4)

Aplicar `src/db/app-grants.sql` con el rol operador después de migrar el esquema. El manifiesto incluye las columnas nuevas, edición de metadatos, eliminación de comités y reintentos de mensajería. No concede DDL ni acceso al esquema `legacy_import`.

Organización, staff, Mesa y delegaciones usan un único canal: después de iniciar sesión, todo es una petición `rpc` por Socket.IO (véase [Contrato de acceso](#contrato-de-acceso)). La migración 6 añade perfiles individuales, sesiones guardadas en PostgreSQL y la conferencia solo con perfiles.

El checklist admite organización y staff; staff lee tareas globales y propias, y modifica únicamente las de su comité. Los avisos internos y las notas se guardan en PostgreSQL con destinatarios comprobados en servidor. La interfaz espera el ack antes de confirmar el envío de una nota.

El respaldo JSON de conferencia 2.1 incluye el historial de cada comité en `tablas.comites[].mensajes`, con las anotaciones de Mesa y su puntuación. Los avisos enviados desde la mensajería de conferencia quedan fuera. La organización puede exportar y restaurar el historial mediante `/api/comites/:id/historial-respaldo`. La migración 5 añade `mensajes.backup_id` para deduplicar restauraciones por comité. Se conservan las fechas originales y se sigue aplicando la retención de un mes.

Para repetir el ensayo real desde Windows, ejecutar `scripts/test-luax-postgres.ps1` desde la raíz. Crea un PostgreSQL 16 desechable en LUAX, prueba la API con un rol sin DDL e importa dos veces una copia SQLite coherente. Conserva el respaldo privado del ensayo en LUAX y elimina el contenedor; no cambia la producción.

## Preparación y roles

1. En ensayo, preparar un PostgreSQL 16 aislado. En LUAX, tomar los respaldos del runbook, congelar el backend durante la migración y usar su base dedicada en el puerto 5433.
2. Mantener `MIGRATION_DB_USER` y `MIGRATION_DB_PASSWORD` en la sesión privada de operación. El rol existente `openmun_admin` puede ejecutar la migración inicial y administrar el esquema. La aplicación debe usar un rol de login dedicado sin propiedad de los objetos. Generar contraseñas distintas y dos secretos aleatorios independientes de al menos 32 bytes para `PIN_PEPPER` y `BOOTSTRAP_TOKEN`. Evitar pasarlos por argumentos de comandos.
3. Ejecutar `npm ci` y `npm run migrate` desde este directorio. La migración adopta el esquema previo, amplía los campos de credenciales, convierte cualquier PIN en claro en un verificador y registra la versión de forma transaccional. Usar el mismo pepper en la migración y la aplicación.
4. Como operador de PostgreSQL, crear un rol de login dedicado sin propiedad de los objetos y concederle exactamente los permisos de [`src/db/app-grants.sql`](src/db/app-grants.sql), la única lista de permisos de la aplicación. Si el rol ya existe, revisar privilegios y propiedad antes de reutilizarlo.

```sql
CREATE ROLE openmun_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
\password openmun_app
GRANT CONNECT ON DATABASE openmun TO openmun_app;
\i src/db/app-grants.sql
```

5. Configurar el entorno de ejecución a partir de `.env.example` con las credenciales de `openmun_app` y sin las del operador. Configurar `ALLOWED_ORIGINS` con orígenes exactos, separados por comas. En producción, detrás de Nginx, `TRUST_LOCAL_PROXY=true` es obligatorio ([`deploy/cutover.sh`](deploy/cutover.sh) lo escribe en el `.env` de la release): Nginx debe ser el único punto de acceso y sustituir la cabecera con `proxy_set_header X-Forwarded-For $remote_addr;` tras resolver la IP real de Cloudflare. Sin esa variable todas las peticiones llegan desde `127.0.0.1` y comparten un único cupo de intentos fallidos, de modo que unos pocos errores bloquean el acceso de toda la sede; el proceso lo avisa en el log al ver `X-Forwarded-For` sin la variable. PM2 fija `HOST=127.0.0.1`. Verificar localmente `curl -fsS http://127.0.0.1:3005/readyz` y que `ss -ltnp` muestra loopback. Repetir la comprobación externa desde una red independiente.
6. Para rotar PIN, detener el proceso nuevo y preparar en el gestor de secretos una lista JSON con entradas `{ "target": "admin|access|chair", "id": "id-de-recurso", "pin": "nuevo-pin" }`. Usar un valor real para `target`; `null` retira solo un PIN opcional. Cargarla por entrada estándar con `node src/db/rotate-pins.js` bajo las credenciales de operación. Entregar las credenciales nuevas por el canal autorizado. Si cambia el pepper, la lista debe cubrir todos los PIN activos; los verificadores previos no se pueden recalcular sin sus PIN. Las sesiones se guardan en PostgreSQL y sobreviven a un reinicio, así que el script borra en la misma transacción las abiertas con el PIN anterior: con `chair`, las de Mesa de ese comité; con `access`, las de observador y delegación de la conferencia; con `admin`, las de organización de la conferencia. Las sesiones de perfil se conservan. El script informa de cuántas sesiones cerró. Con el proceso detenido nadie conserva una sesión antigua en memoria; al arrancarlo solo carga las que quedan.
7. Rotar las contraseñas PostgreSQL expuestas en el servidor mediante `\password` en `psql` y actualizar los secretos de Compose, de la app y del operador según corresponda. Cambiar la variable de Compose por sí solo no cambia la contraseña de un volumen ya inicializado. Verificar conexiones del operador y de la app y que esta última carece de privilegios DDL.

## Contrato de acceso

Explicación para todo el equipo, sin detalles técnicos: [Cómo se comunica OpenMUN en vivo](../../docs/COMUNICACION_EN_VIVO.md).

**Iniciar sesión (HTTP).** Cada ruta devuelve `{ token, expiresAt, conferenceId, committeeId, role, userId, profileId?, country?, name? }`:

- `POST /api/acceso` con `{ codigo }`: código personal de un perfil. El rol, el comité y la delegación salen del perfil.
- `POST /api/conferencias/registro` con `{ id, nombre, pin_admin, pin_acceso?, email_admin?, comite? }` crea una conferencia y abre la sesión de organización (201). Una sala rápida envía su único comité en `comite: { id, nombre, pin_mesa?, datos_json? }` (los campos de `committee.create`): conferencia y comité se crean en una sola sentencia y la respuesta añade `comiteId`. Si el código ya existe responde 409 con «Ese código de sala ya está en uso» (con `comite`) o «Ese código de conferencia ya está en uso»; en ningún caso queda una conferencia a medias. El flujo en dos pasos (registro y después `committee.create`) sigue funcionando. `POST /api/conferencias` (alta de despliegue) exige `Authorization: Bearer <BOOTSTRAP_TOKEN>`; mantener ese secreto fuera del frontend.
- PIN compartidos: `POST /api/conferencias/:id/acceso` (`role: "org"` u `"observer"`), `POST /api/comites/:id/acceso` (Mesa) y `POST /api/comites/:id/participantes` (staff, secretaría, backroom con su contraseña; delegación con el PIN de acceso). Con `solo_perfiles` activo responden 403, salvo el PIN de organización.
- PIN nuevos: el de Mesa tiene al menos 6 caracteres y el de organización al menos 8, al registrar, crear o editar un comité, cambiar el PIN de organización y rotarlos con `rotate-pins.js`. Si no, la respuesta es 400 con «El PIN de Mesa debe tener al menos 6 caracteres» o «El PIN de organización debe tener al menos 8 caracteres». Los PIN guardados antes siguen funcionando. Solo la organización cambia el PIN de Mesa: `committee.update` con `pin_mesa` desde una Mesa responde 403 «Solo la organización puede cambiar el PIN de Mesa». Los errores HTTP provocados a propósito devuelven su motivo en `error`.

Las sesiones duran ocho horas, se guardan en `sesiones` y sobreviven a un reinicio. Solo los intentos fallidos cuentan para el límite de acceso, así que una sede detrás de una sola dirección puede entrar a la vez. Por minuto y dirección: 30 fallos en un mismo PIN y 120 entre todos; cuando un PIN acumula 60 fallos desde cualquier dirección, solo se bloquean las direcciones que fallaron en él. Los códigos personales no se pueden adivinar y solo cuentan por dirección (120 fallos). El registro de conferencias tiene su propio cupo de 30 por dirección. Al superar un límite la respuesta es 429 con «Espera un minuto y vuelve a intentarlo».

El servidor guarda como mucho 60.000 sesiones, también al arrancar. Cuando se llena cierra primero las de observador y delegación anónimas (sin perfil) que no tienen conexión abierta, empezando por las renovadas hace más tiempo, y solo después las anónimas conectadas. Nunca cierra sesiones de organización, Mesa, staff, secretaría, backroom ni perfiles; si no queda ninguna que cerrar, responde 503. No hay límite de inicios de sesión correctos por dirección, porque una sede entera comparte una.

**Todo lo demás (Socket.IO).** Conectar con `auth: { token }` y enviar `rpc` con `{ action, payload }`; la respuesta es `{ ok: true, data }` o `{ ok: false, status, error }`. Las acciones y los roles que las permiten están en [`src/services/policy.js`](src/services/policy.js), la tabla única de permisos. Las acciones de comité llevan `comiteId`: una sesión de comité solo alcanza el suyo; organización y staff sin comité alcanzan todos los de su conferencia. Las acciones en vivo exigen `committee.join` antes.

- Conferencia: `conference.summary`, `conference.update` (incluye `solo_perfiles`), `committee.create|get|update|delete|credentials|session`, `notices.*`, `checklist.*`, `speakerNotes.*`.
- Perfiles (solo organización): `profiles.list|create|import|update|revoke|rotate`. El código se muestra solo al crear o rotar; la base guarda su HMAC. Cambiar rol, comité o país de un perfil cierra sus sesiones.
- Comité en vivo: `committee.join` devuelve estado, historial visible, avisos y conectados. El servidor guarda el estado del debate de cada comité y es el único que lo cambia: Mesas, secretaría y organización envían acciones (`SESSION_ACTION` con `{ action, payload, id }`, `UPDATE_ROOM_SETTINGS`, `PROCESS_SPEAKING_REQUEST`) y las delegaciones votan, piden la palabra y proponen enmiendas (`CAST_VOTE`, `REQUEST_SPEAKING`, `SUBMIT_AMENDMENT`). Cada acción se aplica con las reglas compartidas de [`src/shared/debate.mjs`](src/shared/debate.mjs), que el navegador también usa para mostrar el cambio al instante, y se guarda cada 3 s. Hasta cuatro Mesas (o cualquier número) trabajan a la vez y la sala sigue funcionando sin ninguna conectada. `committee.command` recibe los mensajes tipados del cliente (`commands` en `policy.js`); votos, turnos y enmiendas llevan la delegación de la sesión, no la del mensaje. El registro de intervenciones y el histórico de mociones se guardan con el estado privado y solo llegan a Mesa y organización.

Envíos del servidor: `conf-event` (avisos, checklist, comités, perfiles), `luax-message` (notas, avisos de sala, `PEERS_CHANGED` cada 100 ms y `BATCH` con notas agrupadas hasta 50 ms), y `luax-state` (`{ from, revision, steps, ids }`: los cambios de las revisiones `from` a `revision`, en `steps` como `[revisión, operaciones]` con operaciones `[ruta, valor]` o `[ruta]` para borrar; quien ya tiene una revisión la salta. En ráfagas se agrupan con una pausa de 4 ms por persona en la sala, entre 50 ms y 1 s. Tras una importación llega `{ revision, state }`). Cada envío va solo a quien puede verlo.

## Verificación

- `npm test`: pruebas unitarias, la [matriz de seguridad](test/security.test.js) (cada acción para cada rol y alcance, fugas en envíos, revocación, modo solo perfiles, reinicio) y el ensayo de PostgreSQL con el rol `openmun_app` sin DDL. Usan PostgreSQL real compilado a WASM (PGlite), sin Docker.
- `npm run test:load`: 5.192 personas (23 comités de 200 delegaciones, 20 staff y 4 Mesas, más 20 de organización y 20 de staff global) entran a la vez y, en 10 s, todas votan y envían una nota que staff modera. Exige que nadie se desconecte, que cada persona reciba exactamente lo que le corresponde y p95 ≤ 1,5 s en acciones en vivo y ≤ 3 s en las guardadas. `LOAD_DATABASE_URL` lo ejecuta contra PostgreSQL 16; `LOAD_ACTIVITY_WINDOW_MS=0` lo lanza todo en el mismo instante.
- `node scripts/dev.js` arranca el backend en `127.0.0.1:3005` con una base en memoria para probar el frontend con `VITE_LUAX_API_URL=http://127.0.0.1:3005`.
- Para el ensayo real en LUAX, `scripts/test-luax-postgres.ps1` desde la raíz ejecuta `test/postgres.test.js` contra un PostgreSQL 16 desechable con `RUN_POSTGRES_TESTS=1`.

Un único proceso atiende todo: no habilitar clúster ni réplicas, porque el estado en vivo de cada comité está en memoria. Requiere Node.js 22.12 o posterior, que carga el módulo ESM de reglas compartidas con `require()`. Escalar más allá de un núcleo requiere repartir comités entre procesos.

[Scrypt en Node.js](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback) · [Autenticación de Socket.IO](https://socket.io/docs/v4/middlewares/) · [CORS y WebSocket en Socket.IO](https://socket.io/docs/v4/handling-cors/)
