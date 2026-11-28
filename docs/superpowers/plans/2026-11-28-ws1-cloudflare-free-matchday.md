# WS1: Cloudflare-free openmun.app that stays up on match days

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Work on branch `feat/cloudflare-free`. Read [the master plan](2026-11-28-openmun-resilience-master.md) first: its server rules and decisions D2, D3, D5 and D6 apply here.

**Goal:** Every request the app makes goes to LUAX's own IP (plus Google fonts and sign-in), so LaLiga's shared-IP blocks cannot take it down. Cloud save moved from Supabase into the LUAX backend (revised D3), so the app needs no Supabase host at all. A check proves this before and after each deploy.

**Architecture:**
- Nginx on LUAX serves the built frontend from `/var/www/openmun` (a symlink to a release directory, the same pattern pruebas already uses). It also serves the API with a public Let's Encrypt certificate.
- Cloudflare stays as DNS only (grey cloud).
- The app bundle contains no Cloudflare or Supabase host.
- `scripts/matchday-check.mjs` loads the real site in Chromium, lists every host it touched, and fails if any of them sits on Cloudflare or on hayahora.futbol's blocked list. In `--isolated` mode it lets only openmun hosts resolve.

**Tech stack:** Vite, vite-plugin-pwa, Nginx, certbot with `python3-certbot-dns-cloudflare`, GoAccess, Playwright (Chromium), GitHub Actions.

## Global constraints

- Keep the security headers of `public/_headers` exactly, minus the Cloudflare and Supabase hosts: CSP, HSTS (`max-age=31536000; includeSubDomains; preload`), X-Frame-Options, Referrer-Policy and Permissions-Policy.
- `/sw.js`, `/manifest.webmanifest` and `*.html` → `Cache-Control: no-cache`. `/assets/*` → `public, max-age=31536000, immutable`. This is the same rule as `backend/luax/deploy/pruebas.nginx.conf`.
- `.app` is an HSTS-preloaded top-level domain, so browsers never use port 80. Port 80 stays closed unless the user picks the HTTP-01 alternative in D2.
- Uploads keep `client_max_body_size 30m` and the readable 413 JSON from the current `api.openmun.app` site.
- Release directories: `/var/www/openmun.release-<sha7>`. Keep the last 5. Swap with `sudo ln -sfnT`.
- Allowed third-party hosts: `fonts.googleapis.com`, `fonts.gstatic.com`, `accounts.google.com`, `www.googleapis.com`. Google is in no LaLiga block list.
- UI copy is in Spanish and English (`src/languages/es.json`, `en.json`). Follow `.agents/skills/openmun-design/SKILL.md` for any visible change.

## Review focus

1. **Returning visitors keep the Cloudflare-built PWA.** Once the new `sw.js` is served, a browser with the old service worker must show the new build after one reload. The test is in task 3, step 4.
2. **A venue where 1,000+ people share one IP.** The new Nginx limits must not answer 429 or 503 to 1,100 sign-ins in 60 s from one address. The test is in task 5, step 3.
3. **WebSocket upgrade through the new direct path.** `proxy_http_version 1.1`, `Upgrade`/`Connection` headers and `proxy_read_timeout 120s` must carry Socket.IO. The check is in task 4, step 5.
4. **Leftover AAAA records.** LUAX has no public IPv6. After the switch, no AAAA record may point at Cloudflare. The check is in task 8, step 2.
5. **A 30 MB committee document** uploaded through the direct path must still succeed, and a 31 MB one must get the readable 413. The check is in task 4, step 5.

---

### Task 1: No Cloudflare host in the bundle

**Files:**
- Create: `scripts/check-no-cloudflare.mjs`
- Modify: `src/utils/documentHandlers.js:33-40` (pdf.js worker), `index.html:53,56,298-300` (beacon and preconnects), `public/_headers` (CSP), `public/humans.txt:11`

**Interfaces:**
- Produces: `node scripts/check-no-cloudflare.mjs <dir>`. Exit 0 and prints `PASS` when no file under `<dir>` contains a forbidden host; otherwise exit 1 and prints `file: host` per hit. The forbidden list is `['cloudflareinsights.com', 'cdnjs.cloudflare.com', 'supabase.co', 'workers.dev', 'pages.dev']`. Tasks 2, 3 and 8 run it.

