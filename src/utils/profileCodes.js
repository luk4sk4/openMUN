// Helpers for individual profiles (personal sign-in codes) on the OpenMUN server.
// Pure functions: the profile manager and the join screen share them, and tests run them in Node.
import { mismoPais } from './paises.js';

// faculty: a team's faculty advisor. The form sets it with a checkbox next to the team, not in the
// role list (FORM_ROLES); lists and filters show it like any other role.
export const PROFILE_ROLES = ['delegate', 'chair', 'secretariat', 'backroom', 'staff', 'org', 'faculty'];
export const FORM_ROLES = PROFILE_ROLES.filter(role => role !== 'faculty');
export const MAX_PROFILES_PER_IMPORT = 1000;
const MAX_TEXT = 128;

// The server's rules: the organization and faculty have no committee; staff without a committee
// works for the whole conference; every other role needs a committee; only delegates have a
// country; only delegates and faculty have a team, which faculty must have.
export const roleNeedsCommittee = role => ['chair', 'secretariat', 'backroom', 'delegate'].includes(role);
export const roleAllowsCommittee = role => role !== 'org' && role !== 'faculty';
export const roleAllowsCountry = role => role === 'delegate';
export const roleAllowsTeam = role => role === 'delegate' || role === 'faculty';
export const roleNeedsTeam = role => role === 'faculty';

