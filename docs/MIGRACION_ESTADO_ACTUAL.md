# Migración de OpenMUN a LUAX: estado actual

Actualizado el 28 de noviembre de 2026 a las 23:50 UTC. Todo OpenMUN corre ya en LUAX (Oracle Cloud, Madrid, 82.70.73.77), sin el proxy de Cloudflare. Falta mover las cuentas de «Guardar en la nube» que siguen en Supabase. La web y la API están en mantenimiento hasta el 5 de diciembre.

Procedimientos detallados: [runbook de la migración](MIGRACION_LUAX.md) y [OpenMUN sin Cloudflare](SIN_CLOUDFLARE.md).

## Qué corre y dónde

| Pieza | Dónde | Estado |
| --- | --- | --- |
| DNS | Cloudflare, solo DNS | `openmun.app`, `www`, `api`, `pruebas`, `pruebasapi` y `supabase`: un `A 82.70.73.77` cada uno, sin proxy |
| TLS | Let's Encrypt `openmun` en LUAX | Renueva `certbot.timer`. Solo TLS 1.2 y 1.3 |
| Nginx | LUAX, [`backend/luax/deploy/`](../backend/luax/deploy/) | 16.384 conexiones por *worker*. Medido: 2.500 *websockets* abiertos a la vez desde fuera |
| API de producción | `api.openmun.app` → PM2 `openmun-backend`, `releases/final.457d3165f60d`, `127.0.0.1:3005` | Base `openmun`, esquema 9: la nube y el registro de acciones del debate. 8 conferencias y 10 comités, los mismos que tras el corte. Integridad: 0 violaciones |
| Web de producción | `openmun.app` → `/var/www/openmun.release-beafd12` | *Build* anterior a la fusión: guarda en la nube a través de `supabase.openmun.app`. En mantenimiento |
| Pruebas | `pruebas.openmun.app` (`release-457d316`) y `pruebasapi` (`pruebas.457d3165f60d`, `:3007`, base `openmun_pruebas_457d3165f60d`) | `main` con la carga y la seguridad integradas: esquema 9 (registro de acciones del debate), sin página de mantenimiento, con la nube en OpenMUN |
| Backend antiguo | `/home/ubuntu/comites`, PM2 `comites-app` | Detenido desde el corte; SQLite congelado |
| Supabase | Proyecto propio, a través de `supabase.openmun.app` | Solo lo usa la web de producción actual para «Guardar en la nube» |

`main` contiene ya la rama sin Cloudflare, la de la nube, la prueba de carga (WS2) y la batería de seguridad (WS3). Los tests del backend pasan (113, más 1 que necesita PostgreSQL real) y el *build* no nombra ningún host de Cloudflare ni de Supabase. **`main` no está subido a GitHub**; `origin/main` sigue en `ca70f7a`.

## Qué falta

