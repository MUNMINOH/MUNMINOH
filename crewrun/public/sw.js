// GSC 앱 서비스 워커: 푸시 알림을 띄우고, 누르면 앱을 연다.
// shortcut: 오프라인 캐시는 없다(데이터가 서버에 있어 오프라인으로 쓸 일이 적음). 필요하면 앱 화면만 캐시할 것
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { title: 'GSC', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(m.title || 'GSC', { body: m.body || '', tag: m.tag, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(x => x.url.startsWith(self.location.origin));
    // 열려 있는 앱이 있으면 앞으로 가져와 알림이 가리키는 화면(?run=…)으로 옮긴다
    if (!w) return self.clients.openWindow(url);
    return w.focus().then(c => (c && c.navigate ? c.navigate(url).catch(() => c) : c)); // focus 는 알림을 누른 직후에만 허용돼 먼저 부른다
  }));
});
