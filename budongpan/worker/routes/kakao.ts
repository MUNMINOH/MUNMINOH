// 카카오 로그인 (REST API 방식)
//  1) /start      → 카카오 동의 화면으로 보냄 (state 쿠키로 위조 요청 막기)
//  2) /callback   → 받은 코드로 토큰·회원번호를 받아
//       - 이미 연결된 계정이 있으면 바로 로그인
//       - 로그인한 상태에서 "카카오 연결"을 눌렀으면 그 계정에 연결
//       - 처음이면 약관 동의 화면(/signup/kakao)으로 보내고, /complete 에서 가입
//  같은 이메일로 이미 가입한 계정에 자동으로 붙이지 않아요. 우리 사이트는 가입 때 이메일을 확인하지 않아서,
//  남의 이메일로 먼저 가입해 둔 계정에 카카오 로그인이 붙는 일을 막기 위해서예요.
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { loadUser, publicUser, requireUser, roleFor, startSession } from "../lib/auth";
import { type AppEnv, type C, body, clientIp, fail, hashPassword, isDev, randomToken, rateLimit, sha256 } from "../lib/util";

const r = new Hono<AppEnv>();
const STATE_COOKIE = "bp_oauth";
const PENDING_MIN = 10;

// 개발 모드에서만 가짜 카카오 서버 주소를 쓸 수 있어요 (e2e 테스트용)
function bases(c: C) {
  const dev = isDev(c.env);
  return {
    auth: (dev && c.env.KAKAO_AUTH_BASE) || "https://kauth.kakao.com",
    api: (dev && c.env.KAKAO_API_BASE) || "https://kapi.kakao.com",
  };
}

function safeNext(v: unknown) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s.slice(0, 200) : "/";
}

function redirectUri(c: C) {
  return new URL("/api/auth/kakao/callback", c.req.url).toString();
}

function back(c: C, path: string, error?: string) {
  const u = new URL(path, c.req.url);
  if (error) u.searchParams.set("error", error);
  return c.redirect(u.pathname + u.search, 302);
}

r.get("/start", async (c) => {
  if (!c.env.KAKAO_REST_KEY) return back(c, "/login", "kakao_off");
  await rateLimit(c, "kakao_start", clientIp(c), 30, 10);
  const next = safeNext(c.req.query("next"));
  const link = c.req.query("link") === "1" && !!c.get("user");
  const state = randomToken(16);
  setCookie(c, STATE_COOKIE, `${state}|${link ? "link" : "login"}|${encodeURIComponent(next)}`, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/api/auth/kakao",
    maxAge: PENDING_MIN * 60,
  });
  const u = new URL("/oauth/authorize", bases(c).auth);
  u.searchParams.set("client_id", c.env.KAKAO_REST_KEY);
  u.searchParams.set("redirect_uri", redirectUri(c));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", state);
  return c.redirect(u.toString(), 302);
});

type KakaoMe = {
  id: number;
  kakao_account?: { email?: string; is_email_valid?: boolean; is_email_verified?: boolean; profile?: { nickname?: string } };
};

