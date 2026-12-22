// Signing out ends the session on the server, so a token left on a shared computer opens nothing.
// Tabs can share one session (a tab opened from the Mesa's starts with a copy of it): while another
// connection uses it, only this one leaves, and the last one to sign out ends it.
function createSessionHandlers({ sessions, socketsOf }) {
  return {
    async 'session.signOut'({ digest, socket }) {
      const shared = [...socketsOf(digest)].some(other => other !== socket);
      // This connection closes after its answer (onRevoke in gateway.js).
      if (!shared) await sessions.end(digest);
      return { ended: !shared };
    }
  };
}

module.exports = { createSessionHandlers };
