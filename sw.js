// Guarda la app en el teléfono para abrirla sin señal. Al cambiar cualquier archivo de web\, subir VERSION.
const VERSION = 'morsi-actas-2';
const ARCHIVOS = ['./', 'index.html', 'estilo.css', 'config.js', 'correo.js', 'app.js', 'formato.js', 'pdf.js', 'logo.jpg', 'icono-192.png', 'icono-512.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('morsi-actas-') && k !== VERSION).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
