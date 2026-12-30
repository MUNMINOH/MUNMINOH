// CADENCE 매도·매수 의뢰 → 노션 데이터베이스
// POST https://api.bldgrunner.com/inquiry  (JSON, 사이트 의뢰서가 보냄)
// 환경 변수: NOTION_DB (데이터베이스 ID), NOTION_TOKEN (노션 통합 시크릿, Cloudflare 시크릿으로 저장)
//
// 정기 갱신: Cron Trigger(3시간마다)가 GitHub Actions '매거진 배포'를 실행시킨다.
// GitHub 자체 예약 실행이 자주 빠져서 둔 장치. GH_TOKEN 시크릿이 필요하다
// (GitHub fine-grained 토큰, 이 저장소만, 권한 Actions: Read and write).
const GH_REPO = "MUNMINOH/MUNMINOH";
const GH_WORKFLOW = "magazine-pages.yml";
const GH_REF = "claude/pensive-ptolemy-ycux69";   // 저장소 기본 브랜치

// 방문자 수: POST /visit {vid} → {today, online}
//   vid는 브라우저가 만든 무작위 값(개인 정보 아님). 오늘 방문자 = 한국 날짜 기준 서로 다른 vid 수,
//   지금 접속 = 최근 3분 안에 신호를 보낸 vid 수. Durable Object(COUNTER) 하나가 집계한다.
export class Counter {
  constructor(ctx) {
    this.ctx = ctx;
    this.seen = new Map();   // vid → 마지막 신호 시각 (지금 접속)
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS visits (d TEXT, vid TEXT, PRIMARY KEY (d, vid))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS daily (d TEXT PRIMARY KEY, n INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS ev (d TEXT, k TEXT, n INTEGER, PRIMARY KEY (d, k))");   // 로그인·동네 조회의 하루 횟수
    this.sql.exec("CREATE TABLE IF NOT EXISTS acct (id TEXT PRIMARY KEY, salt TEXT, hash TEXT, at TEXT, seen TEXT)");   // 아이디 회원 (가입일, 마지막 로그인 날짜)
    this.sql.exec("CREATE TABLE IF NOT EXISTS tries (k TEXT PRIMARY KEY, n INTEGER, until INTEGER)");   // 가입·로그인 시도 횟수
  }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/subs/")) return this.subs(path, await request.json().catch(() => ({})));
    if (path.startsWith("/acct/")) return this.acct(path, await request.json().catch(() => ({})));
    if (path === "/ev") {
      const { k } = await request.json(), d = kst(Date.now()).slice(0, 10);
      for (const x of k) this.sql.exec("INSERT INTO ev (d, k, n) VALUES (?, ?, 1) ON CONFLICT(d, k) DO UPDATE SET n = n + 1", d, x);
      return new Response("ok");
    }
    if (path === "/stats") {   // 관리자 화면
      const now = Date.now(), from = n => kst(now - n * 86400e3).slice(0, 10), q = (sql, ...a) => this.sql.exec(sql, ...a).toArray();
      return Response.json({ daily: q("SELECT d, n FROM daily WHERE d >= ?", from(30)), ev: q("SELECT k, SUM(n) AS n FROM ev WHERE d >= ? GROUP BY k ORDER BY n DESC, k", from(29)),
        since: (q("SELECT MIN(d) AS d FROM ev")[0] || {}).d || null, online: [...this.seen.values()].filter(t => now - t <= 180e3).length, rows: (await this.ctx.storage.get("rows")) || 0, accts: q("SELECT COUNT(*) AS n FROM acct")[0].n });
    }
    if (path === "/key") {   // 로그인 쿠키 서명 키: 처음 한 번 만들어 여기에만 둔다
      let k = await this.ctx.storage.get("key");
      if (!k) await this.ctx.storage.put("key", k = b64u(crypto.getRandomValues(new Uint8Array(32))));
      return new Response(k);
    }
    if (path === "/full") {   // 회원에게만 주는 전체 자료 (배포 워크플로가 올린다)
      if (request.method === "PUT") {   // 저장 한 칸이 2MB 까지라 나눠 담는다
        const t = await request.text(), n = Math.ceil(t.length / 5e5), rows = JSON.parse(t).live.deals.history.rows.length;
        const had = (await this.ctx.storage.get("rows")) || 0;   // 여기가 원본이라, 갑자기 크게 줄어든 자료는 받지 않는다
        if (rows < had * 0.8) return new Response("", { status: 409 });
        await this.ctx.storage.put("rows", rows);
        await this.ctx.storage.put(Object.fromEntries(Array.from({ length: n }, (_, i) => [`full${i}`, t.slice(i * 5e5, (i + 1) * 5e5)]).concat([["fulln", n]])));
        return new Response("ok");
      }
      const n = await this.ctx.storage.get("fulln");
      if (!n) return new Response("", { status: 404 });
      const keys = Array.from({ length: n }, (_, i) => `full${i}`), m = await this.ctx.storage.get(keys);
      return new Response(keys.map(k => m.get(k)).join(""));
    }
    const { vid } = await request.json().catch(() => ({}));
    const now = Date.now();
    const d = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
    if (typeof vid === "string" && /^[a-z0-9]{8,40}$/.test(vid)) {
      const cur = this.sql.exec("INSERT OR IGNORE INTO visits (d, vid) VALUES (?, ?)", d, vid);
      if (cur.rowsWritten > 0) {
        this.sql.exec("INSERT INTO daily (d, n) VALUES (?, 1) ON CONFLICT(d) DO UPDATE SET n = n + 1", d);
        if (Math.random() < 0.02) {   // 가끔 오래된 기록 정리 (30일 넘은 방문 기록)
          const old = new Date(now + 9 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10);
          this.sql.exec("DELETE FROM visits WHERE d < ?", old);
        }
      }
      this.seen.set(vid, now);
    }
    for (const [k, t] of this.seen) if (now - t > 180e3) this.seen.delete(k);
    const row = this.sql.exec("SELECT n FROM daily WHERE d = ?", d).toArray()[0];
    return Response.json({ today: row ? row.n : 0, online: this.seen.size, date: d });
  }
  // 아이디 회원. 비밀번호는 Worker 가 바꾼 값(hash)만 들어온다
  acct(path, b) {
    const q = (sql, ...a) => this.sql.exec(sql, ...a).toArray(), now = Date.now(), d = kst(now).slice(0, 10), op = path.slice(6);
    const hit = (k, max, ms) => {
      const r = q("SELECT n, until FROM tries WHERE k = ?", k)[0], live = r && r.until > now;
      if (live && r.n >= max) return false;
      q("INSERT OR REPLACE INTO tries (k, n, until) VALUES (?, ?, ?)", k, live ? r.n + 1 : 1, live ? r.until : now + ms);
      return true;
    };
    if (op === "gate") {   // 아이디 하나의 한도는 접속한 곳별로 세어, 남이 일부러 틀려 주인을 잠그지 못하게 한다
      const all = q("SELECT n FROM tries WHERE k = 'j:all' AND until > ?", now)[0];
      return Response.json({ ok: b.join ? !(all && all.n >= 1000) && hit(`j:${b.ip}`, 20, 864e5) : hit(`p:${b.ip}`, 30, 9e5) && hit(`i:${b.id}:${b.ip}`, 10, 9e5) && hit(`a:${b.id}`, 100, 9e5) });
    }
    const forget = () => q("DELETE FROM tries WHERE k = ? OR k GLOB ?", `a:${b.id}`, `i:${b.id}:*`);
    if (op === "get") return Response.json(q("SELECT salt, hash FROM acct WHERE id = ?", b.id)[0] || {});
    if (op === "add") {
      if (q("SELECT id FROM acct WHERE id = ?", b.id).length) return Response.json({ ok: false });
      q("INSERT INTO acct (id, salt, hash, at, seen) VALUES (?, ?, ?, ?, ?)", b.id, b.salt, b.hash, d, d);
      hit("j:all", 1e9, 864e5);   // 하루 전체 가입 한도는 성공한 가입만 센다
      return Response.json({ ok: true });
    }
    if (op === "seen") { q("UPDATE acct SET seen = ? WHERE id = ?", d, b.id); forget(); q("UPDATE tries SET n = n - 1 WHERE k = ?", `p:${b.ip}`); return Response.json({ ok: true }); }
    if (op === "del") { q("DELETE FROM acct WHERE id = ?", b.id); forget(); return Response.json({ ok: true }); }
    if (op === "clean") { q("DELETE FROM tries WHERE until < ?", now); q("DELETE FROM acct WHERE seen < ?", kst(now - 365 * 864e5).slice(0, 10)); return Response.json({ ok: true }); }
    return Response.json({ ok: false }, { status: 404 });
  }
  // 새 실거래 알림 구독자 (이메일·관심 지역만 저장, 해지하면 바로 지움)
  subs(path, b) {
    const q = (sql, ...a) => this.sql.exec(sql, ...a).toArray();
    q(`CREATE TABLE IF NOT EXISTS subs (email TEXT PRIMARY KEY, gu TEXT, dong TEXT, confirmed INTEGER DEFAULT 0,
        utoken TEXT, p_gu TEXT, p_dong TEXT, p_token TEXT, p_at INTEGER, created TEXT, last_week TEXT)`);
    q("CREATE TABLE IF NOT EXISTS mailcount (d TEXT PRIMARY KEY, n INTEGER)");
    const now = Date.now(), d = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
    if (path === "/subs/add") {
      const cnt = (q("SELECT n FROM mailcount WHERE d = ?", d)[0] || {}).n || 0;
      if (cnt >= 80) return Response.json({ state: "busy" });
      const cur = q("SELECT * FROM subs WHERE email = ?", b.email)[0];
      if (cur && cur.p_at && now - cur.p_at < 10 * 60e3) return Response.json({ state: "wait" });
      if (cur && cur.confirmed && cur.gu === b.gu && (cur.dong || "") === (b.dong || "")) return Response.json({ state: "exists" });
      if (cur) q("UPDATE subs SET p_gu = ?, p_dong = ?, p_token = ?, p_at = ? WHERE email = ?", b.gu, b.dong || "", b.token, now, b.email);
      else q("INSERT INTO subs (email, utoken, p_gu, p_dong, p_token, p_at, created) VALUES (?, ?, ?, ?, ?, ?, ?)", b.email, b.utoken, b.gu, b.dong || "", b.token, now, d);
      q("INSERT INTO mailcount (d, n) VALUES (?, 1) ON CONFLICT(d) DO UPDATE SET n = n + 1", d);
      return Response.json({ state: "pending" });
    }
    if (path === "/subs/confirm") {
      const cur = q("SELECT * FROM subs WHERE p_token = ?", String(b.token || ""))[0];
      if (!cur || now - cur.p_at > 7 * 86400e3) return Response.json({ ok: false });
      q("UPDATE subs SET gu = p_gu, dong = p_dong, confirmed = 1, p_token = NULL WHERE email = ?", cur.email);
      return Response.json({ ok: true, gu: cur.p_gu, dong: cur.p_dong });
    }
    if (path === "/subs/unsub") {
      const r = this.sql.exec("DELETE FROM subs WHERE utoken = ?", String(b.token || ""));
      return Response.json({ ok: r.rowsWritten > 0 });
    }
    if (path === "/subs/list") return Response.json(q("SELECT email, gu, dong, utoken, last_week FROM subs WHERE confirmed = 1"));
    if (path === "/subs/sent") { for (const e of b.emails || []) q("UPDATE subs SET last_week = ? WHERE email = ?", b.week, e); return Response.json({ ok: true }); }
    if (path === "/subs/clean") { q("DELETE FROM subs WHERE confirmed = 0 AND p_at < ?", now - 7 * 86400e3); q("DELETE FROM mailcount WHERE d < ?", d); q("DELETE FROM ev WHERE d < ?", kst(now - 400 * 86400e3).slice(0, 10)); q("DELETE FROM visits WHERE d < ?", new Date(now + 9 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10)); return Response.json({ ok: true }); }
    return Response.json({ ok: false }, { status: 404 });
  }
}

