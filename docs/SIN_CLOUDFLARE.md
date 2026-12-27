# OpenMUN sin Cloudflare

Los días de partido de LaLiga, Movistar, Vodafone, Orange, Digi y otras operadoras bloquean direcciones IP compartidas de Cloudflare. Todo lo que OpenMUN sirve a través de Cloudflare puede caerse durante el partido. Por eso los navegadores hablan directamente con LUAX: un servidor de Oracle Cloud en Madrid con una dirección propia, 82.70.73.77, que no comparte con nadie y que no aparece en las listas de bloqueo. Cloudflare queda solo como DNS («nube gris»).

Plan de trabajo: [WS1](superpowers/plans/2026-11-28-ws1-cloudflare-free-matchday.md). Certificados y sitios de Nginx: [MIGRACION_LUAX.md, «Certificados»](MIGRACION_LUAX.md#certificados).

## Estado (28 de noviembre de 2026, 14:20 UTC)

Ningún nombre de OpenMUN pasa ya por el proxy de Cloudflare. Todos tienen un solo registro `A 82.70.73.77`, solo DNS, TTL 300, sin AAAA (LUAX no tiene IPv6 pública). Todos usan el certificado de Let's Encrypt `openmun`.

| Nombre | Sirve | En LUAX desde |
| --- | --- | --- |
| `openmun.app` | Frontend de producción (`/var/www/openmun`, release `c973195`) | 28 nov, 14:16 UTC |
| `www.openmun.app` | Redirección 301 a `openmun.app` | 28 nov, 14:11 UTC |
| `api.openmun.app` | API de producción (PM2 `openmun-backend`, :3005) | 28 nov, 14:11 UTC |
| `pruebas.openmun.app` | Frontend de pruebas (`/var/www/openmun-pruebas`) | 28 nov, mañana |
| `pruebasapi.openmun.app` | API de pruebas (PM2 `openmun-pruebas-api`, :3007) | 28 nov, mañana |
| `supabase.openmun.app` | Retirado el 29 de noviembre: el sitio de Nginx está desactivado; falta borrar su registro DNS | — |

Cómo se hizo el cambio de producción (con el visto bueno del usuario, durante la semana de mantenimiento):
- `api` y `www` pasaron de proxy a solo DNS.
- El usuario quitó el dominio personalizado `openmun.app` del Worker `openmun` (Workers & Pages → Domains & Routes). Al quitarlo, Cloudflare borra el registro `AAAA 100::`, que es de solo lectura. El servicio temporal `openmun-dns-watch` de LUAX creó el `A` en el mismo momento, así que el nombre no se quedó sin dirección.
- `cloudflare-realip.conf` está retirado (copia en `nginx-backups`). En pruebas se comprobó que los fallos de código de dos redes cuentan por separado: una quedó bloqueada tras 120 fallos y la otra seguía recibiendo 401.

A las 14:19 UTC los resolvedores públicos (8.8.8.8, 1.1.1.1 y 9.9.9.9) ya respondían LUAX para `openmun.app`. `npm run check:matchday -- --target production` y la variante `--isolated` dieron `PASS`. Durante el mantenimiento solo comprueban la página y los hosts.

Hacer *push* de `main` ya no publica producción: el Worker de Cloudflare ya no tiene dominio. Producción se publica con `scripts/deploy-frontend.sh production`. El *workflow* `matchday.yml` se pondrá en verde cuando esté en la rama por defecto de GitHub.

**Mantenimiento (28 de noviembre – 6 de diciembre de 2026, ya levantado):** producción está abierta desde el 6 de diciembre a las 11:59 UTC. Así funciona el interruptor para la próxima vez:
- En el frontend lo activa `src/maintenance.js` (`MAINTENANCE_DEFAULT = true`; ahora está en `false`). `deploy-frontend.sh pruebas` compila con `VITE_MAINTENANCE=false`, así que pruebas sigue usable durante la ventana.
- En LUAX lo activan dos snippets que los sitios cargan con un comodín: `/etc/nginx/snippets/openmun-mantenimiento-api.conf` (503 en JSON) y `openmun-mantenimiento-web.conf` (página estática); copias en `/home/ubuntu/openMUN/nginx-backups/mantenimiento.20261206T115929Z/`. Para quitarlo: borrar los dos snippets, `sudo nginx -t`, recargar, poner `MAINTENANCE_DEFAULT = false` en `src/maintenance.js` y publicar con `scripts/deploy-frontend.sh production`.

## Publicar

```bash
scripts/deploy-frontend.sh pruebas      # pruebas.openmun.app
scripts/deploy-frontend.sh production   # openmun.app (sirve a los visitantes cuando el DNS apunte a LUAX)
```

El script se niega a publicar con cambios sin confirmar. Compila con `.env.production` (más `.env.production.local` si existe) y falla si el paquete nombra un host de Cloudflare (`node scripts/check-no-cloudflare.mjs dist`). Sube `dist/` a `/var/www/<sitio>.release-<sha7>`, cambia el enlace simbólico en un solo paso, conserva las 5 últimas releases e imprime el comando de vuelta atrás. El *build* de Cloudflare del 28 de noviembre no llevaba `VITE_GOOGLE_CLIENT_ID`, así que los respaldos en Google Drive siguen desactivados igual que antes.

## Guardado en la nube

Desde el esquema 8 el guardado en la nube va al backend de OpenMUN, como todo lo demás. El 29 de noviembre se retiró Supabase. Sus 8 cuentas eran pruebas, así que no se importó nada. Se publicó la web de producción sin Supabase (`release-457d316`), se quitó `supabase.openmun.app` de la CSP de `openmun-frontend-headers.conf` y se desactivó el sitio `openmun-supabase`. La copia del sitio y de la CSP anterior está en `nginx-backups/*.20261128235636`. Queda borrar el registro DNS `supabase` en Cloudflare y pausar o borrar el proyecto de Supabase, ambos desde sus paneles. Mientras el registro exista, ese nombre llega a LUAX y recibe la respuesta de mantenimiento de la API.

## Límites y analítica

- **Límites por dirección** ([openmun-limits.conf](../backend/luax/deploy/openmun-limits.conf)): 50 peticiones/s con ráfaga de 2.500 en las rutas HTTP de la API, y 6.000 conexiones por dirección. No se limitan los *websockets*. Una sede entera detrás de una sola IP entra sin 429; una avalancha recibe 429 en JSON.
- **Medido el 28 de noviembre contra `pruebasapi`, por el camino directo y desde una sola dirección:**
  - 1.100 inicios de sesión con código personal en 60 s: 1.100 respuestas 200, p95 de 56 ms.
  - 5.000 peticiones en 2,9 s: 2.363 recibieron 429 (JSON con CORS y `Retry-After: 5`). Mientras tanto, `/readyz` desde otra dirección respondió 200 todo el rato.
  - Un *websocket* de Socket.IO siguió conectado 185 s sin cortes.
  - Una guía de 24 MB se guardó. Una de 30 MB pasó Nginx y el backend respondió con su 413 legible (máximo de 25 MB por guía). Una de 31 MB recibió el 413 en JSON de Nginx.
- **Conexiones** ([nginx.conf](../backend/luax/deploy/nginx.conf), instalado el 28 de noviembre a las 15:04 UTC): sin Cloudflare delante, cada *websocket* termina en Nginx y ocupa dos conexiones (navegador y backend). El `worker_connections 768` de fábrica dejaba sitio para unos 768 a la vez en total; ahora son 16.384 por *worker* (2 *workers*) con `worker_rlimit_nofile 65535`. Medido ese día desde una sola dirección externa contra `pruebasapi`: 2.500 *websockets* de Socket.IO abiertos en 10 s, todos con 101, y los 2.500 seguían abiertos tras 20 s (5.004 conexiones en Nginx). El mismo archivo deja solo TLS 1.2 y 1.3.
- **Dos conferencias a la vez** ([RESULTADOS_CARGA.md](RESULTADOS_CARGA.md)): el 28 de noviembre, desde el PC del responsable (una sola IP, como una sede) contra `pruebasapi`, a través de Nginx y TLS. Fueron 2.140 personas (2 conferencias × 1.070) conectadas a la vez, entrando, votando, enviando y moderando notas en la misma ventana de 10 s. Pasaron dos veces seguidas sin perder, duplicar ni filtrar un solo mensaje entre conferencias o comités. El p95 más alto en vivo fue entrar al comité (1,1–1,3 s, límite 1,5 s); el p95 más alto guardado, 930 ms (crear una tarea). El servidor llegó al 80–91 % de un núcleo y 331 MB.
- **Visitas** ([openmun-analytics.conf](../backend/luax/deploy/openmun-analytics.conf)): Nginx registra cada petición con la IP acortada (/24 o /48), la ruta sin parámetros, el dominio de origen y el navegador. Se guardan 14 días (`/etc/logrotate.d/openmun`). GoAccess rehace el informe cada 10 minutos en `https://openmun.app/admin/trafico/` (usuario `admin`; la contraseña la eligió el responsable y está en `/etc/nginx/openmun-stats.htpasswd`; cada dirección tiene 10 peticiones por minuto con ráfaga de 10, y las demás reciben 429, para que nadie la adivine probando). Hasta que `openmun.app` apunte a LUAX, el informe se consulta con `curl --resolve openmun.app:443:82.70.73.77` o desde un navegador con esa resolución.

## Puerto 80

Solo redirige `openmun.app` y `www` a HTTPS. Los navegadores no lo usan (`.app` está en la lista de precarga HSTS), pero un rastreador que empiece por `http://` no recibía respuesta. Cualquier otro nombre, incluida la API, se queda sin respuesta (444). **Pendiente de abrir en LUAX**, en este orden:

1. Instalar `openmun.nginx.conf` y `pruebas.nginx.conf` con copia previa, `sudo nginx -t` y recargar. Si `nginx -t` avisa de un `default_server` duplicado en el 80, hay otro sitio activo que ya lo usa: `sudo grep -rn "listen.*80" /etc/nginx/sites-enabled/`.
2. Abrir el puerto en LUAX, antes de la regla `REJECT` de `INPUT`:
   ```bash
   sudo iptables -L INPUT -n --line-numbers          # número de la regla del 443
   sudo iptables -I INPUT <número> -p tcp -m state --state NEW --dport 80 -j ACCEPT
   ```
   Para que sobreviva a un reinicio, añadir la misma línea junto a la del 443 en `/etc/iptables/rules.v4` (con copia previa). No usar `netfilter-persistent save`: guardaría también las reglas que crea Docker.
3. Abrirlo en OCI: *security list* de la subred, regla de entrada TCP 80 desde `0.0.0.0/0`.
4. Comprobar desde fuera: `curl -sI http://openmun.app/privacy` debe dar `301` con `Location: https://openmun.app/privacy`. `scripts/security/scan-surface.sh` ya espera 22, 80 y 443, así que falla hasta que el puerto esté abierto.

## Páginas para buscadores

`/privacy`, `/terms` y `/create-conference` tienen su propio HTML (`dist/privacy.html`…), con título, canónica y texto propios, para los buscadores que no ejecutan JavaScript. Lo genera el *build* desde `es.json` ([search-pages.mjs](../scripts/support/search-pages.mjs)). Nginx lo sirve con el `location` de esas tres rutas; con el sitio de Nginx anterior siguen respondiendo la portada, como antes. Tras publicar: `curl -s https://openmun.app/privacy | grep canonical` debe dar `https://openmun.app/privacy`.

## Volver atrás

- **Un registro DNS:** volver a ponerlo en proxy («nube naranja»). El certificado de Let's Encrypt sigue siendo válido para Cloudflare en *Full (strict)*. Si se vuelve a poner `api` en proxy, hay que restaurar antes `cloudflare-realip.conf` desde `nginx-backups`, o todos los visitantes compartirán las IP de Cloudflare en los límites. Para volver a servir `openmun.app` desde el Worker, hay que borrar su `A` y volver a añadir el dominio personalizado en el Worker.
- **Una release del frontend:** el comando que imprime `deploy-frontend.sh` (`sudo ln -sfnT /var/www/<sitio>.release-<anterior> /var/www/<sitio>`).
- **Un sitio de Nginx:** la copia con fecha en `/home/ubuntu/openMUN/nginx-backups/`, `sudo nginx -t` y recargar. `etc-nginx.20261128132301.tgz` es la configuración completa anterior a este trabajo.

## Si la IP de LUAX acaba en una lista de bloqueo

`npm run check:matchday -- --target production` falla cuando una dirección de OpenMUN aparece en la lista de hayahora.futbol, y el *workflow* `matchday.yml` lo comprueba cada 30 minutos. Si ocurre:

1. En OCI, reservar una IP pública nueva y asignarla a la VNIC de LUAX.
2. Cambiar los registros `A` (TTL 300) a la IP nueva.
3. Volver a pasar las dos comprobaciones de `check:matchday`.
