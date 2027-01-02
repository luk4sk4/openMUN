#!/usr/bin/env node
// Match-day check: does OpenMUN load without touching an address that LaLiga's blocks can hit?
//
//   node scripts/matchday-check.mjs --target <production|pruebas> [--isolated]
//
// Default mode: Chromium opens the site, the delegation join form and the conference join view
// (submitting an unknown conference ID, so the page calls the API without signing in), and
// records every host it contacted. Each host, plus the other openmun hosts the app uses, is
// resolved (A and AAAA). It fails when an address sits in Cloudflare's published ranges or in
// hayahora.futbol's list of blocked addresses, unless the host is an allowed Google host.
//
// --isolated: Chromium resolves only openmun hosts (every other name fails to resolve). It passes
// when the home page and both join views render, no page error occurs, and no request outside
// openmun failed to resolve. Google fonts and sign-in may fail there: the app works without them.
//
// Prints PASS, or FAIL with one line per offending host and address.
import { promises as dns } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { chromium } from 'playwright';

const TARGETS = {
  production: { frontend: 'openmun.app', api: 'api.openmun.app', extra: ['www.openmun.app'] },
  pruebas: { frontend: 'pruebas.openmun.app', api: 'pruebasapi.openmun.app', extra: [] },
};
// Third parties the app may use; Google is in no LaLiga block list.
const ALLOWED_THIRD_PARTY = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com', 'www.googleapis.com']);

// Used when cloudflare.com cannot be reached (it is itself on Cloudflare). Published 2026-11-28.
const FALLBACK_CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

function parseArgs(argv) {
  const args = { target: null, isolated: false, headed: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--isolated') args.isolated = true;
    else if (arg === '--headed') args.headed = true;
    else if (arg === '--target') args.target = argv[++i];
    else if (arg.startsWith('--target=')) args.target = arg.slice('--target='.length);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!TARGETS[args.target]) throw new Error('Usage: node scripts/matchday-check.mjs --target <production|pruebas> [--isolated]');
  return args;
}

async function fetchText(url, timeoutMs = 15_000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'openmun-matchday-check' } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

function addRange(list, cidr) {
  const [address, prefix] = cidr.trim().split('/');
  const type = isIP(address) === 6 ? 'ipv6' : 'ipv4';
  if (!isIP(address)) return;
  if (prefix === undefined) list.addAddress(address, type);
  else list.addSubnet(address, Number(prefix), type);
}

async function cloudflareRanges() {
  const list = new BlockList();
  let source = 'cloudflare.com';
  try {
    const text = (await fetchText('https://www.cloudflare.com/ips-v4')) + '\n' + (await fetchText('https://www.cloudflare.com/ips-v6'));
    const ranges = text.split(/\s+/).filter(Boolean);
    if (ranges.length < 10) throw new Error('short list');
    ranges.forEach(range => addRange(list, range));
  } catch (error) {
    source = `built-in list (cloudflare.com unavailable: ${error.message})`;
    FALLBACK_CLOUDFLARE.forEach(range => addRange(list, range));
  }
  return { list, source };
}

// hayahora.futbol/estado/data.json: { data: [{ ip, isp, description, stateChanges }] }
async function hayahoraBlocked() {
  try {
    const json = JSON.parse(await fetchText('https://hayahora.futbol/estado/data.json'));
    const list = new BlockList();
    const ips = new Set();
    for (const entry of json.data ?? []) {
      if (typeof entry?.ip !== 'string') continue;
      ips.add(entry.ip);
      addRange(list, entry.ip);
    }
    return { list, size: ips.size, lastUpdate: json.lastUpdate };
  } catch (error) {
    return { list: null, error: error.message };
  }
}

// A and AAAA records as several resolvers see them: the system one (some machines run a local DNS
// proxy that refuses direct queries) and three public ones, queried separately. The union counts:
// a resolver that still caches an old answer (a proxied address, or "no such name" from before a
// record existed) is what some visitors get too. The OS lookup is the last resort.
const resolvers = [dns, ...['8.8.8.8', '1.1.1.1', '9.9.9.9'].map(server => {
  const resolver = new dns.Resolver({ timeout: 5_000, tries: 2 });
  resolver.setServers([server]);
  return resolver;
})];

async function resolveAll(host) {
  const addresses = new Set();
  await Promise.all(resolvers.flatMap(resolver => [
    resolver.resolve4(host).then(list => list.forEach(address => addresses.add(address)), () => {}),
    resolver.resolve6(host).then(list => list.forEach(address => addresses.add(address)), () => {}),
  ]));
  if (addresses.size === 0) {
    for (const entry of await dns.lookup(host, { all: true }).catch(() => [])) addresses.add(entry.address);
  }
  return [...addresses];
}

const isOpenmun = host => host === 'openmun.app' || host.endsWith('.openmun.app');