const BOT_UA = /bot|crawl|spider|slurp|yeti|daumoa|headless|lighthouse|phantom|puppeteer|playwright|preview|scrap|facebookexternalhit|python|curl|wget|google-inspectiontool|googleother|bingpreview/i;

const ALLOWED_ORIGINS = ["https://cadence.bldgrunner.com", "https://munminoh.github.io"];

// ===== 회원 (카카오·네이버·구글 로그인, 아이디 가입) =====
//   GET /auth/kakao?next=/경로 → 카카오 → GET /auth/kakao/callback → 사이트로 돌아감. 네이버는 /auth/naver, 구글은 /auth/google. GET /auth/logout
//   아이디 회원: POST /auth/join(가입) /auth/id(로그인) /auth/leave(탈퇴). 아이디와 바꾼 비밀번호만 Durable Object "member" 에 둔다.
//   카카오·네이버·구글이 준 회원번호·토큰은 저장하지 않는다. "로그인을 마쳤다"는 만료 시각만 서명해 쿠키에 둔다.
//   GET /member/data: 로그인 쿠키가 있거나 '매거진 배포' 워크플로(GitHub OIDC)일 때만. PUT 은 워크플로만.
//   환경 변수: KAKAO_REST_KEY(일반 변수), KAKAO_CLIENT_SECRET(시크릿), NAVER_CLIENT_ID(일반 변수), NAVER_CLIENT_SECRET(시크릿), GOOGLE_CLIENT_ID(일반 변수), GOOGLE_CLIENT_SECRET(시크릿), ADMIN_KAKAO_ID(일반 변수, 관리자)
const IDP = {
  kakao: { auth: "https://kauth.kakao.com/oauth/authorize", token: "https://kauth.kakao.com/oauth/token", id: "KAKAO_REST_KEY", secret: "KAKAO_CLIENT_SECRET" },
  naver: { auth: "https://nid.naver.com/oauth2.0/authorize", token: "https://nid.naver.com/oauth2.0/token", id: "NAVER_CLIENT_ID", secret: "NAVER_CLIENT_SECRET" },
  google: { auth: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", id: "GOOGLE_CLIENT_ID", secret: "GOOGLE_CLIENT_SECRET", scope: "openid" },   // openid 만: 이름·이메일을 받지 않는다
};
const MEMBER_DAYS = 30;
const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const store = env => env.COUNTER.get(env.COUNTER.idFromName("member"));
const cookieOf = (request, name) => (request.headers.get("Cookie") || "").split(/;\s*/).find(c => c.startsWith(name + "="))?.slice(name.length + 1) || "";
async function signKey(env) {
  const k = await (await store(env).fetch("https://counter/key")).text();
  return crypto.subtle.importKey("raw", unb64u(k), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function seal(env, text) {
  return `${text}.${b64u(new Uint8Array(await crypto.subtle.sign("HMAC", await signKey(env), new TextEncoder().encode(text))))}`;
}
async function unseal(env, sealed) {
  const i = sealed.lastIndexOf(".");
  if (i < 1) return "";
  const text = sealed.slice(0, i);
  try { return await crypto.subtle.verify("HMAC", await signKey(env), unb64u(sealed.slice(i + 1)), new TextEncoder().encode(text)) ? text : ""; } catch { return ""; }
}
async function isMember(env, request) {
  const m = /^m(\d+)$/.exec(await unseal(env, cookieOf(request, "__Host-cd_m")));
  return !!m && +m[1] > Date.now();
}
/* 우리 저장소 기본 브랜치의 '매거진 배포' 워크플로가 보낸 요청인지 GitHub 서명으로 확인 */
async function isDeploy(request) {
  try {
    const [h, p, sig] = (request.headers.get("Authorization") || "").replace(/^Bearer /, "").split(".");
    if (!sig) return false;
    const dec = t => JSON.parse(new TextDecoder().decode(unb64u(t))), head = dec(h), c = dec(p);
    const iss = "https://token.actions.githubusercontent.com";
    if (head.alg !== "RS256" || c.iss !== iss || c.aud !== API || !(c.exp * 1000 > Date.now())
      || c.repository !== GH_REPO || c.ref !== `refs/heads/${GH_REF}`
      || c.workflow_ref !== `${GH_REPO}/.github/workflows/${GH_WORKFLOW}@refs/heads/${GH_REF}`) return false;
    const { keys } = await (await fetch(`${iss}/.well-known/jwks`)).json();
    const jwk = keys.find(k => k.kid === head.kid);
    if (!jwk) return false;
    const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, alg, false, ["verify"]);
    return await crypto.subtle.verify(alg, key, unb64u(sig), new TextEncoder().encode(`${h}.${p}`));
  } catch { return false; }
}
const COMMON_PW = new Set(["12345678", "123456789", "1234567890", "0123456789", "password", "password1", "qwertyui", "qwertyuiop", "qwer1234", "asdf1234", "abcd1234", "1q2w3e4r", "1q2w3e4r5t", "q1w2e3r4", "zxcvbnm1", "iloveyou"]);
async function pwHash(pw, salt) {   // 반복 10만 번은 Workers 의 상한
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  return b64u(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64u(salt), iterations: 100000 }, key, 256)));
}
const same = (a, b) => { let r = a.length ^ b.length; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
// IPv6 는 한 회선이 끝자리를 마음대로 바꿀 수 있어 앞 네 칸(/64)만 본다
const net = ip => {
  if (!ip.includes(":")) return ip;
  const [a, b] = ip.split("::").map(x => x ? x.split(":") : []);
  return (b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a).slice(0, 4).join(":");
};
/* 아이디 회원의 가입(join)·로그인(id)·탈퇴(leave). enter·out 은 로그인 쿠키를 심고 지우는 값 */
async function account(request, env, op, origin, enter, out) {
  const H = new Headers({ "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", "Vary": "Origin", "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" });
  const say = (status, error, cookies = []) => { cookies.forEach(c => H.append("Set-Cookie", c)); return new Response(JSON.stringify(error ? { ok: false, error } : { ok: true }), { status, headers: H }); };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  if (request.method !== "POST") return say(405, "method");
  if (origin !== SITE || !/^application\/json\b/.test(request.headers.get("Content-Type") || "")) return say(403, "origin");   // 다른 사이트가 대신 보내지 못하게
  const t = await request.text();
  let b = {};
  try { if (t.length < 2000) b = JSON.parse(t) || {}; } catch {}
  const id = String(b.id || "").trim().toLowerCase(), pw = typeof b.pw === "string" ? b.pw : "";
  if (!/^[a-z][a-z0-9_]{3,19}$/.test(id)) return say(400, op === "join" ? "bad_id" : "wrong");
  if (op === "join") {
    if (pw.length < 8 || pw.length > 72) return say(400, "short_pw");
    if (COMMON_PW.has(pw.toLowerCase()) || new Set(pw).size < 4 || pw.toLowerCase().includes(id)) return say(400, "weak_pw");
    if (b.agree !== true) return say(400, "agree");
  } else if (!pw || pw.length > 72) return say(401, "wrong");
  const db = (p, x) => store(env).fetch(`https://counter/acct/${p}`, { method: "POST", body: JSON.stringify(x) }).then(r => r.json());
  const ip = b64u(new Uint8Array(await crypto.subtle.sign("HMAC", await signKey(env), new TextEncoder().encode("ip:" + net(request.headers.get("CF-Connecting-IP") || ""))))).slice(0, 16);   // 접속 주소는 알아볼 수 없게 바꿔 횟수만 센다
  if (!(await db("gate", { join: op === "join", ip, id })).ok) return say(429, "many");
  if (op === "join") {
    const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
    if (!(await db("add", { id, salt, hash: await pwHash(pw, salt) })).ok) return say(409, "taken");
    await tally(env, "join");
    return say(200, "", await enter());
  }
  const u = await db("get", { id }), h2 = await pwHash(pw, u.salt || "AAAAAAAAAAAAAAAAAAAAAA");   // 없는 아이디도 같은 시간이 걸리게
  if (!u.hash || !same(h2, u.hash)) return say(401, "wrong");
  if (op === "leave") { await db("del", { id }); await tally(env, "leave"); return say(200, "", out); }   // shortcut: 다른 기기의 로그인은 최대 30일 남는다. 회원별로 저장하는 것이 생기면 쿠키에 회원을 묶는다
  await db("seen", { id, ip });
  await tally(env, "login:id");
  return say(200, "", await enter());
}
async function member(request, env, url, origin) {
  const path = url.pathname;
  const go = (to, cookies = []) => {
    const h = new Headers({ Location: to, "Cache-Control": "no-store" });
    cookies.forEach(c => h.append("Set-Cookie", c));
    return new Response(null, { status: 302, headers: h });
  };
  const ck = (v, age) => `__Host-cd_m=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
  const st = (v, age) => `__Host-cd_s=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
  const ak = (v, age) => `__Host-cd_a=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
  const flag = age => `cd_in=1; Domain=bldgrunner.com; Path=/; Max-Age=${age}; Secure; SameSite=Lax`;   // 화면이 로그인 여부를 아는 표시(자료를 여는 힘은 없다)
  const safe = v => /^\/(?![\/\\])[^\s]{0,300}$/.test(v || "") ? v : "/";
  const back = (next, q) => { const u = new URL(safe(next), SITE); if (q) u.searchParams.set("login", q); return u.toString(); };

  if (path === "/member/data") {
    const ok = ALLOWED_ORIGINS[0];
    const h = { "Access-Control-Allow-Origin": ok, "Access-Control-Allow-Credentials": "true", "Vary": "Origin", "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8" };
    if (origin && origin !== ok) return new Response("{}", { status: 403, headers: h });
    const deploy = request.headers.has("Authorization") && await isDeploy(request);
    if (request.method === "PUT") {
      if (!deploy) return new Response("{}", { status: 401, headers: h });
      const t = await request.text();
      if (t.length > 6e6 || !(JSON.parse(t).live?.deals?.history?.rows?.length > 100)) return new Response("{}", { status: 400, headers: h });   // 빈 자료가 쌓인 자료를 덮지 못하게
      return store(env).fetch("https://counter/full", { method: "PUT", body: t });
    }
    if (request.method !== "GET") return new Response("{}", { status: 405, headers: h });
    if (!deploy && !(await isMember(env, request))) return new Response("{}", { status: 401, headers: h });
    const r = await store(env).fetch("https://counter/full");
    return new Response(r.ok ? r.body : "{}", { status: r.status, headers: h });
  }
  const age = MEMBER_DAYS * 86400, enter = async () => [ck(await seal(env, `m${Date.now() + age * 1000}`), age), flag(age)], out = [ck("", 0), ak("", 0), flag(0)];
  const own = /^\/auth\/(join|id|leave)$/.exec(path);
  if (own) return account(request, env, own[1], origin, enter, out);
  if (request.method !== "GET") return new Response(null, { status: 405 });
  if (path === "/auth/logout") return go(back(url.searchParams.get("next")), out);
  const asAdmin = path === "/auth/admin";   // 관리자도 카카오로 들어온다(리다이렉트 주소를 함께 쓴다)
  const [, name, step] = asAdmin ? [, "kakao"] : /^\/auth\/(kakao|naver|google)(\/callback)?$/.exec(path) || [];
  if (!name) return new Response(null, { status: 404 });
  const { auth, token, id, secret, scope } = IDP[name], cb = `${API}/auth/${name}/callback`;
  if (!env[id]) return go(back(url.searchParams.get("next"), "off"));
  if (!step) {
    const state = b64u(crypto.getRandomValues(new Uint8Array(18)));
    const q = new URLSearchParams({ client_id: env[id], redirect_uri: cb, response_type: "code", state, ...(scope && { scope }) });
    return go(`${auth}?${q}`, [st(`${state}|${encodeURIComponent(safe(url.searchParams.get("next")))}|${asAdmin ? "a" : ""}`, 600)]);
  }
  const [state, n, who] = cookieOf(request, "__Host-cd_s").split("|");
  let next = "/";
  try { next = decodeURIComponent(n || "/"); } catch {}
  const code = url.searchParams.get("code");
  if (!state || state !== url.searchParams.get("state")) return go(back(next, "retry"), [st("", 0)]);
  if (!code) return go(back(next, "cancel"), [st("", 0)]);   // 동의 화면에서 취소
  const form = new URLSearchParams({ grant_type: "authorization_code", client_id: env[id], redirect_uri: cb, code });
  if (name === "naver") form.set("state", state);   // 네이버는 토큰 요청에도 state 가 필요하다
  if (env[secret]) form.set("client_secret", env[secret]);
  const r = await fetch(token, { method: "POST", body: form });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) {
    const x = go(back(next, "fail"), [st("", 0)]);
    x.headers.set("X-Login-Error", `${r.status} ${String(t.error_code || t.error || "").replace(/\W/g, "")}`);   // 설정 점검용: 카카오 KOE010 = 시크릿 불일치, KOE320 = 코드 만료. 네이버는 실패해도 200 으로 온다
    return x;
  }
  if (who === "a" && name === "kakao") {
    const me = await fetch("https://kapi.kakao.com/v2/user/me", { headers: { Authorization: `Bearer ${t.access_token}` } }).then(x => x.json()).catch(() => ({}));
    const uid = String(me.id || "");
    if (!uid) return go(back(next, "fail"), [st("", 0)]);
    if (!(env.ADMIN_KAKAO_ID || "").split(/[,\s]+/).includes(uid)) return adminGate(uid, [st("", 0)]);
    await tally(env, "admin");
    return go(`${API}/admin`, [st("", 0), ak(await seal(env, `a${Date.now() + ADMIN_HOURS * 3600e3}`), ADMIN_HOURS * 3600)]);
  }
  await tally(env, `login:${name}`);
  return go(back(next, "ok"), [st("", 0), ...await enter()]);
}

// ===== 관리자 (https://api.bldgrunner.com/admin) =====
//   카카오로 로그인한 회원번호가 ADMIN_KAKAO_ID(일반 변수, 쉼표로 여러 명)에 있을 때만 12시간 열린다. 회원번호는 비교만 하고 저장하지 않는다.
const ADMIN_HOURS = 12;
const cadence = env => env.COUNTER.get(env.COUNTER.idFromName("cadence"));
const tally = (env, ...k) => cadence(env).fetch("https://counter/ev", { method: "POST", body: JSON.stringify({ k }) }).catch(() => {});   // 누구인지 없이 하루 횟수만 센다
async function isAdmin(env, request) {
  const m = /^a(\d+)$/.exec(await unseal(env, cookieOf(request, "__Host-cd_a")));
  return !!m && +m[1] > Date.now();
}
const h = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const won = n => Number(n || 0).toLocaleString("ko-KR");
const kst = t => new Date(t + 9 * 3600e3).toISOString();
const when = t => { const k = kst(t); return `${+k.slice(5, 7)}월 ${+k.slice(8, 10)}일 ${k.slice(11, 16)}`; };
const maskName = v => { const a = [...String(v || "")]; return a.length < 2 ? "*" : a[0] + "*".repeat(Math.max(1, a.length - 2)) + (a.length > 2 ? a.at(-1) : ""); };
const maskTel = v => { const n = String(v || "").replace(/\D/g, ""); return n.length < 8 ? "****" : `${n.slice(0, 3)}-****-${n.slice(-4)}`; };
const ADMIN_CSS = `:root{--bg:#f4f5f6;--card:#fff;--ink:#111518;--sub:#566068;--line:#dde2e5;--bar:#2a3f9d;--bad:#b3261e;--ok:#1c6e42}
@media(prefers-color-scheme:dark){:root{--bg:#0e1214;--card:#171c1f;--ink:#eef1f2;--sub:#a5b0b6;--line:#2c3439;--bar:#8d9bf0;--bad:#ff9b92;--ok:#7fd3a2}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:1040px;margin:0 auto;padding:20px 16px 60px}header{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline;justify-content:space-between;margin-bottom:16px}
h1{margin:0;font-size:1.375rem}h2{margin:0 0 12px;font-size:1.125rem}p{margin:0 0 10px}a{color:inherit;text-underline-offset:3px}.sub{color:var(--sub);font-size:.875rem}
section{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:18px;margin-bottom:14px}.two{display:grid;gap:0 14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))}
.tiles{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:14px}.tiles div{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:14px 16px}.tiles b{display:block;font-size:1.75rem;line-height:1.3;font-variant-numeric:tabular-nums}
ul{margin:0;padding-left:20px}.bad{color:var(--bad);font-weight:600}.ok{color:var(--ok);font-weight:600}
.bars{display:flex;align-items:flex-end;gap:2px;height:140px;border-bottom:1px solid var(--line)}.bars span{flex:1;height:100%;display:flex;align-items:flex-end}.bars i{width:100%;min-height:1px;background:var(--bar);border-radius:3px 3px 0 0}.bars span:hover i{opacity:.6}.ends{display:flex;justify-content:space-between}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}td:last-child,th:last-child{text-align:right}th{font-size:.875rem;color:var(--sub);font-weight:500}
details{border-bottom:1px solid var(--line)}summary{cursor:pointer;padding:12px 0;min-height:44px}.row{display:inline-flex;flex-wrap:wrap;gap:2px 12px;max-width:calc(100% - 24px);vertical-align:top}.tag{border:1px solid currentColor;border-radius:3px;padding:0 6px;font-size:.875rem}
dl{display:grid;grid-template-columns:5.5em 1fr;gap:6px 10px;margin:0;padding:4px 0 16px}dt{color:var(--sub)}dd{margin:0;white-space:pre-wrap}.btn{display:inline-block;padding:12px 20px;border-radius:4px;background:#fee500;color:#191600;font-weight:700;text-decoration:none}`;
const adminPage = (body, status = 200, cookies = []) => {
  const H = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  cookies.forEach(c => H.append("Set-Cookie", c));
  return new Response(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CADENCE 관리자</title><style>${ADMIN_CSS}</style></head><body><main>${body}</main></body></html>`, { status, headers: H });
};
const adminGate = (id, cookies) => adminPage(`<header><h1>CADENCE 관리자</h1></header><section>${id
  ? `<p><b>이 카카오 계정은 관리자로 등록돼 있지 않습니다.</b></p><p>등록할 번호: <b>${h(id)}</b></p><p class="sub">Cloudflare의 cadence-inquiry 설정에 ADMIN_KAKAO_ID 라는 이름으로 이 번호를 넣은 뒤 다시 로그인해 주세요.</p>`
  : "<p>관리자로 등록한 카카오 계정으로 로그인해 주세요.</p>"}<a class="btn" href="/auth/admin">카카오로 로그인</a></section>`, id ? 403 : 401, cookies);

async function inquiries(env) {
  if (!env.NOTION_TOKEN || !env.NOTION_DB) return { error: "설정 없음" };
  const r = await fetch(`https://api.notion.com/v1/databases/${env.NOTION_DB}/query`, { method: "POST",
    headers: { "Authorization": `Bearer ${env.NOTION_TOKEN}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
    body: JSON.stringify({ page_size: 100, sorts: [{ timestamp: "created_time", direction: "descending" }] }) });
  if (!r.ok) return { error: r.status };
  const txt = p => (p?.title || p?.rich_text || []).map(x => x.plain_text).join("");
  return { rows: (await r.json()).results.map(({ properties: p, created_time, url }) => ({ at: Date.parse(created_time), url, name: txt(p["이름"]), tel: p["연락처"]?.phone_number || "",
    kind: p["의뢰 종류"]?.select?.name || "", state: p["상태"]?.status?.name || "", place: txt(p["위치·지역"]), amount: txt(p["금액"]), ask: txt(p["문의 내용"]), memo: txt(p["메모"]) })) };
}
async function admin(env, request) {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  if (!(await isAdmin(env, request))) return adminGate();
  const soft = p => p.catch(e => { console.log("admin", String(e)); return null; });   // 한 곳이 막혀도 나머지는 보여 준다
  const [st, mem, inq, live] = await Promise.all([
    soft(cadence(env).fetch("https://counter/stats").then(r => r.json())), soft(store(env).fetch("https://counter/stats").then(r => r.json())),
    soft(inquiries(env)), soft(fetch(`${SITE}/data/live.json`, { cf: { cacheTtl: 60 } }).then(r => r.ok ? r.json() : null)) ]);
  const now = Date.now(), day = i => kst(now - i * 86400e3).slice(0, 10), daily = new Map((st?.daily || []).map(x => [x.d, x.n])), ev = st?.ev || [];
  const sum = (a, b) => Array.from({ length: b - a }, (_, i) => daily.get(day(a + i)) || 0).reduce((x, y) => x + y, 0), wk = sum(1, 8), prev = sum(8, 15);
  const cnt = k => ev.find(x => x.k === k)?.n || 0, BY = [["카카오", "kakao"], ["네이버", "naver"], ["구글", "google"], ["아이디", "id"]].map(([n, k]) => [n, cnt(`login:${k}`)]), logins = BY.reduce((x, [, n]) => x + n, 0);
  const dongs = ev.filter(x => x.k.startsWith("dong:")).slice(0, 10), rows = inq?.rows || [], fresh = rows.filter(x => x.state === "신규").length;
  const age = v => (now - Date.parse(v)) / 3600e3;
  const checks = [["사이트 갱신", live?.updatedAt, 7, "3시간마다"], ["실거래 수집", live?.deals?.lastOk, 30, "하루 한 번 이상"], ["뉴스", live?.news?.[0]?.date, 24, "3시간마다"]]
    .map(([n, v, max, how]) => ({ n, how, bad: !(age(v) <= max), v: Date.parse(v) ? when(Date.parse(v)) : "읽지 못함" }));
  const todo = [fresh && `새 의뢰 <b>${won(fresh)}건</b>을 확인해 주세요.`, (!inq || inq.error) && `의뢰를 노션에서 읽지 못했습니다(${h(inq?.error || "연결 실패")}). 노션 연결에 '콘텐츠 읽기' 권한이 있는지 확인해 주세요.`,
    !st && "방문 기록을 읽지 못했습니다.", ...checks.filter(c => c.bad).map(c => `자료가 늦어지고 있습니다: <b>${c.n}</b> (마지막 ${h(c.v)})`)].filter(Boolean);
  const days = Array.from({ length: 30 }, (_, i) => day(29 - i)), top = Math.max(1, ...days.map(d => daily.get(d) || 0)), md = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`;
  const since = st?.since ? `${md(st.since)}부터 센 숫자입니다.` : "아직 센 것이 없습니다.";
  const notion = env.NOTION_DB ? `https://www.notion.so/${h(String(env.NOTION_DB).replace(/-/g, ""))}` : "";
  return adminPage(`<header><h1>CADENCE 관리자</h1><span class="sub">${when(now)} 기준 · <a href="/admin">새로 고침</a> · <a href="${SITE}/">사이트</a> · <a href="/auth/logout">로그아웃</a></span></header>
<section><h2>확인할 것</h2>${todo.length ? `<ul>${todo.map(t => `<li>${t}</li>`).join("")}</ul>` : '<p class="ok">✓ 지금 확인할 것이 없습니다.</p>'}</section>
<div class="tiles"><div>오늘 방문<b>${won(daily.get(day(0)))}</b><span class="sub">지금 접속 ${won(st?.online)}</span></div>
<div>지난 7일 방문<b>${won(wk)}</b><span class="sub">그 전 7일 ${won(prev)}${prev ? ` (${wk >= prev ? "+" : "−"}${Math.round(Math.abs(wk / prev - 1) * 100)}%)` : ""}</span></div>
<div>30일 로그인<b>${won(logins)}</b><span class="sub">${BY.map(([n, v]) => `${n} ${won(v)}`).join(" · ")}</span></div>
<div>새 의뢰<b>${inq?.rows ? won(fresh) : "-"}</b><span class="sub">${inq?.rows ? `최근 ${won(rows.length)}건 중` : "읽지 못함"}</span></div></div>
<section><h2>매도·매수 의뢰</h2><p class="sub">이름과 연락처는 가려져 있습니다. 누르면 보입니다. 상태와 메모는 ${notion ? `<a href="${notion}" target="_blank" rel="noopener noreferrer">노션</a>` : "노션"}에서 고칩니다.</p>
${rows.slice(0, 30).map(x => `<details><summary><span class="row"><span class="tag${x.state === "신규" ? " bad" : ""}">${h(x.state || "상태 없음")}</span><b>${h(x.kind)}</b><span>${h(x.place || "위치 없음")}</span><span>${h(maskName(x.name))} ${h(maskTel(x.tel))}</span><span class="sub">${when(x.at)}</span></span></summary>
<dl><dt>이름</dt><dd>${h(x.name)}</dd><dt>연락처</dt><dd><a href="tel:${h(x.tel.replace(/[^\d+]/g, ""))}">${h(x.tel)}</a></dd><dt>금액</dt><dd>${h(x.amount || "-")}</dd><dt>문의 내용</dt><dd>${h(x.ask || "-")}</dd><dt>메모</dt><dd>${h(x.memo || "-")}</dd><dt></dt><dd><a href="${h(x.url)}" target="_blank" rel="noopener noreferrer">노션에서 열기</a></dd></dl></details>`).join("") || `<p>${inq?.rows ? "들어온 의뢰가 없습니다." : "의뢰를 읽지 못했습니다."}</p>`}</section>
<section><h2>날짜별 방문자 (30일)</h2><div class="bars" role="img" aria-label="최근 30일 날짜별 방문자. 가장 많은 날 ${won(top)}명. 숫자는 아래 표에 있습니다.">${days.map(d => `<span title="${md(d)} ${won(daily.get(d))}명"><i style="height:${((daily.get(d) || 0) / top * 100).toFixed(1)}%"></i></span>`).join("")}</div>
<div class="ends sub"><span>${md(days[0])}</span><span>가장 많은 날 ${won(top)}명</span><span>오늘</span></div>
<details><summary>표로 보기</summary><table><tr><th>날짜</th><th>방문자</th></tr>${days.slice().reverse().map(d => `<tr><td>${md(d)}</td><td>${won(daily.get(d))}</td></tr>`).join("")}</table></details></section>
<div class="two"><section><h2>많이 찾는 동네 (30일)</h2><p class="sub">지번 조회 횟수. ${since}</p>${dongs.length ? `<table><tr><th>동네</th><th>조회</th></tr>${dongs.map(x => `<tr><td>${h(x.k.slice(5))}</td><td>${won(x.n)}</td></tr>`).join("")}</table>` : ""}</section>
<section><h2>로그인 (30일)</h2><p class="sub">로그인한 횟수이며 사람 수가 아닙니다. ${since}</p><table><tr><th>구분</th><th>횟수</th></tr>${BY.map(([n, v]) => `<tr><td>${n}</td><td>${won(v)}</td></tr>`).join("")}<tr><td>아이디 새 가입</td><td>${won(cnt("join"))}</td></tr><tr><td>아이디 탈퇴</td><td>${won(cnt("leave"))}</td></tr><tr><td>지금 아이디 회원</td><td>${won(mem?.accts)}명</td></tr><tr><td>관리자 화면</td><td>${won(cnt("admin"))}</td></tr></table></section></div>
<section><h2>사이트 상태</h2><table><tr><th>항목</th><th>마지막</th><th>상태</th></tr>${checks.map(c => `<tr><td>${c.n}<br><span class="sub">${c.how}</span></td><td>${h(c.v)}</td><td class="${c.bad ? "bad" : "ok"}">${c.bad ? "! 늦음" : "✓ 정상"}</td></tr>`).join("")}
<tr><td>회원용 실거래 자료</td><td>${won(mem?.rows)}건</td><td class="${mem?.rows ? "ok" : "bad"}">${mem?.rows ? "✓ 정상" : "! 없음"}</td></tr></table></section>`);
}

async function dispatchRefresh(env) {
  if (!env.GH_TOKEN) { console.log("GH_TOKEN 없음: 정기 갱신을 건너뜀"); return; }
  const res = await fetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/dispatches`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${env.GH_TOKEN}`,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "cadence-refresh",
    },
    body: JSON.stringify({ ref: GH_REF, inputs: { source: "cron" } }),
  });
  console.log("정기 갱신 요청", res.status, res.status === 204 ? "" : await res.text());
}

// 지번 조회: GET /parcel?gu=강남구&dong=역삼동&bun=737&ji=0&san=0
//   국토교통부 건축HUB 건축물대장(표제부·총괄표제부·층별개요) + 서울시 개별공시지가를 모아 돌려준다.
//   키: DATA_GO_KR_KEY (공공데이터포털), SEOUL_KEY (서울 열린데이터광장). 둘 다 Cloudflare 시크릿.
//   같은 지번은 하루 동안 캐시한다. 사이트 출처에서 온 요청만 받는다.
const BDONG = {"종로구":{"cd":"11110","dong":{"청운동":"10100","신교동":"10200","궁정동":"10300","효자동":"10400","창성동":"10500","통의동":"10600","적선동":"10700","통인동":"10800","누상동":"10900","누하동":"11000","옥인동":"11100","체부동":"11200","필운동":"11300","내자동":"11400","사직동":"11500","도렴동":"11600","당주동":"11700","내수동":"11800","세종로":"11900","신문로1가":"12000","신문로2가":"12100","청진동":"12200","서린동":"12300","수송동":"12400","중학동":"12500","종로1가":"12600","공평동":"12700","관훈동":"12800","견지동":"12900","와룡동":"13000","권농동":"13100","운니동":"13200","익선동":"13300","경운동":"13400","관철동":"13500","인사동":"13600","낙원동":"13700","종로2가":"13800","팔판동":"13900","삼청동":"14000","안국동":"14100","소격동":"14200","화동":"14300","사간동":"14400","송현동":"14500","가회동":"14600","재동":"14700","계동":"14800","원서동":"14900","훈정동":"15000","묘동":"15100","봉익동":"15200","돈의동":"15300","장사동":"15400","관수동":"15500","종로3가":"15600","인의동":"15700","예지동":"15800","원남동":"15900","연지동":"16000","종로4가":"16100","효제동":"16200","종로5가":"16300","종로6가":"16400","이화동":"16500","연건동":"16600","충신동":"16700","동숭동":"16800","혜화동":"16900","명륜1가":"17000","명륜2가":"17100","명륜4가":"17200","명륜3가":"17300","창신동":"17400","숭인동":"17500","교남동":"17600","평동":"17700","송월동":"17800","홍파동":"17900","교북동":"18000","행촌동":"18100","구기동":"18200","평창동":"18300","부암동":"18400","홍지동":"18500","신영동":"18600","무악동":"18700"}},"중구":{"cd":"11140","dong":{"무교동":"10100","다동":"10200","태평로1가":"10300","을지로1가":"10400","을지로2가":"10500","남대문로1가":"10600","삼각동":"10700","수하동":"10800","장교동":"10900","수표동":"11000","소공동":"11100","남창동":"11200","북창동":"11300","태평로2가":"11400","남대문로2가":"11500","남대문로3가":"11600","남대문로4가":"11700","남대문로5가":"11800","봉래동1가":"11900","봉래동2가":"12000","회현동1가":"12100","회현동2가":"12200","회현동3가":"12300","충무로1가":"12400","충무로2가":"12500","명동1가":"12600","명동2가":"12700","남산동1가":"12800","남산동2가":"12900","남산동3가":"13000","저동1가":"13100","충무로4가":"13200","충무로5가":"13300","인현동2가":"13400","예관동":"13500","묵정동":"13600","필동1가":"13700","필동2가":"13800","필동3가":"13900","남학동":"14000","주자동":"14100","예장동":"14200","장충동1가":"14300","장충동2가":"14400","광희동1가":"14500","광희동2가":"14600","쌍림동":"14700","을지로6가":"14800","을지로7가":"14900","을지로4가":"15000","을지로5가":"15100","주교동":"15200","방산동":"15300","오장동":"15400","을지로3가":"15500","입정동":"15600","산림동":"15700","충무로3가":"15800","초동":"15900","인현동1가":"16000","저동2가":"16100","신당동":"16200","흥인동":"16300","무학동":"16400","황학동":"16500","서소문동":"16600","정동":"16700","순화동":"16800","의주로1가":"16900","충정로1가":"17000","중림동":"17100","의주로2가":"17200","만리동1가":"17300","만리동2가":"17400"}},"용산구":{"cd":"11170","dong":{"후암동":"10100","용산동2가":"10200","용산동4가":"10300","갈월동":"10400","남영동":"10500","용산동1가":"10600","동자동":"10700","서계동":"10800","청파동1가":"10900","청파동2가":"11000","청파동3가":"11100","원효로1가":"11200","원효로2가":"11300","신창동":"11400","산천동":"11500","청암동":"11600","원효로3가":"11700","원효로4가":"11800","효창동":"11900","도원동":"12000","용문동":"12100","문배동":"12200","신계동":"12300","한강로1가":"12400","한강로2가":"12500","용산동3가":"12600","용산동5가":"12700","한강로3가":"12800","이촌동":"12900","이태원동":"13000","한남동":"13100","동빙고동":"13200","서빙고동":"13300","주성동":"13400","용산동6가":"13500","보광동":"13600"}},"성동구":{"cd":"11200","dong":{"상왕십리동":"10100","하왕십리동":"10200","홍익동":"10300","도선동":"10400","마장동":"10500","사근동":"10600","행당동":"10700","응봉동":"10800","금호동1가":"10900","금호동2가":"11000","금호동3가":"11100","금호동4가":"11200","옥수동":"11300","성수동1가":"11400","성수동2가":"11500","송정동":"11800","용답동":"12200"}},"광진구":{"cd":"11215","dong":{"중곡동":"10100","능동":"10200","구의동":"10300","광장동":"10400","자양동":"10500","화양동":"10700","군자동":"10900"}},"동대문구":{"cd":"11230","dong":{"신설동":"10100","용두동":"10200","제기동":"10300","전농동":"10400","답십리동":"10500","장안동":"10600","청량리동":"10700","회기동":"10800","휘경동":"10900","이문동":"11000"}},"중랑구":{"cd":"11260","dong":{"면목동":"10100","상봉동":"10200","중화동":"10300","묵동":"10400","망우동":"10500","신내동":"10600"}},"성북구":{"cd":"11290","dong":{"성북동":"10100","성북동1가":"10200","돈암동":"10300","동소문동1가":"10400","동소문동2가":"10500","동소문동3가":"10600","동소문동4가":"10700","동소문동5가":"10800","동소문동6가":"10900","동소문동7가":"11000","삼선동1가":"11100","삼선동2가":"11200","삼선동3가":"11300","삼선동4가":"11400","삼선동5가":"11500","동선동1가":"11600","동선동2가":"11700","동선동3가":"11800","동선동4가":"11900","동선동5가":"12000","안암동1가":"12100","안암동2가":"12200","안암동3가":"12300","안암동4가":"12400","안암동5가":"12500","보문동4가":"12600","보문동5가":"12700","보문동6가":"12800","보문동7가":"12900","보문동1가":"13000","보문동2가":"13100","보문동3가":"13200","정릉동":"13300","길음동":"13400","종암동":"13500","하월곡동":"13600","상월곡동":"13700","장위동":"13800","석관동":"13900"}},"강북구":{"cd":"11305","dong":{"미아동":"10100","번동":"10200","수유동":"10300","우이동":"10400"}},"도봉구":{"cd":"11320","dong":{"쌍문동":"10500","방학동":"10600","창동":"10700","도봉동":"10800"}},"노원구":{"cd":"11350","dong":{"월계동":"10200","공릉동":"10300","하계동":"10400","상계동":"10500","중계동":"10600"}},"은평구":{"cd":"11380","dong":{"수색동":"10100","녹번동":"10200","불광동":"10300","갈현동":"10400","구산동":"10500","대조동":"10600","응암동":"10700","역촌동":"10800","신사동":"10900","증산동":"11000","진관동":"11400"}},"서대문구":{"cd":"11410","dong":{"충정로2가":"10100","충정로3가":"10200","합동":"10300","미근동":"10400","냉천동":"10500","천연동":"10600","옥천동":"10700","영천동":"10800","현저동":"10900","북아현동":"11000","홍제동":"11100","대현동":"11200","대신동":"11300","신촌동":"11400","봉원동":"11500","창천동":"11600","연희동":"11700","홍은동":"11800","북가좌동":"11900","남가좌동":"12000"}},"마포구":{"cd":"11440","dong":{"아현동":"10100","공덕동":"10200","신공덕동":"10300","도화동":"10400","용강동":"10500","토정동":"10600","마포동":"10700","대흥동":"10800","염리동":"10900","노고산동":"11000","신수동":"11100","현석동":"11200","구수동":"11300","창전동":"11400","상수동":"11500","하중동":"11600","신정동":"11700","당인동":"11800","서교동":"12000","동교동":"12100","합정동":"12200","망원동":"12300","연남동":"12400","성산동":"12500","중동":"12600","상암동":"12700"}},"양천구":{"cd":"11470","dong":{"신정동":"10100","목동":"10200","신월동":"10300"}},"강서구":{"cd":"11500","dong":{"염창동":"10100","등촌동":"10200","화곡동":"10300","가양동":"10400","마곡동":"10500","내발산동":"10600","외발산동":"10700","공항동":"10800","방화동":"10900","개화동":"11000","과해동":"11100","오곡동":"11200","오쇠동":"11300"}},"구로구":{"cd":"11530","dong":{"신도림동":"10100","구로동":"10200","가리봉동":"10300","고척동":"10600","개봉동":"10700","오류동":"10800","궁동":"10900","온수동":"11000","천왕동":"11100","항동":"11200"}},"금천구":{"cd":"11545","dong":{"가산동":"10100","독산동":"10200","시흥동":"10300"}},"영등포구":{"cd":"11560","dong":{"영등포동":"10100","영등포동1가":"10200","영등포동2가":"10300","영등포동3가":"10400","영등포동4가":"10500","영등포동5가":"10600","영등포동6가":"10700","영등포동7가":"10800","영등포동8가":"10900","여의도동":"11000","당산동1가":"11100","당산동2가":"11200","당산동3가":"11300","당산동4가":"11400","당산동5가":"11500","당산동6가":"11600","당산동":"11700","도림동":"11800","문래동1가":"11900","문래동2가":"12000","문래동3가":"12100","문래동4가":"12200","문래동5가":"12300","문래동6가":"12400","양평동1가":"12500","양평동2가":"12600","양평동3가":"12700","양평동4가":"12800","양평동5가":"12900","양평동6가":"13000","양화동":"13100","신길동":"13200","대림동":"13300","양평동":"13400"}},"동작구":{"cd":"11590","dong":{"노량진동":"10100","상도동":"10200","상도1동":"10300","본동":"10400","흑석동":"10500","동작동":"10600","사당동":"10700","대방동":"10800","신대방동":"10900"}},"관악구":{"cd":"11620","dong":{"봉천동":"10100","신림동":"10200","남현동":"10300"}},"서초구":{"cd":"11650","dong":{"방배동":"10100","양재동":"10200","우면동":"10300","원지동":"10400","잠원동":"10600","반포동":"10700","서초동":"10800","내곡동":"10900","염곡동":"11000","신원동":"11100"}},"강남구":{"cd":"11680","dong":{"역삼동":"10100","개포동":"10300","청담동":"10400","삼성동":"10500","대치동":"10600","신사동":"10700","논현동":"10800","압구정동":"11000","세곡동":"11100","자곡동":"11200","율현동":"11300","일원동":"11400","수서동":"11500","도곡동":"11800"}},"송파구":{"cd":"11710","dong":{"잠실동":"10100","신천동":"10200","풍납동":"10300","송파동":"10400","석촌동":"10500","삼전동":"10600","가락동":"10700","문정동":"10800","장지동":"10900","방이동":"11100","오금동":"11200","거여동":"11300","마천동":"11400"}},"강동구":{"cd":"11740","dong":{"명일동":"10100","고덕동":"10200","상일동":"10300","길동":"10500","둔촌동":"10600","암사동":"10700","성내동":"10800","천호동":"10900","강일동":"11000"}}};
const HUB = "https://apis.data.go.kr/1613000/BldRgstHubService/";

function asList(x) { return !x ? [] : Array.isArray(x) ? x : [x]; }
const num = v => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : null; };

async function hubCall(env, op, p, rows = 100) {
  const q = new URLSearchParams({ serviceKey: env.DATA_GO_KR_KEY, _type: "json", numOfRows: String(rows), pageNo: "1",
    sigunguCd: p.sgg, bjdongCd: p.bjd, platGbCd: p.san ? "1" : "0", bun: p.bun.padStart(4, "0"), ji: p.ji.padStart(4, "0") });
  const res = await fetch(HUB + op + "?" + q, { headers: { Accept: "application/json" } });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(`${op}: ${res.status} ${text.slice(0, 120).replace(/\s+/g, " ")}`); }
  const h = j?.response?.header || {};
  if (h.resultCode && h.resultCode !== "00") throw new Error(`${op}: ${h.resultCode} ${h.resultMsg || ""}`);
  return asList(j?.response?.body?.items?.item);
}

