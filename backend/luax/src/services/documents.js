// Conference and committee documents: up to ten study guides per committee (public or private), one
// position paper per delegation (public or private; the Mesa's correction replaces its file), resolution
// drafts of which one may be approved, at most one file of special rules per committee and one file of
// rules for the whole conference. Files live on disk under
// DOCUMENTS_DIR/<conference>/<storage uuid>; PostgreSQL holds what they are (table documentos).
//
// Upload and download are plain HTTP (src/routes/documents.js); listing, review and deletion go through
// the realtime gateway (src/realtime/handlers/documents.js). Both use the rules in this module.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { PassThrough, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { httpError, isGlobal } = require('./auth');

const MB = 1024 * 1024;
// 'correccion' is accepted on upload only: the Mesa's corrected file becomes the position paper's
// new version (src/routes/documents.js). No row has that type since schema 12.
const TYPES = ['guia', 'posicion', 'correccion', 'resolucion', 'normas', 'normas_comite'];
const GUIDE_LIMIT = 10;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tempPattern = /^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TEMP = '.tmp';

const FORMATS = {
  pdf: { mime: 'application/pdf', extension: 'pdf' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx' },
  doc: { mime: 'application/msword', extension: 'doc' },
  odt: { mime: 'application/vnd.oasis.opendocument.text', extension: 'odt' }
};
const knownExtensions = Object.keys(FORMATS);
const unsupported = () => httpError(415, 'Solo se admiten PDF, Word (.docx, .doc) u OpenDocument (.odt).');

// How each kind is named in messages ("el máximo para …").
const KIND = {
  guia: 'una guía de estudio',
  posicion: 'un documento de posición',
  correccion: 'una corrección',
  resolucion: 'un borrador de resolución',
  normas: 'las normas de la conferencia',
  normas_comite: 'las normas especiales de un comité'
};

const normalize = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : null;

function sizeLabel(bytes) {
  const mb = bytes / MB;
  if (mb >= 1024) return Number((mb / 1024).toFixed(1)).toLocaleString('es') + ' GB';
  if (mb >= 1) return Number(mb.toFixed(1)).toLocaleString('es') + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function megabytes(value, fallback, name) {
  if (value === undefined || value === '') return Math.round(fallback * MB);
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(name + ' must be a positive number of megabytes');
  return Math.round(number * MB);
}

// Reads DOCUMENTS_* settings. DOCUMENTS_DIR is required: documents must never land in a release folder.
function documentSettings(env = process.env) {
  const dir = env.DOCUMENTS_DIR;
  if (!dir || !path.isAbsolute(dir)) throw new Error('Set DOCUMENTS_DIR to an absolute directory for committee documents');
  return {
    dir: path.resolve(dir),
    limits: {
      guia: megabytes(env.DOCUMENTS_GUIA_MB, 25, 'DOCUMENTS_GUIA_MB'),
      posicion: megabytes(env.DOCUMENTS_POSICION_MB, 5, 'DOCUMENTS_POSICION_MB'),
      correccion: megabytes(env.DOCUMENTS_CORRECCION_MB, 10, 'DOCUMENTS_CORRECCION_MB'),
      resolucion: megabytes(env.DOCUMENTS_RESOLUCION_MB, 5, 'DOCUMENTS_RESOLUCION_MB'),
      normas: megabytes(env.DOCUMENTS_NORMAS_MB, 25, 'DOCUMENTS_NORMAS_MB'),
      normas_comite: megabytes(env.DOCUMENTS_NORMAS_MB, 25, 'DOCUMENTS_NORMAS_MB')
    },
    quota: megabytes(env.DOCUMENTS_QUOTA_MB, 2048, 'DOCUMENTS_QUOTA_MB'),
    minFree: megabytes(env.DOCUMENTS_MIN_FREE_MB, 2048, 'DOCUMENTS_MIN_FREE_MB')
  };
}

// ZIP central directory: the names of the entries, or null when it cannot be read (ZIP64, damaged).
async function zipEntries(handle, size) {
  const tailSize = Math.min(size, 22 + 65535);
  const tail = Buffer.alloc(tailSize);
  await handle.read(tail, 0, tailSize, size - tailSize);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > tailSize) return null;
  const length = tail.readUInt32LE(end + 12);
  const offset = tail.readUInt32LE(end + 16);
  if (offset === 0xffffffff || length > 8 * MB || offset + length > size) return null;
  const directory = Buffer.alloc(length);
  await handle.read(directory, 0, length, offset);
  const names = [];
  for (let at = 0; at + 46 <= length && directory.readUInt32LE(at) === 0x02014b50 && names.length < 20_000;) {
    const nameLength = directory.readUInt16LE(at + 28);
    names.push(directory.toString('utf8', at + 46, at + 46 + nameLength));
    at += 46 + nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32);
  }
  return names;
}