async function kakaoProfile(c: C, code: string): Promise<KakaoMe> {
  const b = bases(c);
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: c.env.KAKAO_REST_KEY!,
    redirect_uri: redirectUri(c),
    code,
  });
  if (c.env.KAKAO_CLIENT_SECRET) form.set("client_secret", c.env.KAKAO_CLIENT_SECRET);
  const tr = await fetch(`${b.auth}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: form,
  });
  const tok = (await tr.json().catch(() => ({}))) as { access_token?: string };
  if (!tr.ok || !tok.access_token) throw new Error(`kakao token ${tr.status}`);
  const mr = await fetch(`${b.api}/v2/user/me`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
  const me = (await mr.json().catch(() => ({}))) as KakaoMe;
  if (!mr.ok || !me.id) throw new Error(`kakao me ${mr.status}`);
  return me;
}

r.get("/callback", async (c) => {
  const raw = getCookie(c, STATE_COOKIE) || "";
  deleteCookie(c, STATE_COOKIE, { path: "/api/auth/kakao" });
  const [state, mode, nextEnc] = raw.split("|");
  const next = safeNext(decodeURIComponent(nextEnc || ""));
  const loginPage = `/login?next=${encodeURIComponent(next)}`;
  if (c.req.query("error")) return back(c, loginPage, "kakao_cancel"); // 동의 화면에서 취소
  if (!state || state !== c.req.query("state") || !c.req.query("code") || !c.env.KAKAO_REST_KEY) return back(c, loginPage, "kakao_state");

  let me: KakaoMe;
  try {
    me = await kakaoProfile(c, c.req.query("code")!);
  } catch (e) {
    console.error("kakao login failed", e);
    return back(c, loginPage, "kakao_fail");
  }
  const kakaoId = String(me.id);
  const acc = me.kakao_account || {};
  const email = acc.email && acc.is_email_valid && acc.is_email_verified ? acc.email.toLowerCase() : null;

  const linked = await c.env.DB.prepare("SELECT id FROM users WHERE kakao_id = ? AND deleted_at IS NULL").bind(kakaoId).first<{ id: number }>();

  // 내 정보에서 "카카오 연결"
  if (mode === "link") {
    const u = c.get("user");
    if (!u) return back(c, loginPage, "kakao_state");
    if (linked && linked.id !== u.id) return back(c, "/me", "kakao_taken");
    await c.env.DB.prepare("UPDATE users SET kakao_id = ? WHERE id = ?").bind(kakaoId, u.id).run();
    return back(c, "/me?kakao=linked");
  }

  if (linked) {
    await startSession(c, linked.id);
    return back(c, next);
  }

  if (email) {
    const same = await c.env.DB.prepare("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL").bind(email).first();
    if (same) return back(c, loginPage, "kakao_email_taken");
  }

  // 처음 온 사람: 약관 동의를 받은 뒤 가입
  const token = randomToken();
  const expires = new Date(Date.now() + PENDING_MIN * 60_000).toISOString().replace("T", " ").slice(0, 19);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM oauth_pending WHERE expires_at < datetime('now')"),
    c.env.DB.prepare(
      "INSERT INTO oauth_pending (token_hash, provider, provider_id, email, nickname, next, expires_at) VALUES (?, 'kakao', ?, ?, ?, ?, ?)",
    ).bind(await sha256(token), kakaoId, email, acc.profile?.nickname?.slice(0, 40) ?? null, next, expires),
  ]);
  return c.redirect(`/signup/kakao#t=${token}`, 302);
});

type Pending = { provider_id: string; email: string | null; nickname: string | null; next: string | null };

async function readPending(c: C, token: unknown) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) fail(400, "expired", "카카오 로그인을 처음부터 다시 해 주세요");
  const p = await c.env.DB.prepare(
    "SELECT provider_id, email, nickname, next FROM oauth_pending WHERE token_hash = ? AND provider = 'kakao' AND expires_at > datetime('now')",
  )
    .bind(await sha256(token as string))
    .first<Pending>();
  if (!p) fail(400, "expired", "시간이 지났어요. 카카오 로그인을 처음부터 다시 해 주세요");
  return p!;
}

// 동의 화면에 보여 줄 정보
r.post("/pending", async (c) => {
  const b = await body(c);
  const p = await readPending(c, b.token);
  return c.json({ email: p.email, nickname: p.nickname });
});

r.post("/complete", async (c) => {
  await rateLimit(c, "signup", clientIp(c), 10, 60);
  const b = await body(c);
  const p = await readPending(c, b.token);
  if (b.agreeTerms !== true || b.agreePrivacy !== true) fail(400, "agree_required", "이용약관과 개인정보 처리방침에 동의해 주세요");
  const taken = await c.env.DB.prepare("SELECT id FROM users WHERE kakao_id = ? AND deleted_at IS NULL").bind(p.provider_id).first();
  if (taken) fail(409, "kakao_taken", "이미 가입된 카카오 계정이에요. 로그인해 주세요");
  let email = p.email;
  if (email && (await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first())) email = null;
  email ??= `kakao-${p.provider_id}@kakao.invalid`;
  // 비밀번호 없는 계정: 알 수 없는 값으로 채워 두고 salt 를 'oauth' 로 표시 (이메일 로그인은 막힘)
  const gone = await hashPassword(randomToken());
  const row = await c.env.DB.prepare(
    "INSERT INTO users (email, pw_hash, pw_salt, role, agreed_at, kakao_id) VALUES (?, ?, 'oauth', ?, datetime('now'), ?) RETURNING id",
  )
    .bind(email, gone.hash, p.email ? roleFor(c.env, p.email) : "user", p.provider_id)
    .first<{ id: number }>();
  await c.env.DB.prepare("DELETE FROM oauth_pending WHERE token_hash = ?").bind(await sha256(b.token as string)).run();
  await startSession(c, row!.id);
  return c.json({ user: publicUser(await loadUser(c, row!.id)), next: safeNext(p.next) });
});

// 내 정보에서 카카오 연결 끊기 (비밀번호가 있는 계정만: 끊으면 로그인할 방법이 없어지니까)
r.post("/unlink", async (c) => {
  const u = requireUser(c);
  if (u.pw_salt === "oauth") fail(400, "no_password", "카카오로 가입한 계정은 연결을 끊을 수 없어요");
  await c.env.DB.prepare("UPDATE users SET kakao_id = NULL WHERE id = ?").bind(u.id).run();
  return c.json({ ok: true });
});

export default r;
