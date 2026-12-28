#!/usr/bin/env bash
# What OpenMUN exposes to the internet: open ports, TLS, security headers, CORS, SSH, and (pruebas only)
# an OWASP ZAP baseline. Run from OUTSIDE LUAX, so the port scan sees what the internet sees.
#
#   LUAX_SSH="-i <key> ubuntu@82.70.73.77" scripts/security/scan-surface.sh <pruebas|production>
#
# One line per check (ok/FAIL), exit 1 on any failure. LUAX_SSH is used for `sudo sshd -T` and, where
# Docker is not installed locally, to run the pinned testssl.sh and ZAP containers on LUAX itself
# (they reach the public names through the server's own address). Only OpenMUN hosts and 82.70.73.77
# are touched; ZAP runs against pruebas only. Needs curl, node and ssh; nmap is used when present.
set -uo pipefail

target=${1:-}
ip=82.70.73.77
case "$target" in
  pruebas) web=https://pruebas.openmun.app; api=https://pruebasapi.openmun.app; hosts=(pruebas.openmun.app pruebasapi.openmun.app) ;;
  production) web=https://openmun.app; api=https://api.openmun.app; hosts=(openmun.app www.openmun.app api.openmun.app) ;;
  *) echo "usage: scan-surface.sh <pruebas|production>"; exit 2 ;;
esac
: "${LUAX_SSH:?set LUAX_SSH to the ssh options and destination of LUAX, e.g. \"-i key ubuntu@$ip\"}"
here=$(cd "$(dirname "$0")" && pwd)
# testssl.sh publishes ARM builds (LUAX is arm64) only under ghcr.io and its rolling 3.2 tag: pinned by digest.
TESTSSL_IMAGE=ghcr.io/testssl/testssl.sh:3.2@sha256:3016ddbe55c426d25a68364be6a19f7cb91cde335cb7b094df70ec67d6214ce4
ZAP_IMAGE=ghcr.io/zaproxy/zaproxy:2.15.0@sha256:8dc78e39fafc3281ac2cf54eab05c3ea02721a1ea58f1c135f981a57f4e218b1
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0
ok() { echo "ok   $*"; }
fail() { echo "FAIL $*"; failures=$((failures + 1)); }
# shellcheck disable=SC2086 # LUAX_SSH holds options and the destination on purpose.
luax() { ssh $LUAX_SSH -o BatchMode=yes -o ConnectTimeout=15 "$@"; }
docker_run() {
  if command -v docker >/dev/null; then docker run "$@"; else luax "docker run $(printf '%q ' "$@")"; fi
}

# 1. Ports: only SSH, HTTPS and the HTTP redirect answer from the internet.
if command -v nmap >/dev/null; then
  nmap -Pn -p- --open -oG - "$ip" | grep -oE '[0-9]+/open' | cut -d/ -f1 >"$work/ports"
else
  node "$here/portscan.mjs" "$ip" >"$work/ports"
fi
open=$(paste -sd' ' "$work/ports")
if [ "$open" = "22 80 443" ]; then ok "ports: only 22, 80 and 443 open on $ip"; else fail "ports: open on $ip: ${open:-none}"; fi
# Port 80 redirects openmun.app to HTTPS and answers nothing to any other name.
redirect=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 20 --resolve "openmun.app:80:$ip" http://openmun.app/privacy)
if [ "$redirect" = "301 https://openmun.app/privacy" ]; then ok "http: redirects to https"; else fail "http: openmun.app answered $redirect"; fi
other=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 --resolve "api.openmun.app:80:$ip" http://api.openmun.app/)
if [ "$other" = 000 ]; then ok "http: no answer for other names"; else fail "http: api.openmun.app answered $other"; fi

