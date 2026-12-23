import { LOUNGES, kstToday, mentionsExclusive } from "../shared/constants";
import { sendMail } from "./lib/mail";
import { Hono } from "hono";
import { csrf, session } from "./lib/auth";
import { MARKET_API, marketGate } from "./lib/market";
import { type AppEnv, type Env, HttpError } from "./lib/util";
import admin from "./routes/admin";
import auth from "./routes/auth";
import { google, kakao } from "./routes/oauth";
import jobs from "./routes/jobs";
import listings from "./routes/listings";
import lounge, { areaData, numberAreas } from "./routes/lounge";
import deals from "./routes/deals";
import parcel, { geocode } from "./routes/parcel";
import reports from "./routes/reports";
import verify from "./routes/verify";
import { seoPage } from "./seo";
import { chat } from "./chat";
import { groups } from "./groups";
import { notifications, push } from "./routes/notify";

export { ChatRoom } from "./chat";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", c.res.headers.get("Cache-Control") || "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Robots-Tag", "noindex"); // 자료 주소(JSON) 자체는 검색에 올리지 않아요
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
    jobsOpen: c.env.JOBS_OPEN === "1",
    marketOpen: c.env.MARKET_OPEN === "1",
    // 회사 메일 인증번호를 보낼 수 있는지 (메일 키가 없으면 명함·재직증명서로만 받아요. 개발 모드는 화면에 번호를 보여 줘요)
    mailEnabled: !!c.env.RESEND_API_KEY || c.env.DEV_MODE === "1",
    kakaoLogin: !!c.env.KAKAO_REST_KEY,
    googleLogin: !!c.env.GOOGLE_CLIENT_ID && !!c.env.GOOGLE_CLIENT_SECRET,
    androidAppUrl: c.env.ANDROID_APP_URL || null, // Play 스토어 주소 (나오면 wrangler.toml vars 에)
    kakaoMapKey: c.env.KAKAO_JS_KEY || null, // 카카오맵 배경 (JavaScript 키: 원래 화면에 드러나는 키, 등록한 도메인에서만 동작)
  }),
);