// Codes look like XXXX-XXXX-XXXX; case and dashes do not matter.
export const normalizeProfileCode = value => String(value ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
export const isCompleteProfileCode = value => normalizeProfileCode(value).length === 12;

// The link that opens the sign-in page with the code already typed. After '#': browsers never send
// that part, so the code stays out of the server's address and its logs.
export const signInLink = (code, base = window.location.href) => new URL('/?mode=join#codigo=' + code, base).href;
export const codeFromHash = hash => {
  const code = /^#codigo=([0-9A-Za-z-]+)$/.exec(hash || '')?.[1] || '';
  return isCompleteProfileCode(code) ? code.toUpperCase() : '';
};

const simplify = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().trim().replace(/\s+/g, ' ');
const compact = value => simplify(value).replace(/[^a-z0-9]/g, '');

const ROLE_ALIASES = {
  delegate: 'delegate', delegado: 'delegate', delegada: 'delegate', delegados: 'delegate', delegacion: 'delegate', delegation: 'delegate',
  chair: 'chair', mesa: 'chair', presidencia: 'chair', presidente: 'chair', presidenta: 'chair', mesadirectiva: 'chair',
  secretariat: 'secretariat', secretaria: 'secretariat', secretariado: 'secretariat', mesaprivada: 'secretariat', privatechair: 'secretariat',
  backroom: 'backroom',
  staff: 'staff',
  faculty: 'faculty', facultyadvisor: 'faculty', advisor: 'faculty', profesor: 'faculty', profesora: 'faculty',
  profesorado: 'faculty', docente: 'faculty', tutor: 'faculty', tutora: 'faculty', teacher: 'faculty',
  org: 'org', organizacion: 'org', organization: 'org', organisation: 'org', organizer: 'org', organizador: 'org', organizadora: 'org'
};

export const roleFromText = value => ROLE_ALIASES[compact(value)] || null;

const HEADER_ALIASES = {
  rol: 'role', role: 'role', tipo: 'role',
  nombre: 'name', name: 'name', persona: 'name', nombrecompleto: 'name', fullname: 'name',
  comite: 'committee', committee: 'committee', comiteid: 'committee', committeeid: 'committee',
  pais: 'country', country: 'country', delegacion: 'country', delegation: 'country',
  equipo: 'team', team: 'team', colegio: 'team', escuela: 'team', school: 'team', institucion: 'team', institution: 'team'
};

const cellText = cell => (cell == null ? '' : String(cell).trim());
const isBlankRow = row => !Array.isArray(row) || row.every(cell => !cellText(cell));

// Finds the header row (the first row with content) and the column of each field.
export function readProfileHeader(matrix) {
  const index = matrix.findIndex(row => !isBlankRow(row));
  if (index < 0) return { index: -1, columns: {} };
  const columns = {};
  matrix[index].forEach((cell, column) => {
    const field = HEADER_ALIASES[compact(cell)];
    if (field && columns[field] === undefined) columns[field] = column;
  });
  return { index, columns };
}

// Committee lookup by id or by name, ignoring case and accents.
export function committeeMatcher(committees = []) {
  const byKey = new Map();
  for (const committee of committees) {
    if (!committee?.id) continue;
    byKey.set(simplify(committee.id), committee);
  }
  for (const committee of committees) {
    if (!committee?.id || !committee.nombre) continue;
    const key = simplify(committee.nombre);
    if (!byKey.has(key)) byKey.set(key, committee);
  }
  return value => byKey.get(simplify(value)) || null;
}

// Validates one profile. countries: what countryIndex returns (or Map(committeeId -> Set of simplified names)), optional.
export function validateProfile({ role, name, committeeId, country, team = '' }, { committeeKnown = true, countries } = {}) {
  const errors = [];
  const warnings = [];
  if (!role) errors.push('role');
  if (!name) errors.push('name');
  else if (name.length > MAX_TEXT) errors.push('nameLength');
  if (!committeeKnown) errors.push('committee');
  else if (role === 'org' && committeeId) errors.push('orgCommittee');
  else if (role === 'faculty' && committeeId) errors.push('facultyCommittee');
  else if (role && roleNeedsCommittee(role) && !committeeId) errors.push('committeeRequired');
  if (country) {
    if (role && !roleAllowsCountry(role)) errors.push('countryNotAllowed');
    else if (country.length > MAX_TEXT) errors.push('countryLength');
    // An empty list too: without the country in it, that person could enter but never speak or vote.
    else if (role === 'delegate' && countries?.has(committeeId) &&
        !countries.get(committeeId).has(simplify(country))) warnings.push('countryUnknown');
  }
  if (team) {
    if (role && !roleAllowsTeam(role)) errors.push('teamNotAllowed');
    else if (team.length > MAX_TEXT) errors.push('teamLength');
  } else if (role && roleNeedsTeam(role)) errors.push('teamRequired');
  return { errors, warnings };
}

// Turns spreadsheet rows (first row: headers) into profiles ready for the server, with the
// problems of each row. Rows with errors are not imported.
// The sheet may also name what the conference still lacks, so one sheet sets it all up:
//   newCommittees: [{ key, name, countries, rows }]. With createCommittees their rows are valid, and carry
//     newCommittee (the key) instead of a committee id until it exists.
//   newCountries: [{ committeeId, committeeName, countries }], the delegations missing from known lists.
export function parseProfileRows(matrix, committees = [], { countries, createCommittees = false } = {}) {
  const { index, columns } = readProfileHeader(Array.isArray(matrix) ? matrix : []);
  const missing = ['role', 'name'].filter(field => columns[field] === undefined);
  if (index < 0 || missing.length) return { rows: [], missing: index < 0 ? ['role', 'name'] : missing, newCommittees: [], newCountries: [] };
  const findCommittee = committeeMatcher(committees);
  const seenCountries = new Map();
  const created = new Map();
  const added = new Map();
  const rows = [];
  matrix.slice(index + 1).forEach((row, offset) => {
    if (isBlankRow(row)) return;
    const read = field => (columns[field] === undefined ? '' : cellText(row[columns[field]]));
    const roleText = read('role');
    const committeeText = read('committee');
    const committee = committeeText ? findCommittee(committeeText) : null;
    const role = roleFromText(roleText);
    const profile = { role, name: read('name'), committeeId: committee?.id || null, country: read('country'), team: read('team') };
    const newCommittee = !committee && role && roleAllowsCommittee(role) && simplify(committeeText).length > 0 && committeeText.length <= MAX_TEXT
      ? simplify(committeeText) : null;
    if (newCommittee) {
      if (!created.has(newCommittee)) created.set(newCommittee, { key: newCommittee, name: committeeText, countries: new Map(), rows: 0 });
      created.get(newCommittee).rows++;
    }
    // The delegations this sheet adds count as known for the rows below: "UK" and "Reino Unido" are one.
    const listed = countries?.get(profile.committeeId);
    const extra = newCommittee ? created.get(newCommittee).countries : added.get(profile.committeeId)?.countries;
    profile.country = committeeCountry(committeeCountry(profile.country, listed), extra);
    const { errors, warnings } = validateProfile({ ...profile, committeeId: profile.committeeId || (createCommittees && newCommittee) },
      { committeeKnown: !committeeText || Boolean(committee) || Boolean(createCommittees && newCommittee), countries });
    if (role === 'delegate' && profile.country && (newCommittee || !errors.length) && (newCommittee || profile.committeeId)) {
      const country = simplify(profile.country);
      const key = (newCommittee ? 'new\n' + newCommittee : profile.committeeId) + '\n' + country;
      if (seenCountries.has(key)) warnings.push('duplicateCountry');
      seenCountries.set(key, true);
      if (newCommittee) created.get(newCommittee).countries.set(country, profile.country);
      else if (warnings.includes('countryUnknown')) {
        if (!added.has(committee.id)) added.set(committee.id, { committeeId: committee.id, committeeName: committee.nombre || committee.id, countries: new Map() });
        added.get(committee.id).countries.set(country, profile.country);
      }
    }
    rows.push({
      line: index + offset + 2,
      roleText,
      committeeText,
      committeeName: committee?.nombre || committee?.id || '',
      ...profile,
      newCommittee: createCommittees ? newCommittee : null,
      errors,
      warnings,
      input: errors.length ? null : {
        rol: role,
        nombre: profile.name,
        comiteId: roleAllowsCommittee(role) ? profile.committeeId : null,
        pais: roleAllowsCountry(role) && profile.country ? profile.country : null,
        equipo: roleAllowsTeam(role) && profile.team ? profile.team : null
      }
    });
  });
  const names = item => ({ ...item, countries: [...item.countries.values()] });
  return { rows, missing: [], newCommittees: [...created.values()].map(names), newCountries: [...added.values()].map(names) };
}

export const countryKey = simplify;

// The delegations of each committee, as validateProfile and committeeCountry expect them.
export const countryIndex = byCommittee => new Map([...byCommittee]
  .map(([id, names]) => [id, new Map(names.map(name => [simplify(name), name]))]));

// The committee's own spelling of a country: a profile for "UK" must land on its "Reino Unido", because
// the server joins them by name. Two delegations of the same country are left as written.
export function committeeCountry(country, known) {
  const key = simplify(country);
  if (!country || !(known instanceof Map)) return country;
  if (known.has(key)) return known.get(key);
  const same = [...known.values()].filter(name => mismoPais(name, country));
  return same.length === 1 ? same[0] : country;
}

export function chunk(items, size = MAX_PROFILES_PER_IMPORT) {
  const parts = [];
  for (let start = 0; start < items.length; start += size) parts.push(items.slice(start, start + size));
  return parts;
}

// Spreadsheet programs run cells that start with these characters as formulas.
const csvCell = value => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return /[",\r\n;]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};

// The byte order mark makes spreadsheet programs read accents as UTF-8.
const BOM = String.fromCharCode(0xfeff);

export function buildCsv(header, rows) {
  return BOM + [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
