// Single permission table for the realtime gateway. Every request names an action; the gateway
// checks the role here and the conference/committee scope before any handler runs.
//
// committee: the payload names a committee (comiteId). Committee-bound sessions may only use their
//   own committee; organization and conference-wide staff may use any committee of their conference.
// joined: the socket must have entered that committee with committee.join first.

const ALL = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'observer'];
const MEMBERS = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate'];
const NOTICE_SENDERS = ['org', 'staff', 'chair', 'secretariat'];
const PRIVILEGED = ['org', 'chair', 'secretariat'];

const actions = Object.freeze({
  'conference.summary': { roles: ALL },
  'conference.update': { roles: ['org'] },
  'committee.create': { roles: ['org'] },
  'committee.get': { roles: MEMBERS, committee: true },
  'committee.update': { roles: ['org', 'chair'], committee: true },
  'committee.delete': { roles: ['org'], committee: true },
  'committee.credentials': { roles: ['org', 'chair'], committee: true },
  'committee.session': { roles: ['org'], committee: true },
  'committee.join': { roles: MEMBERS, committee: true },
  'committee.leave': { roles: MEMBERS, committee: true },
  'committee.claim': { roles: ['chair'], committee: true, joined: true },
  'committee.snapshot': { roles: ['chair'], committee: true, joined: true },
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
  'profiles.rotate': { roles: ['org'] }
});

// Commands inside a joined committee (committee.command). forward: delivered to the writing chair.
// country: the sender must hold a delegation. writer: only the chair connection that writes state.
const commands = Object.freeze({
  REQUEST_FULL_SYNC: { roles: MEMBERS },
  SELECT_COUNTRY: { roles: ['delegate'] },
  RELEASE_COUNTRY: { roles: ['delegate'] },
  SEND_NOTE: { roles: MEMBERS },
  REVIEW_NOTE: { roles: ['staff'] },
  KICK_PEER: { roles: PRIVILEGED },
  BROADCAST_ANNOUNCEMENT: { roles: NOTICE_SENDERS },
  DELETE_ANNOUNCEMENT: { roles: NOTICE_SENDERS },
  SESSION_ACTION: { roles: PRIVILEGED, forward: true },
  UPDATE_ROOM_SETTINGS: { roles: PRIVILEGED, forward: true },
  PROCESS_SPEAKING_REQUEST: { roles: PRIVILEGED, forward: true },
  CAST_VOTE: { roles: ['delegate'], country: true, forward: true },
  REQUEST_SPEAKING: { roles: ['delegate'], country: true, forward: true },
  SUBMIT_AMENDMENT: { roles: ['delegate'], country: true, forward: true },
  SPEAKING_PROCESSED: { roles: ['chair'], writer: true },
  SPEAKING_REQUESTS_UPDATED: { roles: ['chair'], writer: true },
  ROOM_SETTINGS_UPDATED: { roles: ['chair'], writer: true },
  CRISIS_ALERT: { roles: ['chair'], writer: true },
  AMENDMENTS_PROPOSALS_UPDATED: { roles: ['chair'], writer: true }
});

const sessionActions = new Set(['cambiarTipoSesion', 'registrarVotoPais', 'configurarVotacion', 'resetearVotacion',
  'setPaises', 'cambiarEstatusPais', 'actualizarPais', 'eliminarPais', 'resetearAsistencia', 'toggleVetoPais',
  'ordenarPaisesAlfabetico', 'reordenarPaises', 'agregarOrador', 'removerOrador', 'moverOrador', 'vaciarOradoresGSL',
  'ordenarOradoresGSLAlfabetico', 'reordenarOradoresGSL', 'cederTiempo', 'agregarOradorCaucus', 'removerOradorCaucus',
  'avanzarOradorCaucus', 'vaciarOradoresDebate', 'ordenarOradoresDebateAlfabetico', 'reordenarOradoresDebate',
  'moverOradorCaucus', 'setCaucusActivo', 'actualizarSesionesDebate', 'establecerAgenda', 'cambiarTemaActual',
  'setNombreComite', 'agregarMocion', 'activarMocion', 'votarMocion', 'eliminarMocion', 'reordenarMociones',
  'ordenarMocionesDisruptividad', 'registrarIntervencion', 'actualizarRelojGSL', 'setEnmiendasSesion',
  'guardarResolucionEnmiendas', 'agregarEnmiendaResolucion', 'resolverEnmiendaResolucion',
  'eliminarEnmiendaResolucion', 'eliminar_propuesta_enmienda']);

const has = (table, key) => typeof key === 'string' && Object.hasOwn(table, key);

module.exports = { actions, commands, sessionActions, has, ALL, MEMBERS, PRIVILEGED };
