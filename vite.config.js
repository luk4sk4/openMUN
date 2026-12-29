import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { createReadStream, cpSync, existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SEARCH_PAGES, searchPage } from './scripts/support/search-pages.mjs'

// Every asset the app loads comes from its own origin: on LaLiga match days Spanish ISPs block
// shared Cloudflare IPs, which is where flagcdn.com and most public CDNs live.
const FLAGS_DIR = fileURLToPath(new URL('./node_modules/flag-icons/flags/4x3/', import.meta.url))

// Country flags (flag-icons, MIT) served at /flags/<iso>.svg: from node_modules in dev, copied
// into dist/flags/ at build time.
function localFlags() {
  return {
    name: 'openmun-local-flags',
    configureServer(server) {
      server.middlewares.use('/flags/', (req, res, next) => {
        const name = (req.url || '').split('?')[0].replace(/^\//, '')
        if (!/^[a-z]{2}(-[a-z]+)?\.svg$/.test(name) || !existsSync(FLAGS_DIR + name)) return next()
        res.setHeader('Content-Type', 'image/svg+xml')
        createReadStream(FLAGS_DIR + name).pipe(res)
      })
    },
    writeBundle(options) {
      cpSync(FLAGS_DIR, `${options.dir}/flags`, { recursive: true })
    }
  }
}

// jsPDF's output('pdfobjectnewwindow') links pdfobject.js from cdnjs.cloudflare.com. OpenMUN never
// uses that output type; point it at a same-origin path so the bundle holds no Cloudflare host.
function noJspdfCdn() {
  const CDN_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdfobject/2.1.1/pdfobject.min.js'
  return {
    name: 'openmun-no-jspdf-cdn',
    transform(code, id) {
      if (!id.includes('/node_modules/jspdf/') || !code.includes(CDN_URL)) return null
      return { code: code.split(CDN_URL).join('/pdfobject.min.js'), map: null }
    }
  }
}

// /privacy, /terms and /create-conference answer their own HTML (dist/privacy.html...), so search
// engines that do not run JavaScript stop seeing copies of the home page.
function searchPages() {
  return {
    name: 'openmun-search-pages',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const html = String(bundle['index.html'].source)
        const dictionary = JSON.parse(readFileSync(new URL('./src/languages/es.json', import.meta.url), 'utf8'))
        for (const page of SEARCH_PAGES) {
          this.emitFile({ type: 'asset', fileName: `${page.path.slice(1)}.html`, source: searchPage(html, page, dictionary) })
        }
      }
    }
  }
}

// Libraries that read or write Word, PDF and Excel files. Each is its own chunk, downloaded when it is
// first needed; the chair's panel asks for them in advance so they also work offline
// (src/utils/motoresDocumentos.js). A delegate's phone never downloads them.
const ENGINES = ['docx', 'jspdf', 'mammoth', 'pdfjs-dist', 'xlsx', 'html2canvas', 'canvg']

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    localFlags(),
    noJspdfCdn(),
    searchPages(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'favicon.ico',
        'favicon.svg',
        'apple-touch-icon.png',
        'logo.png',
        'robots.txt',
        'site.webmanifest'
      ],
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff,woff2}'],
        // Flags (270 files), the OpenDyslexic font (~1 MB), the document engines and the pdf.js worker
        // are cached when first used.
        // Inter: only the Latin woff2 files are precached; other scripts and the old .woff format
        // download only on the rare browser or page that needs them.
        // The search engines' pages: with the app installed, index.html answers every address.
        globIgnores: [
          ...SEARCH_PAGES.map(page => `${page.path.slice(1)}.html`),
          'flags/**', 'assets/opendyslexic-*', 'assets/engine-*',
          'assets/inter-*.woff', 'assets/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*'
        ],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        // /admin/trafico/ is the server's visit-count report (Nginx, password-protected), not the app.
        navigateFallbackDenylist: [/^\/api/, /^\/admin\/trafico(\/|$)/],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && (url.pathname.startsWith('/flags/') || url.pathname.startsWith('/assets/opendyslexic-') || url.pathname.startsWith('/assets/engine-') || url.pathname.startsWith('/assets/pdf.worker')),
            handler: 'CacheFirst',
            options: {
              cacheName: 'openmun-static-on-demand',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              cacheableResponse: {
                statuses: [0, 200]
              },
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365
              }
            }
          }
        ]
      }
    })
  ],
  build: {
    target: 'esnext',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // React's group is claimed first and takes Vite's dynamic-import helper with it: left to a
            // document engine, every visitor downloaded that engine just to open the page.
            { name: 'vendor-react-core', priority: 20, test: /vite[\\/]preload-helper|commonjsHelpers|[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'vendor-i18n', priority: 10, test: /[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/ },
            { name: 'vendor-icons', priority: 10, test: /[\\/]node_modules[\\/]lucide-react[\\/]/ },
            { name: 'vendor-socket', priority: 10, test: /[\\/]node_modules[\\/](socket\.io-client|engine\.io-client)[\\/]/ },
            { name: 'vendor-qrcode', priority: 10, test: /[\\/]node_modules[\\/]qrcode\.react[\\/]/ },
            // An import with ?url is only an address (the pdf.js worker's), not the engine.
            ...ENGINES.map(engine => ({ name: `engine-${engine}`, priority: 5, test: id => !id.includes('?') && id.split(/[\\/]/).join('/').includes(`/node_modules/${engine}/`) }))
          ]
        }
      }
    }
  }
})
