# Batería de seguridad e integridad: resultados

Primera ejecución: 28 de noviembre de 2026, rama `test/security-suite` ([plan WS3](superpowers/plans/2026-11-28-ws3-security-integrity.md)). Todas las pruebas activas se hicieron contra **pruebas** (`pruebas.openmun.app`, `pruebasapi.openmun.app`, base `openmun_pruebas_45998b1ff08c`). Producción está en mantenimiento y no se ha tocado: su comprobación de integridad, su simulacro de copia y su escaneo de superficie esperan el visto bueno del responsable.

## Cómo se ejecuta cada capa

| Capa | Orden | Dónde |
| --- | --- | --- |
| Permisos, fugas entre conferencias, entradas hostiles, integridad, memoria | `npm test` en `backend/luax` (`FUZZ_RUNS=200` para el barrido completo del *fuzzing*) | Cualquier equipo |
| Escrituras confirmadas tras un `SIGKILL` | `DATABASE_URL=postgresql://…/<base desechable> node --test test/crash.test.js` | Con un PostgreSQL de usar y tirar (sin él se salta) |
| Secretos en todo el historial y avisos de dependencias | `scripts/security/scan-repo.sh` | Equipo con Docker (o `gitleaks` 8.21.2) y npm |
| Invariantes de una base real | `node scripts/check-integrity.js --env <release>/.env` | LUAX, solo lectura |
| Restaurar una copia y comprobarla | `scripts/security/backup-drill.sh <base> [--documents <dir>]`, o `--copy <carpeta>` para una [copia diaria](COPIAS_DE_SEGURIDAD.md) guardada | LUAX |
| Superficie expuesta | `LUAX_SSH="-i <clave> ubuntu@82.70.73.77" scripts/security/scan-surface.sh pruebas` | **Fuera** de LUAX (los contenedores de testssl y ZAP se lanzan en LUAX por SSH) |

## Resultados del 28 de noviembre

| Prueba | Resultado |
| --- | --- |
| `npm test` (`backend/luax`) | 110 pruebas: 109 pasan y 1 se salta (la del `SIGKILL`, que necesita PostgreSQL; pasa en la base desechable de LUAX) |
| *Fuzzing* completo, `FUZZ_RUNS=200` | Pasa: unas 93.000 llamadas (cada acción, orden de comité y acción de debate, con cada rol) y las rutas HTTP |
| `scan-repo.sh` | **PASS**: ningún secreto fuera de la lista revisada en 316 *commits* de 69 referencias; ningún aviso alto o crítico en la raíz ni en `backend/luax` |
| `check-integrity.js` en la base de pruebas | 0 violaciones (6 conferencias, 24 comités, 2.140 perfiles, 2.144 sesiones, 2.006 mensajes de las pruebas de carga) |
| `backup-drill.sh openmun_pruebas_45998b1ff08c --documents …` | **PASS**: volcado de 532 KB, 12 tablas con el mismo número de filas, 0 violaciones |
| `crash.test.js` en una base desechable de LUAX | Antes del registro de acciones: se perdieron las 6 últimas de 300 escrituras confirmadas. Con él (esquema 9), tres ejecuciones seguidas: **0 perdidas**; cada reinicio volvió a aplicar las 7 u 8 acciones que el proceso muerto había registrado sin instantánea |
| `scan-surface.sh pruebas` | 1 fallo: la API aún sin HSTS ni CSP (corregido en esta rama, falta desplegarlo). Todo lo demás pasa |

Detalle del escaneo de superficie de pruebas (desde fuera de LUAX):

| Comprobación | Resultado |
| --- | --- |
| Puertos TCP abiertos en 82.70.73.77 (los 65.535) | Solo 22 y 443 |
| TLS de `pruebas.openmun.app` (testssl.sh 3.2) | Sin hallazgos HIGH ni CRITICAL. SSLv2, SSLv3, TLS 1.0 y 1.1 no se ofrecen; TLS 1.2 y 1.3 sí. Un MEDIUM: BREACH (compresión HTTP; la web es estática y no refleja secretos) |
| TLS de `pruebasapi.openmun.app` | Sin hallazgos HIGH ni CRITICAL ni MEDIUM. Mismos protocolos |
| Cabeceras de la web | CSP, HSTS (`preload`) y `nosniff` |
| Cabeceras de la API | **Falta** HSTS y CSP en la *release* desplegada (`nosniff` sí); corregido en esta rama |
| CORS con `Origin: https://evil.example` | Sin `Access-Control-Allow-Origin` (la API responde 403) |
| SSH (`sshd -T`) | `passwordauthentication no`, `kbdinteractiveauthentication no`, `permitrootlogin without-password` |
| ZAP 2.15.0, línea base de `pruebas.openmun.app` | 0 altos, 5 medios, 1 bajo, 4 informativos |