- [ ] **Step 1:** Write `scripts/check-no-cloudflare.mjs` (Node built-ins only, recursive scan of text files: `.js .mjs .css .html .json .webmanifest .txt` and `_headers`).
- [ ] **Step 2:** `npm run build && node scripts/check-no-cloudflare.mjs dist`. Expected: FAIL listing `cloudflareinsights.com`, `cdnjs.cloudflare.com` and `supabase.co`.
- [ ] **Step 3:** Load the pdf.js worker from the bundle: `import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'` and `GlobalWorkerOptions.workerSrc = workerUrl`. Remove the beacon `<script>`, its `dns-prefetch` and `preconnect`, and the Cloudflare hosts from the CSP. Change `humans.txt` to `Hosting: OpenMUN server (Nginx)`.
- [ ] **Step 4:** Rebuild and re-run the checker. Expected: only `supabase.co` hits remain (task 2 points them at `supabase.openmun.app`). Run `npm run dev`, open a PDF document in a committee, and confirm it renders with no console error.
- [ ] **Step 5:** Commit: `fix(frontend): bundle the pdf.js worker and drop Cloudflare Web Analytics so no page asset depends on Cloudflare`.

### Task 2: Keep Supabase, reached through LUAX (D3; do it after task 4 has the certificate)

> **Superseded (revised D3, 2026-11-28).** Cloud save now lives in the LUAX backend and the frontend has no Supabase client. The `supabase.openmun.app` proxy built here only serves browsers still on the old build until the second import pass (`docs/MIGRACION_LUAX.md`, «Guardado en la nube»). After it, remove the Nginx site and the DNS record, drop `supabase.openmun.app` from `connect-src`, and add it to the checker's forbidden hosts. The steps below are kept as the record of what was built.

Supabase stays. Its project host `<ref>.supabase.co` sits on Cloudflare IPs (104.18.38.10 on 2026-11-28; never listed by hayahora so far, but in the same shared ranges). Browsers will talk to `https://supabase.openmun.app` on LUAX instead, and Nginx forwards to Supabase from Oracle's datacenter. The blocks are applied by Spanish consumer ISPs (Movistar, Vodafone, Orange, Digi, MásMóvil, Euskaltel), not on that path.

**Files:**
- Create: `backend/luax/deploy/supabase-proxy.nginx.conf` (site `supabase.openmun.app`)
- Modify: `.env.production` and the Cloudflare/`.env.production.local` build value of `VITE_SUPABASE_URL` → `https://supabase.openmun.app`; `public/_headers` and the Nginx CSP (`connect-src`: replace `https://*.supabase.co wss://*.supabase.co` with `https://supabase.openmun.app wss://supabase.openmun.app`); `.env.example` (comment that the URL is the LUAX proxy)
- Test: `scripts/check-no-cloudflare.mjs dist` (still forbids `supabase.co`)

**Interfaces:**
- Consumes: the checker from task 1, the certificate from task 4 (add `-d supabase.openmun.app` to its certbot command), the A record `supabase` → 82.70.73.77 (DNS only).
- Produces: `https://supabase.openmun.app/{auth,rest,realtime,storage}/v1/…` behaves exactly like the project URL. All other paths → 404. Settings: `proxy_pass https://<ref>.supabase.co`, `proxy_set_header Host <ref>.supabase.co`, `proxy_ssl_server_name on`, `proxy_ssl_verify on` with the system CA bundle, Upgrade/Connection headers for `/realtime/v1/`, `X-Forwarded-For $remote_addr`. The project ref lives only in the server's site file, not in git; the repo file has a `__SUPABASE_REF__` placeholder.