# 2. TLS of every host of the target: no HIGH or CRITICAL finding.
for host in "${hosts[@]}"; do
  # Every finding is recorded (so the counts show the scan ran); only HIGH and CRITICAL fail.
  docker_run --rm --entrypoint sh "$TESTSSL_IMAGE" -c \
    "testssl.sh --quiet --color 0 --warnings off --jsonfile /tmp/r.json https://$host >/dev/null 2>&1; cat /tmp/r.json" \
    >"$work/tls-$host.json" 2>/dev/null
  verdict=$(node -e '
    let found; try { found = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); } catch { console.log("no report"); process.exit(1); }
    const bad = found.filter(item => ["HIGH", "CRITICAL", "FATAL"].includes(item.severity));
    const counts = {};
    for (const item of found) counts[item.severity] = (counts[item.severity] ?? 0) + 1;
    const protocols = found.filter(item => /^(SSLv2|SSLv3|TLS1|TLS1_1|TLS1_2|TLS1_3)$/.test(item.id)).map(item => item.id + " " + item.finding).join(", ");
    const medium = found.filter(item => item.severity === "MEDIUM").map(item => item.id).join(", ");
    console.log((bad.map(item => item.id + ": " + item.finding).join("; ") || JSON.stringify(counts)) + " | " + protocols + (medium ? " | MEDIUM: " + medium : ""));
    process.exit(bad.length || !found.length ? 1 : 0);' "$work/tls-$host.json")
  if [ $? -eq 0 ]; then ok "tls $host: no HIGH or CRITICAL $verdict"; else fail "tls $host: $verdict"; fi
done

# 3. Security headers of the web app and the API.
header_check() {
  local name=$1 url=$2
  curl -sS -o /dev/null -D "$work/headers" --max-time 20 "$url" || { fail "headers $name: $url unreachable"; return; }
  local missing=()
  grep -qi '^content-security-policy:' "$work/headers" || missing+=(CSP)
  grep -qi '^strict-transport-security: *max-age=[1-9]' "$work/headers" || missing+=(HSTS)
  grep -qi '^x-content-type-options: *nosniff' "$work/headers" || missing+=(nosniff)
  if [ ${#missing[@]} -eq 0 ]; then ok "headers $name: CSP, HSTS and nosniff"; else fail "headers $name ($url): missing ${missing[*]}"; fi
}
header_check web "$web/"
header_check api "$api/readyz"

# 4. CORS: a foreign origin gets no Access-Control-Allow-Origin, on a request or a preflight.
cors=$( { curl -sS -o /dev/null -D - --max-time 20 -H 'Origin: https://evil.example' "$api/readyz"
  curl -sS -o /dev/null -D - --max-time 20 -X OPTIONS -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: POST' "$api/api/acceso"; } \
  | grep -i '^access-control-allow-origin' )
if [ -z "$cors" ]; then ok "cors: a foreign origin is not allowed"; else fail "cors: $cors"; fi

# 5. SSH: keys only, no root password login.
sshd=$(luax 'sudo sshd -T' 2>/dev/null | grep -E '^(passwordauthentication|permitrootlogin|kbdinteractiveauthentication) ')
if grep -qx 'passwordauthentication no' <<<"$sshd" && ! grep -qx 'permitrootlogin yes' <<<"$sshd"; then
  ok "ssh: $(paste -sd' ' <<<"$sshd")"
else
  fail "ssh: ${sshd:-sshd -T unreadable}"
fi

# 6. pruebas only: OWASP ZAP baseline (spider and passive scan) of the web app, no High alert.
if [ "$target" = pruebas ]; then
  docker_run --rm --entrypoint sh "$ZAP_IMAGE" -c \
    "mkdir -p /zap/wrk && zap-baseline.py -t $web -I -J zap.json >/dev/null 2>&1; cat /zap/wrk/zap.json" >"$work/zap.json" 2>/dev/null
  verdict=$(node -e '
    let report; try { report = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); } catch { console.log("no report"); process.exit(1); }
    const alerts = report.site.flatMap(site => site.alerts);
    const names = ["Informational", "Low", "Medium", "High"];
    const byRisk = names.map((name, risk) => name + " " + alerts.filter(alert => Number(alert.riskcode) === risk).length).join(", ");
    const high = alerts.filter(alert => Number(alert.riskcode) === 3).map(alert => alert.name);
    console.log(byRisk + (high.length ? " — " + high.join("; ") : ""));
    process.exit(high.length ? 1 : 0);' "$work/zap.json")
  if [ $? -eq 0 ]; then ok "zap baseline $web: no High alert ($verdict)"; else fail "zap baseline $web: $verdict"; fi
  # Medium and Low alerts, for the results file.
  node -e '
    const report = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const alert of report.site.flatMap(site => site.alerts).filter(alert => Number(alert.riskcode) >= 1)) {
      console.log("     " + alert.riskdesc + ": " + alert.name + " (" + alert.count + ")");
    }' "$work/zap.json" 2>/dev/null
fi

if [ "$failures" -eq 0 ]; then echo PASS; else echo "$failures check(s) failed"; exit 1; fi
