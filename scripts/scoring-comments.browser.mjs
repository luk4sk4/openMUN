// What belongs to a delegation and to no session, through the screen: the position paper score, the general
// comment, and the tab with every comment of the committee (docs/PUNTUACION.md, 6.4).
//
//   node scripts/scoring-comments.browser.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApp } from './support/app.mjs';
import { COUNTRIES, LOCAL, openPerson } from './support/person.mjs';

let app;
before(async () => { app = await startApp(); });
after(() => app?.close());

const openView = async ({ page }) => {
  await page.locator('.dashboard-tabs-scroll button', { hasText: 'Info' }).click();
  await page.locator('.info-selector button', { hasText: 'Puntuación' }).click();
  await page.locator('.pt-vista').waitFor();
};
const tab = (page, name) => page.getByRole('tab', { name, exact: true }).click();
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const [first, second] = COUNTRIES;

for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
  test(`position paper, general comment and every comment in one place, at ${viewport.width} px`, { timeout: 90_000 }, async () => {
    const start = LOCAL.openmun_agenda.sesionesDebate[0];
    const ana = await openPerson(app, LOCAL, { viewport });
    const { page } = ana;
    try {
      await openView(ana);
      // The four tabs are in sight, also on a phone.
      const last = await page.getByRole('tab', { name: 'Criterios y ticks' }).boundingBox();
      assert.ok(last.x >= 0 && last.x + last.width <= viewport.width);
      await tab(page, 'Comentarios');
      await page.getByText('Todavía no hay comentarios.').waitFor();

      await tab(page, 'Delegaciones');
      const filter = page.getByRole('button', { name: /^Sin nota de position paper/ });
      assert.match(await filter.innerText(), new RegExp(`${COUNTRIES.length}$`));
      await page.locator('.pt-fila-delegacion', { hasText: first.nombre }).click();
      const card = page.getByRole('dialog');
      await card.getByLabel('Comentario de la sesión').fill('Hoy ha negociado bien');
      const general = card.getByRole('group', { name: /De todo el comité/ });
      await general.getByRole('radiogroup', { name: /Position paper/ }).getByRole('radio', { name: '8', exact: true }).click();
      await general.getByLabel('Comentario general').fill('Muy constante todo el fin de semana');
      assert.equal(await overflow(page), 0);
      // Without a session the same comment is still there, and there is one field for it, not two.
      await card.getByLabel('Sesión', { exact: true }).selectOption('0');
      assert.equal(await card.locator('textarea').count(), 1);
      assert.equal(await card.getByLabel('Comentario general').inputValue(), 'Muy constante todo el fin de semana');
      await page.keyboard.press('Escape');
      await card.waitFor({ state: 'detached' });
      // Left without going out of the field, it is saved when the card closes.
      await ana.until(() => Object.values(window.sesion().puntuacion.hojas)[0].s[0].c);
      const [sheet] = Object.values((await ana.scoring()).hojas);
      assert.deepEqual(sheet.s, [{ s: 0, v: [['pp', 8]], c: 'Muy constante todo el fin de semana' }, { s: start, v: [], c: 'Hoy ha negociado bien' }]);
      assert.match(await filter.innerText(), new RegExp(`${COUNTRIES.length - 1}$`));

      await ana.score('anotarHoja', second.id, 0, { comentario: 'Le cuesta intervenir' });
      await tab(page, 'Comentarios');
      const comments = page.locator('.pt-comentario p');
      await page.getByText('3 comentarios', { exact: true }).waitFor();
      assert.equal(await comments.count(), 3);
      await page.getByLabel('De qué sesión').selectOption('Comentario general');
      assert.deepEqual(await comments.allInnerTexts(), ['Muy constante todo el fin de semana', 'Le cuesta intervenir']);
      await page.getByLabel('Buscar en los comentarios').fill('CUESTA');
      assert.deepEqual(await comments.allInnerTexts(), ['Le cuesta intervenir']);
      await page.getByLabel('Buscar en los comentarios').fill('zzz');
      await page.getByText('Ningún comentario con ese filtro.').waitFor();
      await page.getByLabel('Buscar en los comentarios').fill('');
      assert.equal(await overflow(page), 0);

      // Hidden scores hide what was written about people too.
      await page.getByRole('button', { name: 'Ocultar notas' }).click();
      assert.equal(await comments.count(), 0);
      await page.getByRole('button', { name: 'Mostrar', exact: true }).click();
      await page.locator('.pt-comentarios-de button', { hasText: second.nombre }).click();
      await page.getByRole('dialog', { name: second.nombre }).waitFor();
      assert.deepEqual(ana.errors, []);
    } finally { await ana.close(); }
  });
}

test('a rubric without the position paper adds it with one tap, and keeps the weight it had', { timeout: 60_000 }, async () => {
  const ana = await openPerson(app, LOCAL);
  const { page } = ana;
  try {
    await openView(ana);
    await page.evaluate(() => window.sesion().puntuador.guardarElementoPuntuacion('criterios', 'pp', { x: true, p: 3 }));
    assert.equal(await page.getByRole('button', { name: /^Sin nota de position paper/ }).count(), 0);
    await page.locator('.pt-fila-delegacion', { hasText: first.nombre }).click();
    await page.getByRole('button', { name: 'Añadir position paper' }).click();
    await page.getByRole('radiogroup', { name: /Position paper/ }).waitFor();
    const pp = (await ana.scoring()).criterios.find(c => c.id === 'pp');
    assert.deepEqual([pp.p, pp.u, Boolean(pp.x)], [3, true, false]);
  } finally { await ana.close(); }
});
