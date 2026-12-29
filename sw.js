/* Vorleser service worker: keeps the app on the device (works offline), keeps downloaded voices,
   and adds the headers that let the built-in voices use several processor cores. */
const VERSION = 'v1';
const SHELL = 'vorleser-shell-' + VERSION, VOICES = 'vorleser-voices-1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'lib/jszip.min.js', 'lib/pdf.min.js', 'lib/pdf.worker.min.js',
  'nv/worker.js', 'nv/piper_phonemize.js', 'nv/ort.wasm.min.js', 'nv/ort-wasm-simd-threaded.mjs',
  'fonts/literata-latin-400-normal.woff2', 'fonts/literata-latin-600-normal.woff2', 'fonts/figtree-latin-400-normal.woff2', 'fonts/figtree-latin-500-normal.woff2',
  'fonts/figtree-latin-600-normal.woff2', 'fonts/bricolage-grotesque-latin-500-normal.woff2', 'fonts/bricolage-grotesque-latin-700-normal.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('vorleser-shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));
function isolate(r) {
  if (!r || r.status === 0 || r.type === 'opaque') return r;
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const big = /\/nv\/[^/]+\.(bin|wasm)$/.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(big ? VOICES : SHELL);
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
    if (hit) return isolate(hit);
    const res = await fetch(req);
    if (res.ok && res.status === 200 && big) { try { await cache.put(req, res.clone()); } catch (err) {} }
    return isolate(res);
  })());
});