// The file's real type from its first bytes (the Content-Type a browser sends is not trusted).
// DOCX and ODT are both ZIP files: an ODT starts with its uncompressed 'mimetype' entry; a DOCX holds
// '[Content_Types].xml' and a 'word/' folder. A ZIP whose directory cannot be read falls back to its
// extension. Returns a key of FORMATS, or null.
async function detectFormat(file, name) {
  const extension = extensionOf(name);
  const handle = await fsp.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const head = Buffer.alloc(Math.min(size, 4096));
    await handle.read(head, 0, head.length, 0);
    if (head.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
    if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'doc';
    if (head.length < 30 || head.readUInt32LE(0) !== 0x04034b50) return null;
    const nameLength = head.readUInt16LE(26);
    const start = 30 + nameLength + head.readUInt16LE(28);
    if (head.toString('latin1', 30, 30 + nameLength) === 'mimetype' && head.readUInt16LE(8) === 0) {
      const declared = head.toString('latin1', start, Math.min(head.length, start + head.readUInt32LE(18)));
      return declared === FORMATS.odt.mime ? 'odt' : null;
    }
    const names = await zipEntries(handle, size);
    if (!names) return extension === 'docx' || extension === 'odt' ? extension : null;
    if (names.includes('[Content_Types].xml') && names.some(name => name.startsWith('word/'))) return 'docx';
    // An OpenDocument whose 'mimetype' entry is not first: text only when its name says so.
    if (names.includes('content.xml') && names.includes('META-INF/manifest.xml') && extension === 'odt') return 'odt';
    return null;
  } finally {
    await handle.close();
  }
}

const extensionOf = name => /\.([A-Za-z0-9]{1,8})$/.exec(typeof name === 'string' ? name.trim() : '')?.[1].toLowerCase() ?? '';

// The name shown and offered on download: no folders, control or bidirectional characters, at most
// 120 characters, and the extension of the detected type.
function cleanName(raw, format) {
  let name = typeof raw === 'string' ? raw.normalize('NFC') : '';
  name = name.split(/[\\/]/).pop().replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '')
    .replace(/ +/g, ' ').trim().replace(/^\.+/, '');
  const extension = extensionOf(name);
  let base = extension && (extension === format || knownExtensions.includes(extension)) ? name.slice(0, -extension.length - 1) : name;
  const suffix = '.' + FORMATS[format].extension;
  base = base.trim();
  if (base.length + suffix.length > 120) {
    base = base.slice(0, 120 - suffix.length);
    if (/[\ud800-\udbff]$/.test(base)) base = base.slice(0, -1);
    base = base.trim();
  }
  return (base || 'documento') + suffix;
}

function contentDisposition(name) {
  const fallback = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%;]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

// Who may see a document (list and download):
//   · normas (the conference's rules): everyone in the conference.
//   · The organization and the committee's Mesa (chair, Secretariat): everything of the committee.
//   · The committee (its members and conference-wide staff): its resolutions, its special rules, its
//     public guides and its public position papers.
//   · A delegation: also its own position paper, public or not.
function canSee(actor, row) {
  if (!actor || actor.conferenceId !== row.conferencia_id) return false;
  if (row.tipo === 'normas' || actor.role === 'org') return true;
  const member = actor.committeeId === row.comite_id;
  if (member && (actor.role === 'chair' || actor.role === 'secretariat')) return true;
  const committee = member || isGlobal(actor);
  if (row.tipo === 'resolucion' || row.tipo === 'normas_comite') return committee;
  if (row.tipo === 'guia') return committee && row.publico === true;
  if (row.tipo !== 'posicion') return false;
  if (committee && row.publico === true) return true;
  return member && actor.role === 'delegate' && actor.country != null && normalize(actor.country) === normalize(row.pais);
}

