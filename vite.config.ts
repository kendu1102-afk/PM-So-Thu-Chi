import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Sinh sw.js kèm danh sách tệp của bản build để app chạy được khi mất mạng. */
function serviceWorker(): Plugin {
  return {
    name: 'so-thu-chi-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.endsWith('.html')).sort()
      const list = ['./', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', ...files.map((f) => './' + f)]
      let h = 5381
      for (const c of list.join('|') + String(Date.now())) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'stc-${h.toString(36)}'
const FILES = ${JSON.stringify(list)}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('stc-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('./', { ignoreVary: true })))
  else e.respondWith(caches.match(e.request, { ignoreVary: true }).then((r) => r || fetch(e.request)))
})
`,
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  build: { chunkSizeWarningLimit: 700 },
})
