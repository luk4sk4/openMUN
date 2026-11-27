// Sample files and HTTP helpers for committee documents.
const { crc32 } = require('node:zlib');
const { randomBytes } = require('node:crypto');

// A ZIP with stored (uncompressed) entries, enough for DOCX and ODT detection.
function zip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const fileName = Buffer.from(name);
    const body = Buffer.from(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc32(body), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    parts.push(local, fileName, body);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc32(body), 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(body.length, 24);
    entry.writeUInt16LE(fileName.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, fileName);
    offset += 30 + fileName.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const samples = {
  pdf: (size = 600) => Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(Math.max(0, size - 9))]),
  docx: () => zip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: '_rels/.rels', data: '<Relationships/>' },
    { name: 'word/document.xml', data: '<w:document/>' }]),
  odt: () => zip([{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.text' },
    { name: 'content.xml', data: '<office:document-content/>' }, { name: 'META-INF/manifest.xml', data: '<manifest/>' }]),
  doc: () => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), randomBytes(504)]),
  xlsx: () => zip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'xl/workbook.xml', data: '<workbook/>' }]),
  ods: () => zip([{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.spreadsheet' }, { name: 'content.xml', data: '<x/>' }]),
  png: () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(200)]),
  html: () => Buffer.from('<html><script>alert(1)</script></html>')
};

// POST a document; query: { tipo, nombre?, pais?, titulo? }.
async function upload(base, token, committeeId, query, body, { type = 'application/pdf', headers = {} } = {}) {
  const search = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined));
  const response = await fetch(`${base}/api/comites/${committeeId}/documentos?${search}`, {
    method: 'POST',
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(type && { 'Content-Type': type }), ...headers },
    body,
    ...(body instanceof ReadableStream && { duplex: 'half' })
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

async function download(base, token, documentId) {
  const response = await fetch(`${base}/api/documentos/${documentId}`, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
  const body = Buffer.from(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, body,
    data: response.headers.get('content-type')?.includes('json') ? JSON.parse(body.toString()) : null };
}

module.exports = { zip, samples, upload, download };