// 첫 화면 요약: 토픽·업계 라운지 인기글 (업계 라운지는 인증한 사람에게만), 모임 새 글, 새 공고
// 커뮤니티를 먼저 키우는 동안(2026-12-08) 첫 화면에 매물 칸이 없어서 매물은 묻지 않아요
app.get("/home", async (c) => {
  const canReadLounge = c.env.LOUNGE_PUBLIC_READ === "1" || !!c.get("user")?.lounge_verified_at;
  const inGroup = (g: string) => LOUNGES.filter((l) => l.group === g).map((l) => `'${l.id}'`).join(",");
  const POST = "id, lounge, title, author_industry, author_years, comment_count, like_count, views, created_at, area";
  const [hot, open, jobsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ${POST} FROM posts
       WHERE status = 'visible' AND lounge IN (${canReadLounge ? `${inGroup("topic")},${inGroup("industry")}` : inGroup("topic")}) AND created_at > datetime('now', '-14 days')
       ORDER BY (like_count * 3 + comment_count * 2 + views / 20) DESC LIMIT 6`,
    ).all(),
    c.env.DB.prepare(`SELECT ${POST} FROM posts WHERE status = 'visible' AND lounge IN (${inGroup("open")}) ORDER BY id DESC LIMIT 6`).all(),
    c.env.DB.prepare(
      `SELECT id, company_name, role, employment_type, title, location, deadline, created_at FROM jobs
       WHERE status = 'open' AND (deadline IS NULL OR deadline >= date('now', '+9 hours')) ORDER BY id DESC LIMIT 6`,
    ).all(),
  ]);
  return c.json({
    hot: hot.results,
    open: open.results,
    jobs: c.env.JOBS_OPEN === "1" ? jobsRes.results : [],
  });
});

app.route("/auth/kakao", kakao);
app.route("/auth/google", google);
app.route("/auth", auth);
app.route("/verify", verify);
// 1단계(업계 익명 커뮤니티)에서는 지도·매물을 닫아 둡니다 (worker/lib/market.ts)
for (const p of MARKET_API) {
  app.use(p, marketGate);
  app.use(`${p}/*`, marketGate);
}
app.route("/listings", listings);
app.route("/lounge", lounge);
app.route("/chat/groups", groups);
app.route("/chat", chat);
// 직업정보제공사업 신고 전에는 채용 게시판을 닫아 둡니다.
app.use("/jobs/*", async (c, next) => {
  if (c.env.JOBS_OPEN !== "1") return c.json({ error: "jobs_closed", message: "채용 게시판은 준비 중이에요" }, 404);
  await next();
});
app.route("/jobs", jobs);
app.route("/reports", reports);
app.route("/parcel", parcel);
app.route("/deals", deals);
app.route("/geocode", geocode);
app.route("/admin", admin);
app.route("/notifications", notifications);
app.route("/push", push);

app.notFound((c) => c.json({ error: "not_found", message: "없는 주소예요" }, 404));

app.onError((e, c) => {
  if (e instanceof HttpError) {
    return c.json({ error: e.code, message: e.message, ...(e.extra || {}) }, e.status as 400);
  }
  console.error(e);
  return c.json({ error: "server_error", message: "잠시 문제가 생겼어요. 다시 시도해 주세요" }, 500);
});

// 전속 계약 만료: 7일 전에 메일로 알리고, 끝나면 표시를 내려요.
// 제목·설명에 '전속'이 남은 공개 매물은 '반려'로 돌려 숨겨요(문구를 지워 저장하면 바로 다시 공개, listings.ts PUT).
async function expireExclusive(env: Env) {
  const today = kstToday();
  const soon = kstToday(Date.now() + 7 * 86_400_000);
  type Row = { id: number; title: string; description: string | null; status: string; exclusive_until: string; email: string | null };
  const q = (where: string, v: string) =>
    env.DB.prepare(
      `SELECT l.id, l.title, l.description, l.status, l.exclusive_until, u.email FROM listings l JOIN users u ON u.id = l.broker_id
       WHERE l.exclusive_until IS NOT NULL AND ${where}`,
    )
      .bind(v)
      .all<Row>();
  const site = "https://budongpan.com";
  for (const l of (await q("l.exclusive_until = ? AND l.status = 'active'", soon)).results) {
    if (l.email)
      await sendMail(env, l.email, `[부동판] 매물 '${l.title}' 전속 표시가 7일 뒤(${l.exclusive_until}) 끝나요`,
        `전속중개계약 유효기간이 ${l.exclusive_until}에 끝나 그 다음 날부터 '전속' 표시가 내려가요.\n계약을 연장했다면 매물 화면에서 '계약 갱신 신청'을 해 주세요.\n연장하지 않았다면 제목·설명의 '전속' 문구를 지워 주세요. 남아 있으면 매물이 잠시 비공개로 바뀌어요.\n\n${site}/listings/${l.id}`).catch(() => false);
  }
  for (const l of (await q("l.exclusive_until < ?", today)).results) {
    const stale = l.status === "active" && mentionsExclusive(l.title, l.description);
    await env.DB.prepare(
      `UPDATE listings SET exclusive_until = NULL${stale ? ", status = 'rejected', review_note = ?" : ""}, updated_at = datetime('now') WHERE id = ?`,
    )
      .bind(...(stale ? ["전속중개계약 기간이 끝났어요. 제목·설명에서 '전속'을 지우고 저장하면 바로 다시 공개돼요", l.id] : [l.id]))
      .run();
    if (stale && l.email)
      await sendMail(env, l.email, `[부동판] 매물 '${l.title}'을(를) 잠시 비공개로 바꿨어요`,
        `전속중개계약 유효기간(${l.exclusive_until})이 끝났는데 제목·설명에 '전속'이 남아 있어 비공개로 바꿨어요.\n'전속' 문구를 지우고 저장하면 바로 다시 공개돼요. 계약을 연장했다면 '계약 갱신 신청'을 해 주세요.\n\n${site}/listings/${l.id}`).catch(() => false);
  }
}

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
  // 전속 표시 신청 서류도 14일 넘게 확인 못 하면 삭제
  const ex = await env.DB.prepare(
    "SELECT id, contract_key, registry_key FROM exclusive_claims WHERE status = 'pending' AND created_at < datetime('now', '-14 days')",
  ).all<{ id: number; contract_key: string | null; registry_key: string | null }>();
  for (const e of ex.results) {
    for (const k of [e.contract_key, e.registry_key]) if (k) await env.DOCS.delete(k);
    await env.DB.prepare(
      "UPDATE exclusive_claims SET status = 'expired', contract_key = NULL, registry_key = NULL, doc_deleted_at = datetime('now') WHERE id = ?",
    )
      .bind(e.id)
      .run();
  }
  // 지도·매물을 닫아 둔 동안에는 전속 만료 안내 메일(매물 화면으로 가는 링크)을 보내지 않아요
  if (env.MARKET_OPEN === "1") await expireExclusive(env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')"),
    // 매물 문의(이름·연락처)는 1년 보관 후 삭제 (문의 폼에 안내한 기간)
    env.DB.prepare("DELETE FROM inquiries WHERE created_at < datetime('now', '-1 year')"),
    // 임시조치(권리침해 신고) 후 30일 안에 이의 제기가 없으면 삭제 (운영정책)
    env.DB.prepare(
      `UPDATE posts SET status = 'removed' WHERE status = 'temp_hidden' AND hidden_at < datetime('now', '-30 days')
         AND id NOT IN (SELECT target_id FROM objections WHERE target_type = 'post' AND status = 'open')`,
    ),
    env.DB.prepare(
      `UPDATE comments SET status = 'removed' WHERE status = 'temp_hidden' AND hidden_at < datetime('now', '-30 days')
         AND id NOT IN (SELECT target_id FROM objections WHERE target_type = 'comment' AND status = 'open')`,
    ),
    // 채팅 메시지는 30일 보관 (신고 처리 중인 것은 처리 뒤에)
    env.DB.prepare(
      `DELETE FROM chat_messages WHERE created_at < datetime('now', '-30 days')
         AND id NOT IN (SELECT target_id FROM reports WHERE target_type = 'chat' AND status = 'open')`,
    ),
    // 탈퇴한 회원의 제재 기록은 탈퇴 1년 뒤 삭제
    env.DB.prepare("DELETE FROM sanctions WHERE user_id IN (SELECT id FROM users WHERE deleted_at < datetime('now', '-1 year'))"),
    // 알림은 90일 보관, 계속 실패하는 푸시 기기는 정리
    env.DB.prepare("DELETE FROM notifications WHERE created_at < datetime('now', '-90 days')"),
    env.DB.prepare("DELETE FROM push_subs WHERE fails >= 5"),
    env.DB.prepare("DELETE FROM rate_limits WHERE CAST(window AS INTEGER) < ?").bind(Math.floor(Date.now() / 60_000) - 2 * 1440),
    env.DB.prepare(
      "UPDATE verifications SET email_code_hash = NULL, payload = '{}', status = 'expired' WHERE method = 'email' AND status IN ('pending', 'expired') AND email_code_expires < datetime('now', '-1 day') AND (email_code_hash IS NOT NULL OR payload <> '{}')",
    ),
  ]);
  console.log(`정리: 오래된 인증 신청 ${results.length}건`);
}

// 안드로이드 앱(TWA)이 주소창 없이 열리도록, 앱 서명 지문을 이 도메인이 보증해요.
// 지문은 Play Console → 앱 무결성 → 앱 서명 키의 SHA-256 (GitHub 변수 ANDROID_CERT_SHA256, 여러 개면 쉼표로)
function assetLinks(env: Env) {
  const fps = (env.ANDROID_CERT_SHA256 || "").split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = fps.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: env.ANDROID_PACKAGE || "com.budongpan.app", sha256_cert_fingerprints: fps } }]
    : [];
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } });
}

// 검색엔진용 사이트맵: 고정 페이지 + 공개 라운지 글 (+ 지도·매물을 연 뒤에는 공개 매물)
async function sitemap(env: Env) {
  const base = (env.SITE_URL || "https://budongpan.com").replace(/\/$/, "");
  const market = env.MARKET_OPEN === "1";
  const urls: { loc: string; lastmod?: string }[] = ["/", ...(market ? ["/map", "/sell", "/event"] : []), "/lounge", "/lounge/chat", "/legal/terms", "/legal/privacy", "/legal/policy"]
    .map((p) => ({ loc: base + p }));
  if (env.JOBS_OPEN === "1") urls.push({ loc: base + "/jobs" });
  // 누구나 읽는 게시판(토픽·건물주·임차인 모임) 주소도 넣어요. 업계 라운지는 인증한 사람만 읽으니 빼요
  for (const l of LOUNGES) if (l.group !== "industry") urls.push({ loc: `${base}/lounge/${l.id}` });
  if (market) {
    const l = await env.DB.prepare("SELECT id, COALESCE(updated_at, created_at) AS t FROM listings WHERE status = 'active' ORDER BY id DESC LIMIT 5000")
      .all<{ id: number; t: string }>();
    for (const r of l.results) urls.push({ loc: `${base}/listings/${r.id}`, lastmod: r.t?.slice(0, 10) });
  }
  {
    // 토픽·모임 글은 언제나, 업계 라운지 글은 공개 읽기를 켠 경우에만
    const groups = env.LOUNGE_PUBLIC_READ === "1" ? LOUNGES : LOUNGES.filter((x) => x.group !== "industry");
    const ps = await env.DB.prepare(
      `SELECT id, created_at AS t FROM posts WHERE status = 'visible' AND lounge IN (${groups.map((x) => `'${x.id}'`).join(",")}) ORDER BY id DESC LIMIT 5000`,
    )
      .all<{ id: number; t: string }>();
    for (const r of ps.results) urls.push({ loc: `${base}/lounge/post/${r.id}`, lastmod: r.t?.slice(0, 10) });
  }
  {
    // 글이 3개 이상 모인 동네 이야기 페이지
    const ar = await env.DB.prepare(
      `SELECT area, MAX(created_at) AS t FROM posts WHERE status = 'visible' AND area IS NOT NULL
       AND lounge IN (${LOUNGES.filter((x) => x.group !== "industry").map((x) => `'${x.id}'`).join(",")})
       GROUP BY area HAVING COUNT(*) >= 3 ORDER BY COUNT(*) DESC LIMIT 500`,
    )
      .all<{ area: string; t: string }>();
    for (const r of ar.results) urls.push({ loc: `${base}/lounge/area/${encodeURIComponent(r.area)}`, lastmod: r.t?.slice(0, 10) });
    // 매매 3건 이상에 상권 공실률까지 있는 동네는 글이 없어도 볼 내용이 있어요. 자료를 못 받으면 이번에는 빼요
    const nums = await areaData().then(numberAreas).catch(() => []);
    for (const a of nums) if (!ar.results.some((r) => r.area === a)) urls.push({ loc: `${base}/lounge/area/${encodeURIComponent(a)}` });
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
    .join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const path = new URL(req.url).pathname;
    if (path === "/sitemap.xml") return sitemap(env);
    if (path === "/.well-known/assetlinks.json") return assetLinks(env);
    if (path.startsWith("/api/")) return app.fetch(req, env, ctx);
    // wrangler.toml run_worker_first 에 적은 화면 주소: 페이지별 제목·설명을 넣어 보냄
    if (req.method === "GET" || req.method === "HEAD") return seoPage(req, env);
    return env.ASSETS.fetch(req);
  },
  scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(cleanup(env));
  },
} satisfies ExportedHandler<Env>;