// Sponsors and signatories of a draft resolution. The delegation that uploaded it is its first
// sponsor (from the row's own pais, so it follows a rename and cannot be withdrawn); the rest come
// from the avales column, each delegation once.
const ENDORSEMENTS = ['patrocina', 'firma'];
function endorsementsOf(row) {
  const author = row.pais == null ? [] : [{ pais: row.pais, tipo: 'patrocina', autor: true }];
  const others = Object.entries(row.avales ?? {}).filter(([key]) => key !== normalize(row.pais))
    .map(([, { pais, tipo }]) => ({ pais, tipo }))
    .sort((a, b) => a.pais.localeCompare(b.pais, 'es'));
  return [...author, ...others];
}

// How many signatures a draft needs while the Mesa sets no number: 20 % of the delegations present,
// rounded up, and at least one.
const presentIn = paises => Array.isArray(paises)
  ? paises.filter(pais => pais?.estatus === 'Presente' || pais?.estatus === 'Presente y Votando').length : 0;
const automaticMinimum = paises => Math.max(1, Math.ceil(presentIn(paises) / 5));

// The committee's list of delegations: the live one, or the stored one while nobody is in the room.
async function delegationsOf(db, live, cid) {
  const entry = live?.peek(cid);
  if (entry) return entry.state?.paises;
  return (await db.query(`SELECT COALESCE(estado_debate->'state'->'paises', estado_debate->'paises') AS paises
    FROM comites WHERE id=$1`, [cid])).rows[0]?.paises;
}

// The session's delegation as the committee lists it, with the same check the vote path uses:
// a document or a signature stored under a renamed or removed delegation would reach nobody.
async function delegationOf(db, live, cid, actor) {
  const paises = await delegationsOf(db, live, cid);
  const wanted = normalize(actor.country);
  const found = Array.isArray(paises) ? paises.find(pais => normalize(pais?.nombre) === wanted) : null;
  if (typeof found?.nombre !== 'string') {
    throw httpError(409, actor.profileId
      ? 'Tu delegación ya no está en la lista del comité. Pide a la organización que actualice tu perfil.'
      : 'Tu delegación ya no está en la lista del comité. Vuelve a elegirla.');
  }
  return found.nombre;
}

function view(row) {
  return {
    id: row.id, tipo: row.tipo, pais: row.pais, titulo: row.titulo, nombre: row.nombre_archivo, mime: row.mime,
    tamano: Number(row.tamano), version: Number(row.version), estado: row.estado, comentario: row.comentario,
    publico: row.publico === true, subidoPorRol: row.subido_por_rol, subidoEn: row.subido_en, actualizadoEn: row.actualizado_en,
    ...(row.tipo === 'resolucion' && { avales: endorsementsOf(row) })
  };
}

// Runs fn alone for its key: uploads, reviews and deletions of one conference happen one after
// another, so quota and draft checks see every earlier change (the server is a single process).
function createLocks() {
  const tails = new Map();
  return async function locked(key, fn) {
    const previous = tails.get(key) ?? Promise.resolve();
    let release;
    const current = new Promise(resolve => { release = resolve; });
    const tail = previous.then(() => current);
    tails.set(key, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (tails.get(key) === tail) tails.delete(key);
    }
  };
}

// Uploads per session: `perMinute` in each one-minute window.
function createUploadBudget({ perMinute = 30, now = Date.now, keys = 100_000 } = {}) {
  const counts = new Map();
  let deadline = 0;
  return digest => {
    const time = now();
    if (time >= deadline) {
      counts.clear();
      deadline = time + 60_000;
    }
    const used = counts.get(digest) ?? 0;
    if (used >= perMinute) throw httpError(429, 'Has subido demasiados documentos en poco tiempo. Espera un minuto y vuelve a intentarlo.');
    if (counts.has(digest) || counts.size < keys) counts.set(digest, used + 1);
  };
}

