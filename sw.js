// 성장일지 서비스 워커: 앱 파일을 휴대폰에 저장해 두고, 인터넷이 없어도 열리게 한다.
// 앱 파일을 바꾸면 아래 버전 숫자를 올린다.
const CACHE = 'growth-journal-v35';
const CORE = ['./', './index.html', './manifest.json', './jua-fill.css', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
// 본문은 앱 데이터와 별도로 보관한다. 한 권의 응답 실패가 앱 설치를 막지 않게 한다.
const READING = ["peace", "tao", "contract", "war", "diamond", "gita", "mind", "yoga", "hegel", "wage"].map(id => './books/'+id+'.json?rev=2');
READING.push('./books/glossary.json?rev=1');
const FONT_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async cache => {
    await cache.addAll(CORE);
    await Promise.allSettled(READING.map(url => cache.add(url)));
    return self.skipWaiting();
  }));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => /^growth-journal-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 앱 화면: 인터넷이 되면 최신 파일, 안 되면 저장해 둔 파일
  if (req.mode === 'navigate' || (url.origin === location.origin && url.pathname.endsWith('/index.html'))) {
    e.respondWith(
      fetch(req)
        .then(res => { if (!res.ok) return caches.match('./index.html').then(saved => saved || res); const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 글꼴과 아이콘 등: 저장해 둔 것을 먼저 쓰고, 없으면 받아서 저장
  if (url.origin === location.origin || FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }))
    );
  }
});
