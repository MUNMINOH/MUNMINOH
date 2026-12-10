import { Hono } from "hono";
import { requireUser } from "../lib/auth";
import { pushTest, vapidKeys } from "../lib/notify";
import { validEndpoint } from "../lib/push";
import { type AppEnv, body, fail, oneOf, rateLimit, str } from "../lib/util";

// 알림함과 푸시 구독
export const notifications = new Hono<AppEnv>();

notifications.get("/", async (c) => {
  const u = requireUser(c);
  const { results } = await c.env.DB.prepare(
    `SELECT n.id, n.kind, n.post_id, n.n, n.created_at, n.read_at, n.note, p.title, p.lounge,
            CASE WHEN cm.status = 'visible' THEN substr(cm.body, 1, 80) ELSE NULL END AS snippet
     FROM notifications n LEFT JOIN posts p ON p.id = n.post_id
     LEFT JOIN comments cm ON cm.id = n.comment_id
     WHERE n.user_id = ? AND (n.kind = 'verify' OR p.status = 'visible') ORDER BY n.created_at DESC, n.id DESC LIMIT 50`,
  )
    .bind(u.id)
    .all();
  const unread = results.filter((r) => !r.read_at).length;
  return c.json({ items: results, unread });
});

notifications.get("/unread", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ unread: 0 });
  const r = await c.env.DB.prepare(
    "SELECT COUNT(*) n FROM notifications n LEFT JOIN posts p ON p.id = n.post_id WHERE n.user_id = ? AND n.read_at IS NULL AND (n.kind = 'verify' OR p.status = 'visible')",
  )
    .bind(u.id)
    .first<{ n: number }>();
  return c.json({ unread: r?.n ?? 0 });
});

// 하나(id) 또는 전부 읽음
notifications.post("/read", async (c) => {
  const u = requireUser(c);
  const b = await body(c);
  const id = Number(b.id);
  if (id) await c.env.DB.prepare("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ? AND read_at IS NULL").bind(id, u.id).run();
  else await c.env.DB.prepare("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL").bind(u.id).run();
  return c.json({ ok: true });
});

export const push = new Hono<AppEnv>();

push.get("/key", async (c) => c.json({ key: (await vapidKeys(c.env)).publicKey }));

push.post("/subscribe", async (c) => {
  const u = requireUser(c);
  await rateLimit(c, "push_sub", String(u.id), 30, 60);
  const b = await body(c);
  const endpoint = validEndpoint(b.endpoint);
  if (!endpoint) fail(400, "bad_endpoint", "이 브라우저는 알림을 받을 수 없어요");
  const keys = (b.keys && typeof b.keys === "object" ? b.keys : {}) as Record<string, unknown>;
  const p256dh = str(keys.p256dh, 200, { required: true, name: "알림 열쇠" });
  const auth = str(keys.auth, 100, { required: true, name: "알림 열쇠" });
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,40}$/.test(auth)) fail(400, "bad_keys", "알림 열쇠가 맞지 않아요");
  const device = b.device ? oneOf(b.device, ["android", "ios", "desktop"] as const, "기기") : null;
  await c.env.DB.prepare(
    `INSERT INTO push_subs (user_id, endpoint, p256dh, auth, device) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, fails = 0`,
  )
    .bind(u.id, endpoint, p256dh, auth, device)
    .run();
  // 한 사람당 기기는 최근 10대까지
  await c.env.DB.prepare(
    "DELETE FROM push_subs WHERE user_id = ? AND id NOT IN (SELECT id FROM push_subs WHERE user_id = ? ORDER BY id DESC LIMIT 10)",
  )
    .bind(u.id, u.id)
    .run();
  return c.json({ ok: true });
});

// 구독 주소를 아는 기기만 끌 수 있어요 (로그아웃 뒤에도 끌 수 있게 로그인은 묻지 않음)
push.post("/unsubscribe", async (c) => {
  const b = await body(c);
  const endpoint = validEndpoint(b.endpoint);
  if (endpoint) await c.env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(endpoint).run();
  return c.json({ ok: true });
});

push.post("/test", async (c) => {
  const u = requireUser(c);
  await rateLimit(c, "push_test", String(u.id), 5, 60);
  const n = await c.env.DB.prepare("SELECT COUNT(*) n FROM push_subs WHERE user_id = ?").bind(u.id).first<{ n: number }>();
  if (!n?.n) fail(400, "no_device", "알림을 켠 기기가 없어요");
  c.executionCtx.waitUntil(pushTest(c.env, u.id));
  return c.json({ ok: true, devices: n!.n });
});
