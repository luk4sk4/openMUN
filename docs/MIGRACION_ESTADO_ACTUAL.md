# Migración de OpenMUN a LUAX: estado actual

Actualizado el 27 de diciembre de 2026 a las 00:25 UTC. Todo OpenMUN corre en LUAX (Oracle Cloud, Madrid, 82.70.73.77), sin el proxy de Cloudflare y sin Supabase. El mantenimiento terminó el 6 de diciembre a las 11:59 UTC: la web y la API de producción están abiertas.

Procedimientos detallados: [runbook de la migración](MIGRACION_LUAX.md) y [OpenMUN sin Cloudflare](SIN_CLOUDFLARE.md).

## Qué corre y dónde

| Pieza | Dónde | Estado |
| --- | --- | --- |
| DNS | Cloudflare, solo DNS | `openmun.app`, `www`, `api`, `pruebas`, `pruebasapi` y `supabase`: un `A 82.70.73.77` cada uno, sin proxy |
| TLS | Let's Encrypt `openmun` en LUAX | Renueva `certbot.timer`. Solo TLS 1.2 y 1.3 |
| Nginx | LUAX, [`backend/luax/deploy/`](../backend/luax/deploy/) | 16.384 conexiones por *worker*. Medido: 2.500 *websockets* abiertos a la vez desde fuera |
| API de producción | `api.openmun.app` → PM2 `openmun-backend`, `releases/final.8635b817c802` (Node 24), `127.0.0.1:3005` | Base `openmun`, esquema 14, desde el 22 de diciembre a las 19:16 UTC |
| Web de producción | `openmun.app` → `/var/www/openmun.release-65ee60f` | `main`, desde el 30 de diciembre (HTML propio de `/privacy`, `/terms` y `/create-conference`; la aplicación no cambia). Anterior: `release-5216fce` |
| Pruebas | `pruebas.openmun.app` (la punta de `mejora/plantillas-comites`; el commit exacto lo dice `readlink -f /var/www/openmun-pruebas`) y `pruebasapi` (Node 24, `:3007`; la versión y su base `openmun_pruebas_<commit>`, en `pm2 describe openmun-pruebas-api`) | Rama `mejora/plantillas-comites` (esquema 16, sin migración nueva): `mejora/nueva-sesion-manual` más las 22 plantillas, el voto por escaños, las pestañas Cámara y Personajes y el selector Español / English; desde el 28 de diciembre también la cámara y la crisis escritas a mano, los formatos de debate ajustables (`/debates`, «Academic/BP») y la guía `/aprender`, con la segunda tanda de arreglos del editor (cada mayoría guarda su regla), y Mesa privada en tableta y móvil (código QR, pantalla encendida, reconexión al volver; solo web), y desde el 30 de diciembre los textos de «Conferencia propia» al crear la conferencia de un comité, el HTML propio de las páginas del *sitemap*, el título al volver a cargar una resolución exportada, los términos sin relación con openmun.org, el plazo de las copias en la política de privacidad y las banderas sin la de la ONU por defecto. Anterior: web `release-58bcc95` y API `pruebas.b5dec67159ff` con su propia base, sin tocar |
| Backend antiguo | `/home/ubuntu/comites`, PM2 `comites-app` | Detenido desde el corte; SQLite congelado |
| Supabase | Retirado el 29 de noviembre | Sus 8 cuentas eran pruebas: no se importó nada. Sitio `openmun-supabase` desactivado; quedan el registro DNS y el proyecto |

