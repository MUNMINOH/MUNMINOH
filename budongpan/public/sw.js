// 부동판 서비스 워커: 홈 화면 앱(PWA)·안드로이드 앱의 오프라인 화면과 푸시 알림
// 화면(HTML)은 언제나 새로 받고, 끊겼을 때만 오프라인 안내를 보여요. API 는 건드리지 않아요.
// 캐시 이름을 바꾸면 예전 캐시(잘못 담긴 화면 조각 포함)를 지워요
const CACHE = "bp-v2";
// /offline.html 은 /offline 으로 넘겨지니 처음부터 /offline 을 담아요 (넘겨진 응답은 화면 이동에 못 씀)
const OFFLINE = "/offline";
// 새 배포 뒤 없는 조각을 부르면 HTML 이 돌아올 수 있어요. 스크립트·스타일·글꼴일 때만 담아요
const CACHEABLE = /javascript|css|font|woff/;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }
  // 이름에 해시가 붙은 화면 파일·글꼴은 한 번 받으면 다시 안 받아요
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/fonts/")) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && CACHEABLE.test(res.headers.get("content-type") || "")) c.put(req, res.clone());
        return res;
      }),
    );
  }
});

self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || "부동판", {
      body: d.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: d.tag,
      renotify: !!d.tag,
      lang: "ko",
      data: { url: d.url || "/notifications" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "/", location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const w of list) {
        if (new URL(w.url).origin === location.origin && "focus" in w) {
          return w.focus().then(() => ("navigate" in w ? w.navigate(target) : null));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
