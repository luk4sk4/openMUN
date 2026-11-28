# WS3: Security and integrity suite

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Work on branch `test/security-suite`. Read [the master plan](2026-11-28-openmun-resilience-master.md) first: its server rules apply here.

**Goal:** One command per layer proves that OpenMUN does not leak data between conferences, committees or roles, survives hostile input, keeps its database consistent through crashes and restores, holds steady memory, and exposes nothing beyond HTTPS and SSH.

**Architecture:** New `node:test` files next to the existing `security.test.js` (role table, pushes, credentials) and `hardening.test.js` (limiters, sessions, snapshot writes), using the same harness (`test/support/harness.js`: `post(base, path, body, token)`, `connect(base, token)`). They run in `npm test` on PGlite, and on PostgreSQL where they need it, as `postgres.test.js` does.

Two standalone tools run on LUAX:
- `backend/luax/scripts/check-integrity.js` checks database invariants.
- `scripts/security/scan-surface.sh` scans ports, TLS, headers and runs a ZAP baseline.

Every bug found gets a failing test before its fix.

**Tech stack:** Node 20 test runner, fast-check (property-based fuzzing; pinned exact version), PostgreSQL 16, Docker images pinned by version (gitleaks, testssl.sh, OWASP ZAP), nmap.

## Global constraints

- Permission truth is `src/services/policy.js` (`module.exports = { actions, commands, sessionActions, has, ALL, MEMBERS, PRIVILEGED }`). Tests iterate over it; they never copy it.
- RPC names in use: `committee.command`, `committee.create`, `committee.credentials`, `committee.delete`, `committee.get`, `committee.join`, `committee.leave`, `committee.session`, `committee.update`, `conference.summary`, `conference.update`, `profiles.create`, `profiles.import`, `profiles.list`, `profiles.revoke`, `profiles.rotate`, `profiles.update` (plus whatever `actions` lists; the table wins).
- Refusals must be 4xx-equivalent RPC errors with public messages. A 500, a stack trace or SQL text in any response is a failure.
- Scans touch only openmun hosts and 82.70.73.77. ZAP runs against **pruebas** only. Never scan the `app-db` container or other services on the box beyond the port list; report them.
- Never print or commit secrets. Findings that are real secrets go to the user for rotation (the GitHub repo is public).

## Review focus

1. **A conference-wide user of conference A guessing conference B's committee id.** Expect a refusal with no B data. Task 2.
2. **`__proto__` and `constructor` keys inside `datos_json`, `estado_debate` or `profiles.import` rows.** Expect a rejection or inert storage, and `({}).polluted === undefined` afterwards. Task 3.
3. **SIGKILL right after a vote is acknowledged.** The vote is there after restart ("honest confirmations"). Task 5.
4. **Admin tokens past `MAX_TOKENS` or their lifetime.** The oldest is dropped or expired, and memory stays bounded. Task 6.
5. **A restore from last night's dump** passes the integrity checker with identical row counts. Task 5, step 5.

---

### Task 1: Secrets and dependency advisories

**Files:**
- Create: `scripts/security/scan-repo.sh`, `.gitleaks.toml`

**Interfaces:**
- Produces: `scripts/security/scan-repo.sh` with exit 0 and `PASS`, or exit 1 and a summary. It runs:
  - `docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:<pinned> detect --source /repo --log-opts="--all" --config /repo/.gitleaks.toml --redact`
  - `npm audit --omit=dev --audit-level=high` at the root and in `backend/luax`.

- [ ] **Step 1:** Write the script with no allowlist yet. Run it. Expected: findings (at least the test passwords in `test/admin.test.js`).
- [ ] **Step 2:** Allowlist only test fixtures and `.env.example` placeholders in `.gitleaks.toml`, path by path. For each remaining finding, tell the user what and where (redacted) so they can rotate it. Do not rewrite git history without their go-ahead.
- [ ] **Step 3:** Fix high and critical production advisories by upgrading. Run `npm test` and `npm run build` after each upgrade.
- [ ] **Step 4:** Re-run. Expected: `PASS`. Commit: `chore(security): scan the whole git history for secrets and fail on high advisories`.

### Task 2: No data crosses conferences, committees or roles

**Files:**
- Create: `backend/luax/test/tenancy.test.js`

**Interfaces:**
- Consumes: harness `post` and `connect`, and `policy.js` exports.
- Produces: helper `seedTwoConferences(base)` inside the test file. It returns `{ A, B }`, each with `{ conferenceId, committeeIds: [two ids], tokens: { org, staff, chair, secretariat, backroom, delegate, observer }, documentId, messageId }`.

