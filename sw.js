// 오프라인 캐시용 서비스 워커. 파일을 바꾸면 VERSION을 올리세요(안 올려도 온라인이면 최신을 받아옵니다).
const VERSION = 'v4';
const CACHE = 'discover-' + VERSION;
const ASSETS = [
  './', 'index.html', 'css/style.css', 'js/app.js', 'data/meta.json', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('discover-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fetchAndStore(req) {
  return fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // data/ 조각은 주소에 ?v=버전 이 붙어 내용이 절대 안 바뀜 → 캐시에 있으면 네트워크 없이 바로 (재방문·느린 망에서 즉시 열림)
  if (url.pathname.includes('/data/') && url.searchParams.has('v')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetchAndStore(req)));
    return;
  }
  // 나머지(화면 파일, meta.json)는 네트워크 우선, 실패하면 캐시 → 배포하면 바로 최신
  e.respondWith(
    fetchAndStore(req)
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
