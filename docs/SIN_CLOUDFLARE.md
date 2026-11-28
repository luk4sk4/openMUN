# OpenMUN sin Cloudflare

Los días de partido de LaLiga, Movistar, Vodafone, Orange, Digi y otras operadoras bloquean direcciones IP compartidas de Cloudflare. Todo lo que OpenMUN sirve a través de Cloudflare puede caerse durante el partido. Por eso los navegadores hablan directamente con LUAX: un servidor de Oracle Cloud en Madrid con una dirección propia, 82.70.73.77, que no comparte con nadie y que no aparece en las listas de bloqueo. Cloudflare queda solo como DNS («nube gris»).

Plan de trabajo: [WS1](superpowers/plans/2026-11-28-ws1-cloudflare-free-matchday.md). Certificados y sitios de Nginx: [MIGRACION_LUAX.md, «Certificados»](MIGRACION_LUAX.md#certificados).

## Estado (28 de noviembre de 2026)

| Nombre | Sirve | DNS | Certificado |
| --- | --- | --- | --- |
| `pruebas.openmun.app` | Frontend de pruebas, Nginx en LUAX | Solo DNS → 82.70.73.77 | Let's Encrypt |
| `pruebasapi.openmun.app` | API de pruebas (PM2 `openmun-pruebas-api`, :3007) | Solo DNS → 82.70.73.77 | Let's Encrypt |
| `supabase.openmun.app` | Proxy hacia Supabase (guardado en la nube) | Solo DNS → 82.70.73.77 | Let's Encrypt |
| `api.openmun.app` | API de producción (PM2 `openmun-backend`, :3005) | **Todavía en proxy** → 82.70.73.77 | Let's Encrypt (Cloudflare en *Full (strict)*) |
| `openmun.app`, `www` | Cloudflare Workers (build de `main`). La release de LUAX ya está instalada y probada por el camino directo | **Todavía en proxy**: registros de relleno del Worker (`AAAA 100::`, `A 192.0.2.1`) | — |

Falta el paso de producción (tarea 8, paso 3), que necesita el visto bueno del responsable y se hace una mañana de diario:

1. Desvincular el Worker de `openmun.app` y `www` (ruta o dominio personalizado del Worker en el panel de Cloudflare).
2. Sustituir los registros de relleno: `openmun.app` y `www` pasan a `A 82.70.73.77`, solo DNS, TTL 300. Borrar `AAAA 100::` de `openmun.app` (LUAX no tiene IPv6 pública). Poner `api` en solo DNS.
3. Comprobar con `npm run check:matchday -- --target production` y `-- --target production --isolated`: los dos deben decir `PASS`. Entonces el *workflow* `matchday.yml` se pone en verde.
4. Retirar `/etc/nginx/conf.d/cloudflare-realip.conf` (copia en `nginx-backups`), `sudo nginx -t` y recargar. Después, comprobar que un PIN fallido desde dos redes cuenta por separado.
5. Antes de hacer *push* de `main`, poner en Cloudflare la variable de *build* `VITE_SUPABASE_URL=https://supabase.openmun.app`, o borrarla si existe. La CSP nueva de `public/_headers` ya no admite `*.supabase.co`: si el Worker sigue sirviendo con la variable antigua, el guardado en la nube fallaría.

## Publicar

```bash
scripts/deploy-frontend.sh pruebas      # pruebas.openmun.app
scripts/deploy-frontend.sh production   # openmun.app (sirve a los visitantes cuando el DNS apunte a LUAX)
```

El script se niega a publicar con cambios sin confirmar. Compila con `.env.production` (más `.env.production.local` si existe) y falla si el paquete nombra un host de Cloudflare (`node scripts/check-no-cloudflare.mjs dist`). Sube `dist/` a `/var/www/<sitio>.release-<sha7>`, cambia el enlace simbólico en un solo paso, conserva las 5 últimas releases e imprime el comando de vuelta atrás. El *build* de Cloudflare del 28 de noviembre no llevaba `VITE_GOOGLE_CLIENT_ID`, así que los respaldos en Google Drive siguen desactivados igual que antes.

## Guardado en la nube (Supabase)

Supabase se queda. Su host propio (`<ref>.supabase.co`) está en direcciones de Cloudflare. Los navegadores usan `https://supabase.openmun.app`, y Nginx en LUAX reenvía `auth`, `rest`, `realtime` y `storage` al proyecto desde la red de Oracle; el resto responde 404 ([supabase-proxy.nginx.conf](../backend/luax/deploy/supabase-proxy.nginx.conf)). La referencia del proyecto solo está en la copia instalada en LUAX.

Comprobado el 28 de noviembre a través del proxy: crear cuenta, iniciar sesión, guardar, listar, cargar y borrar un comité. Solo se contactó `supabase.openmun.app`. En el navegador, la CSP de pruebas bloquea cualquier llamada directa a `*.supabase.co`.

**Límite de Supabase Auth (pendiente de ajustar):** Supabase cuenta los inicios de sesión y altas por la dirección que le llega, y a través del proxy esa dirección es siempre la de LUAX. En la prueba, el proxy respondió 429 a partir del intento 17 de una ráfaga, mientras que el mismo intento directo desde otra red seguía respondiendo con normalidad. Todos los usuarios comparten por tanto unos 30 inicios de sesión o altas cada 5 minutos. Guardar, listar y cargar no cuentan. Hay que subir el límite en el panel de Supabase: *Authentication → Rate Limits → Rate limit for sign ups and sign ins*, por ejemplo a 300 cada 5 minutos. Supabase no lee la cabecera `X-Forwarded-For` que envía el proxy, así que el límite no se puede repartir por visitante.

## Límites y analítica

- **Límites por dirección** ([openmun-limits.conf](../backend/luax/deploy/openmun-limits.conf)): 50 peticiones/s con ráfaga de 2.500 en las rutas HTTP de la API, y 6.000 conexiones por dirección. No se limitan los *websockets*. Una sede entera detrás de una sola IP entra sin 429; una avalancha recibe 429 en JSON.
- **Medido el 28 de noviembre contra `pruebasapi`, por el camino directo y desde una sola dirección:**
  - 1.100 inicios de sesión con código personal en 60 s: 1.100 respuestas 200, p95 de 56 ms.
  - 5.000 peticiones en 2,9 s: 2.363 recibieron 429 (JSON con CORS y `Retry-After: 5`). Mientras tanto, `/readyz` desde otra dirección respondió 200 todo el rato.
  - Un *websocket* de Socket.IO siguió conectado 185 s sin cortes.
  - Una guía de 24 MB se guardó. Una de 30 MB pasó Nginx y el backend respondió con su 413 legible (máximo de 25 MB por guía). Una de 31 MB recibió el 413 en JSON de Nginx.
- **Visitas** ([openmun-analytics.conf](../backend/luax/deploy/openmun-analytics.conf)): Nginx registra cada petición con la IP acortada (/24 o /48), la ruta sin parámetros, el dominio de origen y el navegador. Se guardan 14 días (`/etc/logrotate.d/openmun`). GoAccess rehace el informe cada 10 minutos en `https://openmun.app/admin/trafico/` (usuario `admin`; la contraseña la eligió el responsable y está en `/etc/nginx/openmun-stats.htpasswd`). Hasta que `openmun.app` apunte a LUAX, el informe se consulta con `curl --resolve openmun.app:443:82.70.73.77` o desde un navegador con esa resolución.

## Volver atrás

- **Un registro DNS:** volver a ponerlo en proxy («nube naranja»). El certificado de Let's Encrypt sigue siendo válido para Cloudflare en *Full (strict)*.
- **Una release del frontend:** el comando que imprime `deploy-frontend.sh` (`sudo ln -sfnT /var/www/<sitio>.release-<anterior> /var/www/<sitio>`).
- **Un sitio de Nginx:** la copia con fecha en `/home/ubuntu/openMUN/nginx-backups/`, `sudo nginx -t` y recargar. `etc-nginx.20261128132301.tgz` es la configuración completa anterior a este trabajo.

## Si la IP de LUAX acaba en una lista de bloqueo

`npm run check:matchday -- --target production` falla cuando una dirección de OpenMUN aparece en la lista de hayahora.futbol, y el *workflow* `matchday.yml` lo comprueba cada 30 minutos. Si ocurre:

1. En OCI, reservar una IP pública nueva y asignarla a la VNIC de LUAX.
2. Cambiar los registros `A` (TTL 300) a la IP nueva.
3. Volver a pasar las dos comprobaciones de `check:matchday`.
