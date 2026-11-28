# OpenMUN resilience: master plan

> **For agentic workers:** this file coordinates three workstream plans. Each one runs on its own branch (one session or subagent-driven run per plan). Read this file, then only your workstream's plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** openmun.app works without Cloudflare, stays reachable on LaLiga match days, holds two full conferences at once, and passes a security and integrity suite.

**Architecture:** Serve everything (frontend, API, pruebas) from LUAX's own address through Nginx. That address is a single-tenant Oracle Cloud IP in Madrid (82.70.73.77, eu-madrid-3), and it appears in no LaLiga block list. Move the remaining runtime dependencies on Cloudflare (Workers hosting, Web Analytics, cdnjs) onto LUAX or into the bundle. Cloud save leaves Supabase and moves into the LUAX backend and its PostgreSQL database (D3, revised), so no browser needs Supabase or its Cloudflare-hosted project host. Prove capacity with the existing load test, extended to several conferences and run from outside the server through Nginx and TLS. Add security and integrity tests next to the existing `security.test.js` and `hardening.test.js`.

**Tech stack:** Node 20 / Express / Socket.IO (backend/luax), PostgreSQL 16 (Docker `openmun-postgres`), React + Vite + vite-plugin-pwa, Nginx on Ubuntu 24.04 (OCI A1, 2 OCPU, 12 GB), PM2, certbot, GoAccess, Playwright, fast-check.

**Spec:** the user's request of 2026-11-28 (quoted below) plus the analysis in this session: LaLiga's blocks hit shared IPs; Pangolin and NetBird add a hop without fixing that; direct exposure from LUAX is the recommended route.

> - a webpage non-depending on cloudflare
> - a webpage that passes a test that loads 2 conferences at the same time, with 20 organization+staff in each conference, 10 committees with 100 people per committee, with 2 chairs and 3 staff per committee
> - a webpage that does not fall in match days
> - a webpage that passes security tests (database integrity, memory, leakages, etc)

## State on 2026-11-28 (verified)

| Thing | State |
| --- | --- |
| DNS | Cloudflare nameservers; `openmun.app`, `www`, `api`, `pruebas`, `pruebasapi` all **proxied** (orange cloud) |
| Frontend `openmun.app` | Cloudflare Workers static assets (`wrangler.jsonc`), built by Cloudflare from GitHub `main` |
| API `api.openmun.app` | Nginx `sites-enabled/default` → PM2 `openmun-backend` on 127.0.0.1:3005, release `final.3026506584b9` |
| Pruebas | `pruebas.openmun.app` served by Nginx from `/var/www/openmun-pruebas`; API on :3007 (PM2 `openmun-pruebas-api`) |
| TLS on LUAX | Cloudflare **Origin CA** certificate `/etc/ssl/certificado.pem` (browsers reject it once Cloudflare is out of the path) |
| Firewall | iptables INPUT allows only 22 and 443; 80, 3000 and 5432 closed from outside |
| Nginx capacity | `worker_connections 768`, 2 workers, worker soft `nofile` 1024 → about **768 proxied websockets** in total. `npm run test:load` connects to 127.0.0.1 directly, so it never exercised this ceiling |
| Cloudflare runtime calls in the app | Web Analytics beacon (`index.html:53,56,298-300`), pdf.js worker from cdnjs (`src/utils/documentHandlers.js:37`), Supabase cloud save (`*.supabase.co` → Cloudflare IP 104.18.x) |

## Interpretation of the load target (decision D1, default shown)

Per conference: **10 organization + 10 conference-wide staff** (the "20 organization+staff"), and **10 committees × (100 delegates + 2 chairs + 3 committee staff)**. That is 1,070 people per conference and **2,140 in total**, all connected at once and active in the same 10-second window.

## Decisions the user makes (defaults in bold)

| # | Decision | Default |
| --- | --- | --- |
| D1 | "20 organization+staff" split | **10 org + 10 conference staff** (the preset can be changed to 20 + 20) |
| D2 | How LUAX gets public certificates | **DNS-01 with a Cloudflare API token** (Zone → DNS → Edit, zone openmun.app) that the user creates and saves on LUAX themself. Alternative: open port 80 in the OCI security list and use HTTP-01 |
| D3 | Supabase cloud save | **Revised later on 2026-11-28: merge everything into one backend and one database** (the user: «fusiona todo en la misma base de datos», «vamos a fusionar todo en el mismo backend»). Cloud save lives in PostgreSQL `openmun` (schema 8, `cuentas_nube`/`comites_nube`) behind the gateway, the frontend no longer uses Supabase, and `scripts/import-supabase.js` imports the accounts (procedure in `docs/MIGRACION_LUAX.md`, «Guardado en la nube»). The earlier decision (keep Supabase behind `supabase.openmun.app`) only bridges browsers on the old build until the second import pass; then that site and record go |
| D4 | Machine that generates the load | **The user's PC** (one public IP, which also rehearses a venue where everyone shares one address) |
| D5 | Traffic analytics | **GoAccess over an anonymised Nginx log**, behind a password |
| D6 | When production DNS switches off the Cloudflare proxy | **A weekday morning, after the workstream 1 checks pass on pruebas**, with the user's go-ahead |