function titleOf(it) {
  const park = ["indrMechUtcnt", "oudrMechUtcnt", "indrAutoUtcnt", "oudrAutoUtcnt"].reduce((a, k) => a + (num(it[k]) || 0), 0);
  return {
    name: (it.bldNm || "").trim(), dong: (it.dongNm || "").trim(), kind: it.mainAtchGbCdNm || "", reg: it.regstrKindCdNm || "",
    use: it.mainPurpsCdNm || "", useEtc: (it.etcPurps || "").trim(), struct: it.strctCdNm || "",
    plat: num(it.platArea), arch: num(it.archArea), tot: num(it.totArea), far: num(it.vlRatEstmTotArea),
    bcRat: num(it.bcRat), vlRat: num(it.vlRat), up: num(it.grndFlrCnt), down: num(it.ugrndFlrCnt),
    approved: String(it.useAprDay || "").trim(), elev: (num(it.rideUseElvtCnt) || 0) + (num(it.emgenUseElvtCnt) || 0),
    parking: park, height: num(it.heit), addr: (it.platPlc || "").trim(), road: (it.newPlatPlc || "").trim(),
  };
}

// 서울 열린데이터광장 IndividuallyPostedLandPriceService
//   /KEY/json/서비스/시작/끝/SIGUNGU_NM/BJDONG_NM/BONBEON/BUBEON/PILGI_CD/YEAR  (YEAR 필수, PILGI_CD 1 토지·2 임야)
async function landYear(key, p, year) {
  const seg = [p.gu, p.dong, p.bun, p.ji, p.san ? "2" : "1", String(year)].map(encodeURIComponent).join("/");
  const res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/IndividuallyPostedLandPriceService/1/5/${seg}/`, { signal: AbortSignal.timeout(8000) });
  const j = JSON.parse(await res.text());
  const body = j.IndividuallyPostedLandPriceService || {};
  const code = (body.RESULT || j.RESULT || {}).CODE || "";
  if (code === "INFO-200") return null;
  if (code && code !== "INFO-000") throw new Error(code);
  const row = asList(body.row)[0];
  return row && num(row.JIGA) ? { year: +row.YEAR || year, month: String(row.BASE_MON || ""), price: num(row.JIGA) } : null;
}
async function landPrices(key, p) {
  const now = new Date(Date.now() + 9 * 3600e3), y = now.getUTCFullYear();
  const years = Array.from({ length: 11 }, (_, i) => y - i);
  const got = await Promise.allSettled(years.map(yr => landYear(key, p, yr)));
  // 실패한 연도만 한 번 더 받는다. 그래도 빠지면 partial 로 알려 10분만 캐시한다.
  const bad = got.map((g, i) => g.status === "rejected" ? i : -1).filter(i => i >= 0);
  (await Promise.allSettled(bad.map(i => landYear(key, p, years[i])))).forEach((g, k) => { got[bad[k]] = g; });
  const failed = got.find(g => g.status === "rejected");
  const prices = got.filter(g => g.status === "fulfilled" && g.value).map(g => g.value).sort((a, b) => b.year - a.year);
  if (!prices.length && failed) throw failed.reason;
  return failed ? { source: "서울시", prices, partial: true } : { source: "서울시", prices };
}

async function parcel(env, url) {
  const gu = (url.searchParams.get("gu") || "").trim(), dong = (url.searchParams.get("dong") || "").trim();
  const bun = (url.searchParams.get("bun") || "").replace(/\D/g, ""), ji = (url.searchParams.get("ji") || "0").replace(/\D/g, "") || "0";
  const san = url.searchParams.get("san") === "1";
  const g = BDONG[gu];
  if (!g || !g.dong[dong] || !bun || bun.length > 4 || ji.length > 4) return { status: 400, body: { ok: false, error: "bad_query" } };
  const p = { gu, dong, sgg: g.cd, bjd: g.dong[dong], bun: String(+bun), ji: String(+ji), san };
  const out = { ok: true, query: { gu, dong, bun: p.bun, ji: p.ji, san, pnu: p.sgg + p.bjd + (san ? "2" : "1") + p.bun.padStart(4, "0") + p.ji.padStart(4, "0") },
    titles: [], recap: null, floors: [], zones: [], land: null, errors: [] };
  const jobs = [];
  if (env.DATA_GO_KR_KEY) {
    jobs.push(hubCall(env, "getBrTitleInfo", p).then(r => { out.titles = r.map(titleOf); }).catch(e => out.errors.push(String(e.message || e))));
    jobs.push(hubCall(env, "getBrRecapTitleInfo", p, 10).then(r => { out.recap = r.length ? titleOf(r[0]) : null; }).catch(e => out.errors.push(String(e.message || e))));
    jobs.push(hubCall(env, "getBrJijiguInfo", p, 50).then(r => {   // 지역·지구·구역 (용도지역 등)
      const seen = new Set();
      out.zones = r.map(it => ({ gb: it.jijiguGbCdNm || "", name: (it.jijiguCdNm || it.etcJijigu || "").trim(), repr: it.reprYn === "1" || it.reprYn === "Y" }))
        .filter(z => z.name && !seen.has(z.gb + z.name) && seen.add(z.gb + z.name));
    }).catch(e => console.log("jijigu", String(e.message || e))));   // 보조 정보라 실패해도 결과는 캐시한다
    jobs.push(hubCall(env, "getBrFlrOulnInfo", p, 200).then(r => {
      out.floors = r.map(it => ({ dong: (it.dongNm || "").trim(), gb: it.flrGbCdNm || "", no: num(it.flrNo), name: (it.flrNoNm || "").trim(),
        use: (it.etcPurps || it.mainPurpsCdNm || "").trim(), area: num(it.area), main: it.mainAtchGbCdNm || "" }));
    }).catch(e => out.errors.push(String(e.message || e))));
  } else out.errors.push("building: not_configured");
  const seoulKey = env.SEOUL_KEY || (url.searchParams.get("t") === "sample" ? "sample" : "");   // sample: 운영자 점검용(최대 5건)
  if (seoulKey) jobs.push(landPrices(seoulKey, p).then(r => { out.land = r; if (r.partial) out.errors.push("land: partial"); }).catch(e => out.errors.push("land: " + String(e.message || e))));
  else out.errors.push("land: not_configured");
  await Promise.all(jobs);
  return { status: 200, body: out };
}

// 구별 점포·개폐업: GET /gustore → 서울 열린데이터광장 상권분석서비스(점포-자치구, VwsmSignguStorW)
//   최근 두 분기를 구별로 합쳐 돌려준다. 하루 동안 캐시.
async function seoulPage(key, svc, a, b) {
  const res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/${svc}/${a}/${b}/`);
  const j = JSON.parse(await res.text());
  const body = j[svc] || {};
  const code = (body.RESULT || j.RESULT || {}).CODE || "";
  if (code && code !== "INFO-000") throw new Error(`${svc} ${code}`);
  return { total: body.list_total_count || 0, rows: asList(body.row) };
}
async function guStore(env) {
  const key = env.SEOUL_KEY;
  if (!key) return { ok: false, error: "not_configured" };
  const byQ = {};
  let total = 0, firstQ = "";
  for (let page = 0; page < 8; page++) {
    const { total: t, rows } = await seoulPage(key, "VwsmSignguStorW", page * 1000 + 1, page * 1000 + 1000);
    total = t;
    if (page === 0 && rows[0]) firstQ = String(rows[0].STDR_YYQU_CD || "");
    for (const r of rows) (byQ[r.STDR_YYQU_CD] = byQ[r.STDR_YYQU_CD] || []).push(r);
    const qs = Object.keys(byQ).sort();
    if (!rows.length || (page + 1) * 1000 >= total) break;
    if (qs.length >= 3) break;   // 최근 두 분기를 다 받았으면 멈춘다 (최신 분기부터 내려온다)
  }
  const qs = Object.keys(byQ).sort().reverse();
  // 최신 분기부터 내려온다는 가정을 확인한다. 정렬이 바뀌었거나 자료가 너무 오래되면 내보내지 않는다.
  if (!qs.length || firstQ !== qs[0]) return { ok: false, error: "order" };
  const now = new Date(Date.now() + 9 * 3600e3), nowQ = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3);
  const latQ = +qs[0].slice(0, 4) * 4 + (+qs[0].slice(4) - 1);
  if (!(nowQ - latQ <= 4)) return { ok: false, error: "stale" };
  const sum = rows => {
    const g = {};
    for (const r of rows) {
      const x = g[r.SIGNGU_CD_NM] = g[r.SIGNGU_CD_NM] || { stores: 0, open: 0, close: 0, frc: 0, top: {} };
      x.stores += num(r.SIMILR_INDUTY_STOR_CO) || 0; x.open += num(r.OPBIZ_STOR_CO) || 0; x.close += num(r.CLSBIZ_STOR_CO) || 0; x.frc += num(r.FRC_STOR_CO) || 0;
      x.top[r.SVC_INDUTY_CD_NM] = (x.top[r.SVC_INDUTY_CD_NM] || 0) + (num(r.SIMILR_INDUTY_STOR_CO) || 0);
    }
    for (const x of Object.values(g)) x.top = Object.entries(x.top).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return g;
  };
  return { ok: true, source: "서울시 상권분석서비스(점포-자치구)", quarter: qs[0] || "", prevQuarter: qs[1] || "",
           cur: qs[0] ? sum(byQ[qs[0]]) : {}, prev: qs[1] ? sum(byQ[qs[1]]) : {} };
}

