import type { MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { type AppEnv, type C, type User, fail, randomToken, sha256 } from "./util";

const COOKIE = "gj_session";
const SESSION_DAYS = 14;

export const session: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("user", null);
  const token = getCookie(c, COOKIE);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const row = await c.env.DB.prepare(
      `SELECT u.id, u.church_id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.disabled_at IS NULL`,
    )
      .bind(await sha256(token))
      .first<User>();
    c.set("user", row ?? null);
  }
  await next();
};

// 다른 사이트에서 몰래 보내는 요청(CSRF) 막기: 쓰기 요청은 우리 화면만 붙이는 헤더가 있어야 합니다.
export const csrf: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("Origin");
    if (c.req.header("X-Requested-With") !== "gyojeok") fail(403, "csrf", "잘못된 요청이에요");
    if (origin && new URL(origin).host !== new URL(c.req.url).host) fail(403, "csrf", "잘못된 요청이에요");
  }
  await next();
};

export async function startSession(c: C, userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString().replace("T", " ").slice(0, 19);
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), userId, expires).run();
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, COOKIE, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86400 });
}

export async function endSession(c: C) {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  deleteCookie(c, COOKIE, { path: "/" });
}

export function requireUser(c: C): User {
  return c.get("user") ?? fail(401, "login_required", "로그인이 필요해요");
}
export function requireAdmin(c: C): User {
  const u = requireUser(c);
  if (u.role !== "admin") fail(403, "admin_only", "관리자만 할 수 있어요");
  return u;
}
