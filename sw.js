// J-Board 서비스 워커 (R0032): 웹 푸시 알림 받기·누르면 그 화면 열기. 웹앱 설치(manifest.webmanifest)와 같이 쓴다
// 파일을 저장해 두는(오프라인) 기능은 넣지 않았다 — 늘 최신 사이트를 받는다
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() ?? '' }; }
  const title = data.title || 'J-Board';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    icon: 'img/icon-192.png',
    badge: 'img/badge-96.png',
    data: { url: data.url || '#/' },
    lang: 'ko',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = String(event.notification.data?.url || '#/');
  const target = new URL(hash.startsWith('#') ? hash : '#/', self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = wins.find((w) => w.url.startsWith(self.registration.scope));
    if (same) {
      await same.focus();
      if ('navigate' in same) return same.navigate(target).catch(() => same.postMessage({ type: 'open', url: hash }));
      return same.postMessage({ type: 'open', url: hash });
    }
    return self.clients.openWindow(target);
  })());
});