- [ ] **Step 1:** Write the site file. Install it (backup, `sudo nginx -t`, reload). Check: `curl -s https://supabase.openmun.app/auth/v1/health -H "apikey: <anon key from the build env>"` → 200 JSON, and `curl -s -o /dev/null -w "%{http_code}" https://supabase.openmun.app/` → 404.
- [ ] **Step 2:** Build with the new `VITE_SUPABASE_URL`. `node scripts/check-no-cloudflare.mjs dist` → `PASS` (no `supabase.co` left in the bundle).
- [ ] **Step 3:** In the browser against pruebas (desktop and 375 px): create a cloud account, sign in, save a committee, list, load and delete it. Expected: everything works, and the network panel shows only `supabase.openmun.app`, never `supabase.co`.
- [ ] **Step 4:** Rate limits. Every browser now reaches Supabase from LUAX's single IP. Sign in 40 times in 5 minutes through the proxy. If Supabase Auth answers 429, raise the per-IP limits in the Supabase dashboard (Authentication → Rate Limits), or confirm that Supabase reads the forwarded client address. Record which in `docs/SIN_CLOUDFLARE.md`.
- [ ] **Step 5:** During the next block window (hayahora active), run `curl -s https://<ref>.supabase.co/auth/v1/health -H "apikey: …"` **from LUAX**. Expected: 200, which shows Oracle's path to Supabase is not blocked.
- [ ] **Step 6:** Commit: `feat(deploy): reach Supabase through supabase.openmun.app on LUAX so cloud save works on match days`.

### Task 3: Serve the frontend from LUAX

**Files:**
- Create: `backend/luax/deploy/openmun.nginx.conf` (sites `openmun.app` and `www.openmun.app`), `scripts/deploy-frontend.sh`
- Modify: `backend/luax/deploy/pruebas.nginx.conf` (keep it identical in structure to the production site)

**Interfaces:**
- Produces: `scripts/deploy-frontend.sh <production|pruebas>`. It builds with `.env.production` (+ untracked `.env.production.local` holding `VITE_GOOGLE_CLIENT_ID`, which the user copies from the Cloudflare build variables), uploads `dist/` to `/var/www/<site>.release-<sha7>`, swaps the symlink, deletes all but the newest 5 releases, and prints the rollback command. SSH host and key come from `../LUAX.bat`. `<site>` is `openmun` or `openmun-pruebas`.

- [ ] **Step 1:** Write `openmun.nginx.conf` from `pruebas.nginx.conf`: `server_name openmun.app www.openmun.app`, `root /var/www/openmun`, `try_files $uri /index.html`, the header and caching rules from the global constraints, `gzip on` for js/css/json/svg, and a `www` → apex 301. Certificate paths: `/etc/letsencrypt/live/openmun/fullchain.pem` and `privkey.pem` (task 4).
- [ ] **Step 2:** Write `deploy-frontend.sh` (bash, `set -euo pipefail`). Refuse to run with a dirty tree. Never print `.env*` contents.
- [ ] **Step 3:** After task 4 has the certificate: install the site on LUAX (backup first, `sudo nginx -t`, reload), then run `scripts/deploy-frontend.sh production`. Production DNS is still proxied, so verify through the direct path: `curl -sI --resolve openmun.app:443:82.70.73.77 https://openmun.app/` → `200`, `content-security-policy` without Cloudflare hosts, `cache-control: no-cache`.
- [ ] **Step 4:** Check returning visitors in Chromium started with `--host-resolver-rules="MAP openmun.app 82.70.73.77"`: first load the current Cloudflare build (no rule), then load with the rule and reload once. Expected: the page uses the LUAX build's `assets/index-*.js` after one reload.
- [ ] **Step 5:** Commit: `feat(deploy): serve openmun.app from LUAX Nginx with versioned releases and a one-command deploy`.

### Task 4: Public certificates and a direct API path (D2)

**Files:**
- Create: `backend/luax/deploy/api.nginx.conf` (the versioned copy of the live `sites-available/default`, with the changes below)
- Modify: `backend/luax/deploy/pruebasapi.nginx.conf`, `docs/MIGRACION_LUAX.md` (a "Certificados" section)

