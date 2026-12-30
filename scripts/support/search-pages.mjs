// The HTML that /privacy, /terms, /create-conference, /aprender and /debates answer before any JavaScript runs.
// They used to answer the home page's HTML, whose canonical is "/", so a search engine that does
// not run JavaScript saw three copies of the home page.
//
// vite.config.js writes one file per page at build time (dist/privacy.html...) from the built
// index.html: same scripts and styles, its own title, description, canonical and text. The text
// comes from src/languages/es.json, or from the page's own texts (`texts`); React replaces it as soon as it loads.
// scripts/search-pages.test.mjs fails if a legal page shows a text that is missing here.

import { TEXTOS as LEARN } from '../../src/aprender/textos.js';
import { TEXTOS as DEBATES } from '../../src/debates/textos.js';

export const SITE = 'https://openmun.app';

const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const all = (items, one) => (items ?? []).map(one);
const list = (tag, items) => items ? [`<${tag}>${items.map(item => `<li>${item}</li>`).join('')}</${tag}>`] : [];
const pair = ([name, meaning]) => `<strong>${escape(name)}:</strong> ${escape(meaning)}`;
const link = ([name, path]) => `<p><a href="${path}">${escape(name)}</a></p>`;

// The guide's own order (Seccion, in src/components/pages/AprenderPage.jsx). A table becomes a list, so
// that it fits on a phone. The quiz needs JavaScript and is left out.
const learnSection = s => [
  `<h3>${escape(s.titulo)}</h3>`,
  ...all(s.texto, text => `<p>${escape(text)}</p>`),
  ...list('ol', s.pasos?.map(escape)),
  ...list('ul', s.lista?.map(escape)),
  ...list('ul', s.tabla?.filas.map(([name, ...cells]) => `<strong>${escape(name)}.</strong> ${cells.map((cell, i) => `${escape(s.tabla.columnas[i + 1])}: ${escape(cell)}`).join(' ')}`)),
  ...(s.ejemplo ? [`<p><strong>${escape(s.ejemplo.titulo)}</strong></p>`, ...s.ejemplo.lineas.map(line => `<p>${escape(line).replace(/\*(.+?)\*/g, '<em>$1</em>')}</p>`)] : []),
  ...(s.nota ? [`<p>${escape(s.nota)}</p>`] : []),
  ...all(s.enlaces, link)
];
const learn = texts => Object.values(texts.pistas).flatMap(track => [
  `<h2>${escape(track.nombre)}</h2>`,
  ...track.secciones.flatMap(learnSection),
  `<h3>${escape(texts.glosario)}</h3>`,
  ...list('ul', track.glosario.map(pair))
]);
const debates = texts => [
  `<h2>${escape(texts.formato)}</h2>`,
  ...list('ul', Object.values(texts.formatos).map(escape)),
  `<h2>${escape(texts.orden)}</h2>`,
  ...list('ul', [...new Set(Object.values(texts.papeles).map(pair))]),
  `<h2>${escape(texts.mocion)}</h2>`,
  ...list('ul', texts.mociones.map(escape)),
  link([texts.guia, '/aprender'])
];

// 'h2 sec1Title' is <h2> with the text privacy.sec1Title. 'li a b' joins two texts, the first in bold.
export const SEARCH_PAGES = [
  {
    path: '/privacy',
    title: 'privacy.pageTitle',
    description: 'Qué datos guarda OpenMUN, dónde y durante cuánto tiempo. Servidor propio, sin cookies de rastreo, sin publicidad y sin ceder datos a terceros.',
    section: 'privacy',
    kicker: 'badge',
    heading: 'title',
    lead: 'subtitle',
    body: `
      p noCookiesTitle
      h2 noCookiesHeading
      p noCookiesDescription
      h2 sec1Title
      p sec1Intro
      h3 sec1LocalTitle
      p sec1LocalDesc
      h3 sec1ConfTitle
      p sec1ConfDesc
      h3 sec1CloudTitle
      p sec1CloudDesc
      h2 secRetTitle
      p secRetIntro
      li secRetMessages
      li secRetDrafts
      li secRetConferences
      li secRetCloud
      li secRetSessions
      li secRetLogs
      li secRetBackups
      h2 sec2Title
      p sec2Intro
      li sec2Finalidad
      li sec2BaseJuridica
      li sec2Conservacion
      li sec2Terceros
      h2 sec3Title
      p sec3Desc
      h2 sec4Title
      p sec4Desc
      h3 sec4IndependenceTitle
      p sec4IndependenceDesc
      h3 sec4StorageTitle
      p sec4StorageDesc
      h3 sec4NoTransferTitle
      p sec4NoTransferDesc
      h3 sec4ExternalTitle
      p sec4ExternalDesc
      h2 sec5Title
      p sec5Desc
      h2 sec6Title
      p sec6Desc
      h2 sec7Title
      p sec7Desc
      h2 sec8Title
      p sec8Desc
      p lastUpdatedOn`
  },
  {
    path: '/terms',
    title: 'terms.pageTitle',
    description: 'Condiciones de uso de OpenMUN: gratuito y educativo, software libre bajo licencia GNU AGPLv3, copias de seguridad, uso aceptable y contacto.',
    section: 'terms',
    kicker: 'badge',
    heading: 'title',
    lead: 'subtitle',
    body: `
      h2 sec1Title
      p sec1Desc
      h2 sec2Title
      p sec2Desc
      h3 sec2LicenseTitle
      p sec2LicenseDesc
      li sec2AgplFreedomPrefix sec2AgplFreedom
      li sec2AgplNetworkPrefix sec2AgplNetwork
      li sec2AgplNoticesPrefix sec2AgplNotices
      li sec2AgplNoWarrantyPrefix sec2AgplNoWarranty
      a https://www.gnu.org/licenses/agpl-3.0.html sec2LinkText
      a https://github.com/luk4sk4/OPENMUN sec2RepoLinkText
      h2 sec3Title
      h3 sec3LocalTitle
      p sec3LocalDesc
      h3 sec3ConfTitle
      p sec3ConfDesc
      h3 sec3CloudTitle
      p sec3CloudDesc
      h3 sec3AccessTitle
      p sec3AccessDesc
      h3 sec3ProfilesTitle
      p sec3ProfilesDesc
      h2 sec4Title
      p sec4Desc
      h2 sec5Title
      p sec5Desc
      h2 sec6Title
      p sec6Desc
      h2 independenceTitle
      p independenceDesc
      h2 sec7Title
      p sec7Desc
      p lastUpdatedOn`
  },
  {
    path: '/create-conference',
    title: 'pageTitles.createConference',
    description: 'Crea gratis una conferencia de Modelo de Naciones Unidas (MUN) con varios comités sincronizados en vivo, avisos y acceso con PIN.',
    section: 'conferences',
    heading: 'createTitle',
    lead: 'createSubtitle',
    body: `
      h2 confId
      p confIdHelp
      h2 adminPin
      p adminPinHelp
      h2 accessPin
      p accessPinHelp
      p expiresShort`
  },
  { path: '/aprender', texts: LEARN.es, content: learn },
  { path: '/debates', texts: DEBATES.es, content: debates }
];

