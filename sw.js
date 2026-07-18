const CACHE = 'sodash-v5';
/* [SECURITY H3] precache は同一オリジンの固定リストのみ（この仕様を変更しない） */
const FILES = [
  './', './index.html', './timer.html', './admin.html',
  './css/main.css',
  './js/app.js', './js/models.js', './js/storage.js', './js/sodash-format.js',
  './js/best-aggregate.js', './js/stopwatch.js', './js/chart.js',
  './manifest.json'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  // [SECURITY H3] クロスオリジン要求・GET 以外はキャッシュ層を通さない（キャッシュ汚染対策）
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
