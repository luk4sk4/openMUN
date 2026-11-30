import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { createReadStream, cpSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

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

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    localFlags(),
    noJspdfCdn(),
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
        // Flags (270 files), the OpenDyslexic font (~1 MB) and the pdf.js worker are cached when first used.
        // Inter: only the Latin woff2 files are precached; other scripts and the old .woff format
        // download only on the rare browser or page that needs them.
        globIgnores: [
          'flags/**', 'assets/opendyslexic-*',
          'assets/inter-*.woff', 'assets/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*'
        ],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        // /admin/trafico/ is the server's visit-count report (Nginx, password-protected), not the app.
        navigateFallbackDenylist: [/^\/api/, /^\/admin\/trafico(\/|$)/],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && (url.pathname.startsWith('/flags/') || url.pathname.startsWith('/assets/opendyslexic-') || url.pathname.startsWith('/assets/pdf.worker')),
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
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('docx') || id.includes('jspdf') || id.includes('mammoth') || id.includes('pdfjs-dist')) {
              return 'vendor-doc-engine';
            }
            if (id.includes('xlsx')) {
              return 'vendor-excel-engine';
            }
            if (id.includes('qrcode.react')) {
              return 'vendor-qrcode';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('i18next') || id.includes('react-i18next')) {
              return 'vendor-i18n';
            }
            if (id.includes('socket.io-client') || id.includes('engine.io-client')) {
              return 'vendor-socket';
            }
            if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
              return 'vendor-react-core';
            }
          }
        }
      }
    }
  }
})

