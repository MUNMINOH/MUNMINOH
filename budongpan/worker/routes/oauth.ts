// 소셜 로그인 (카카오·구글, 인가 코드 방식). 두 곳이 같은 흐름을 써요
//  1) /start      → 동의 화면으로 보냄 (state 쿠키로 위조 요청 막기)
//  2) /callback   → 받은 코드로 토큰·회원 정보를 받아
//       - 이미 연결된 계정이 있으면 바로 로그인
//       - 로그인한 상태에서 "연결"을 눌렀으면 그 계정에 연결
//       - 처음이면 약관 동의 화면(/signup/kakao, /signup/google)으로 보내고, /complete 에서 가입
//  같은 이메일로 이미 가입한 계정에 자동으로 붙이지 않아요. 우리 사이트는 가입 때 이메일을 확인하지 않아서,
//  남의 이메일로 먼저 가입해 둔 계정에 소셜 로그인이 붙는 일을 막기 위해서예요.
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { loadUser, publicUser, requireUser, roleFor, startSession } from "../lib/auth";
import { type AppEnv, type C, type Env, body, clientIp, fail, hashPassword, isDev, randomToken, rateLimit, recordSignupSource, sha256 } from "../lib/util";

const PENDING_MIN = 10;
type Profile = { id: string; email: string | null; nickname: string | null };

type Provider = {
  id: "kakao" | "google";
  label: string;
  column: "kakao_id" | "google_id";
  enabled: (env: Env) => boolean;
  authorizeUrl: (c: C, redirectUri: string, state: string) => string;
  profile: (c: C, code: string, redirectUri: string) => Promise<Profile>;
};

async function json<T>(r: Response): Promise<T> {
  return (await r.json().catch(() => ({}))) as T;
}

