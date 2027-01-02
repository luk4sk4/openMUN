#!/usr/bin/env node
// Does the published openMUN work, used as people use it? Takes about 15 s:
//
//   node scripts/live-check.mjs
//
// Production is only opened: its home page must render without errors and its API must be ready.
// Pruebas is used: a conference with one committee, a chair who opens a vote, a delegation that casts
// it, and a second chair session that must read that vote from the server. The committee is deleted at
// the end; the empty conference stays (nothing deletes one) until the yearly cleanup.
//
// Prints one line per failure and exits with 1, or prints «OK». Needs Chromium (npx playwright install chromium).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createLuaxAccess } from '../src/services/luaxAccess.js';
import { createGateway } from '../src/services/luaxGateway.js';

const PRUEBAS_API = 'https://pruebasapi.openmun.app';

async function page(browser, url) {
  const context = await browser.newContext({ locale: 'es-ES' });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    // A button on the home page until January 2027, the label of the room code since then.
    await page.getByText(/Unirse como Delegaci[oó]n/i).first().waitFor({ timeout: 30_000 });
    assert.deepEqual(errors, [], 'errors on the page');
  } finally { await context.close(); }
}

async function ready(api) {
  const response = await fetch(`${api}/readyz`, { signal: AbortSignal.timeout(15_000) });
  assert.equal(response.status, 200, `HTTP ${response.status}`);
}

async function liveVote(api) {
  const id = 'check-' + crypto.randomUUID().slice(0, 8);
  const [orgPin, chairPin] = [crypto.randomUUID(), crypto.randomUUID()];
  const client = () => createLuaxAccess(api, fetch, Date.now, createGateway(api, { dispatch() {} }));
  const [org, chair, delegate, secondChair] = [client(), client(), client(), client()];
  const command = (channel, type, payload = {}) => channel.rpc('committee.command', { type, payload });
  const enterAsChair = async access => {
    await access.verifyChair(id, chairPin);
    const channel = access.gateway.channel(access.socketSession(id, id, 'chair'), id);
    await channel.rpc('committee.join');
    return channel;
  };
  let created = false;
  try {
    await org.registerConference({ id, nombre: 'Comprobación diaria', pin_admin: orgPin });
    await org.createCommittee(id, { id, nombre: 'Comprobación', pin_mesa: chairPin, datos_json: { paises: [{ nombre: 'Chad', estatus: 'Presente' }, { nombre: 'Perú', estatus: 'Presente' }] } });
    created = true;
    const { perfiles } = await org.importProfiles(id, [{ rol: 'delegate', nombre: 'Chad', comiteId: id, pais: 'Chad' }]);
    const mesa = await enterAsChair(chair);
    await command(mesa, 'SESSION_ACTION', { action: 'abrirVotacion', payload: { asunto: 'Comprobación' } });

    const session = await delegate.accessProfile(perfiles[0].codigo);
    const chad = delegate.gateway.channel(session, id);
    await chad.rpc('committee.join');
    await command(chad, 'CAST_VOTE', { vote: 'favor' });

    const { state } = await command(await enterAsChair(secondChair), 'REQUEST_FULL_SYNC');
    assert.deepEqual(Object.values(state.votacionSesion.votos), ['favor'], 'the vote did not reach the server');
  } finally {
    if (created) await org.deleteCommittee(id, id);
    for (const access of [org, chair, delegate, secondChair]) access.clear();
  }
}

const browser = await chromium.launch();
const checks = {
  'web de producción': () => page(browser, 'https://openmun.app/'),
  'API de producción': () => ready('https://api.openmun.app'),
  'web de pruebas': () => page(browser, 'https://pruebas.openmun.app/'),
  'votación en vivo en pruebas': () => liveVote(PRUEBAS_API)
};
const failures = (await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  try { await check(); } catch (error) { return `${name}: ${String(error.message).split('\n')[0]}`; }
}))).filter(Boolean);
await browser.close();
console.log(failures.join('\n') || 'OK');
process.exit(failures.length ? 1 : 0);
