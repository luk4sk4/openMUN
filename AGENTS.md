# OpenMUN Agent Guidelines & Constraints

## Backend on LUAX

- Connect via SSH using the host and identity configured in `../ssh/LUAX.bat`. Use explicit paths for remote inspection.
- **New backend (production since 2026-11-28):** PM2 runs `openmun-backend` from a release under `/home/ubuntu/openMUN/releases/` (`final.b45c31e29d2a` at the cutover, `final.457d3165f60d` with schema 9 since 2026-11-28 23:48 UTC), bound to `127.0.0.1:3005`, and Nginx routes `api.openmun.app` to it. The cutover imported the legacy SQLite into a fresh `openmun` database (the previous one is kept as `openmun_pre_cutover_<ts>`; backups in `/home/ubuntu/openmun-backups/cutover-production.*`). Inspect PM2 for the active release before editing deployed code.
- **Serving without Cloudflare (since 2026-11-28):** every OpenMUN name is DNS only (A 82.70.73.77) and LUAX's Nginx serves it with a Let's Encrypt certificate. Pushing `main` publishes nothing: the frontend goes out with `scripts/deploy-frontend.sh <production|pruebas>`. Nginx files (`nginx.conf` and every site) are versioned in `backend/luax/deploy/`. State, limits and rollback: [docs/SIN_CLOUDFLARE.md](docs/SIN_CLOUDFLARE.md); what is done and what is left of the migration: [docs/MIGRACION_ESTADO_ACTUAL.md](docs/MIGRACION_ESTADO_ACTUAL.md).
- **Legacy backend (stopped):** `/home/ubuntu/comites`. PM2 keeps `comites-app` (port `3000`) stopped since the 2026-11-28 cutover, with its SQLite frozen; `~/openmun-rollback.sh` restarts it and points Nginx back, which is only safe before real writes reach PostgreSQL (see the runbook).
- In `backend/luax/` of this repository, every role talks through one gateway: HTTP only signs in and moves history backups (`src/routes/index.js`); everything else is a Socket.IO `rpc` in `src/realtime/`. Change who may do what in `src/services/policy.js`, the single permission table; `npm test` checks it against a hand-written matrix in `test/security.test.js`, and `npm run test:load` must keep 5,192 people connected. `node scripts/dev.js` serves the backend on an in-memory database for frontend work.
- PostgreSQL access lives in `src/config/db.js`. Run versioned schema updates with `src/db/migrate.js`; startup checks the schema through `src/db/init.js`. The new database is `openmun` on `127.0.0.1:5433`, published by the `openmun-postgres` container. Keep `.env`, keys, and database contents out of analysis snapshots.
- "Guardar en la nube" (cloud saves of a Mesa's session) lives in the same database since schema 8 (`cuentas_nube`, `comites_nube`): cloud accounts sign in over HTTP and use the `cloud.*` gateway actions. The code no longer uses Supabase; `scripts/import-supabase.js` brings the old accounts over (procedure in the runbook). Supabase is retired since 2026-11-29: its 8 cloud accounts were all tests (the user confirmed it), so nothing was imported; the `supabase.openmun.app` proxy site is disabled on LUAX.
- Both backends expire conferences one calendar year after the last recorded change and notices or messages one calendar month after creation; cloud saves go one calendar year after their last save. PostgreSQL cleanup lives in `src/db/cleanup.js`. The legacy SQLite cleanup lives in `/home/ubuntu/comites/server.js`.
- **Backups:** the daily copy of the production database and documents (`backend/luax/deploy/openmun-backup.*`), its installation state and how to restore: [docs/COPIAS_DE_SEGURIDAD.md](docs/COPIAS_DE_SEGURIDAD.md). A database copy is useless on another server without the production `PIN_PEPPER`.
- How live communication works (one channel, server-held committee state and debate clock, roles, single-committee rooms), in plain language for the whole team: [docs/COMUNICACION_EN_VIVO.md](docs/COMUNICACION_EN_VIVO.md).
- For the frontend compatibility matrix, the SQLite-to-PostgreSQL data map, and the cutover and recovery procedure, see the [LUAX migration runbook](docs/MIGRACION_LUAX.md).
- The [versionable LUAX backend](backend/luax/README.md) is separate from the legacy local `backend/server.js`. Review the new backend's session and deployment contract before publishing it to LUAX.

## Graphify

For the original LUAX backend structure, read [the graph report](graphify-out/luax/GRAPH_REPORT.md) or run `graphify query "<question>" --graph graphify-out/luax/graph.json`. That graph predates the hardened release. Use `backend/luax/` and the active PM2 release for the current contract.

## Mandatory Design Check Before Any UI / Frontend Changes

Before proposing, modifying, or creating any components, styles, layouts, or UI features in this repository, you **MUST** consult and adhere to the **OpenMUN Design System**:

1. **Skill**: [openmun-design](.agents/skills/openmun-design/SKILL.md)
2. **Reference Document**: [GUIA_DISENO.md](docs/GUIA_DISENO.md)

### Key Rules to Enforce:
- **Tokens First**: Never hardcode colors (hex, rgb). Use established CSS variables from `AccessibilityContext.jsx` (`--bg-color`, `--panel-color`, `--btn-bg`, `--accent-color`, `--border-color`, etc.).
- **Accent vs. Button Distinction**: `--btn-bg` is strictly for primary action buttons; `--accent-color` is strictly for text accent and selection highlights.
- **State Colors**: Semantic states (`--success-color`, `--danger-color`, etc.) must always be accompanied by labels, counts, or accessible icons—never color alone.
- **Surfaces & Borders**: Keep surfaces flat and continuous with `1px` subtle borders (`--border-radius: 6px`). Avoid gratuitous shadows, gradients, or deeply nested containers.
- **Accessibility & Themes**: Preserve user accessibility settings (dyslexia font, typography scaling). Check both Dark and Light themes. Ensure visible focus rings and responsive scaling down to mobile viewports.

## Verification gate

Before you say a change is done:

1. `npm run verify` exits with code 0. Paste the end of its output. Never disable, skip or loosen a test to make it pass.
2. If the change is visible, open it in a browser at 1440 px and at 375 px, walk the flow you changed click by click (including the empty and error cases), and check:
   - no console errors and no failed network requests;
   - no horizontal overflow: `document.documentElement.scrollWidth <= window.innerWidth`.
3. Every bug fix comes with a regression test that failed before the fix and passes after it.
4. Test without real side effects: development or test databases, the provider's test mode, no emails to real people.
5. For a large change (several files or an architecture decision), end with what changed and why in a few lines, plus one question that checks the owner still understands their own code.

`npm run verify` runs four parts side by side: oxlint, the frontend tests (`npm run test:web`: `src/**/*.test.js` and `scripts/*.test.*`), the Vite build and the backend suite in `backend/luax/test/`. Run one part with `node scripts/verify.mjs test:web`. A new frontend test file is picked up by its name alone. `npm run test:browser` runs the checks that need Chromium (`scripts/*.browser.mjs`) against one shared app; `node scripts/browser-checks.mjs <name>` runs some of them, and `scripts/first-load.browser.mjs` fails if the first load grows past its budget. GitHub Actions runs both on every push (`.github/workflows/verify.yml`), plus `backend/luax/test/crash.test.js` against a real PostgreSQL (`npm test` skips it without `DATABASE_URL`). If you touched the gateway, permissions or realtime code, also run `npm --prefix backend/luax run test:load` (it must keep 5,192 people connected).

`node scripts/live-check.mjs` checks what is published (about 10 s): it opens production, and on pruebas it creates a committee, votes in it and deletes it. Run it after every deployment; the owner's daily watcher (the `bots` repository, outside this one) runs it too.
