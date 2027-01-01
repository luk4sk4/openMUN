// Word files read in Enmiendas come from anyone in the room, and a file can carry its own style map:
// mammoth interprets it unless told otherwise, and a crafted one froze the chair's tab. openMUN does not need it.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import JSZip from 'jszip';
import { createServer } from 'vite';

let server;
let extraerTextoDeArchivo;
const messages = []; // what mammoth says about the file
before(async () => {
  // The build of mammoth that browsers get: the one for Node does not take what a browser gives it.
  const browserMammoth = createRequire(import.meta.url)('mammoth/mammoth.browser.js');
  globalThis.browserMammoth = { ...browserMammoth, convertToHtml: async (...args) => {
    const result = await browserMammoth.convertToHtml(...args);
    messages.push(...result.messages.map(m => m.message));
    return result;
  } };
  const mammoth = { name: 'browser-mammoth', enforce: 'pre', transform: (code, id) =>
    id.replaceAll('\\', '/').endsWith('/src/utils/documentHandlers.js') ? code.replace("import('mammoth')", 'globalThis.browserMammoth') : null };
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', plugins: [mammoth] });
  ({ extraerTextoDeArchivo } = await server.ssrLoadModule('/src/utils/documentHandlers.js'));
});
after(() => server?.close());

// A resolution with its title, and optionally the style map the file brings.
async function word(styleMap) {
  const doc = new Document({ sections: [{ children: [
    new Paragraph({ text: 'Resolución 1.1', heading: HeadingLevel.TITLE }),
    new Paragraph('La Asamblea General,'),
    new Paragraph('1. Pide agua para todos;')
  ] }] });
  const zip = await JSZip.loadAsync(await Packer.toBuffer(doc));
  if (styleMap) zip.file('mammoth/style-map', styleMap);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
const read = bytes => extraerTextoDeArchivo(new File([bytes], 'borrador.docx'));

test('the title and the text of a Word file are read', async () => {
  const { titulo, texto } = await read(await word());
  assert.equal(titulo, 'Resolución 1.1');
  assert.match(texto, /La Asamblea General,[\s\S]*Pide agua para todos;/);
});

test('the style map a Word file brings is not interpreted', async () => {
  messages.length = 0;
  assert.equal((await read(await word('this is not a style map'))).titulo, 'Resolución 1.1');
  assert.deepEqual(messages.filter(m => /style mapping/.test(m)), []);
});