- [ ] **Step 1:** Write the tests:
  - `every action with conference A credentials and conference B ids is refused and leaves B unchanged`: for each role in A, for each RPC name in `actions`/`commands`, call it with B's ids (conference, committee, document, message). Assert an RPC error that is not 5xx, and that `JSON.stringify` of B's `conference.summary` and `committee.get` (read with B's org) is identical before and after.
  - `no push received by conference A carries conference B ids`: every client of A records pushes while B's chair runs a vote, a note and a notice. Assert no recorded payload contains B's conference id or committee ids.
  - `no response or push contains credential material`: collect every response and push in this file. Assert no object key matches `/^(pin(_\w+)?|pin_mesa|verifier|hash|password)$/i` and no string matches `/\$argon2|\$scrypt|SELECT |INSERT |at \S+\.js:\d+/`.
  - `history backups of B are refused to A's organization`: `post` the backup routes of `src/routes/index.js` with A's org token and B's id → 403 or 404.
- [ ] **Step 2:** `node --test test/tenancy.test.js`. Expected: PASS, or a failure that is a real bug. For each failure, keep the failing test, fix in `src/`, and re-run.
- [ ] **Step 3:** `npm test`. Expected: all pass. Commit: `test(security): sweep every action across conferences and roles for leaks and credential material`.

### Task 3: Hostile input cannot crash, pollute or corrupt

**Files:**
- Create: `backend/luax/test/fuzz.test.js`
- Modify: `backend/luax/package.json` (devDependency `fast-check`, exact version)

- [ ] **Step 1:** Write `every action survives 200 random payloads per role`. Per RPC name, use `fc.assert(fc.asyncProperty(payloadArb, …), { numRuns: 200 })`. `payloadArb` mixes:
  - `fc.anything()`
  - objects with `__proto__`, `constructor` and `prototype` keys
  - strings of 1 MB
  - arrays nested 10,000 deep
  - `NaN`, `Infinity`, negative and float indices
  - each RPC's real argument shape with one field replaced

  Assert:
  - the call settles with a result or an RPC error, never a disconnect for small payloads;
  - `GET /readyz` → 200;
  - `({}).polluted === undefined` and `Object.prototype` has no new keys;
  - for refused calls, the committee's state revision is unchanged.
- [ ] **Step 2:** Write `an oversized frame disconnects only its sender`. Emit a payload larger than the server's `maxHttpBufferSize`. Assert that this socket closes and another connected client still receives a push.
- [ ] **Step 3:** Run it. Expected: PASS or real bugs. Fix each with its failing case kept as a fixed example in the test.
- [ ] **Step 4:** Commit: `test(security): property-based fuzzing of every action, including prototype pollution and oversized frames`.

### Task 4: Database integrity checker

**Files:**
- Create: `backend/luax/scripts/check-integrity.js`, `backend/luax/test/integrity.test.js`

**Interfaces:**
- Produces:
  - `checkIntegrity(db, { documentsDir }) → Promise<{ violations: Array<{ check: string, detail: object }>, warnings: Array<…> }>`, exported from the script. `db` is the same query interface as `src/config/db.js`.
  - CLI: `node scripts/check-integrity.js`, which reads `.env` the way `server.js` does, prints JSON, and exits 1 when there are violations.
  - Checks (violations):
    - orphans for every parent/child pair in the schema (read `src/db/` migrations for the tables), for example committees whose conference is missing and profiles whose committee or conference is missing;
    - a committee's `conferencia_id` disagrees with its profiles or documents;
    - a document row has no file under `documentsDir`, or a file has no row;
    - a stored debate state does not parse, or is rejected by the validation `src/shared/debate.mjs` applies when loading;
    - the schema version is not the latest migration;
    - a sequence is below `max(id)`.
  - Warnings: data past the retention limits (conference > 1 year since last change, notice or message > 1 month), since cleanup runs hourly.

- [ ] **Step 1:** Write `integrity.test.js` on PGlite with `createServer` from the harness. One test per check: a clean seeded DB → `violations: []`. Then corrupt it on purpose (insert an orphan profile, delete a document file, write `'{'` into a debate state, set a sequence to 1) and assert the matching `check` name appears.
- [ ] **Step 2:** Run it. Expected: FAIL (module missing). Implement. Run again. Expected: PASS.
- [ ] **Step 3:** On LUAX, run against the pruebas DB of the running release (read-only role). Expected: `violations: []`. Run against production only with the user's go-ahead.
- [ ] **Step 4:** Commit: `feat(integrity): a checker for orphans, document files, debate state, schema version and sequences`.

### Task 5: Crash consistency and a backup restore drill

**Files:**
- Create: `backend/luax/test/crash.test.js`, `scripts/security/backup-drill.sh`

- [ ] **Step 1:** `crash.test.js`, which skips without a PostgreSQL URL, like `postgres.test.js`. Start the server with `test/load/server-process.js`. Make 300 acknowledged writes (votes, notes, debate actions) across 3 committees. SIGKILL the process right after the last acknowledgement, then restart it. Assert that every acknowledged write is readable and that `checkIntegrity` reports no violations.
- [ ] **Step 2:** Run it with the PostgreSQL URL used for `postgres.test.js`. Expected: PASS, or a real bug in the snapshot write queue. Fix it with the test kept.
- [ ] **Step 3:** `backup-drill.sh <db-name>` (runs on LUAX). Steps:
  - `pg_dump` from the `openmun-postgres` container;
  - create `openmun_drill_<ts>` and restore into it;
  - run `check-integrity.js` against it;
  - compare `count(*)` per table between the source and the drill DB;
  - drop the drill DB.

  It prints `PASS` and exits 0 when everything matches.
- [ ] **Step 4:** Commit: `test(integrity): acknowledged writes survive a kill, and a scripted restore drill`.
- [ ] **Step 5:** Run the drill on LUAX against the pruebas DB, then against production with the user's go-ahead (it is read-only on the source). Record the results in `docs/RESULTADOS_SEGURIDAD.md`.

### Task 6: Memory stays bounded

**Files:**
- Create: `backend/luax/test/memory.test.js`
- Modify: `backend/luax/package.json` (`"test": "node --expose-gc --test test/*.test.js"`)

- [ ] **Step 1:** Write `thirty rounds of 300 people joining, acting and leaving do not grow the heap`. The server is in-process with `ADMIN_PASSWORD` set. Each round: 300 sign-ins (spread over 3 committees), join, one vote and one note each, then disconnect. After round 5, `global.gc()` and record `process.memoryUsage().heapUsed`; after round 30, the same. Assert:
  - round 30 ≤ round 5 × 1.10;
  - `/api/admin/estado` `realtime` reports 0 connections.
- [ ] **Step 2:** Write `admin tokens and limiter entries stay bounded`. 500 admin sign-ins keep at most `MAX_TOKENS` live tokens (from `src/routes/admin.js`). Tokens past their lifetime are refused. 10,000 failed PIN attempts from 10,000 `X-Forwarded-For` addresses behind the local proxy leave the limiter map at or below its documented cap (read `src/services` limiter for the cap; add one if none exists, test first).
- [ ] **Step 3:** Run it. Expected: PASS or real leaks. Fix each with its test.
- [ ] **Step 4:** Commit: `test(security): heap, admin tokens and limiter entries stay bounded under churn`.

### Task 7: The exposed surface

**Files:**
- Create: `scripts/security/scan-surface.sh`, `docs/RESULTADOS_SEGURIDAD.md`

**Interfaces:**
- Produces: `scripts/security/scan-surface.sh <pruebas|production>`. It exits 1 on any failure and prints one line per check:
  - `nmap -Pn -p- 82.70.73.77`: only 22 and 443 are open.
  - `docker run --rm drwetter/testssl.sh:<pinned> --quiet --severity HIGH https://<host>` for each host of the target: no HIGH or CRITICAL finding.
  - Headers on the frontend and API: CSP, HSTS and nosniff are present.
  - CORS: `curl -H "Origin: https://evil.example"` gets no `access-control-allow-origin`.
  - SSH: `ssh … 'sudo sshd -T'` shows `passwordauthentication no` and `permitrootlogin` other than `yes`.
  - pruebas only: `docker run --rm -t ghcr.io/zaproxy/zaproxy:<pinned> zap-baseline.py -t https://pruebas.openmun.app -I`, with no High alert.

- [ ] **Step 1:** Write the script. Run `scan-surface.sh pruebas` now. While pruebas is still behind Cloudflare, the TLS and header lines describe Cloudflare's edge; mark them as provisional in the results file.
- [ ] **Step 2:** Run it again after WS1 switches pruebas, then production (with the go-ahead). Record both runs in `docs/RESULTADOS_SEGURIDAD.md`. Report the `app-db` container (published on 0.0.0.0:5432; it belongs to another app) to the user, without changing it.
- [ ] **Step 3:** Commit: `test(security): one script for open ports, TLS, headers, CORS, SSH and a ZAP baseline`.