Avisos medios de ZAP, todos de la CSP y de recursos externos de la web (fichero `openmun-frontend-headers.conf`): directiva comodín (`img-src https:`), `unsafe-inline` en `script-src` y `style-src`, y falta de integridad de subrecurso (SRI) en 7 recursos externos. El quinto es el propio ZAP, que avisa de que hay una versión más nueva. El bajo son marcas de tiempo Unix en los ficheros del *build*.

## Coste del registro de acciones

Cada voto o acción de la Mesa espera ahora a su `INSERT` antes de confirmarse. Las acciones del mismo instante comparten uno.

**PostgreSQL real** (LUAX, base desechable, misma máquina para el código anterior y el nuevo; 100 delegaciones votando a la vez, diez veces, y una Mesa enviando 300 acciones de una en una):

| Código | Confirmación de un voto, p50 / p95 | Acción de la Mesa sola, p95 |
| --- | --- | --- |
| Antes (sin registro) | 23 / 53, 29 / 68, 24 / 51 ms | 2, 1, 2 ms |
| Con registro | 57 / 224, 43 / 84, 46 / 114 ms | 16, 7, 4 ms |

**Prueba de carga completa** (`npm run test:load`, 5.192 personas en 23 comités; base PGlite en su propio hilo, en este PC). Durante la fase de actividad el registro añade 131 sentencias `INSERT` (unas 7 a 9 por segundo) con las 7.820 acciones de la ventana (unas 60 por sentencia). PGlite ejecuta todas las sentencias de una en una, así que cada confirmación espera además detrás de las instantáneas (211 ms de media cada una):

| Medida | Antes | Con registro |
| --- | --- | --- |
| `command:CAST_VOTE` p95 | 800 ms | 1.968 ms |
| `command:SESSION_ACTION` p95 | 708 ms | 1.000 ms |
| `command:REQUEST_SPEAKING` p95 | 774 ms | 1.989 ms |
| `delivery:vote` p95 (el voto llega a la sala) | 1.737 ms | 1.985 ms |
| Escrituras de instantánea en la actividad | 115 | 138 |

En este PC la prueba ya fallaba antes por `delivery:state` (1.608 ms frente al límite de 1.500). Con el registro, la confirmación de un voto también pasa el límite de 1,5 s, pero solo con PGlite. En PostgreSQL, el registro y las instantáneas van por conexiones distintas y el coste medido es de decenas de milisegundos. La cifra que vale es la de WS2 sobre la *build* integrada en pruebas.

## Fallos encontrados y corregidos en esta rama

Cada uno tiene su prueba, que fallaba antes del arreglo.