// 서울시 상권분석 원자료 중계: GET /seoulraw?svc=VwsmAdstrdSelngW&q=20262&page=0
//   GitHub Actions(매거진 배포)가 행정동 추정매출을 모을 때 쓴다. 키는 Worker에만 있다.
//   허용한 서비스·최근 분기·페이지만 받고, 같은 페이지는 하루 캐시해 서울 API 호출량을 묶어 둔다.
const SEOUL_RAW = { VwsmAdstrdSelngW: true, VwsmAdstrdStorW: true };   // 추정매출-행정동, 점포-행정동
async function seoulRaw(env, url, ctx) {
  const svc = url.searchParams.get("svc") || "", q = url.searchParams.get("q") || "", page = +(url.searchParams.get("page") || 0);
  if (!SEOUL_RAW[svc] || !(page >= 0 && page < 45 && Number.isInteger(page))) return new Response('{"error":"bad"}', { status: 400 });
  {
    const now = new Date(Date.now() + 9 * 3600e3), nowQ = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3);
    const m = /^(20\d\d)([1-4])$/.exec(q);
    if (!m || nowQ - (+m[1] * 4 + (+m[2] - 1)) > 9 || nowQ - (+m[1] * 4 + (+m[2] - 1)) < 0) return new Response('{"error":"quarter"}', { status: 400 });
  }
  if (!env.SEOUL_KEY) return new Response('{"error":"not_configured"}', { status: 503 });
  const ckey = new Request(`https://cache.cadence/seoulraw/v1/${svc}/${q}/${page}`);
  const hit = await caches.default.match(ckey);
  if (hit) return new Response(hit.body, { headers: { "Content-Type": "application/json; charset=utf-8", "X-Cache": "hit" } });
  const tail = `/${q}`;
  const res = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(env.SEOUL_KEY)}/json/${svc}/${page * 1000 + 1}/${page * 1000 + 1000}${tail}`);
  const text = await res.text();
  // 정상은 하루, 자료 없음·오류도 6시간 캐시해 같은 요청이 서울 API를 반복 호출하지 않게 한다
  ctx.waitUntil(caches.default.put(ckey, new Response(text, { headers: { "Cache-Control": `max-age=${res.ok && text.includes('"INFO-000"') ? 86400 : 21600}` } })));
  return new Response(text, { status: res.ok ? 200 : 502, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

// 새 실거래 알림 (주 1회 이메일). 발송은 Resend(RESEND_KEY 시크릿)로 하며, 키가 없으면 구독 화면도 닫혀 있다.
const SITE = "https://cadence.bldgrunner.com";
const API = "https://api.bldgrunner.com";
const htmlEsc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rid = () => [...crypto.getRandomValues(new Uint8Array(18))].map(x => x.toString(16).padStart(2, "0")).join("");
function page(title, body, status = 200) {
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${htmlEsc(title)} · CADENCE</title>
<style>body{font:17px/1.7 system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 18px;color:#111}h1{font-size:22px}a{color:#b4231b}button{font:inherit;padding:10px 18px;border:0;background:#111;color:#fff;border-radius:6px}</style></head>
<body><h1>${htmlEsc(title)}</h1>${body}<p><a href="${SITE}/">CADENCE로 돌아가기</a></p></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
async function resend(env, payload, batch = false) {
  const res = await fetch(`https://api.resend.com/emails${batch ? "/batch" : ""}`, {
    method: "POST", headers: { "Authorization": `Bearer ${env.RESEND_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  if (!res.ok) console.log("resend error", res.status, await res.text());
  return res.ok;
}
const FROM = env => env.ALERT_FROM || "CADENCE <alert@bldgrunner.com>";
const areaName = (gu, dong) => `${gu}${dong ? " " + dong : " 전체"}`;
async function alerts(request, env, url, origin, reply) {
  const stub = env.COUNTER.get(env.COUNTER.idFromName("cadence"));
  const call = async (p, b) => (await stub.fetch("https://counter" + p, { method: "POST", body: JSON.stringify(b || {}) })).json();
  if (url.pathname === "/alerts/status") return reply({ ready: !!env.RESEND_KEY });
  if (url.pathname === "/alerts/subscribe") {
    if (request.method !== "POST" || !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
    if (!env.RESEND_KEY) return reply({ ok: false, error: "not_ready" }, 503);
    const b = await request.json().catch(() => ({}));
    if (b._honey) return reply({ ok: true, state: "pending" });
    const email = String(b.email || "").trim().toLowerCase().slice(0, 120);
    const gu = String(b.gu || ""), dong = String(b.dong || "");
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) return reply({ ok: false, error: "email" }, 400);
    if (!BDONG[gu] || (dong && !BDONG[gu].dong[dong])) return reply({ ok: false, error: "area" }, 400);
    if (b.agree !== true) return reply({ ok: false, error: "agree" }, 400);
    const token = rid();
    const r = await call("/subs/add", { email, gu, dong, token, utoken: rid() });
    // 이미 신청했거나 방금 보낸 주소도 같은 답을 준다 (남의 주소로 신청 여부를 알아낼 수 없게)
    if (r.state === "exists" || r.state === "wait") return reply({ ok: true, state: "pending" });
    if (r.state !== "pending") return reply({ ok: false, state: r.state }, 503);
    const link = `${API}/alerts/confirm?t=${token}`;
    const ok = await resend(env, { from: FROM(env), to: [email], subject: "[CADENCE] 새 실거래 알림 신청 확인",
      html: `<p>${htmlEsc(areaName(gu, dong))}의 새 실거래 알림을 신청하셨습니다.</p><p>아래 버튼을 누르면 신청이 완료됩니다. 이미 다른 지역 알림을 받고 계시면 이 지역으로 바뀝니다. 7일 안에 확인하지 않으면 신청 정보는 지워집니다.</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:6px">알림 신청 확인</a></p>
<p style="color:#666;font-size:13px">본인이 신청하지 않았다면 이 메일을 무시하세요. 아무것도 저장되지 않습니다.<br>CADENCE · ${SITE}</p>` });
    return reply({ ok, state: ok ? "pending" : "send_fail" }, ok ? 200 : 502);
  }
  if (url.pathname === "/alerts/confirm") {
    const t = url.searchParams.get("t") || "";
    if (request.method === "GET")   // 메일 보안 검사기가 링크를 미리 열어도 확정되지 않도록 버튼을 한 번 더 누르게 한다
      return page("알림 신청 확인", `<p>아래 버튼을 누르면 새 실거래 알림 신청이 끝납니다.</p><form method="post" action="/alerts/confirm?t=${htmlEsc(t)}"><button>알림 신청 확인</button></form>`);
    const r = await call("/subs/confirm", { token: t });
    return r.ok ? page("알림 신청이 완료됐습니다", `<p>${htmlEsc(areaName(r.gu, r.dong))}에 새 실거래가 공개된 주에, 월요일 아침 메일로 알려 드립니다.</p><p>메일 아래의 '수신 해지'를 누르면 언제든 멈추고 저장된 정보도 바로 지웁니다.</p>`)
                : page("링크가 만료됐습니다", "<p>확인 링크가 이미 쓰였거나 7일이 지났습니다. 사이트에서 다시 신청해 주세요.</p>", 400);
  }
  if (url.pathname === "/alerts/unsub") {
    const t = url.searchParams.get("t") || "";
    if (request.method === "GET")   // 메일 보안 검사기가 링크를 미리 열어도 해지되지 않도록 버튼을 한 번 더 누르게 한다
      return page("수신 해지", `<p>새 실거래 알림을 그만 받으시겠어요? 해지하면 저장된 이메일과 관심 지역을 바로 지웁니다.</p><form method="post" action="/alerts/unsub?t=${htmlEsc(t)}"><button>수신 해지</button></form>`);
    const r = await call("/subs/unsub", { token: t });
    return page(r.ok ? "수신을 해지했습니다" : "이미 해지됐습니다", "<p>저장된 이메일과 관심 지역을 지웠습니다. 더 이상 메일을 보내지 않습니다.</p>");
  }
  return reply({ ok: false, error: "not_found" }, 404);
}
async function sendWeekly(env) {
  if (!env.RESEND_KEY || !env.COUNTER) return;
  const stub = env.COUNTER.get(env.COUNTER.idFromName("cadence"));
  const call = async (p, b) => (await stub.fetch("https://counter" + p, { method: "POST", body: JSON.stringify(b || {}) })).json();
  // 회원제를 켜면 주간 목록은 공개 파일이 아니라 회원 자료 안에 있다
  const pub = await fetch(`${SITE}/data/weekly.json?v=${Date.now()}`);
  const w = await (pub.ok ? pub.json() : store(env).fetch("https://counter/full").then(r => r.json()).then(j => j.weekly)).catch(() => null);
  if (!w || !w.week || !Array.isArray(w.deals)) { console.log("weekly.json 없음"); return; }
  const subs = (await call("/subs/list")).filter(x => x.last_week !== w.week);
  const won = a => a >= 10000 ? `${(a / 10000).toFixed(a >= 100000 ? 0 : 1)}억` : `${Math.round(a).toLocaleString("ko-KR")}만`;
  const mails = [], sent = [];
  for (const s of subs) {
    const ds = w.deals.filter(x => x.gu === s.gu && (!s.dong || x.dong === s.dong));
    if (!ds.length) continue;   // 새 거래가 있는 주에만 보낸다
    const unsub = `${API}/alerts/unsub?t=${s.utoken}`;
    const rows = ds.slice(0, 30).map(x => `<tr><td>${htmlEsc(x.date)}</td><td>${htmlEsc(x.dong)}</td><td>${htmlEsc(x.use)}</td><td style="text-align:right">${x.landArea ? (x.landArea / 3.3058).toFixed(1) : "-"}</td><td style="text-align:right">${x.buildingArea ? (x.buildingArea / 3.3058).toFixed(1) : "-"}</td><td style="text-align:right"><b>${won(x.amount)}</b></td></tr>`).join("");
    const gl = w.guSlug && w.guSlug[s.gu] ? `${SITE}/seoul/${w.guSlug[s.gu]}/` : `${SITE}/price/`;
    mails.push({ from: FROM(env), to: [s.email], subject: `[CADENCE] ${areaName(s.gu, s.dong)} 새 실거래 ${ds.length}건 (${w.label || w.week})`,
      headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      html: `<p>지난주(${htmlEsc(w.label || w.week)}) 국토교통부 공개 자료에서 새로 확인된 ${htmlEsc(areaName(s.gu, s.dong))} 상업·업무용 건물 실거래 ${ds.length}건입니다. 계약일은 이보다 앞선 것이 많습니다.</p>
<table cellpadding="6" style="border-collapse:collapse;font-size:14px" border="1"><tr><th>계약일</th><th>동</th><th>용도</th><th>대지(평)</th><th>연면적(평)</th><th>거래금액</th></tr>${rows}</table>
${ds.length > 30 ? `<p>외 ${ds.length - 30}건은 사이트에서 보실 수 있습니다.</p>` : ""}
<p><a href="${gl}">${htmlEsc(s.gu)} 실거래·평당가 전체 보기</a></p>
<p style="color:#666;font-size:12px">출처: 국토교통부 실거래가 공개시스템(공개된 신고 기준, 해제 신고 시 빠질 수 있음). 이 메일은 신청하신 지역의 공개 자료를 정리한 정보 메일입니다.<br>CADENCE · ${SITE} · <a href="${unsub}">수신 해지</a></p>` });
    sent.push(s.email);
  }
  for (let i = 0; i < mails.length; i += 100) {
    if (!(await resend(env, mails.slice(i, i + 100), true))) break;
    await call("/subs/sent", { week: w.week, emails: sent.slice(i, i + 100) });   // 보낸 묶음마다 기록해 중복 발송을 막는다
  }
  console.log("주간 알림 발송", sent.length);
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(dispatchRefresh(env));
    // Cron은 UTC 17분 */3시간 = 한국 시각 0·3·6·9·12·15·18·21시. 매주 월요일 9시대 실행분에 새 실거래 알림을 보낸다
    const k = new Date(event.scheduledTime + 9 * 3600e3);
    if (env.COUNTER) {   // 확인하지 않은 신청(7일 지난 것)은 3시간마다 지운다
      const stub = env.COUNTER.get(env.COUNTER.idFromName("cadence"));
      ctx.waitUntil(stub.fetch("https://counter/subs/clean", { method: "POST", body: "{}" }).catch(() => {}));
      ctx.waitUntil(store(env).fetch("https://counter/acct/clean", { method: "POST", body: "{}" }).catch(() => {}));   // 1년 동안 로그인하지 않은 아이디 회원
    }
    if (k.getUTCDay() === 1 && k.getUTCHours() === 9) ctx.waitUntil(sendWeekly(env));
  },

  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const reply = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

    const url = new URL(request.url);
    if (url.pathname === "/seoulraw") return request.method === "GET" ? seoulRaw(env, url, ctx) : new Response(null, { status: 405 });
    if (url.pathname === "/admin") return env.COUNTER ? admin(env, request) : new Response(null, { status: 503 });
    if (url.pathname.startsWith("/auth/") || url.pathname === "/member/data") {
      if (!env.COUNTER) return reply({ ok: false, error: "not_configured" }, 503);
      return member(request, env, url, origin);
    }
    if (url.pathname.startsWith("/alerts/")) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });
      if (!env.COUNTER) return reply({ ok: false, error: "not_configured" }, 503);
      return alerts(request, env, url, origin, reply);
    }
    if (url.pathname === "/gustore") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
      if (request.method !== "GET") return reply({ ok: false, error: "method" }, 405);
      if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
      const gcors = { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS", "Content-Type": "application/json; charset=utf-8" };
      const ckey = new Request("https://cache.cadence/gustore/v2");
      const hit = await caches.default.match(ckey);
      if (hit) return new Response(hit.body, { status: 200, headers: { ...gcors, "X-Cache": "hit" } });
      let body;
      try { body = await guStore(env); } catch (e) { body = { ok: false, error: String(e.message || e) }; }
      // 정상은 하루, 실패는 10분만 캐시해 서울 API 장애 때 반복 호출을 막는다
      const ok = body.ok && body.quarter;
      ctx.waitUntil(caches.default.put(ckey, new Response(JSON.stringify(body), { headers: { "Cache-Control": `max-age=${ok ? 86400 : 600}` } })));
      return new Response(JSON.stringify(body), { status: ok ? 200 : 502, headers: gcors });
    }
    if (url.pathname === "/parcel") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
      if (request.method !== "GET") return reply({ ok: false, error: "method" }, 405);
      if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
      const cache = caches.default;
      const ckey = new Request("https://cache.cadence/parcel/v2" + url.search);
      const seen = () => { if (env.COUNTER && ALLOWED_ORIGINS.includes(origin) && !BOT_UA.test(request.headers.get("User-Agent") || "bot")) ctx.waitUntil(tally(env, `dong:${url.searchParams.get("gu").trim()} ${url.searchParams.get("dong").trim()}`)); };   // 지번은 남기지 않는다
      const hit = await cache.match(ckey);
      if (hit) seen();
      if (hit) return new Response(hit.body, { status: 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "X-Cache": "hit" } });
      const { status, body } = await parcel(env, url);
      const resp = reply(body, status);
      if (status === 200 && (body.titles.length || body.zones.length)) seen();
      // 공시지가 일부 연도만 빠진 결과는 10분만 캐시한다(늘 실패하는 연도가 있어도 서울 API 를 매번 부르지 않게)
      const onlyPartial = body.errors && body.errors.length === 1 && body.errors[0] === "land: partial";
      if (status === 200 && (!body.errors.length || onlyPartial) && (body.titles.length || body.zones.length)) ctx.waitUntil(cache.put(ckey, new Response(JSON.stringify(body), { headers: { "Cache-Control": `max-age=${onlyPartial ? 600 : 86400}` } })));
      return resp;
    }
    if (url.pathname === "/visit") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (request.method !== "POST" || !ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false }, 403);
      if (!env.COUNTER) return reply({ ok: false, error: "not_configured" }, 503);
      // 검색엔진 로봇(자바스크립트를 실행하는 구글·네이버·빙 등)과 미리보기 수집기는 세지 않고 숫자만 돌려준다
      const ua = request.headers.get("User-Agent") || "";
      const bot = !ua || BOT_UA.test(ua) || (request.cf && request.cf.botManagement && request.cf.botManagement.verifiedBot);
      const body = bot ? "{}" : await request.text();
      const stub = env.COUNTER.get(env.COUNTER.idFromName("cadence"));
      const res = await stub.fetch("https://counter/visit", { method: "POST", body });
      return reply(await res.json());
    }
    if (url.pathname !== "/inquiry") return reply({ ok: false, error: "not_found" }, 404);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return reply({ ok: false, error: "method" }, 405);
    if (!ALLOWED_ORIGINS.includes(origin)) return reply({ ok: false, error: "origin" }, 403);
    if (!env.NOTION_TOKEN || !env.NOTION_DB) return reply({ ok: false, error: "not_configured" }, 503);

    let b;
    try { b = await request.json(); } catch { return reply({ ok: false, error: "bad_json" }, 400); }
    if (b && b._honey) return reply({ ok: true }); // 스팸 봇은 조용히 무시

    const clip = (v, n) => String(v ?? "").trim().slice(0, n);
    const kind = b["의뢰 종류"] === "매수" ? "매수" : "매도";
    const name = clip(b["이름"], 100);
    const phone = clip(b["연락처"], 40);
    if (!name || phone.replace(/\D/g, "").length < 9) return reply({ ok: false, error: "invalid" }, 400);
    const place = clip(kind === "매도" ? b["건물 위치"] : b["희망 지역"], 200);
    const amount = clip(kind === "매도" ? b["희망 매도가"] : b["예산"], 100);
    const memo = clip(b["문의 내용"], 1900);
    const text = t => (t ? [{ type: "text", text: { content: t } }] : []);

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.NOTION_TOKEN}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { database_id: env.NOTION_DB },
        properties: {
          "이름": { title: text(name) },
          "의뢰 종류": { select: { name: kind } },
          "연락처": { phone_number: phone },
          "위치·지역": { rich_text: text(place) },
          "금액": { rich_text: text(amount) },
          "문의 내용": { rich_text: text(memo) },
          "상태": { status: { name: "신규" } },
        },
      }),
    });
    if (!res.ok) {
      console.log("notion error", res.status, await res.text());
      return reply({ ok: false, error: "notion" }, 502);
    }
    return reply({ ok: true });
  },
};
