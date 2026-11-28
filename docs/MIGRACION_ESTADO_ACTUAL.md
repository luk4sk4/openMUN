# Migración de OpenMUN a LUAX: estado actual

Actualizado el 28 de noviembre de 2026 a las 15:15 UTC. Todo OpenMUN corre ya en LUAX (Oracle Cloud, Madrid, 82.70.73.77), sin el proxy de Cloudflare. Falta mover las cuentas de «Guardar en la nube» que siguen en Supabase. La web y la API están en mantenimiento hasta el 5 de diciembre.

Procedimientos detallados: [runbook de la migración](MIGRACION_LUAX.md) y [OpenMUN sin Cloudflare](SIN_CLOUDFLARE.md).

## Qué corre y dónde

| Pieza | Dónde | Estado |
| --- | --- | --- |
| DNS | Cloudflare, solo DNS | `openmun.app`, `www`, `api`, `pruebas`, `pruebasapi` y `supabase`: un `A 82.70.73.77` cada uno, sin proxy |
| TLS | Let's Encrypt `openmun` en LUAX | Renueva `certbot.timer`. Solo TLS 1.2 y 1.3 |
| Nginx | LUAX, [`backend/luax/deploy/`](../backend/luax/deploy/) | 16.384 conexiones por *worker*. Medido: 2.500 *websockets* abiertos a la vez desde fuera |
| API de producción | `api.openmun.app` → PM2 `openmun-backend`, `releases/final.45998b1ff08c`, `127.0.0.1:3005` | Base `openmun`, esquema 8 (incluye la nube). 8 conferencias y 10 comités, los mismos que tras el corte |
| Web de producción | `openmun.app` → `/var/www/openmun.release-beafd12` | *Build* anterior a la fusión: guarda en la nube a través de `supabase.openmun.app`. En mantenimiento |
| Pruebas | `pruebas.openmun.app` (`release-45998b1`) y `pruebasapi` (`pruebas.45998b1ff08c`, `:3007`, base `openmun_pruebas_45998b1ff08c`) | El código de `main` completo, sin página de mantenimiento, con la nube en OpenMUN |
| Backend antiguo | `/home/ubuntu/comites`, PM2 `comites-app` | Detenido desde el corte; SQLite congelado |
| Supabase | Proyecto propio, a través de `supabase.openmun.app` | Solo lo usa la web de producción actual para «Guardar en la nube» |

`main` contiene ya la rama sin Cloudflare y la de la nube. Los tests del backend pasan (94 de 94) y el *build* no nombra ningún host de Cloudflare ni de Supabase. **`main` no está subido a GitHub**; `origin/main` sigue en `ca70f7a`.

## Qué falta

1. **Importar las cuentas de la nube** (pasos 2 a 5 del [runbook](MIGRACION_LUAX.md#orden-del-cambio)). Hace falta la exportación de Supabase, que incluye los hashes de las contraseñas: se ejecuta la consulta del runbook en el editor SQL de Supabase y el JSON va a LUAX con permisos `600`. Después:
   - importar en seco y de verdad, excluyendo `ws1-prueba-proxy-mx0gtykv@internal.app`;
   - publicar la web desde `main` con `scripts/deploy-frontend.sh production` (sigue en mantenimiento) y quitar `https://supabase.openmun.app wss://supabase.openmun.app` de la CSP de `openmun-frontend-headers.conf` en LUAX y en el repositorio;
   - hacer una segunda pasada con `--since` antes de levantar el mantenimiento;
   - retirar el sitio `openmun-supabase` y el registro DNS `supabase`, y pausar el proyecto de Supabase.
2. **Levantar el mantenimiento** (previsto el 5 de diciembre): borrar `/etc/nginx/snippets/openmun-mantenimiento-{api,web}.conf`, `sudo nginx -t`, recargar, poner `MAINTENANCE_DEFAULT = false` en `src/maintenance.js` y publicar con `scripts/deploy-frontend.sh production`.
3. **Subir `main` a GitHub** cuando el responsable lo decida. El *workflow* `matchday.yml` solo se ejecuta desde la rama por defecto.
4. **Retirar lo antiguo** tras un periodo de observación: `comites-app` y `openmun-candidate` en PM2, las releases y bases de pruebas viejas (`openmun_candidatenh8vjgtv`, `openmun_pruebas_4191c3a702ac`, `_6156cc49f917`, `_8fe1a677e9a1`) y `openmun_pre_cutover_20261128t121150z`, guardando antes un `pg_dump`.
5. **Pendiente del plan de resiliencia:** la batería de seguridad ([WS3](superpowers/plans/2026-11-28-ws3-security-integrity.md)). La prueba de carga de dos conferencias desde fuera de LUAX ([WS2](superpowers/plans/2026-11-28-ws2-load-two-conferences.md)) pasa contra pruebas con 2.140 personas. Sus resultados, el índice que le falta a `mensajes` y lo que falta están en [RESULTADOS_CARGA.md](RESULTADOS_CARGA.md). Lo que falta es la hora de rondas, que tiene que lanzarse desde una máquina sin el CGNAT de la línea doméstica. La rama `test/two-conference-load` está pendiente de integrar.
6. **Detalles conocidos:** la política de privacidad sigue diciendo que los datos solo viven en el navegador, y en móvil el botón «Desconectar» del panel de la nube se sale de su tarjeta.

## Volver atrás

- **API de producción.** La release anterior (`final.3026506584b9`) se niega a arrancar con el esquema 8. Mientras `cuentas_nube` esté vacía: `DELETE FROM openmun_schema_versions WHERE version=8` en `openmun` y arrancar esa release con su `ecosystem.config.js`. Si no, restaurar `/home/ubuntu/openmun-backups/pre-schema8.20261128T150859Z.dump` con `pg_restore --clean` con el backend parado.
- **API de pruebas.** `pm2 delete openmun-pruebas-api` y `pm2 start server.js --name openmun-pruebas-api` desde `releases/pruebas.349eeda9ae02`.
- **Web.** `sudo ln -sfnT /var/www/<sitio>.release-<anterior> /var/www/<sitio>`.
- **Nginx.** Copias con fecha en `/home/ubuntu/openMUN/nginx-backups/` (la de `nginx.conf` anterior al cambio de capacidad es `nginx.conf.20261128150448`), `sudo nginx -t` y recargar.