function createDocuments(db, settings, { statfs = fsp.statfs, sweepAge = 60 * 60 * 1000, uploadsPerMinute = 30,
  noticeWindow = 1000 } = {}) {
  const { dir, limits, quota, minFree } = settings;
  const temp = path.join(dir, TEMP);
  const locked = createLocks();
  let changed = () => {};

  // Every notice makes the whole room ask for the list again, and signatures arrive in bursts: the
  // first is told at once and those of the next second together, at most one notice a second per
  // committee. Any other change is told at once and covers what was waiting.
  const waiting = new Map();
  function announce(conferenceId, committeeId) {
    const group = waiting.get(committeeId);
    if (group) group.again = false;
    changed(conferenceId, committeeId);
  }
  function announceGrouped(conferenceId, committeeId) {
    const group = waiting.get(committeeId);
    if (group) {
      group.again = true;
      return;
    }
    waiting.set(committeeId, { again: false });
    changed(conferenceId, committeeId);
    setTimeout(() => {
      const { again } = waiting.get(committeeId);
      waiting.delete(committeeId);
      if (again) announceGrouped(conferenceId, committeeId);
    }, noticeWindow).unref();
  }

  const fileOf = (conferenceId, key) => path.join(dir, conferenceId, key);
  const remove = async file => {
    try {
      await fsp.unlink(file);
    } catch (error) {
      // Already gone, or still open somewhere: the sweep retries files no row names.
      if (error.code !== 'ENOENT') console.error('Document file not deleted:', error.code || error.name);
    }
  };

  async function used(conferenceId) {
    const result = await db.query('SELECT COALESCE(sum(tamano),0)::bigint AS used FROM documentos WHERE conferencia_id=$1', [conferenceId]);
    return Number(result.rows[0].used);
  }

  const quotaFull = () => httpError(507, `Esta conferencia ha llegado a su espacio para documentos (${sizeLabel(quota)}). ` +
    'Borra documentos antiguos o pide más espacio.');

  async function checkSpace(conferenceId, incoming, replacing = 0) {
    if ((await used(conferenceId)) - replacing + incoming > quota) {
      console.warn('Documents: conference ' + conferenceId + ' reached its quota (DOCUMENTS_QUOTA_MB)');
      throw quotaFull();
    }
    let free;
    try {
      const stats = await statfs(dir);
      free = Number(stats.bavail) * Number(stats.bsize);
    } catch (error) {
      console.error('Free space of DOCUMENTS_DIR unknown:', error.code || error.name);
      free = 0;
    }
    if (free < minFree) {
      console.warn('Documents: free space in DOCUMENTS_DIR is below DOCUMENTS_MIN_FREE_MB; uploads are refused');
      throw httpError(507, 'El servidor no tiene espacio libre para más documentos ahora mismo. Avisa a la organización.');
    }
  }

  // Streams the request body to a temporary file, hashing and counting it. Over `limit` bytes the
  // file is deleted and the rest of the body is read and dropped, so the client still receives the
  // answer (the request itself is never destroyed for that, which would cut the connection).
  async function receive(req, limit, tooLarge) {
    const interrupted = () => httpError(400, 'La subida se interrumpió. Vuelve a intentarlo.');
    if (req.destroyed) throw interrupted();
    const file = path.join(temp, 'upload-' + randomUUID());
    const hash = createHash('sha256');
    let size = 0;
    const source = new PassThrough();
    const aborted = () => { if (!req.complete) source.destroy(Object.assign(new Error('Upload aborted'), { code: 'ECONNRESET' })); };
    req.on('error', error => source.destroy(error));
    req.once('close', aborted);
    req.pipe(source);
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        size += chunk.length;
        if (size > limit) return callback(tooLarge());
        hash.update(chunk);
        callback(null, chunk);
      }
    });
    try {
      await pipeline(source, counter, fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    } catch (error) {
      req.unpipe(source);
      if (!req.destroyed) req.resume();
      await remove(file);
      throw error.status ? error : Object.assign(interrupted(), { cause: error });
    } finally {
      req.off('close', aborted);
    }
    if (!size) {
      await remove(file);
      throw httpError(400, 'El archivo está vacío.');
    }
    return { file, size, sha256: hash.digest('hex') };
  }

  // Moves a received file to its final place under the conference folder.
  async function store(conferenceId, received) {
    const key = randomUUID();
    const target = fileOf(conferenceId, key);
    for (let attempt = 0; ; attempt++) {
      await fsp.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      try {
        await fsp.rename(received.file, target);
        return key;
      } catch (error) {
        // The sweep removed the empty folder in between: create it again once.
        if (error.code !== 'ENOENT' || attempt) throw error;
      }
    }
  }

  return {
    dir,
    limits,
    quota,
    view,
    canSee,
    locked,
    budget: createUploadBudget({ perMinute: uploadsPerMinute }),
    fileOf,
    remove,
    used,
    checkSpace,
    quotaFull,
    receive,
    store,
    kind: tipo => KIND[tipo],
    sizeLabel,
    detect: detectFormat,
    format: key => FORMATS[key],
    cleanName,
    contentDisposition,
    // The gateway sets this to push 'documents.changed' to the committee's audience.
    set onChange(listener) { changed = listener; },
    changed: announce,
    changedGrouped: announceGrouped,
    async prepare() {
      await fsp.mkdir(temp, { recursive: true, mode: 0o700 });
      await fsp.access(dir, fs.constants.R_OK | fs.constants.W_OK);
    },
    sweep: options => sweepDocuments(db, dir, { olderThan: sweepAge, ...options })
  };
}

