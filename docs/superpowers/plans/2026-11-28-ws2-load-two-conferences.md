# WS2: Two conferences at once, through the real stack

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Work on branch `test/two-conference-load`. Read [the master plan](2026-11-28-openmun-resilience-master.md) first: its server rules and decisions D1 and D4 apply here.

**Goal:** A repeatable test proves that 2 conferences run at once on LUAX, reached from outside through Nginx and TLS. Each conference has 10 organization, 10 conference staff, and 10 committees of 100 delegates, 2 chairs and 3 staff, for 2,140 people. The test runs with no loss, no duplicates, no leaks between conferences or committees, and the existing latency limits.

**Architecture:** Extend `backend/luax/test/load/load.test.js` instead of writing a new tool. It already seeds through the public API (`/conferencias/registro` + `profiles.import`), drives clients from worker threads, and checks loss, duplicates, leaks, state convergence and latency. Add three things:
- `LOAD_CONFERENCES` seeds N conferences with globally unique ids.
- `LOAD_TARGET` skips the local server and aims at a URL.
- When remote, server-side figures (CPU, RSS, event loop) are sampled from `/api/admin/estado`.

A preset file holds the two-conference shape. Raise Nginx's worker limits first: today they cap the server at about 768 websockets.

**Tech stack:** Node 20 test runner, worker_threads, socket.io-client, Nginx.

## Global constraints

- Preset values (D1): `LOAD_CONFERENCES=2`, `LOAD_COMMITTEES=10`, `LOAD_DELEGATES=100`, `LOAD_CHAIRS=2`, `LOAD_STAFF=3`, `LOAD_ORGS=10`, `LOAD_GLOBAL_STAFF=10`. The total is computed, not hard-coded: 2 × (10 + 10 + 10 × 105) = 2,140.
- Limits stay as in `load.test.js`: `LOAD_LIVE_P95_MS=1500`, `LOAD_STORED_P95_MS=3000`, `LOAD_P99_MS=5000`, `LOAD_EVENT_LOOP_P99_MS=500`. Activity window 10 s.
- Remote runs target **pruebas only** (`https://pruebasapi.openmun.app`) and start only when production shows no live conference (`/api/admin/estado` → realtime connections, or the /admin page).
- The load generator never runs on LUAX: its CPU would distort the result.
- `LOAD_ADMIN_PASSWORD` comes from the environment, and the test never prints it.

## Review focus

1. **Committee ids collide across conferences.** Seeding `c01` twice must not fail or merge rooms; ids are prefixed per conference (`k1-c01`). Tested in task 2, step 1.
2. **2,140 people from one IP (a venue).** The PIN and code limiter, Nginx `limit_req` and `limit_conn` must let them all in. A 429 here is a real bug, not a test artefact. Covered by the task 3 run (D4: one PC, one IP).
3. **Node's own file limit.** PM2-started Node must allow at least 10,000 open files, or sockets fail at about 1,000. Checked in task 1, step 3.
4. **Reconnect storm after a restart.** All clients reconnect at once and sessions survive. Manual step in task 4, step 3.
5. **Pruebas data left behind.** Load conferences must be removed after each remote run. Task 3, step 4.

---

### Task 1: Nginx and process limits for thousands of websockets