async function visit({ target, isolated, headed }) {
  const { frontend, api, extra } = TARGETS[target];
  const launchArgs = [];
  if (isolated) {
    const keep = [frontend, api, ...extra].map(host => `EXCLUDE ${host}`).join(', ');
    launchArgs.push(`--host-resolver-rules=MAP * ~NOTFOUND, ${keep}`);
  }
  const browser = await chromium.launch({ headless: !headed, args: launchArgs });
  const hosts = new Set();
  const failed = [];
  const pageErrors = [];
  const steps = [];
  try {
    const context = await browser.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 800 } });
    const note = url => {
      try {
        const { protocol, hostname } = new URL(url);
        if (/^(https?|wss?):$/.test(protocol)) hosts.add(hostname);
      } catch { /* data:, blob: */ }
    };
    context.on('request', request => note(request.url()));
    context.on('requestfailed', request => failed.push({ url: request.url(), error: request.failure()?.errorText ?? 'failed' }));
    const page = await context.newPage();
    page.on('websocket', socket => note(socket.url()));
    page.on('pageerror', error => pageErrors.push(error.message));

    const home = `https://${frontend}/`;
    const step = async (name, fn) => {
      try {
        await fn();
        steps.push({ name, ok: true });
      } catch (error) {
        steps.push({ name, ok: false, error: error.message.split('\n')[0] });
      }
    };
    const settle = () => page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});

    // During a maintenance window (the app's own page, or Nginx's 503 page on LUAX) only the page
    // itself and the hosts are checked: the join views are switched off on purpose.
    let maintenance = false;
    await step('home page renders', async () => {
      const response = await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      const join = page.getByText(/Unirse como Delegaci[oó]n|Join as a Delegation/i).first();
      const notice = page.getByRole('heading', { name: /est[aá] en mantenimiento|is under maintenance/i }).first();
      await join.or(notice).first().waitFor({ timeout: 30_000 });
      maintenance = response?.status() === 503 || await notice.isVisible().catch(() => false);
      await settle();
    });
    if (maintenance) {
      await context.close();
      for (const host of [frontend, api, ...extra]) hosts.add(host);
      return { hosts: [...hosts].sort(), failed, pageErrors, steps, maintenance };
    }
    await step('delegation join form renders', async () => {
      // «Entrar», next to the room code; until January 2027, a button of its own.
      await page.getByRole('button', { name: /^(Entrar|Enter)$|Unirse como Delegaci[oó]n|Join as a Delegation/i }).first().click();
      // The form itself, not its title: a reworded title is not an outage.
      await page.locator('.join-form .join-room-input').waitFor({ timeout: 20_000 });
      await settle();
    });
    await step('conference join view renders and reaches the API', async () => {
      await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.getByRole('button', { name: /Unirse a una Conferencia|Join a Conference/i }).first().click();
      await page.getByRole('heading', { name: /Unirse a una Conferencia|Join a Conference/i }).waitFor({ timeout: 20_000 });
      const apiAnswer = page.waitForResponse(response => new URL(response.url()).hostname === api, { timeout: 20_000 });
      await page.getByPlaceholder(/hmun2026/i).fill('matchday-check');
      await page.getByRole('button', { name: /Entrar a la Conferencia|Enter (the )?Conference/i }).click();
      await apiAnswer;
      await settle();
    });
    await context.close();
  } finally {
    await browser.close();
  }
  for (const host of [frontend, api, ...extra]) hosts.add(host);
  return { hosts: [...hosts].sort(), failed, pageErrors, steps, maintenance: false };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { hosts, failed, pageErrors, steps, maintenance } = await visit(args);
  const problems = [];
  const notes = [];
  if (maintenance) notes.push('the site is in maintenance: only its page and the hosts were checked, not the join views');

  for (const { name, ok, error } of steps) {
    if (!ok) problems.push(`step "${name}" failed: ${error}`);
  }

  if (args.isolated) {
    for (const message of pageErrors) problems.push(`page error: ${message}`);
    const unresolved = failed.filter(({ error }) => /ERR_NAME_NOT_RESOLVED/.test(error));
    const seen = new Set();
    for (const { url } of unresolved) {
      const host = new URL(url).hostname;
      if (seen.has(host)) continue;
      seen.add(host);
      if (ALLOWED_THIRD_PARTY.has(host)) notes.push(`${host}: not resolvable in isolated mode (optional, allowed)`);
      else problems.push(`${host}: needed by the app but outside openmun (${url})`);
    }
  } else {
    const [{ list: cloudflare, source }, hayahora] = await Promise.all([cloudflareRanges(), hayahoraBlocked()]);
    notes.push(`Cloudflare ranges from ${source}`);
    if (hayahora.list) notes.push(`hayahora.futbol list: ${hayahora.size} addresses (updated ${hayahora.lastUpdate})`);
    else notes.push(`hayahora.futbol list unavailable (${hayahora.error}); only Cloudflare ranges checked`);
    for (const host of hosts) {
      if (ALLOWED_THIRD_PARTY.has(host)) continue;
      const addresses = await resolveAll(host);
      if (addresses.length === 0) {
        if (isOpenmun(host)) problems.push(`${host}: does not resolve`);
        continue;
      }
      for (const address of addresses) {
        const type = isIP(address) === 6 ? 'ipv6' : 'ipv4';
        if (cloudflare.check(address, type)) problems.push(`${host} ${address}: Cloudflare address`);
        else if (hayahora.list?.check(address, type)) problems.push(`${host} ${address}: on hayahora.futbol's blocked list`);
      }
    }
  }

  console.log(`Target: ${args.target}${args.isolated ? ' (isolated: only openmun hosts resolve)' : ''}`);
  console.log(`Hosts contacted or used: ${hosts.join(', ')}`);
  for (const line of notes) console.log(`  note: ${line}`);
  if (problems.length === 0) {
    console.log('PASS');
    return 0;
  }
  for (const line of problems) console.log(`  ${line}`);
  console.log('FAIL');
  return 1;
}

main().then(code => process.exit(code), error => {
  console.error(error.message);
  console.log('FAIL');
  process.exit(2);
});
