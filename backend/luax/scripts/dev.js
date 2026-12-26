// Local development server: the real backend on 127.0.0.1:3005 with an in-memory PostgreSQL
// (PGlite), so the frontend can be tried without a database server. Data is lost on exit.
//   node scripts/dev.js            then, from the repository root:
//   VITE_LUAX_API_URL=http://127.0.0.1:3005 npm run dev
const { env: testEnv } = require('../test/support/harness');
const { createTestDatabase } = require('../test/support/database');
const { createServer } = require('../server');

(async () => {
  const db = await createTestDatabase();
  const origins = process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173';
  // The /admin panel's password on this local server only; set ADMIN_PASSWORD to choose another.
  const adminPassword = process.env.ADMIN_PASSWORD || 'openmun-local-admin';
  // Every browser check of a run creates its conferences from this one address, within the same minute: the
  // limit that protects the public server would stop them halfway. It is tested, as it is there, in test/.
  const server = createServer(db, { ...testEnv, ALLOWED_ORIGINS: origins, ADMIN_PASSWORD: adminPassword }, { signInLimits: { perRegistration: 1000 } });
  const { port } = await server.start(Number(process.env.PORT || 3005));
  console.log('OpenMUN development backend on http://127.0.0.1:' + port + ' (in-memory database)');
  console.log('Allowed origins: ' + origins);
  console.log('Admin panel password (/admin): ' + adminPassword);
  const stop = async () => { await server.close(); await db.end(); process.exit(0); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
