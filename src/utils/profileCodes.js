// Helpers for individual profiles (personal sign-in codes) on the OpenMUN server.
// Pure functions: the profile manager and the join screen share them, and tests run them in Node.

export const PROFILE_ROLES = ['delegate', 'chair', 'secretariat', 'backroom', 'staff', 'org'];
export const MAX_PROFILES_PER_IMPORT = 1000;
const MAX_TEXT = 128;

// The server's rules: the organization has no committee; staff without a committee works for the
// whole conference; every other role needs a committee; only delegates have a country.
export const roleNeedsCommittee = role => ['chair', 'secretariat', 'backroom', 'delegate'].includes(role);
export const roleAllowsCommittee = role => role !== 'org';
export const roleAllowsCountry = role => role === 'delegate';

// Codes look like XXXX-XXXX-XXXX; case and dashes do not matter.
export const normalizeProfileCode = value => String(value ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
export const isCompleteProfileCode = value => normalizeProfileCode(value).length === 12;

const simplify = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().trim().replace(/\s+/g, ' ');
const compact = value => simplify(value).replace(/[^a-z0-9]/g, '');

const ROLE_ALIASES = {
  delegate: 'delegate', delegado: 'delegate', delegada: 'delegate', delegados: 'delegate', delegacion: 'delegate', delegation: 'delegate',
  chair: 'chair', mesa: 'chair', presidencia: 'chair', presidente: 'chair', presidenta: 'chair', mesadirectiva: 'chair',
  secretariat: 'secretariat', secretaria: 'secretariat', secretariado: 'secretariat',
  backroom: 'backroom',
  staff: 'staff',
  org: 'org', organizacion: 'org', organization: 'org', organisation: 'org', organizer: 'org', organizador: 'org', organizadora: 'org'
};

export const roleFromText = value => ROLE_ALIASES[compact(value)] || null;

const HEADER_ALIASES = {
  rol: 'role', role: 'role', tipo: 'role',
  nombre: 'name', name: 'name', persona: 'name', nombrecompleto: 'name', fullname: 'name',
  comite: 'committee', committee: 'committee', comiteid: 'committee', committeeid: 'committee',
  pais: 'country', country: 'country', delegacion: 'country', delegation: 'country'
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

// Validates one profile. countries: Map(committeeId -> Set of simplified country names), optional.
export function validateProfile({ role, name, committeeId, country }, { committeeKnown = true, countries } = {}) {
  const errors = [];
  const warnings = [];
  if (!role) errors.push('role');
  if (!name) errors.push('name');
  else if (name.length > MAX_TEXT) errors.push('nameLength');
  if (!committeeKnown) errors.push('committee');
  else if (role === 'org' && committeeId) errors.push('orgCommittee');
  else if (role && roleNeedsCommittee(role) && !committeeId) errors.push('committeeRequired');
  if (country) {
    if (role && !roleAllowsCountry(role)) errors.push('countryNotAllowed');
    else if (country.length > MAX_TEXT) errors.push('countryLength');
    else if (role === 'delegate' && committeeId && countries?.get(committeeId)?.size &&
        !countries.get(committeeId).has(simplify(country))) warnings.push('countryUnknown');
  }
  return { errors, warnings };
}

// Turns spreadsheet rows (first row: headers) into profiles ready for the server, with the
// problems of each row. Rows with errors are not imported.
export function parseProfileRows(matrix, committees = [], { countries } = {}) {
  const { index, columns } = readProfileHeader(Array.isArray(matrix) ? matrix : []);
  const missing = ['role', 'name'].filter(field => columns[field] === undefined);
  if (index < 0 || missing.length) return { rows: [], missing: index < 0 ? ['role', 'name'] : missing };
  const findCommittee = committeeMatcher(committees);
  const seenCountries = new Map();
  const rows = [];
  matrix.slice(index + 1).forEach((row, offset) => {
    if (isBlankRow(row)) return;
    const read = field => (columns[field] === undefined ? '' : cellText(row[columns[field]]));
    const roleText = read('role');
    const committeeText = read('committee');
    const committee = committeeText ? findCommittee(committeeText) : null;
    const role = roleFromText(roleText);
    const profile = { role, name: read('name'), committeeId: committee?.id || null, country: read('country') };
    const { errors, warnings } = validateProfile(profile, { committeeKnown: !committeeText || Boolean(committee), countries });
    if (!errors.length && role === 'delegate' && profile.country && profile.committeeId) {
      const key = profile.committeeId + '\n' + simplify(profile.country);
      if (seenCountries.has(key)) warnings.push('duplicateCountry');
      seenCountries.set(key, true);
    }
    rows.push({
      line: index + offset + 2,
      roleText,
      committeeText,
      committeeName: committee?.nombre || committee?.id || '',
      ...profile,
      errors,
      warnings,
      input: errors.length ? null : {
        rol: role,
        nombre: profile.name,
        comiteId: roleAllowsCommittee(role) ? profile.committeeId : null,
        pais: roleAllowsCountry(role) && profile.country ? profile.country : null
      }
    });
  });
  return { rows, missing: [] };
}

export const countryKey = simplify;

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