// Replaces the one place that matches; an index.html edited past recognition stops the build.
function swap(html, pattern, replacement) {
  const found = html.match(new RegExp(pattern.source, `${pattern.flags}g`))?.length ?? 0;
  if (found !== 1) throw new Error(`search-pages: ${pattern} matches ${found} times in index.html, not once`);
  return html.replace(pattern, () => replacement);
}

const STYLE = `
    <style>
      .om-doc { max-width: 74ch; margin: 0; }
      .om-pre .om-doc h2 { margin: 32px 0 8px; }
      .om-pre .om-doc h2:first-child { margin-top: 0; }
      .om-doc h3 { margin: 24px 0 4px; font-size: 1rem; font-weight: 650; }
      .om-doc p, .om-doc ul, .om-doc ol { margin: 0 0 12px; color: var(--om-muted); }
      .om-doc ul, .om-doc ol { padding-left: 24px; }
      .om-doc strong { color: var(--om-text); }
    </style>`;

// What a page of es.json says: { title, description, kicker, heading, lead, parts }, already escaped.
function fromDictionary(page, dictionary) {
  const text = key => {
    const value = key.split('.').reduce((node, part) => node?.[part], dictionary);
    if (typeof value !== 'string') throw new Error(`search-pages: es.json has no text ${key}`);
    return escape(value);
  };
  const own = key => text(`${page.section}.${key}`);

  const lines = page.body.trim().split('\n').map(line => line.trim().split(' '));
  const parts = lines.map(([tag, ...args], index) => {
    if (tag === 'a') return `<p><a href="${args[0]}" target="_blank" rel="noopener noreferrer">${own(args[1])}</a></p>`;
    const content = args.length === 2 ? `<strong>${own(args[0])}</strong> ${own(args[1])}` : own(args[0]);
    const open = tag === 'li' && lines[index - 1]?.[0] !== 'li' ? '<ul>' : '';
    const close = tag === 'li' && lines[index + 1]?.[0] !== 'li' ? '</ul>' : '';
    return `${open}<${tag}>${content}</${tag}>${close}`;
  });

  return { title: text(page.title), description: escape(page.description), kicker: page.kicker && own(page.kicker),
    heading: own(page.heading), lead: own(page.lead), parts };
}

const fromTexts = ({ texts, content }) => ({ title: escape(texts.tituloPagina), description: escape(texts.descripcion),
  heading: escape(texts.titulo), lead: escape(texts.entrada), parts: content(texts) });

export function searchPage(html, page, dictionary) {
  const { title, description, kicker, heading, lead, parts } = page.texts ? fromTexts(page) : fromDictionary(page, dictionary);
  const url = SITE + page.path;
  const main = `<main>
          <section class="om-hero">
            <div class="om-wrap">${kicker ? `
              <p class="om-kicker">${kicker}</p>` : ''}
              <h1>${heading}</h1>
              <p class="om-lead">${lead}</p>
              <p class="om-loading" role="status"><span class="om-spinner" aria-hidden="true"></span>Cargando OpenMUN…</p>
            </div>
          </section>

          <section class="om-section">
            <div class="om-wrap">
              <div class="om-doc">
                ${parts.join('\n                ')}
              </div>
            </div>
          </section>
        </main>`;

  let result = swap(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  result = swap(result, /<link rel="canonical" href="[^"]*" ?\/?>/, `<link rel="canonical" href="${url}" />`);
  for (const [name, value] of [
    ['name="description"', description],
    ['property="og:url"', url], ['property="og:title"', title], ['property="og:description"', description],
    ['name="twitter:url"', url], ['name="twitter:title"', title], ['name="twitter:description"', description]
  ]) result = swap(result, new RegExp(`<meta ${name} content="[^"]*" ?/?>`), `<meta ${name} content="${value}" />`);
  result = swap(result, /<main>[\s\S]*<\/main>/, main);
  return swap(result, /<\/head>/, `${STYLE.trimStart()}\n  </head>`);
}
