// Single permission table for the realtime gateway. Every request names an action; the gateway
// checks the role here and the conference/committee scope before any handler runs.
//
// committee: the payload names a committee (comiteId). Committee-bound sessions may only use their
//   own committee; organization and conference-wide staff may use any committee of their conference.
//   'conference': any committee of the session's own conference; the handler shows only what the
//   session may see there (documents.list: every session reads the conference's rules through any
//   committee; the rest depends on the document, see canSee in src/services/documents.js).
// joined: the socket must have entered that committee with committee.join first.

const { SESSION_ACTIONS } = require('../shared/debate.mjs');
const { PUNTUACION_ACTIONS } = require('../shared/puntuacion.mjs');

// faculty: a team's faculty advisor (a profile with no committee). It reads what an observer reads,
// plus its own team's performance (teams.performance), and joins no committee.
const ALL = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'observer', 'faculty'];
const MEMBERS = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate'];
const NOTICE_SENDERS = ['org', 'staff', 'chair', 'secretariat'];
const PRIVILEGED = ['org', 'chair', 'secretariat'];
// Who runs a committee's crisis room (src/realtime/crisis.js).
const CRISIS_MANAGERS = ['org', 'chair', 'secretariat', 'backroom'];

const actions = Object.freeze({
  // Leaving on purpose: the token stops working (handlers/session.js).
  'session.signOut': { roles: ALL },
  'conference.summary': { roles: ALL },
  'conference.update': { roles: ['org'] },
  'committee.create': { roles: ['org'] },
  'committee.get': { roles: MEMBERS, committee: true },
  'committee.update': { roles: ['org', 'chair'], committee: true },
  // Delegations an organizer's sheet names and the committee's list lacks.
  'committee.addCountries': { roles: ['org'], committee: true },
  'committee.delete': { roles: ['org'], committee: true },
  'committee.credentials': { roles: ['org', 'chair'], committee: true },
  'committee.session': { roles: ['org'], committee: true },
  'committee.join': { roles: MEMBERS, committee: true },
  'committee.leave': { roles: MEMBERS, committee: true },
  'committee.command': { roles: MEMBERS, committee: true, joined: true },
  'speakerNotes.create': { roles: ['org', 'chair'], committee: true },
  'speakerNotes.list': { roles: ['org', 'chair'], committee: true },
  'notices.list': { roles: ALL },
  'notices.create': { roles: NOTICE_SENDERS },
  'notices.archive': { roles: NOTICE_SENDERS },
  'notices.delete': { roles: NOTICE_SENDERS },
  'checklist.list': { roles: ['org', 'staff'] },
  'checklist.create': { roles: ['org', 'staff'] },
  'checklist.toggle': { roles: ['org', 'staff'] },
  'checklist.delete': { roles: ['org', 'staff'] },
  'checklist.clearDone': { roles: ['org', 'staff'] },
  'profiles.list': { roles: ['org'] },
  'profiles.create': { roles: ['org'] },
  'profiles.import': { roles: ['org'] },
  'profiles.update': { roles: ['org'] },
  'profiles.revoke': { roles: ['org'] },
  'profiles.rotate': { roles: ['org'] },
  // The Faculty Advisor view: a faculty session always gets its own team (handlers/teams.js).
  'teams.performance': { roles: ['org', 'faculty'] },
  // Committee documents (files go up and down over HTTP, src/routes/documents.js). Each document's
  // own rule (src/services/documents.js and handlers/documents.js) applies on top of these roles.
  'documents.list': { roles: ALL, committee: 'conference' },
  'documents.review': { roles: PRIVILEGED, committee: true },
  // Public or private: study guides and position papers.
  'documents.visibility': { roles: PRIVILEGED, committee: true },
  'documents.delete': { roles: ['org', 'chair', 'secretariat', 'delegate'], committee: true },
  // Draft resolutions: a delegation sponsors or signs one; the Mesa sets how many signatures it needs.
  'documents.endorse': { roles: ['delegate'], committee: true },
  'documents.threshold': { roles: PRIVILEGED, committee: true },
  // Cloud saves of a Mesa's session (handlers/cloud.js). Only a cloud account's session reaches them,
  // always on its own account, and such a session reaches nothing else.
  'cloud.list': { roles: ['cloud'] },
  'cloud.load': { roles: ['cloud'] },
  'cloud.save': { roles: ['cloud'] },
  'cloud.delete': { roles: ['cloud'] },
  'cloud.signOut': { roles: ['cloud'] }
});

