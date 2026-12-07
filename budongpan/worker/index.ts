import { Hono } from "hono";
import { csrf, session } from "./lib/auth";
import { type AppEnv, type Env, HttpError } from "./lib/util";
import admin from "./routes/admin";
import auth from "./routes/auth";
import jobs from "./routes/jobs";
import listings from "./routes/listings";
import lounge from "./routes/lounge";
import deals from "./routes/deals";
import parcel, { geocode } from "./routes/parcel";
import reports from "./routes/reports";
import verify from "./routes/verify";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", c.res.headers.get("Cache-Control") || "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});
app.use("*", csrf);
app.use("*", session);

app.get("/health", (c) => c.json({ ok: true }));

// 화면이 처음 열릴 때 받는 설정
app.get("/config", (c) =>
  c.json({
    appName: c.env.APP_NAME,
    loungePublicRead: c.env.LOUNGE_PUBLIC_READ === "1",
    vworldKey: c.env.VWORLD_KEY || null, // 지도 배경(브이월드 타일)용. 브이월드에 등록한 도메인에서만 동작하는 키
    devMode: c.env.DEV_MODE === "1",
  }),
);

// 첫 화면 요약: 라운지 인기글, 새 매물, 새 공고
app.get("/home", async (c) => {
  const canReadLounge = c.env.LOUNGE_PUBLIC_READ === "1" || !!c.get("user")?.lounge_verified_at;
  const [hot, latest, listingsRes, jobsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, lounge, title, author_industry, author_years, comment_count, like_count, views, created_at FROM posts
       WHERE status = 'visible' AND created_at > datetime('now', '-7 days')
       ORDER BY (like_count * 3 + comment_count * 2 + views / 20) DESC LIMIT 6`,
    ).all(),
    c.env.DB.prepare(
      `SELECT id, lounge, title, author_industry, author_years, comment_count, like_count, views, created_at FROM posts
       WHERE status = 'visible' ORDER BY id DESC LIMIT 6`,
    ).all(),
    c.env.DB.prepare(
      `SELECT l.id, l.title, l.property_type, l.deal_type, l.price, l.monthly_rent, l.land_area, l.floor_area, l.address, l.is_stay, l.seller_kind, l.lat, l.lng
       FROM listings l WHERE l.status = 'active' ORDER BY l.id DESC LIMIT 8`,
    ).all(),
    c.env.DB.prepare(
      `SELECT id, company_name, role, employment_type, title, location, deadline, created_at FROM jobs
       WHERE status = 'open' AND (deadline IS NULL OR deadline >= date('now', '+9 hours')) ORDER BY id DESC LIMIT 6`,
    ).all(),
  ]);
  return c.json({
    hot: canReadLounge ? hot.results : [],
    latest: canReadLounge ? latest.results : [],
    listings: listingsRes.results,
    jobs: jobsRes.results,
  });
});

app.route("/auth", auth);
app.route("/verify", verify);
app.route("/listings", listings);
app.route("/lounge", lounge);
app.route("/jobs", jobs);
app.route("/reports", reports);
app.route("/parcel", parcel);
app.route("/deals", deals);
app.route("/geocode", geocode);
app.route("/admin", admin);

app.notFound((c) => c.json({ error: "not_found", message: "없는 주소예요" }, 404));

app.onError((e, c) => {
  if (e instanceof HttpError) {
    return c.json({ error: e.code, message: e.message, ...(e.extra || {}) }, e.status as 400);
  }
  console.error(e);
  return c.json({ error: "server_error", message: "잠시 문제가 생겼어요. 다시 시도해 주세요" }, 500);
});

// 매일 정리: 14일 넘게 확인 못 한 인증 서류 삭제, 지난 세션·횟수 제한 기록 삭제
async function cleanup(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, doc_key FROM verifications WHERE status = 'pending' AND created_at < datetime('now', '-14 days')",
  ).all<{ id: number; doc_key: string | null }>();
  for (const v of results) {
    if (v.doc_key) await env.DOCS.delete(v.doc_key);
    await env.DB.prepare(
      "UPDATE verifications SET status = 'expired', doc_key = NULL, doc_deleted_at = datetime('now'), payload = '{}' WHERE id = ?",
    )
      .bind(v.id)
      .run();
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')"),
    // 매물 문의(이름·연락처)는 1년 보관 후 삭제 (문의 폼에 안내한 기간)
    env.DB.prepare("DELETE FROM inquiries WHERE created_at < datetime('now', '-1 year')"),
    env.DB.prepare("DELETE FROM rate_limits WHERE CAST(window AS INTEGER) < ?").bind(Math.floor(Date.now() / 60_000) - 2 * 1440),
    env.DB.prepare(
      "UPDATE verifications SET email_code_hash = NULL, payload = '{}', status = 'expired' WHERE method = 'email' AND status = 'pending' AND email_code_expires < datetime('now', '-1 day')",
    ),
  ]);
  console.log(`정리: 오래된 인증 신청 ${results.length}건`);
}

export default {
  fetch: app.fetch,
  scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(cleanup(env));
  },
} satisfies ExportedHandler<Env>;
