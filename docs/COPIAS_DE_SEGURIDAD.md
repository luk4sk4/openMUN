# Copias de seguridad de producción

Copia diaria y automática de la base `openmun` y de los documentos subidos a los comités, y cómo volver a ponerlos en marcha.

> **Estado: instalada y activa en LUAX desde el 30 de diciembre de 2026.** La primera copia (`20261230T194941Z`: 22 conferencias, 31 comités, ningún documento subido) se restauró en una base temporal con `backup-drill.sh` y dio `PASS`. La siguiente, cada día a las 04:15 UTC. Sigue en el mismo disco que la base: falta la [copia fuera del servidor](#copia-fuera-del-servidor).

## Qué se guarda y qué no

Cada copia es una carpeta con la fecha en UTC, `/home/ubuntu/openmun-backups/daily/20261227T041500Z/`:

| Archivo | Qué es |
| --- | --- |
| `openmun.dump` | La base entera (`pg_dump -Fc`) |
| `SHA256SUMS` | La huella del volcado, para saber si se ha estropeado |
| `documentos/` | Los archivos de `/home/ubuntu/openMUN/documentos` |

Los archivos tienen permisos 600 y las carpetas 700.

**No se guarda el `.env` de producción, y sin él la copia no basta.** Los códigos, PIN y contraseñas se comprueban con `PIN_PEPPER`: en un servidor nuevo con otro `PIN_PEPPER`, los datos estarían pero nadie podría entrar con su código. No va junto a la copia a propósito, porque quien robara la copia tendría las dos mitades. Hay que guardar una vez el `.env` de la *release* activa en un gestor de contraseñas, y repetirlo si cambia.

Nginx y systemd están versionados en [`backend/luax/deploy/`](../backend/luax/deploy/), y los certificados se vuelven a pedir.

## Cómo funciona

[`openmun-backup.timer`](../backend/luax/deploy/openmun-backup.timer) lanza cada día a las 04:15 UTC (05:15 o 06:15 en España) [`openmun-backup.sh`](../backend/luax/deploy/openmun-backup.sh). Si el servidor estaba apagado a esa hora, la hace al arrancar.

1. Vuelca la base. No bloquea a nadie: `pg_dump` lee una foto fija mientras el servicio sigue.
2. Comprueba el volcado dos veces: `pg_restore --list` y una lectura completa. La segunda hace falta porque `--list` solo lee el índice y da por bueno un volcado con los datos cortados (comprobado en el ensayo; es el [bug 16458 de PostgreSQL](https://www.postgresql.org/message-id/16458-e5b9c1930f71db9b@postgresql.org)).
3. Copia los documentos, después de la base y nunca antes: así cada fila del volcado tiene su archivo. Los que ya estaban en la copia anterior se enlazan (enlace duro) y no ocupan más. Por eso borrar una copia vieja nunca estropea otra.
4. Solo entonces la carpeta recibe su nombre con fecha. **Una carpeta con fecha es siempre una copia completa y comprobada.**
5. Borra las copias de más de 30 días, pero conserva siempre las 7 últimas. Una ejecución que falla no borra ninguna.

Treinta días dan margen para descubrir un borrado por error sin guardar mucho tiempo datos que ya se eliminaron. El volcado de producción ocupa unos 100 KB. Si una copia fuera a dejar menos de 4 GB libres en el disco, no se hace y avisa.

### Si falla

- Al entrar por SSH, la primera pantalla dice `openMUN backup ok: <fecha>` o `openMUN backup FAILED: <qué estaba haciendo>`. También avisa si la última copia tiene más de 26 horas, aunque nada haya fallado: cubre el caso de que el *timer* no se ejecute.
- `systemctl --failed` muestra `openmun-backup.service`, y el detalle está en `journalctl -u openmun-backup`.
- Queda `/home/ubuntu/openmun-backups/daily/FAILED.txt` hasta la siguiente copia buena.

Nada de esto llega al móvil: hay que entrar en el servidor para verlo. El aviso por Telegram va con la [copia fuera del servidor](#copia-fuera-del-servidor).

## Instalar

Desde la raíz del repositorio, con la clave y el servidor de `../ssh/LUAX.bat`, copiar los cuatro archivos a LUAX:

```bash
scp -i <clave> backend/luax/deploy/openmun-backup.* ubuntu@<LUAX>:/tmp/
```

Y en LUAX:

```bash
cd /tmp
sudo install -m 755 openmun-backup.sh /usr/local/bin/openmun-backup
sudo install -m 644 openmun-backup.service openmun-backup.timer /etc/systemd/system/
sudo install -m 755 openmun-backup.motd /etc/update-motd.d/95-openmun-backup
rm openmun-backup.*
sudo systemctl daemon-reload
sudo systemctl start openmun-backup         # la primera copia, ahora
openmun-backup --status                     # openMUN backup ok: …
sudo systemctl enable --now openmun-backup.timer
systemctl list-timers openmun-backup.timer
```

No reinicia nada ni toca PM2, Nginx o la base. Para quitarla: `sudo systemctl disable --now openmun-backup.timer` y borrar esos cuatro archivos; las copias hechas se quedan.

## Uso diario

```bash
openmun-backup --status                     # ¿hay una copia buena y reciente?
sudo systemctl start openmun-backup         # hacer una ahora
journalctl -u openmun-backup -n 20          # qué hizo
```

Con una copia al día se pueden perder hasta 24 horas de trabajo. **El día de una conferencia conviene lanzar una a mano** al terminar cada sesión.

## Restaurar

### Antes de nada: el ensayo

Restaura una copia en una base temporal, comprueba todas las relaciones y la huella de cada documento, y lo borra. No toca `openmun`. Conviene hacerlo una vez al mes y siempre antes de una restauración de verdad. Desde una copia del repositorio en LUAX:

```bash
BACKEND_DIR=/home/ubuntu/openMUN/releases/<release activa> \
  scripts/security/backup-drill.sh --copy /home/ubuntu/openmun-backups/daily/<fecha>
```

Tiene que terminar en `PASS`. Hasta que se publique una *release* posterior al 27 de diciembre, usar el `backend/luax` del repositorio con sus dependencias instaladas: el comprobador anterior da un fallo falso si alguna conferencia ha subido sus normas generales. El comprobador tiene que ser el de la *release* que usa esa base: uno más nuevo espera migraciones que la copia aún no tiene y falla en `schema-version`.

### La base se ha dañado o alguien borró datos

Se pierde todo lo posterior a la copia y la API está parada unos minutos. La base dañada no se borra: se aparta.

```bash
COPIA=/home/ubuntu/openmun-backups/daily/<fecha>
RELEASE=/home/ubuntu/openMUN/releases/<release activa>
AHORA=$(date -u +%Y%m%dt%H%M%Sz)

# 1. La copia está intacta
(cd "$COPIA" && sha256sum -c SHA256SUMS)

# 2. Restaurarla al lado, con el servicio todavía en marcha
docker exec -i openmun-postgres psql -v ON_ERROR_STOP=1 -U openmun_admin -d postgres <<'SQL'
CREATE DATABASE openmun_restaurada OWNER openmun_admin;
REVOKE ALL ON DATABASE openmun_restaurada FROM PUBLIC;
GRANT CONNECT ON DATABASE openmun_restaurada TO openmun_app;
SQL
docker exec -i openmun-postgres pg_restore -U openmun_admin --exit-on-error -d openmun_restaurada < "$COPIA/openmun.dump"
docker exec openmun-postgres psql -U openmun_admin -d openmun_restaurada \
  -c "SELECT count(*) AS conferencias FROM conferencias" -c "SELECT max(version) AS esquema FROM openmun_schema_versions"

# 3. Parar la API y cambiar una base por otra
pm2 stop openmun-backend
docker exec -i openmun-postgres psql -v ON_ERROR_STOP=1 -U openmun_admin -d postgres <<SQL
ALTER DATABASE openmun RENAME TO openmun_danada_$AHORA;
ALTER DATABASE openmun_restaurada RENAME TO openmun;
SQL

# 4. Los documentos de la misma copia. Con cp, nunca con mv: la copia tiene que quedar entera
mv /home/ubuntu/openMUN/documentos /home/ubuntu/openMUN/documentos-danados-$AHORA
cp -a "$COPIA/documentos" /home/ubuntu/openMUN/documentos

# 5. Arrancar y comprobar
pm2 start openmun-backend
curl -fsS http://127.0.0.1:3005/readyz      # {"ready":true}
```

- **La base y los documentos van siempre juntos.** Cada hora el backend borra los archivos que ninguna fila nombra; una fila sin archivo da un 404 al descargarla.
- **La *release* tiene que ser la del esquema de la copia.** Cada una solo arranca con el suyo. Si se publicó una nueva después de la copia, arrancar la anterior, o migrar la base restaurada antes del paso 3.
- **Para volver atrás:** parar la API, deshacer los dos `RENAME` y el `mv`, y arrancar.
- **Cuando todo esté bien,** borrar `openmun_danada_…` y `documentos-danados-…`: contienen datos personales.

### Recuperar solo una conferencia

Hacer los pasos 1 y 2 y consultar en `openmun_restaurada` lo que falta, sin parar nada. No hay un comando que devuelva una sola conferencia: las filas se pasan a mano, tabla por tabla, y la base temporal se borra al terminar.

### LUAX ha desaparecido

Solo es posible con una copia fuera del servidor y el `.env` guardado aparte.

1. En un Ubuntu nuevo, instalar Docker, Node 24, PM2 y Nginx, y levantar PostgreSQL con [`docker-compose.yml`](../backend/luax/docker-compose.yml).
2. Crear el rol de la aplicación **antes** de restaurar, con la contraseña del `.env` guardado (`DB_PASSWORD`): `CREATE ROLE openmun_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;` y `\password openmun_app`. Los volcados no incluyen los roles, y sin él `pg_restore` se detiene.
3. Restaurar como arriba, creando directamente la base `openmun`, y copiar `documentos/`.
4. Desplegar la *release* con el mismo `.env` (el mismo `PIN_PEPPER`) según el [README del backend](../backend/luax/README.md), publicar la web con `scripts/deploy-frontend.sh`, instalar Nginx y pedir los certificados ([SIN_CLOUDFLARE.md](SIN_CLOUDFLARE.md)).
5. Cambiar los registros DNS a la IP nueva.

## Copia fuera del servidor

Las copias diarias están en el mismo disco que la base. Cubren un borrado por error, una migración que sale mal o una base corrupta, pero **no** que se pierda el disco, el servidor o la cuenta de Oracle. Falta decidir una de estas opciones; ninguna está contratada ni activada.

| Opción | A favor | En contra | Coste |
| --- | --- | --- | --- |
| **A. El portátil de casa recoge la última copia cada día** (recomendada) | Otro lugar y otro proveedor. Es equipo propio, como dice la política de privacidad. LUAX no tiene ninguna clave del portátil, así que quien entre en LUAX no puede borrar esas copias. La Centralita, que vive ahí, puede avisar por Telegram si falta una | Tiene que estar encendido. Hay que crear una clave SSH que solo sirva para leer las copias | 0 € |
| **B. Copias del disco de Oracle** | Se activan desde la consola y guardan el servidor entero, `.env` incluido | Misma cuenta y mismo proveedor: si Oracle cierra la cuenta, se pierde todo a la vez. Sirve de complemento | Hasta 5 copias en la capa gratuita, según [Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm) |
| **C. Almacenamiento externo cifrado** (Backblaze B2 en Ámsterdam, por ejemplo) | Profesional, siempre encendido, y puede impedir que se borren las copias durante un plazo | Cuenta y tarjeta. Obliga a cambiar la política de privacidad, que hoy dice «no en servicios en la nube de terceros» | 6,95 $ por TB y mes según [Backblaze](https://www.backblaze.com/cloud-storage/pricing): céntimos con este tamaño |
| **D. Google Drive cifrado con rclone**, como Lovves | Ya está montado para otro proyecto | La política de privacidad dice expresamente que no se usa Google | 0 € |

La recomendación es A, con B como segunda red si la capa gratuita de la cuenta lo permite. Fuera del servidor conviene la misma retención de 30 días.

## Pendiente

- Guardar el `.env` de la *release* activa en un gestor de contraseñas.
- Decidir la copia fuera del servidor.
- Publicar en producción la frase de la política de privacidad sobre estos 30 días: está en pruebas desde el 30 de diciembre. Si cambia `KEEP_DAYS`, cambiarla también (lo comprueba `scripts/legal-pages.test.mjs`).

## Pruebas

- [`backup.test.js`](../backend/luax/test/backup.test.js) entra en `npm run verify`: contenido y permisos de la copia, enlaces entre copias, retención, y los cinco fallos (volcado que falla, volcado cortado, base vacía, carpeta de documentos ausente y disco lleno), con un `docker` simulado.
- **Ensayo real en LUAX, 27 de diciembre de 2026**, con la base de pruebas `openmun_pruebas_aef5a11dabe2` y sus documentos, solo en lectura, y un PostgreSQL 16 desechable como destino:

| Comprobación | Resultado |
| --- | --- |
| Dos copias seguidas, la segunda con el usuario y el aislamiento de systemd | Volcado de 835 KB; 8 documentos, 0 nuevos en la segunda. Dentro del aislamiento, los documentos, las *releases* y Nginx son de solo lectura |
| Volcado sin sus últimos 2 KB | `--list` lo acepta; la lectura completa lo rechaza |
| `backup-drill.sh --copy` | **PASS** (restaurar tarda 1 s): 12 conferencias, 37 comités, 5.200 perfiles, 4.614 mensajes, 0 violaciones |
| Lo mismo con 4 *bytes* cambiados en un documento | Falla y señala el documento (`sha256`) |
| Vaciar `conferencias` y seguir los pasos de arriba | De 0 a 12 conferencias, esquema 14, y el backend arranca sobre la base restaurada: `{"ready":true}` |