// Commands inside a joined committee (committee.command). The server applies every debate change
// itself (src/realtime/debate.js) with the shared rules in src/shared/debate.mjs, so the room keeps
// working with any number of chairs, or none. country: the sender must hold a delegation.
const commands = Object.freeze({
  REQUEST_FULL_SYNC: { roles: MEMBERS },
  SELECT_COUNTRY: { roles: ['delegate'] },
  RELEASE_COUNTRY: { roles: ['delegate'] },
  SEND_NOTE: { roles: MEMBERS },
  REVIEW_NOTE: { roles: ['staff'] },
  KICK_PEER: { roles: PRIVILEGED },
  SESSION_ACTION: { roles: PRIVILEGED },
  UPDATE_ROOM_SETTINGS: { roles: PRIVILEGED },
  PROCESS_SPEAKING_REQUEST: { roles: PRIVILEGED },
  CAST_VOTE: { roles: ['delegate'], country: true },
  REQUEST_SPEAKING: { roles: ['delegate'], country: true },
  WITHDRAW_REQUEST: { roles: ['delegate'], country: true },
  SUBMIT_AMENDMENT: { roles: ['delegate'], country: true },
  // The crisis room (src/realtime/crisis.js). The Backroom runs it from its own device, without a
  // chair relaying; everyone in the room reads what reaches them; a delegation acknowledges and
  // answers the events that reach it.
  CRISIS_STATE: { roles: MEMBERS },
  CRISIS_PUBLISH: { roles: CRISIS_MANAGERS },
  CRISIS_PREPARE: { roles: CRISIS_MANAGERS },
  CRISIS_DISCARD: { roles: CRISIS_MANAGERS },
  CRISIS_UPDATE: { roles: CRISIS_MANAGERS },
  CRISIS_PROJECT: { roles: CRISIS_MANAGERS },
  CRISIS_REMOVE: { roles: CRISIS_MANAGERS },
  CRISIS_RESTORE: { roles: CRISIS_MANAGERS },
  CRISIS_CLOCK: { roles: CRISIS_MANAGERS },
  CRISIS_SETTINGS: { roles: CRISIS_MANAGERS },
  CRISIS_IMPORT: { roles: CRISIS_MANAGERS },
  CRISIS_ACK: { roles: ['delegate'], country: true },
  CRISIS_REPLY: { roles: ['delegate'], country: true }
});

// SESSION_ACTION names: the debate actions of the shared rules.
const sessionActions = new Set(SESSION_ACTIONS);
// Who scores the delegations, and receives the scoring and the chair-only logs with it. 'secretariat'
// is the Mesa's private tab («Mesa privada»), the chairs' own second screen, so it holds the same as
// the chair. Nobody else in the room ever receives a score.
const SCORERS = PRIVILEGED;
const scoringActions = new Set(PUNTUACION_ACTIONS);
const maySendSessionAction = (role, action) => sessionActions.has(action) && commands.SESSION_ACTION.roles.includes(role) &&
  (!scoringActions.has(action) || SCORERS.includes(role));

const has = (table, key) => typeof key === 'string' && Object.hasOwn(table, key);

module.exports = { actions, commands, sessionActions, scoringActions, maySendSessionAction, SCORERS, has, ALL, MEMBERS, PRIVILEGED, CRISIS_MANAGERS };