1. **Importar las cuentas de la nube** (pasos 2 a 5 del [runbook](MIGRACION_LUAX.md#orden-del-cambio)). Hace falta la exportación de Supabase, que incluye los hashes de las contraseñas: se ejecuta la consulta del runbook en el editor SQL de Supabase y el JSON va a LUAX con permisos `600`. Después:
   - importar en seco y de verdad, excluyendo `ws1-prueba-proxy-mx0gtykv@internal.app`;
   - publicar la web desde `main` con `scripts/deploy-frontend.sh production` (sigue en mantenimiento) y quitar `https://supabase.openmun.app wss://supabase.openmun.app` de la CSP de `openmun-frontend-headers.conf` en LUAX y en el repositorio;
   - hacer una segunda pasada con `--since` antes de levantar el mantenimiento;
   - retirar el sitio `openmun-supabase` y el registro DNS `supabase`, y pausar el proyecto de Supabase.
2. **Levantar el mantenimiento** (previsto el 5 de diciembre): borrar `/etc/nginx/snippets/openmun-mantenimiento-{api,web}.conf`, `sudo nginx -t`, recargar, poner `MAINTENANCE_DEFAULT = false` en `src/maintenance.js` y publicar con `scripts/deploy-frontend.sh production`.
3. **Subir `main` a GitHub** cuando el responsable lo decida. El *workflow* `matchday.yml` solo se ejecuta desde la rama por defecto.
4. **Retirar lo antiguo** tras un periodo de observación: `comites-app` y `openmun-candidate` en PM2, las releases y bases de pruebas viejas (`openmun_candidatenh8vjgtv`, `openmun_pruebas_4191c3a702ac`, `_6156cc49f917`, `_8fe1a677e9a1`) y `openmun_pre_cutover_20261128t121150z`, guardando antes un `pg_dump`.
5. **Esquema 9 en producción (hecho el 28 de noviembre a las 23:48 UTC).** La batería de seguridad ([WS3](superpowers/plans/2026-11-28-ws3-security-integrity.md), resultados en [RESULTADOS_SEGURIDAD.md](RESULTADOS_SEGURIDAD.md)) añade el registro de acciones del debate: un voto o una acción de la Mesa se confirma solo cuando está en PostgreSQL. También corrige el permiso que impedía a producción renovar sesiones. Con 2.140 personas cuesta unos 100 ms más en la confirmación y nada en lo que ve la sala ([RESULTADOS_CARGA.md](RESULTADOS_CARGA.md#esquema-9-frente-a-esquema-8-generado-desde-luax)). Pruebas y producción corren `457d3165f60d`. Comprobado en producción: `/readyz`, el panel admin, los permisos nuevos de `openmun_app`, la integridad y un alta, guardado, carga y borrado en la nube por túnel SSH. Copia de la base previa: `/home/ubuntu/openmun-backups/pre-final.457d3165f60d.20261128T234113Z.dump`.
6. **Hora de rondas de la prueba de carga:** hay que lanzarla desde una máquina sin el CGNAT de la línea doméstica. Desde ese PC, las pruebas contra pruebas fallan a partir de las 22:45 UTC por la red del generador, también con el código antiguo.
7. **Detalles conocidos:** la política de privacidad sigue diciendo que los datos solo viven en el navegador, y en móvil el botón «Desconectar» del panel de la nube se sale de su tarjeta.

## Volver atrás

- **API de producción.** Cada release solo arranca con su esquema. Para volver a `final.45998b1ff08c` (esquema 8): parar `openmun-backend` con una parada normal (guarda el estado de los debates), `DELETE FROM openmun_schema_versions WHERE version=9` en `openmun` y arrancar esa release con su `ecosystem.config.js`; ignora la tabla `acciones_debate`. Para volver más atrás, a `final.3026506584b9` (esquema 7), además `DELETE … WHERE version=8`, solo mientras `cuentas_nube` esté vacía. Copias: `pre-final.457d3165f60d.20261128T234113Z.dump` y `pre-schema8.20261128T150859Z.dump` en `/home/ubuntu/openmun-backups/`, restaurables con `pg_restore --clean` con el backend parado.
- **API de pruebas.** `pm2 delete openmun-pruebas-api` y `pm2 start server.js --name openmun-pruebas-api` desde `releases/pruebas.45998b1ff08c` (esquema 8, su propia base).
- **Pruebas de humo.** Al arrancar una release en un puerto aparte para probarla, pararla por su puerto (`ss -ltnp`), no con el `$!` de un subshell: el 28 de noviembre así quedaron vivos hasta la noche dos servidores de prueba en `:3008` y `:3010`, solo en `127.0.0.1`.
- **Web.** `sudo ln -sfnT /var/www/<sitio>.release-<anterior> /var/www/<sitio>`.
- **Nginx.** Copias con fecha en `/home/ubuntu/openMUN/nginx-backups/` (la de `nginx.conf` anterior al cambio de capacidad es `nginx.conf.20261128150448`), `sudo nginx -t` y recargar.
