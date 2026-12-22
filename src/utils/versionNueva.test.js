import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearVersionNueva, seguirEscritura } from './versionNueva.js';

function pagina({ oculta = false, ocupada = false } = {}) {
  const p = { oculta, ocupada, recargas: 0, avisos: 0, ocultar: null };
  p.version = crearVersionNueva({
    recargar: () => { p.recargas++; }, avisar: () => { p.avisos++; },
    oculta: () => p.oculta, ocupada: () => p.ocupada, alOcultarse: f => { p.ocultar = f; }
  });
  return p;
}

test('a page someone is looking at is told about the new version, never reloaded', () => {
  const p = pagina();
  p.version();
  p.version();
  assert.deepEqual([p.recargas, p.avisos], [0, 1]);
});

test('a page in the background reloads by itself only when nothing is half written', () => {
  const libre = pagina({ oculta: true });
  libre.version();
  assert.deepEqual([libre.recargas, libre.avisos], [1, 0]);

  const escribiendo = pagina({ oculta: true, ocupada: true });
  escribiendo.version();
  assert.deepEqual([escribiendo.recargas, escribiendo.avisos], [0, 1]);
  escribiendo.ocultar();
  assert.equal(escribiendo.recargas, 0);
  escribiendo.ocupada = false;
  escribiendo.ocultar();
  assert.equal(escribiendo.recargas, 1, 'the next time it goes to the background');

  const sinVersion = pagina({ oculta: true });
  sinVersion.ocultar();
  assert.equal(sinVersion.recargas, 0);
});

test('text typed in a field that is still on screen counts as half written', () => {
  const documento = new EventTarget();
  const ocupada = seguirEscritura(documento);
  const campo = { tagName: 'TEXTAREA', isConnected: true, value: 'hola' };
  const escribir = target => { const e = new Event('input'); Object.defineProperty(e, 'target', { value: target }); documento.dispatchEvent(e); };
  assert.equal(ocupada(), false);
  escribir(campo);
  assert.equal(ocupada(), true);
  campo.value = '  ';
  assert.equal(ocupada(), false, 'sent or deleted');
  campo.value = 'otra';
  assert.equal(ocupada(), true);
  campo.isConnected = false;
  assert.equal(ocupada(), false, 'its screen was closed');
});