1. **Las sesiones no se podían renovar en LUAX.** `app-grants.sql` daba al rol de la aplicación permiso para cambiar solo `pais` en `sesiones`, y la renovación cambia `expira_en`. Cada renovación fallaba (42501) y se reintentaba en silencio; a las 8 horas de conexión todo el mundo habría quedado fuera en mitad de la jornada. Prueba: el ensayo de PostgreSQL (`postgres.test.js`) renueva sesiones con el rol de la aplicación y falla si cualquier sentencia se rechaza por falta de permiso. **Falta aplicarlo en LUAX** (ver pendientes).
2. **Cambiar el PIN de organización con el que uno entró parecía un error.** El servidor cerraba la conexión antes de responder: el PIN cambiaba, pero el navegador solo veía una conexión perdida y no volvía a entrar con el nuevo. Ahora la conexión de una sesión revocada se cierra justo después de la respuesta en curso (`security.test.js`).
3. **Crear un comité con un código que ya usa otra conferencia respondía 500** («No se pudo completar la operación»), y la diferencia de respuesta revelaba que el código existía en otra conferencia. Ahora responde 409 «Ese código de comité ya está en uso» (`tenancy.test.js`).
4. **Una petición anidada miles de niveles tumbaba la operación con un 500** (desbordamiento de pila en `JSON.stringify`): órdenes de comité, importaciones y la sala rápida del registro. Las peticiones de más de 64 niveles se rechazan ahora con 400 antes de que ningún manejador las lea (`fuzz.test.js`).
5. **`notices.create` con un `comite_id` que no es texto respondía 500.** Se comprueba el tipo antes de buscarlo (`fuzz.test.js`).
6. **La API no enviaba HSTS ni CSP.** La HSTS de la web (`includeSubDomains`) no cubre `pruebasapi`/`api`, que tienen otro nombre. Toda respuesta de la API lleva ahora HSTS de un año y `default-src 'none'; frame-ancestors 'none'` (`server.test.js`). Llega a LUAX con la próxima *release* del backend.
7. **Votos y acciones de la Mesa confirmados que se perdían si el proceso moría de golpe.** Se confirmaban al aplicarse en memoria, con la instantánea del estado escrita hasta 3 s después: un `SIGKILL` justo tras 300 confirmaciones perdió las 6 últimas. Ahora cada acción se escribe antes de confirmarla en el registro `acciones_debate` (esquema 9, solo añade una tabla; todas las del mismo instante en un único `INSERT`), que se vuelve a aplicar al cargar el comité y al arrancar. Si esa escritura falla, la respuesta es un error, nunca un «hecho» (`crash.test.js`, `debate-log.test.js`). Funcionamiento, despliegue y vuelta atrás en el [README del backend](../backend/luax/README.md#registro-de-acciones-del-debate-esquema-9). Coste medido más abajo.
8. **El inicio de sesión del panel de administración respondía 500** con una contraseña que no es texto (un objeto cuyo `toString` no es una función). Lo encontró el *fuzzing* de las rutas HTTP de forma intermitente; ahora es un 401 y el caso queda fijo en `fuzz.test.js`.
9. **Avisos altos en dependencias de la web**: `@xmldom/xmldom` 0.8.15 y `dompurify` 3.5.0 dentro de su rango, y `xlsx` pasa del 0.18.5 de npm (contaminación de prototipo y ReDoS, sin arreglo en npm) al 0.20.3 oficial de SheetJS. Comprobado en el navegador: el importador de perfiles lee CSV con acentos e importa.

## Pendiente

1. **Dar el permiso de renovación en LUAX** (como `openmun_admin`, en `openmun` y en `openmun_pruebas_45998b1ff08c`; en producción, con el visto bueno del responsable):
   `GRANT UPDATE (pais,expira_en) ON sesiones TO openmun_app;`
   o volver a aplicar `backend/luax/src/db/app-grants.sql`. Hasta entonces, quien pase 8 horas conectado se queda sin sesión.
2. **Medir el registro de acciones sobre PostgreSQL con carga completa.** Ver «Coste del registro de acciones»: la prueba de carga local usa PGlite, que ejecuta las sentencias de una en una, y ahí la confirmación de un voto pasa de 0,8 s a 2 s en el percentil 95. WS2 repite su prueba sobre la *build* integrada en pruebas.
3. **El PIN fallido cuesta un `scrypt` entero** en los 4 hilos de Node. Muchas direcciones probando a la vez pueden poner en cola los primeros inicios de sesión legítimos y la entrada/salida de archivos. Los límites actuales (por dirección, por ámbito y los de Nginx) lo frenan, pero no lo acotan.
4. **El limitador de inicios de sesión deja de contar claves nuevas cuando su tabla está llena** (100.000 claves por minuto): está documentado y evita bloquear a todo un lugar, pero quien llene la tabla podría probar PIN sin contar el resto de ese minuto. Exige decenas de miles de direcciones distintas en un mismo minuto.
5. **La base `app-db` de otra aplicación** está publicada en `0.0.0.0:5432`. Docker la reenvía desde cualquier interfaz (la regla `DNAT` salta la cadena `INPUT`) y `DOCKER-USER` está vacía, así que solo la lista de seguridad de Oracle Cloud la aísla de internet (el escaneo de puertos la ve cerrada y LUAX no tiene IPv6 pública). No se ha tocado: conviene publicarla en `127.0.0.1` o filtrarla en `DOCKER-USER`.
6. **Claves de navegador en el historial público** (revisadas, en `.gitleaksignore`): la clave publicable de Supabase del antiguo guardado en la nube y el *token* del contador de Cloudflare Web Analytics. Ninguna da acceso de servidor; la de Supabase muere al pausar el proyecto.
7. **Avisos medios de ZAP en la web**: ver la tabla del escaneo de superficie. Ninguno alto.
8. **Producción**: `check-integrity.js`, `backup-drill.sh openmun` y `scan-surface.sh production`, con el visto bueno del responsable.
