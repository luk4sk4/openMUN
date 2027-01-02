import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trazar } from './rastraBanderas.js';

test('the trail stays inside its box, evenly spaced, at any size', () => {
  for (const [ancho, alto, w] of [[620, 260, 52], [420, 150, 45], [343, 96, 30], [900, 500, 52]]) {
    for (let vez = 0; vez < 50; vez++) {
      const puntos = trazar(ancho, alto, w);
      assert.ok(puntos.length >= 6, `${puntos.length} flags in ${ancho} px`);
      for (const { x, y } of puntos) {
        assert.ok(x >= w / 2 && x <= ancho - w / 2, `x ${x} of ${ancho}`);
        assert.ok(y >= w * 0.375 && y <= alto - w * 0.375, `y ${y} of ${alto}`);
      }
      // Flags never cover each other more than a corner.
      puntos.slice(1).forEach((p, i) => assert.ok(Math.hypot(p.x - puntos[i].x, p.y - puntos[i].y) > w * 0.9));
    }
  }
});