- [ ] **Step 1 (user):** Create a Cloudflare API token with Zone → DNS → Edit on `openmun.app`. Save it on LUAX in `/root/.secrets/cloudflare.ini` (`dns_cloudflare_api_token = …`, mode 600) using `sudo nano`. Say "done" in chat; never paste the token.
- [ ] **Step 2:** `sudo apt-get install -y certbot python3-certbot-dns-cloudflare`, then `sudo certbot certonly --dns-cloudflare --dns-cloudflare-credentials /root/.secrets/cloudflare.ini --cert-name openmun -d openmun.app -d www.openmun.app -d api.openmun.app -d pruebas.openmun.app -d pruebasapi.openmun.app -d supabase.openmun.app --deploy-hook "systemctl reload nginx"`. Expected: `Successfully received certificate`.
- [ ] **Step 3:** Point every site's `ssl_certificate` and `ssl_certificate_key` at the Let's Encrypt files. Add `listen 443 ssl; http2 on;` and `proxy_set_header X-Forwarded-For $remote_addr;` to the API sites. Cloudflare's "Full (strict)" mode trusts Let's Encrypt, so this works before and after the switch. `sudo nginx -t && sudo systemctl reload nginx`.
- [ ] **Step 4:** `sudo certbot renew --dry-run`. Expected: `Congratulations, all simulated renewals succeeded`.
- [ ] **Step 5:** Direct path checks:
  - `curl -sv --resolve api.openmun.app:443:82.70.73.77 https://api.openmun.app/readyz 2>&1 | grep -E "issuer|HTTP/"` → issuer `Let's Encrypt`, `HTTP/2 200`.
  - A Socket.IO client against `https://pruebasapi.openmun.app` with the same `--resolve` (Node `lookup` override) connects and stays connected for 3 minutes.
  - A 30 MB upload succeeds and a 31 MB upload gets the readable 413.
- [ ] **Step 6:** Commit: `feat(deploy): Let's Encrypt certificates and versioned API sites so LUAX serves browsers directly`.

### Task 5: Nginx limits sized for venues

**Files:**
- Create: `backend/luax/deploy/openmun-limits.conf` (installed as `/etc/nginx/conf.d/openmun-limits.conf`; the `http` context includes `conf.d`)
- Modify: `backend/luax/deploy/api.nginx.conf`, `backend/luax/deploy/pruebasapi.nginx.conf`

**Interfaces:**
- Produces: zones `openmun_req` (`limit_req_zone $binary_remote_addr zone=openmun_req:10m rate=30r/s`) and `openmun_conn` (`limit_conn_zone $binary_remote_addr zone=openmun_conn:10m`). The API sites use `limit_req zone=openmun_req burst=600 nodelay;` and `limit_conn openmun_conn 3000;`, return status `429`, and set `limit_req_status 429` and `limit_conn_status 429`. The app's own PIN limiter stays the real guard against guessing.

