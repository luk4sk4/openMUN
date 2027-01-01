const { field, uuid } = require('../../services/auth');
const cloud = require('../../services/cloud');

// Cloud saves of a Mesa's session (policy.js: role 'cloud' only). The account always comes from the
// session, never from the payload, so an account reaches only its own saves.
function createCloudHandlers({ db, sessions }) {
  return {
    async 'cloud.list'({ actor }) {
      return { comites: await cloud.list(db, actor.accountId), limites: { bytes: cloud.limits.bytes, comites: cloud.limits.committees } };
    },
    async 'cloud.load'({ actor, payload }) {
      return cloud.load(db, actor.accountId, uuid(payload.id));
    },
    async 'cloud.save'({ actor, payload }) {
      return cloud.save(db, actor.accountId, field(payload.nombre, 255), payload.datos, { onlyNew: payload.soloNuevo === true });
    },
    async 'cloud.delete'({ actor, payload }) {
      return cloud.remove(db, actor.accountId, uuid(payload.id));
    },
    // Signing out ends this session on the server, so a shared laptop forgets the account. The
    // session ends after the answer is on its way: ending it closes this very connection.
    async 'cloud.signOut'({ digest }) {
      setImmediate(() => sessions.end(digest).catch(error => console.error('Cloud sign-out failed:', error.code || error.name)));
      return {};
    }
  };
}

module.exports = { createCloudHandlers };
