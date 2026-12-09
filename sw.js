// 오프라인 캐시. 앱 파일을 고치면 CACHE 버전을 올려야 폰에 새 버전이 받아진다.
// 새 버전은 앱 창이 모두 닫힌 뒤 적용된다(skipWaiting 없음): 쓰는 도중 옛 파일과 새 파일이 섞이면 화면이 깨진다.
const CACHE = 'taksong-v3';
const FILES = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/ui.js', './js/db.js', './js/photo.js',
  './js/core/calc.js', './js/core/names.js', './js/core/zip.js', './js/core/merge.js', './js/core/backup.js', './js/core/slots.js',
  './js/views/calc.js', './js/views/trips.js', './js/views/trip.js', './js/views/photos.js', './js/views/settings.js', './js/views/camera.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