- [ ] **Step 1:** Write the file and the site changes. `sudo nginx -t && sudo systemctl reload nginx`.
- [ ] **Step 2:** From one machine, sign in 1,100 people over 60 s with `POST https://pruebasapi.openmun.app/api/acceso` (personal profile codes, the same call the load test's workers make; create the profiles first with `profiles.import` as `test/load/load.test.js` `seed()` does). Use a small Node script with concurrency 50. Expected: no 429 or 503.
- [ ] **Step 3:** The same machine sends 5,000 requests in 5 s. Expected: some 429s and the API keeps answering `/readyz` 200 from another address.
- [ ] **Step 4:** Commit: `feat(deploy): per-address Nginx limits that let a 1,000-person venue in and slow a flood`.

### Task 6: Cookieless traffic analytics (D5)

**Files:**
- Create: `backend/luax/deploy/openmun-analytics.conf` (conf.d: `map` that masks `$remote_addr` to /24 for IPv4 and /48 for IPv6, `log_format openmun_anon`), `backend/luax/deploy/goaccess.cron`, `backend/luax/deploy/logrotate-openmun`
- Modify: `backend/luax/deploy/openmun.nginx.conf` and `api.nginx.conf` (`access_log /var/log/nginx/openmun-analytics.log openmun_anon;`, plus a `location /admin/trafico/` with `auth_basic` and `alias /var/www/openmun-stats/`), `src/components/pages/PrivacyPolicyPage.jsx` and `src/languages/{es,en}.json` (`privacy.sec5Title`, `privacy.sec5Desc`)

- [ ] **Step 1:** Install GoAccess (`sudo apt-get install -y goaccess`). Cron every 10 min: `goaccess /var/log/nginx/openmun-analytics.log --log-format=COMBINED -o /var/www/openmun-stats/index.html`. logrotate keeps 14 days.
- [ ] **Step 2 (user):** `sudo htpasswd -c /etc/nginx/openmun-stats.htpasswd admin`, choosing the password themself.
- [ ] **Step 3:** Privacy text (es/en): server logs with shortened IP addresses, kept 14 days, counting visits only; no cookies, no third parties. Also remove the Cloudflare Web Analytics wording.
- [ ] **Step 4:** Check that `https://openmun.app/admin/trafico/` asks for the password and then shows visitors per day. Grep the analytics log: no full IPv4 address appears.
- [ ] **Step 5:** Commit: `feat(analytics): GoAccess visit counts from anonymised Nginx logs, no cookies and no third party`.

### Task 7: The match-day check

**Files:**
- Create: `scripts/matchday-check.mjs`, `.github/workflows/matchday.yml`
- Modify: root `package.json` (devDependency `playwright` pinned to an exact version; script `"check:matchday": "node scripts/matchday-check.mjs"`)

**Interfaces:**
- Produces: `node scripts/matchday-check.mjs --target <production|pruebas> [--isolated]`.
  - Default mode: Chromium opens the target frontend, opens the join form and the conference join view, and collects every request host. Each host is resolved (A and AAAA). It fails when an IP is inside `https://www.cloudflare.com/ips-v4` or `ips-v6`, or appears in `https://hayahora.futbol/estado/data.json`, unless the host is one of the allowed Google hosts.
  - `--isolated`: launches Chromium with `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE <frontend host>, EXCLUDE <api host>, EXCLUDE www.openmun.app"`. It passes when the home page renders, the join view loads, no uncaught page error occurs, and no request failed with `net::ERR_NAME_NOT_RESOLVED` (any such request is a dependency outside openmun).
  - Prints `PASS` or `FAIL` with one line per offending host and IP.

- [ ] **Step 1:** Write the script. Run `npm run check:matchday -- --target production`. Expected today: FAIL listing openmun.app and api.openmun.app on Cloudflare ranges. This failure proves the check catches the real problem.
- [ ] **Step 2:** Run `--target production --isolated` against today's build. Expected: FAIL naming `static.cloudflareinsights.com`. This shows that isolated mode catches third-party dependencies.
- [ ] **Step 3:** `matchday.yml`: `schedule: - cron: '*/30 * * * *'` and `workflow_dispatch`. Steps: checkout, Node 20, `npm ci`, `npx playwright install --with-deps chromium`, `npm run check:matchday -- --target production`. A failure emails the repo owner (GitHub default). It stays red until task 8; that is expected.
- [ ] **Step 4:** Commit: `test(matchday): fail when any host the app uses sits on Cloudflare or on the LaLiga block list`.

### Task 8: Switch DNS off the proxy (D6, needs the user's go-ahead)

- [ ] **Step 1:** Deploy everything to pruebas (`scripts/deploy-frontend.sh pruebas`). Set `pruebas` and `pruebasapi` to DNS only (proxied=false, TTL 300) through the Cloudflare API with the token from task 4, or in the dashboard. Run `npm run check:matchday -- --target pruebas` and the `--isolated` variant. Expected: PASS for both.
- [ ] **Step 2:** List all records of the zone. Delete or replace any AAAA record for these names (LUAX has no public IPv6). Expected: each name has a single A record pointing at `82.70.73.77`. That includes `supabase`, which is created DNS only in task 2 and removed after the cloud-save import (revised D3).
- [ ] **Step 3 (user go-ahead):** Do the same for `api`, then `openmun.app` and `www`. Run `npm run check:matchday -- --target production` and the `--isolated` variant. Expected: PASS. The `matchday.yml` run turns green.
- [ ] **Step 4:** Remove `/etc/nginx/conf.d/cloudflare-realip.conf` (the backup goes to nginx-backups), `sudo nginx -t`, reload. Check that a PIN failure from two networks counts separately (as in `MIGRACION_LUAX.md`).
- [ ] **Step 5:** Write `docs/SIN_CLOUDFLARE.md`: serving model, deploy commands, certificate renewal, rollback (proxied=true per record; the Let's Encrypt cert keeps Full (strict) working), and the contingency if LUAX's IP ever appears in a block list (assign a reserved OCI public IP, change the A records, TTL 300). Commit: `docs(deploy): how openmun.app runs without Cloudflare, and how to roll back`.
