// Socket.IO rooms. A push is sent to the rooms whose members may see it, so its cost grows with
// the number of recipients, never with the number of people connected to the server.
//
// Joined on connect, from the session:
//   conference, conference+role, user, and either committee member (+role) or, for the organization
//   and conference-wide staff only, global (+role). Observers join neither. A cloud account's session
//   belongs to no conference and joins no room: nothing is ever pushed to it.
// Joined with committee.join (live debate): live, live+role, and live+country for delegates.
const safe = value => encodeURIComponent(value);

const rooms = {
  conference: c => 'c|' + c,
  conferenceRole: (c, role) => 'c|' + c + '|r|' + role,
  global: c => 'c|' + c + '|g',
  globalRole: (c, role) => 'c|' + c + '|g|' + role,
  member: (c, k) => 'c|' + c + '|k|' + k,
  memberRole: (c, k, role) => 'c|' + c + '|k|' + k + '|r|' + role,
  // User IDs are unique within a conference (profile and random IDs; shared chairs are 'chair:<committee>').
  user: (c, role, userId) => 'u|' + c + '|' + role + '|' + safe(userId),
  live: k => 'l|' + k,
  liveRole: (k, role) => 'l|' + k + '|r|' + role,
  liveCountry: (k, country) => 'l|' + k + '|p|' + safe(country)
};

function identityRooms(actor) {
  if (actor.role === 'cloud') return [];
  const c = actor.conferenceId;
  const names = [rooms.conference(c), rooms.conferenceRole(c, actor.role),
    rooms.user(c, actor.role, actor.userId)];
  if (actor.committeeId) names.push(rooms.member(c, actor.committeeId), rooms.memberRole(c, actor.committeeId, actor.role));
  else if (actor.role === 'org' || actor.role === 'staff') names.push(rooms.global(c), rooms.globalRole(c, actor.role));
  return names;
}

// The Mesa and «Mesa privada» (role secretariat) are one desk with two screens: what is sent to either
// reaches both.
const DESK = ['chair', 'secretariat'];
const isDesk = role => DESK.includes(role);
const readersOf = role => (isDesk(role) ? DESK : [role]);

const senderRooms = (c, role, userId) => [rooms.user(c, role, userId)];

module.exports = { rooms, identityRooms, senderRooms, isDesk, readersOf };
