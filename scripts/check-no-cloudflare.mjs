#!/usr/bin/env node
// Fails when a built site still points browsers at a Cloudflare- or Supabase-hosted address.
// On LaLiga match days Spanish ISPs block shared Cloudflare IPs, so any of these hosts in the
// bundle can break the app. Supabase is reached through supabase.openmun.app on LUAX instead.
//
// Usage: node scripts/check-no-cloudflare.mjs <dir>
// Exit 0 and "PASS" when clean; exit 1 and one "file: host" line per hit otherwise.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, basename, join, relative } from 'node:path';

export const FORBIDDEN_HOSTS = [
  'cloudflareinsights.com',
  'cdnjs.cloudflare.com',
  'supabase.co',
  'workers.dev',
  'pages.dev',
  // Public CDNs the app used to load from; both resolve to Cloudflare IPs.
  'flagcdn.com',
  'cdnfonts.com',
];

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.html', '.json', '.webmanifest', '.txt']);
const TEXT_NAMES = new Set(['_headers']);

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

const isText = (path) => TEXT_EXTENSIONS.has(extname(path).toLowerCase()) || TEXT_NAMES.has(basename(path));

// "supabase.co" must not match "supabase.com" (docs links) or "supabase.openmun.app".
const patterns = FORBIDDEN_HOSTS.map((host) => ({
  host,
  regex: new RegExp(`${host.replace(/\./g, '\\.')}(?![a-z0-9-])`, 'i'),
}));

// In JavaScript, a quoted wildcard such as "*.supabase.co" is a hostname pattern, not an address the
// app calls (supabase-js lists it as a default target for trace headers). Wildcards elsewhere, such
// as a CSP in _headers or index.html, still count.
const JS_WILDCARD = /["'`]\*\.[a-z0-9.-]+["'`]/gi;
const JS_EXTENSIONS = new Set(['.js', '.mjs']);

export function findForbiddenHosts(dir) {
  const hits = [];
  for (const path of walk(dir)) {
    if (!isText(path)) continue;
    let text = readFileSync(path, 'utf8');
    if (JS_EXTENSIONS.has(extname(path).toLowerCase())) text = text.replace(JS_WILDCARD, '""');
    for (const { host, regex } of patterns) {
      if (regex.test(text)) hits.push({ file: relative(dir, path).split('\\').join('/'), host });
    }
  }
  return hits;
}

const isMain = process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]));
if (isMain) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Usage: node scripts/check-no-cloudflare.mjs <dir>');
    process.exit(2);
  }
  try {
    if (!statSync(dir).isDirectory()) throw new Error('not a directory');
  } catch {
    console.error(`FAIL: ${dir} is not a directory (run npm run build first?)`);
    process.exit(2);
  }
  const hits = findForbiddenHosts(dir);
  if (hits.length === 0) {
    console.log('PASS');
    process.exit(0);
  }
  for (const { file, host } of hits) console.log(`${file}: ${host}`);
  console.log(`FAIL (${hits.length} hit${hits.length === 1 ? '' : 's'})`);
  process.exit(1);
}
