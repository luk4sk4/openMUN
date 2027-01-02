// The app for a browser check: the development backend (in-memory database) and Vite, each on a
// free port, and Chromium. Source edits made while it runs do not reload the page. Close it when done.
// Under scripts/browser-checks.mjs the app already runs (OPENMUN_TEST_APP) and only Chromium starts.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const freePort = () => new Promise((resolve, reject) => {
  const probe = createNetServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

export async function startApp() {
  if (process.env.OPENMUN_TEST_APP) {
    const browser = await chromium.launch();
    return { browser, url: process.env.OPENMUN_TEST_APP, close: () => browser.close() };
  }
  const [apiPort, webPort] = [await freePort(), await freePort()];
  const backend = spawn(process.execPath, ['backend/luax/scripts/dev.js'], {
    env: { ...process.env, PORT: String(apiPort), ALLOWED_ORIGINS: `http://localhost:${webPort},http://127.0.0.1:${webPort}` },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  await new Promise((resolve, reject) => {
    backend.once('exit', code => reject(new Error(`Development backend exited with code ${code}`)));
    backend.stdout.on('data', chunk => { if (String(chunk).includes('development backend on')) resolve(); });
  });
  process.env.VITE_MAINTENANCE = 'false';
  process.env.VITE_LUAX_API_URL = `http://127.0.0.1:${apiPort}`;
  // Links to a room stay in this app: a developer's own .env may point them at the real site.
  process.env.VITE_PUBLIC_APP_URL = '';
  // Its own dependency cache: sharing node_modules/.vite with another running Vite can leave the page
  // asking for files that the other one has just replaced.
  const cacheDir = mkdtempSync(join(tmpdir(), 'openmun-vite-'));
  const server = await createServer({ cacheDir, server: { port: webPort, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch();
  // Vite prepares the modules on the first visit; done here so that no test pays for it with its own time.
  const warm = await browser.newPage();
  await warm.goto(`http://localhost:${webPort}/`, { timeout: 90_000 });
  await warm.locator('.dashboard-tabs-scroll').waitFor({ timeout: 90_000 });
  await warm.close();
  return {
    browser,
    url: `http://localhost:${webPort}`,
    async close() {
      await browser.close();
      await server.close();
      backend.kill();
      rmSync(cacheDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  };
}