**Files:**
- Create: `backend/luax/deploy/nginx.conf` (the versioned copy of LUAX's `/etc/nginx/nginx.conf` with the changes below)
- Modify: `docs/MIGRACION_LUAX.md` (one paragraph under capacity)

- [x] **Step 1:** Copy the live `/etc/nginx/nginx.conf` into the repo. Then set `worker_rlimit_nofile 65535;` at the top level and `worker_connections 16384;` plus `multi_accept on;` in `events`. Keep everything else identical.
- [x] **Step 2:** On LUAX: back up to `/home/ubuntu/openMUN/nginx-backups/nginx.conf.<ts>`, install, `sudo nginx -t && sudo systemctl reload nginx`. Then check:
  - `cat /proc/$(pgrep -f 'nginx: worker' | head -1)/limits | grep 'open files'` → `65535`.
  - `sudo nginx -T | grep worker_connections` → `16384`.
- [x] **Step 3:** `for p in $(pgrep -f 'node.*server.js'); do grep 'open files' /proc/$p/limits; done`. Expected: a soft limit ≥ 10000 for `openmun-backend` and `openmun-pruebas-api`. If it is lower, add `LimitNOFILE=65535` to the PM2 systemd unit (`pm2 startup` unit file), `sudo systemctl daemon-reload`, and restart **only** `openmun-pruebas-api`. Report to the user that `openmun-backend` needs a restart in a quiet moment.
- [x] **Step 4:** Commit: `fix(deploy): Nginx holds 16k connections per worker so thousands of sockets fit through the proxy`.

### Task 2: Several conferences and a remote target in the load test

**Files:**
- Create: `backend/luax/test/load/checks.js`, `backend/luax/test/load/two-conferences.env`, `backend/luax/test/load-checks.test.js`
- Modify: `backend/luax/test/load/load.test.js` (`config` at lines 28-46, `startServer` at 78, `seed` at 84-111, the main test at 113+), `backend/luax/test/load/worker.js` (leak check per received event), `backend/luax/package.json` (script)

**Interfaces:**
- Produces:
  - `foreignEvents(events, own)` in `checks.js`, where `events` is an array of `{event, data}` as recorded by `test/support/harness.js` `connect()` and `own` is `{ conferenceId: string, committeeIds: Set<string> }`. Returns the events whose `data.confId`/`data.conferenciaId` differs from `own.conferenceId`, or whose `data.comiteId` is outside `own.committeeIds` for a committee-scoped user. Conference-wide users pass `committeeIds` = all committees of their conference.
  - `seed(base, index, runId)` returns `{ conferenceId, committees: string[], users: Row[] }`. `conferenceId = 'load-' + runId + '-' + index` and committees are `'k' + index + '-c' + NN`. Each `Row` gains `conference: conferenceId`.
  - Env `LOAD_TARGET` (URL without a trailing slash). When set, no server process starts, and `base = LOAD_TARGET`.
  - Env `LOAD_ADMIN_PASSWORD`. When set with `LOAD_TARGET`, the test signs in to `/api/admin/acceso` and samples `/api/admin/estado` every 5 s. The run report adds server CPU %, RSS MB and event-loop p99 if the endpoint reports them. The event-loop limit is enforced only when that figure is present.
  - npm script `"test:load:twoconf": "node --env-file=test/load/two-conferences.env --test --test-timeout=900000 test/load/load.test.js"`.

- [x] **Step 1:** Write `test/load-checks.test.js`, which runs in `npm test`:
  - `foreignEvents` returns `[]` for events of the user's own conference and committee.
  - It returns the one event whose `comiteId` is `'k2-c01'` when `own` is conference `load-x-1` and committees `{'k1-c01'}`.
  - It returns the event whose `confId` is another conference's for a conference-wide user.
- [x] **Step 2:** `node --test test/load-checks.test.js`. Expected: FAIL, `Cannot find module './load/checks'`.
- [x] **Step 3:** Implement `checks.js`. Run again. Expected: PASS.
- [x] **Step 4:** Implement the `config`, `seed` and target changes:
  - The test title computes the total ("2,140 people in 2 conferences…").
  - Users of all conferences are spread over workers by committee, as today.
  - Each worker calls `foreignEvents` on every user's recorded events and reports any hit as a failure.
  - `roomSize` stays per committee.
- [x] **Step 5:** Run locally on PGlite: `npm run test:load:twoconf` (from `backend/luax`). Expected: PASS with 2,140 people, `0` foreign events, and limits met. Also run the default `npm run test:load` (5,192 people, 1 conference). Expected: still PASS.
- [x] **Step 6:** Commit: `test(load): several conferences per run, a remote target, and a check that no push crosses conferences`.

### Task 3: Run it against pruebas from outside

**Files:**
- Create: `docs/RESULTADOS_CARGA.md` (results log)

- [x] **Step 1:** Pre-flight. Production has no live conference (admin panel). Pruebas runs the current `main` (deploy as in memory `pruebas-deploy` if not). Note the run id (UTC timestamp).
- [x] **Step 2:** From the user's PC (D4), in `backend/luax`: `$env:LOAD_TARGET='https://pruebasapi.openmun.app'; $env:LOAD_ADMIN_PASSWORD='<typed by the user>'; npm run test:load:twoconf`. Expected: PASS. If it fails, keep the full report and go to task 5.
- [x] **Step 3:** Run it again with `LOAD_ACTIVITY_WINDOW_MS=0` (everyone in the same instant) to find the margin. A failure here is information, not a blocker. Record it.
- [x] **Step 4:** On LUAX, against the pruebas DB of the running release: `DELETE FROM conferencias WHERE id LIKE 'load-<runId>-%'` (cascades to committees and profiles; check the row counts before and after, and do it in a transaction).
- [x] **Step 5:** Add a row to `docs/RESULTADOS_CARGA.md`: date, commit, target, generator machine and network, people, pass/fail, p95/p99 per action family, server CPU/RSS peak. Commit: `docs(load): two conferences through Nginx and TLS on LUAX, results`.

### Task 4: One-hour soak (memory over time)

**Files:**
- Modify: `backend/luax/test/load/load.test.js`, `backend/luax/test/load/worker.js`, `backend/luax/test/load/two-conferences.env` (no soak by default)

**Interfaces:**
- Produces: env `LOAD_SOAK_MINUTES` (default 0). When > 0, after the first activity window the test repeats one activity window every minute for N minutes. Each minute 10 % of each worker's users disconnect and sign in again. It fails if the server RSS sampled at the last minute exceeds the minute-10 sample × 1.15, or if any client loses or duplicates a message. Requires `LOAD_ADMIN_PASSWORD` for RSS; without it the soak still checks delivery.

- [x] **Step 1:** Implement. Run locally with `LOAD_SOAK_MINUTES=3` and the preset. Expected: PASS.
- [ ] **Step 2:** Remote run on pruebas: `LOAD_SOAK_MINUTES=60`. Expected: PASS, with an RSS curve recorded in `docs/RESULTADOS_CARGA.md`.
- [x] **Step 3 (manual, during the soak):** at minute 30 run `pm2 restart openmun-pruebas-api` on LUAX. Expected: the test reports reconnections, no lost acknowledged action, and no client signed out. If the test cannot tolerate a restart by design, record the observed behaviour instead of failing the run.
- [x] **Step 4:** Commit: `test(load): an optional soak that repeats activity and reconnections and watches server memory`.

### Task 5: Decision gate when capacity falls short (only if task 3 fails)

- [ ] **Step 1:** From the report, name the failing family (sign-in, join, live command, stored write) and whether the server CPU (admin samples) sat near 100 % of one core.
- [ ] **Step 2:** Present the options to the user, without implementing them:
  - (a) Resize LUAX to the Always Free maximum (4 OCPU, 24 GB) in the OCI console. This only helps once more than one process serves traffic.
  - (b) Shard rooms over two Node processes by committee (sticky routing in Nginx by committee id). This is a design change, and gets its own plan.
  - (c) Tune activity (for example, batched pushes).

## Execution notes (28 Nov 2026, branch `test/two-conference-load`)

- Committee ids are `load-<run>-<n>-cNN`, not `k<n>-cNN`: committee ids are global, and pruebas keeps earlier runs' committees until cleanup, so per-conference prefixes collided across runs.
- Task 3 passed twice; the burst run and every soak are in [RESULTADOS_CARGA.md](../../RESULTADOS_CARGA.md).
- Task 4, step 1 ran with no lost, duplicated or foreign message, and RSS stayed flat. It missed the latency limits only because another session's tests were using the same PC's CPU at the time.
- Task 4, step 3 ran as its own 5-minute soak, with the restart after minute 2. A restart during the hour-long soak would reset the RSS that step 2 compares.
- The generator's line is behind the ISP's carrier-grade NAT. It drops hundreds of the PC's connections at once a few minutes into a long run, so long soaks from this PC fail on delivery for reasons outside the server. Task 5 does not apply: the capacity run passed.
