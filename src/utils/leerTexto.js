// The text of a file made with a spreadsheet or a text editor. Excel on Windows saves «CSV» in the old
// Windows alphabet and «CSV UTF-8» in the other: read as the wrong one, «España» becomes «EspaÃ±a» or
// «Espa�a». Text that is valid UTF-8 is UTF-8; any other is Windows.
export function decodificarTexto(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes); // it also drops the byte order mark
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export const leerTexto = async archivo => decodificarTexto(await archivo.arrayBuffer());
