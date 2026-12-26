// 앱 껍데기만 기억한다. 건강 값이 오가는 다른 주소(Supabase)는 건드리지도 저장하지도 않는다
const NAME = 'jfitness-0.1.3', SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'img/icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('jfitness-') && x !== NAME).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope) || u.pathname.includes('/squat/release/')) return; // 앱 설치 파일은 저장하지 않는다
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(NAME).then((x) => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