// The delegations that changed name from one committee list to the next, as [[old, new]]. The same id
// with a name that is new in the list, while the old one is gone from it: a name that another
// delegation has, before or after, stays with whoever has it (two names exchanged move nothing).
function renamedDelegations(before, after) {
  if (before === after || !Array.isArray(before) || !Array.isArray(after)) return [];
  const names = list => new Set(list.map(pais => normalize(pais?.nombre)).filter(Boolean));
  const taken = names(before);
  const present = names(after);
  const old = new Map(before.filter(pais => pais?.id != null && normalize(pais.nombre)).map(pais => [pais.id, pais.nombre]));
  const renamed = [];
  for (const pais of after) {
    const from = pais?.id != null && old.get(pais.id);
    const to = normalize(pais?.nombre);
    if (!from || !to || present.has(normalize(from)) || taken.has(to)) continue;
    taken.add(to);
    renamed.push([from, pais.nombre]);
  }
  return renamed;
}

// The signatures of a renamed delegation follow it in every resolution of the committee, whoever
// uploaded each one. Doing it again finds nothing to move.
async function moveEndorsements(db, committeeId, from, to) {
  return (await db.query(`UPDATE documentos SET avales=(avales - $2::text)
      || jsonb_build_object($3::text, (avales->$2::text) || jsonb_build_object('pais', $4::text))
    WHERE comite_id=$1 AND tipo='resolucion' AND avales->$2::text IS NOT NULL`,
  [committeeId, normalize(from), normalize(to), to])).rowCount;
}