// ── 카카오 (REST API 키). 개발 모드에서만 가짜 카카오 서버 주소를 쓸 수 있어요 (e2e)
const kakaoBase = (c: C) => ({
  auth: (isDev(c.env) && c.env.KAKAO_AUTH_BASE) || "https://kauth.kakao.com",
  api: (isDev(c.env) && c.env.KAKAO_API_BASE) || "https://kapi.kakao.com",
});
const KAKAO: Provider = {
  id: "kakao",
  label: "카카오",
  column: "kakao_id",
  enabled: (env) => !!env.KAKAO_REST_KEY,
  authorizeUrl(c, redirectUri, state) {
    const u = new URL("/oauth/authorize", kakaoBase(c).auth);
    u.searchParams.set("client_id", c.env.KAKAO_REST_KEY!);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("state", state);
    return u.toString();
  },
  async profile(c, code, redirectUri) {
    const b = kakaoBase(c);
    const form = new URLSearchParams({ grant_type: "authorization_code", client_id: c.env.KAKAO_REST_KEY!, redirect_uri: redirectUri, code });
    if (c.env.KAKAO_CLIENT_SECRET) form.set("client_secret", c.env.KAKAO_CLIENT_SECRET);
    const tr = await fetch(`${b.auth}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: form,
    });
    const tok = await json<{ access_token?: string }>(tr);
    if (!tr.ok || !tok.access_token) throw new Error(`kakao token ${tr.status}`);
    const mr = await fetch(`${b.api}/v2/user/me`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    type KakaoMe = { id?: number; kakao_account?: { email?: string; is_email_valid?: boolean; is_email_verified?: boolean; profile?: { nickname?: string } } };
    const me = await json<KakaoMe>(mr);
    if (!mr.ok || !me.id) throw new Error(`kakao me ${mr.status}`);
    const acc = me.kakao_account || {};
    return {
      id: String(me.id),
      email: acc.email && acc.is_email_valid && acc.is_email_verified ? acc.email.toLowerCase() : null,
      nickname: acc.profile?.nickname?.slice(0, 40) ?? null,
    };
  },
};

// ── 구글 (OAuth 2.0 웹 클라이언트). 개발 모드에서만 가짜 구글 서버 주소를 쓸 수 있어요 (e2e)
const googleBase = (c: C) => {
  const dev = isDev(c.env) && c.env.GOOGLE_OAUTH_BASE;
  return {
    authorize: dev ? `${dev}/o/oauth2/v2/auth` : "https://accounts.google.com/o/oauth2/v2/auth",
    token: dev ? `${dev}/token` : "https://oauth2.googleapis.com/token",
    userinfo: dev ? `${dev}/v1/userinfo` : "https://openidconnect.googleapis.com/v1/userinfo",
  };
};
const GOOGLE: Provider = {
  id: "google",
  label: "구글",
  column: "google_id",
  enabled: (env) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET,
  authorizeUrl(c, redirectUri, state) {
    const u = new URL(googleBase(c).authorize);
    u.searchParams.set("client_id", c.env.GOOGLE_CLIENT_ID!);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", "openid email profile");
    u.searchParams.set("state", state);
    u.searchParams.set("prompt", "select_account");
    return u.toString();
  },
  async profile(c, code, redirectUri) {
    const b = googleBase(c);
    const tr = await fetch(b.token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: c.env.GOOGLE_CLIENT_ID!,
        client_secret: c.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        code,
      }),
    });
    const tok = await json<{ access_token?: string }>(tr);
    if (!tr.ok || !tok.access_token) throw new Error(`google token ${tr.status}`);
    const mr = await fetch(b.userinfo, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const me = await json<{ sub?: string; email?: string; email_verified?: boolean; name?: string }>(mr);
    if (!mr.ok || !me.sub) throw new Error(`google userinfo ${mr.status}`);
    return {
      id: me.sub,
      email: me.email && me.email_verified ? me.email.toLowerCase() : null,
      nickname: me.name?.slice(0, 40) ?? null,
    };
  },
};

function safeNext(v: unknown) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s.slice(0, 200) : "/";
}

function back(c: C, path: string, error?: string) {
  const u = new URL(path, c.req.url);
  if (error) u.searchParams.set("error", error);
  return c.redirect(u.pathname + u.search, 302);
}

function oauthRoutes(p: Provider) {
  const r = new Hono<AppEnv>();
  const cookie = `bp_oauth_${p.id}`;
  const cookiePath = `/api/auth/${p.id}`;
  const redirectUri = (c: C) => new URL(`/api/auth/${p.id}/callback`, c.req.url).toString();
  const err = (code: string) => `${p.id}_${code}`;

  r.get("/start", async (c) => {
    if (!p.enabled(c.env)) return back(c, "/login", err("off"));
    await rateLimit(c, `${p.id}_start`, clientIp(c), 30, 10);
    const next = safeNext(c.req.query("next"));
    const link = c.req.query("link") === "1" && !!c.get("user");
    const state = randomToken(16);
    setCookie(c, cookie, `${state}|${link ? "link" : "login"}|${encodeURIComponent(next)}`, {
      httpOnly: true,
      secure: new URL(c.req.url).protocol === "https:",
      sameSite: "Lax",
      path: cookiePath,
      maxAge: PENDING_MIN * 60,
    });
    return c.redirect(p.authorizeUrl(c, redirectUri(c), state), 302);
  });

  r.get("/callback", async (c) => {
    const raw = getCookie(c, cookie) || "";
    deleteCookie(c, cookie, { path: cookiePath });
    const [state, mode, nextEnc] = raw.split("|");
    const next = safeNext(decodeURIComponent(nextEnc || ""));
    const loginPage = `/login?next=${encodeURIComponent(next)}`;
    if (c.req.query("error")) return back(c, loginPage, err("cancel")); // 동의 화면에서 취소
    if (!state || state !== c.req.query("state") || !c.req.query("code") || !p.enabled(c.env)) return back(c, loginPage, err("state"));

    let me: Profile;
    try {
      me = await p.profile(c, c.req.query("code")!, redirectUri(c));
    } catch (e) {
      console.error(`${p.id} login failed`, e);
      return back(c, loginPage, err("fail"));
    }

    const linked = await c.env.DB.prepare(`SELECT id FROM users WHERE ${p.column} = ? AND deleted_at IS NULL`).bind(me.id).first<{ id: number }>();

    // 내 정보에서 "연결"
    if (mode === "link") {
      const u = c.get("user");
      if (!u) return back(c, loginPage, err("state"));
      if (linked && linked.id !== u.id) return back(c, "/me", err("taken"));
      await c.env.DB.prepare(`UPDATE users SET ${p.column} = ? WHERE id = ?`).bind(me.id, u.id).run();
      return back(c, `/me?linked=${p.id}`);
    }

    if (linked) {
      await startSession(c, linked.id);
      return back(c, next);
    }

    if (me.email) {
      const same = await c.env.DB.prepare("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL").bind(me.email).first();
      if (same) return back(c, loginPage, err("email_taken"));
    }

    // 처음 온 사람: 약관 동의를 받은 뒤 가입
    const token = randomToken();
    const expires = new Date(Date.now() + PENDING_MIN * 60_000).toISOString().replace("T", " ").slice(0, 19);
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM oauth_pending WHERE expires_at < datetime('now')"),
      c.env.DB.prepare(
        "INSERT INTO oauth_pending (token_hash, provider, provider_id, email, nickname, next, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(await sha256(token), p.id, me.id, me.email, me.nickname, next, expires),
    ]);
    return c.redirect(`/signup/${p.id}#t=${token}`, 302);
  });

  type Pending = { provider_id: string; email: string | null; nickname: string | null; next: string | null };
  async function readPending(c: C, token: unknown) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) fail(400, "expired", `${p.label} 로그인을 처음부터 다시 해 주세요`);
    const row = await c.env.DB.prepare(
      "SELECT provider_id, email, nickname, next FROM oauth_pending WHERE token_hash = ? AND provider = ? AND expires_at > datetime('now')",
    )
      .bind(await sha256(token as string), p.id)
      .first<Pending>();
    if (!row) fail(400, "expired", `시간이 지났어요. ${p.label} 로그인을 처음부터 다시 해 주세요`);
    return row!;
  }

  // 동의 화면에 보여 줄 정보
  r.post("/pending", async (c) => {
    const b = await body(c);
    const row = await readPending(c, b.token);
    return c.json({ email: row.email, nickname: row.nickname });
  });

  r.post("/complete", async (c) => {
    await rateLimit(c, "signup", clientIp(c), 10, 60);
    const b = await body(c);
    const row = await readPending(c, b.token);
    if (b.agreeTerms !== true || b.agreePrivacy !== true) fail(400, "agree_required", "이용약관과 개인정보 처리방침에 동의해 주세요");
    const taken = await c.env.DB.prepare(`SELECT id FROM users WHERE ${p.column} = ? AND deleted_at IS NULL`).bind(row.provider_id).first();
    if (taken) fail(409, err("taken"), `이미 가입된 ${p.label} 계정이에요. 로그인해 주세요`);
    let email = row.email;
    if (email && (await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first())) email = null;
    email ??= `${p.id}-${row.provider_id}@${p.id}.invalid`;
    // 비밀번호 없는 계정: 알 수 없는 값으로 채워 두고 salt 를 'oauth' 로 표시 (이메일 로그인은 막힘)
    const gone = await hashPassword(randomToken());
    const user = await c.env.DB.prepare(
      `INSERT INTO users (email, pw_hash, pw_salt, role, agreed_at, ${p.column}) VALUES (?, ?, 'oauth', ?, datetime('now'), ?) RETURNING id`,
    )
      .bind(email, gone.hash, row.email ? roleFor(c.env, row.email) : "user", row.provider_id)
      .first<{ id: number }>();
    await c.env.DB.prepare("DELETE FROM oauth_pending WHERE token_hash = ?").bind(await sha256(b.token as string)).run();
    await recordSignupSource(c, b.src);
    await startSession(c, user!.id);
    return c.json({ user: publicUser(await loadUser(c, user!.id)), next: safeNext(row.next) });
  });

  // 내 정보에서 연결 끊기: 끊어도 로그인할 방법(비밀번호나 다른 소셜 로그인)이 남는 경우만
  r.post("/unlink", async (c) => {
    const u = requireUser(c);
    const others = [KAKAO, GOOGLE].filter((x) => x.id !== p.id && !!u[x.column]).length;
    if (u.pw_salt === "oauth" && !others) fail(400, "no_password", `${p.label} 연결을 끊으면 로그인할 방법이 없어져요`);
    await c.env.DB.prepare(`UPDATE users SET ${p.column} = NULL WHERE id = ?`).bind(u.id).run();
    return c.json({ ok: true });
  });

  return r;
}

export const kakao = oauthRoutes(KAKAO);
export const google = oauthRoutes(GOOGLE);