## Workstreams

| Plan | Goal(s) | Branch | Touches | Can start |
| --- | --- | --- | --- | --- |
| [WS1 Cloudflare-free and match-day proof](2026-11-28-ws1-cloudflare-free-matchday.md) | 1, 3 | `feat/cloudflare-free` | Frontend files, root `package.json`, `backend/luax/deploy/*.nginx.conf`, `scripts/`, `.github/workflows/`, Nginx sites and certificates on LUAX | Now. Task 2 is superseded by the revised D3 (its proxy only bridges old builds); task 4 needs D2 (user steps) |
| [WS2 Two-conference load test](2026-11-28-ws2-load-two-conferences.md) | 2 | `test/two-conference-load` | `backend/luax/test/load/*`, `backend/luax/package.json` scripts, `/etc/nginx/nginx.conf` | Now |
| [WS3 Security and integrity suite](2026-11-28-ws3-security-integrity.md) | 4 | `test/security-suite` | New `backend/luax/test/*.test.js`, `backend/luax/scripts/`, `scripts/security/`, fixes in `backend/luax/src/` | Now |

**No two workstreams edit the same file**, with one exception: WS2 and WS3 both add lines to `backend/luax/package.json` `scripts` (and WS3 adds a devDependency). That conflict is resolved at integration. On LUAX, WS1 owns the Nginx **site** files and `conf.d/openmun-*.conf`, and WS2 owns `/etc/nginx/nginx.conf`. Both run `sudo nginx -t` before every reload and copy the previous file to `/home/ubuntu/openMUN/nginx-backups/` first.

**Shared server rules:**
- Never restart `openmun-backend` or change production Nginx sites without the user's go-ahead.
- Load and scans target pruebas only. Before a load run, open `https://openmun.app/admin` (or `curl` `/api/admin/estado`) and abort if production has live conference traffic.
- Secrets (`.env`, Cloudflare token, admin password) never enter git or chat output. The GitHub repo is public.

## Integration (in the coordinating session, after the three branches land)

- [ ] **Step 1:** Merge `feat/cloudflare-free`, `test/two-conference-load` and `test/security-suite` into `main` (resolve `backend/luax/package.json`). Run `npm test` in `backend/luax` and `npm run lint && npm run build` at the root. Expected: all pass.
- [ ] **Step 2:** Deploy the merged build to pruebas (`scripts/deploy-frontend.sh pruebas`, plus a new `pruebas.<sha12>` API release as in memory `pruebas-deploy`).
- [ ] **Step 3:** Run the acceptance suite against pruebas:
  - `node scripts/matchday-check.mjs --target pruebas --isolated` → `PASS`.
  - `LOAD_TARGET=https://pruebasapi.openmun.app npm run test:load:twoconf` from the user's PC → test passes.
  - `node scripts/check-integrity.js` on LUAX against the pruebas DB after the load → `0 violations`.
  - `scripts/security/scan-surface.sh pruebas` → no failures.
- [ ] **Step 4:** With the user's go-ahead (D6), switch production DNS off the proxy (WS1 task 8). Re-run `matchday-check.mjs --target production --isolated` and `scan-surface.sh production`.
- [ ] **Step 5:** During the next match window (hayahora.futbol shows active blocks), the user loads openmun.app on mobile data from Movistar, Digi, Vodafone or Orange. Expected: the app loads and joins a test conference.
- [ ] **Step 6:** Update `AGENTS.md`, `docs/MIGRACION_LUAX.md` and memory with the new serving model, then commit.

## Definition of done (the four goals)

1. **Not dependent on Cloudflare:** `scripts/check-no-cloudflare.mjs dist` passes. `matchday-check.mjs --isolated` passes with only openmun hosts resolvable. No DNS record of openmun.app is proxied.
2. **Two conferences:** the two-conference preset passes from outside LUAX through Nginx and TLS, with the existing limits (live p95 ≤ 1.5 s, stored p95 ≤ 3 s, p99 ≤ 5 s). It also needs no loss, no duplicates and no cross-conference or cross-committee leaks. A 60-minute soak keeps RSS within +15 %.
3. **Match days:** the GitHub Action `matchday.yml` is green (no openmun IP on Cloudflare ranges or in hayahora's list), and step 5 above succeeds during a real block window.
4. **Security:** `npm test` (including the new tenancy, fuzz, integrity, memory and crash tests) passes. `scan-repo.sh` reports no unallowlisted secret and no high or critical advisory. `scan-surface.sh` reports only 22 and 443 open, no failing TLS check and no High ZAP alert. The backup drill restores with `0 violations`.
