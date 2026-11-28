const cloud = require('../services/cloud');

// Signing in to a cloud account (routes/index.js: HTTP only signs in). The session it returns is
// used on the realtime gateway like any other, for the cloud.* actions only.
//
// Limits, shared with every other sign-in: creating an account counts against the address's
// registration budget whether it succeeds or not; a wrong password counts as a failed attempt on
// that account name.
function registerCloudSignIn(router, db, sessions, limiter, pepper) {
  async function issue(res, account, status) {
    const { token, expiresAt } = await sessions.issue({ conferenceId: null, committeeId: null, role: 'cloud',
      userId: 'cloud:' + account.id, accountId: account.id, name: account.nombre });
    res.status(status).set('Cache-Control', 'no-store')
      .json({ token, expiresAt, role: 'cloud', accountId: account.id, name: account.nombre });
  }

  router.post('/nube/registro', async (req, res) => {
    limiter.register(req.ip);
    const name = cloud.accountName(req.body?.nombre);
    const password = cloud.newPassword(req.body?.password);
    await issue(res, await cloud.register(db, name, password, pepper), 201);
  });

  router.post('/nube/acceso', (req, res) => {
    const name = cloud.accountName(req.body?.nombre);
    return limiter.attempt(req.ip, 'cloud:' + cloud.accountKey(name), async () => {
      const account = await cloud.signIn(db, name, cloud.passwordInput(req.body?.password), pepper);
      await issue(res, account, 200);
    });
  });
}

module.exports = { registerCloudSignIn };