// Moves a delegation's signatures, position paper and resolution drafts to its new name. A paper already under
// that name belongs to a delegation no longer on the list: it is kept, as "Name (2)", for the Mesa.
// Doing it again finds nothing to move. Returns how many documents changed.
async function moveDocuments(db, committeeId, from, to) {
  if (typeof to !== 'string' || !to.trim() || to.length > 128) return 0;
  const signed = await moveEndorsements(db, committeeId, from, to);
  const rows = (await db.query(`SELECT id,tipo,pais FROM documentos
    WHERE comite_id=$1 AND tipo IN ('posicion','resolucion') AND pais IS NOT NULL`, [committeeId])).rows;
  const papers = new Map(rows.filter(row => row.tipo === 'posicion').map(row => [normalize(row.pais), row.id]));
  const moving = rows.filter(row => normalize(row.pais) === normalize(from)).map(row => row.id);
  // The row goes and comes back with its id, file and state in one statement: the application role may
  // insert and delete documents but not change their delegation (db/app-grants.sql).
  const rename = async (ids, name) => (await db.query(`WITH moved AS (
      DELETE FROM documentos WHERE comite_id=$1 AND id = ANY($2::uuid[]) RETURNING *)
    INSERT INTO documentos SELECT renamed.* FROM moved,
      jsonb_populate_record(NULL::documentos, to_jsonb(moved) || jsonb_build_object('pais', $3::text)) AS renamed`,
  [committeeId, ids, name])).rowCount;
  if (!moving.length) return signed;
  const other = papers.get(normalize(to));
  if (other && papers.has(normalize(from))) {
    let n = 2;
    const aside = () => `${to.slice(0, 120).trim()} (${n})`;
    while (papers.has(normalize(aside()))) n++;
    await rename([other], aside());
  }
  return signed + await rename(moving, to);
}

// The profiles of a renamed delegation follow it too: their personal code opens the new name.
async function moveProfiles(db, committeeId, from, to) {
  if (typeof to !== 'string' || !to.trim() || to.length > 128) return 0;
  const rows = (await db.query("SELECT id,pais FROM perfiles WHERE comite_id=$1 AND rol='delegate' AND pais IS NOT NULL", [committeeId])).rows;
  const moving = rows.filter(row => normalize(row.pais) === normalize(from)).map(row => row.id);
  return moving.length ? (await db.query('UPDATE perfiles SET pais=$2 WHERE id = ANY($1::uuid[])', [moving, to])).rowCount : 0;
}

// Deletes files no row names: uploads abandoned half-way, files of replaced or deleted documents
// whose removal failed, and files of committees and conferences that were deleted or expired (their
// rows cascade). Only files untouched for `olderThan` are considered, so an upload in progress, which
// gets its row right after its file is in place, is never touched.
async function sweepDocuments(db, dir, { olderThan = 60 * 60 * 1000, now = Date.now } = {}) {
  const limit = now() - olderThan;
  let removed = 0;
  const old = async (folder, names) => {
    const found = [];
    for (const name of names) {
      try {
        const stats = await fsp.stat(path.join(folder, name));
        if (stats.isFile() && stats.mtimeMs < limit) found.push(name);
      } catch {}
    }
    return found;
  };
  const unlink = async file => {
    try {
      await fsp.unlink(file);
      removed++;
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Document sweep could not delete a file:', error.code || error.name);
    }
  };
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return { files: 0 };
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folder = path.join(dir, entry.name);
    const names = await fsp.readdir(folder).catch(() => []);
    if (entry.name === TEMP) {
      for (const name of await old(folder, names.filter(name => tempPattern.test(name)))) await unlink(path.join(folder, name));
      continue;
    }
    const stale = await old(folder, names.filter(name => uuidPattern.test(name)));
    for (let start = 0; start < stale.length; start += 1000) {
      const batch = stale.slice(start, start + 1000);
      const known = new Set((await db.query('SELECT archivo FROM documentos WHERE conferencia_id=$1 AND archivo = ANY($2::text[])',
        [entry.name, batch])).rows.map(row => row.archivo));
      for (const name of batch) if (!known.has(name)) await unlink(path.join(folder, name));
    }
    // An emptied conference folder goes too: rmdir refuses one that is not empty, and an upload
    // that finds its folder gone in between creates it again (see store).
    await fsp.rmdir(folder).catch(() => {});
  }
  return { files: removed };
}

module.exports = { createDocuments, documentSettings, detectFormat, cleanName, contentDisposition, canSee, view,
  sweepDocuments, renamedDelegations, moveDocuments, moveProfiles, createUploadBudget, createLocks, sizeLabel, TYPES, FORMATS, GUIDE_LIMIT, normalize,
  ENDORSEMENTS, presentIn, automaticMinimum, delegationsOf, delegationOf };
