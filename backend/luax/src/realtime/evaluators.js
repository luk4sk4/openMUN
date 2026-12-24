// Who a score belongs to. A personal profile always scores as itself. Everyone who enters with a shared
// PIN is the same user for the server, so each browser names its own seat (m…); it can never name a
// profile (p…). A browser that names none gets one from its session.
const { createHash } = require('node:crypto');
const { ASIENTO } = require('../shared/puntuacion.mjs');

const short = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
const profileEvaluator = actor => actor.profileId ? { id: 'p' + short(actor.profileId), n: actor.name || '' } : null;
function signScore(actor, digest, { a, an, ...body }) {
  const profile = profileEvaluator(actor);
  if (profile) return { ...body, a: profile.id, an: profile.n };
  return { ...body, a: typeof a === 'string' && ASIENTO.test(a) ? a : 'm' + short('seat|' + digest) };
}

module.exports = { profileEvaluator, signScore };