Esquema 9 en producción desde el 28 de noviembre a las 23:48 UTC: un voto o una acción de la Mesa se confirma solo cuando está en PostgreSQL; cuesta unos 100 ms más con 2.140 personas ([RESULTADOS_CARGA.md](RESULTADOS_CARGA.md#esquema-9-frente-a-esquema-8-generado-desde-luax)). Copia previa: `/home/ubuntu/openmun-backups/pre-final.457d3165f60d.20261128T234113Z.dump`.

`main` contiene ya la rama sin Cloudflare, la de la nube, la prueba de carga (WS2) y la batería de seguridad (WS3). Los tests del backend pasan (113, más 1 que necesita PostgreSQL real) y el *build* no nombra ningún host de Cloudflare ni de Supabase. `main` está en GitHub.

## Qué falta

1. **Cerrar Supabase** (desde sus paneles): borrar el registro DNS `supabase` en Cloudflare (*DNS → Records*) y pausar o borrar el proyecto de Supabase. No hubo nada que importar: sus 8 cuentas eran pruebas.
2. **Mantenimiento: hecho** el 6 de diciembre. Los snippets quitados están guardados en `/home/ubuntu/openMUN/nginx-backups/mantenimiento.20261206T115929Z/`; para volver a activarlo, copiarlos a `/etc/nginx/snippets/`, `sudo nginx -t`, recargar, poner `MAINTENANCE_DEFAULT = true` y publicar la web.
3. **Subir `main` a GitHub: hecho.**
4. **Retirar lo antiguo** tras un periodo de observación: `comites-app` y `openmun-candidate` en PM2, las releases y bases de pruebas viejas (`openmun_candidatenh8vjgtv`, `openmun_pruebas_4191c3a702ac`, `_6156cc49f917`, `_8fe1a677e9a1`) y `openmun_pre_cutover_20261128t121150z`, guardando antes un `pg_dump`.
5. **Publicar lo que entró en `main` después de `457d316`: hecho.** Producción corre `main` (`8635b81`) desde el 22 de diciembre.
6. **Hora de rondas de la prueba de carga:** hay que lanzarla desde una máquina sin el CGNAT de la línea doméstica. Desde ese PC, las pruebas contra pruebas fallan a partir de las 22:45 UTC por la red del generador, también con el código antiguo.
7. **Detalles conocidos:** la política de privacidad sigue diciendo que los datos solo viven en el navegador, y en móvil el botón «Desconectar» del panel de la nube se sale de su tarjeta.
8. **Esquemas 15 (firmas de resoluciones) y 16 (documentos recibidos por otro medio): en pruebas desde el 27 de diciembre; pendientes en producción**, solo con el sí del dueño. Orden: copia de la base y ensayo de la migración sobre esa copia, migrar (aplica los dos), `app-grants.sql`, quitar las contraseñas antiguas de Secretaría y arrancar la release (`npm ci --omit=dev`: cambió el *lockfile*); después, la web. Las contraseñas se quitan porque ahora ese rol es «Mesa privada» y ve la puntuación: `UPDATE comites SET role_credentials = role_credentials - 'secretariat'` y `DELETE FROM sesiones WHERE rol='secretariat' AND perfil_id IS NULL`; al abrir la sala, cada Mesa pone una nueva. Vuelta atrás en el [README del backend](../backend/luax/README.md#patrocinadores-y-firmantes-de-resoluciones-esquema-15), probada en local con el código de producción: abre lo guardado por la versión nueva y no enseña la puntuación a nadie.
9. **Copia de seguridad diaria: activa en producción desde el 30 de diciembre**, a las 04:15 UTC, con la restauración ensayada. Falta una copia fuera del servidor ([COPIAS_DE_SEGURIDAD.md](COPIAS_DE_SEGURIDAD.md)).

## Volver atrás

- **API de producción, a `final.ec791da388e5` (esquema 13).** Parar `openmun-backend` con una parada normal, `DELETE FROM openmun_schema_versions WHERE version=14` en `openmun`, `pm2 delete openmun-backend` y arrancar esa release con su `ecosystem.config.js` y `OPENMUN_NODE` (Node 24). Los índices pueden quedarse. Copia hecha justo antes de migrar: `/home/ubuntu/openmun-backups/pre-final.8635b817c802.20261222T191636Z.dump` (se probó una igual restaurándola en una base temporal).
- **API de producción.** Cada release solo arranca con su esquema. Para volver a `final.45998b1ff08c` (esquema 8): parar `openmun-backend` con una parada normal (guarda el estado de los debates), `DELETE FROM openmun_schema_versions WHERE version=9` en `openmun` y arrancar esa release con su `ecosystem.config.js`; ignora la tabla `acciones_debate`. Para volver más atrás, a `final.3026506584b9` (esquema 7), además `DELETE … WHERE version=8`, solo mientras `cuentas_nube` esté vacía. Copias: `pre-final.457d3165f60d.20261128T234113Z.dump` y `pre-schema8.20261128T150859Z.dump` en `/home/ubuntu/openmun-backups/`, restaurables con `pg_restore --clean` con el backend parado.
- **API de pruebas.** `pm2 delete openmun-pruebas-api` y, desde `releases/pruebas.ec791da388e5` (esquema 13, su propia base intacta), `env -u PORT pm2 start server.js --name openmun-pruebas-api --interpreter /home/ubuntu/node/node-v24.14.0-linux-arm64/bin/node`. La web anterior es `release-46ba49c`.
- **Pruebas de humo.** Al arrancar una release en un puerto aparte para probarla, pararla por su puerto (`ss -ltnp`), no con el `$!` de un subshell: el 28 de noviembre así quedaron vivos hasta la noche dos servidores de prueba en `:3008` y `:3010`, solo en `127.0.0.1`.
- **Web.** `sudo ln -sfnT /var/www/<sitio>.release-<anterior> /var/www/<sitio>`.
- **Nginx.** Copias con fecha en `/home/ubuntu/openMUN/nginx-backups/` (la de `nginx.conf` anterior al cambio de capacidad es `nginx.conf.20261128150448`), `sudo nginx -t` y recargar.
