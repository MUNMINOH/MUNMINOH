import type { MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { type AppEnv, type C, type User, fail, randomToken, sha256 } from "./util";

const COOKIE = "bp_session";
const SESSION_DAYS = 30;

const COLS = [
  "id", "email", "role", "lounge_industry", "lounge_years", "lounge_verified_at",
  "broker_verified_at", "broker_office", "broker_reg_no", "broker_name", "broker_phone", "broker_address",
  "recruiter_verified_at", "recruiter_company", "recruiter_biz_no",
  "owner_verified_at", "owner_property", "early_bird_at", "kakao_id", "google_id", "pw_salt", "restricted_until",
];
const USER_COLS = COLS.join(", ");
const USER_COLS_U = COLS.map((k) => "u." + k).join(", ");

export async function loadUser(c: C, id: number): Promise<User | null> {
  return c.env.DB.prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).bind(id).first<User>();
}

// 운영자는 지금 ADMIN_EMAILS 시크릿에 있는 이메일뿐입니다. 목록에서 빼면 다음 요청부터 바로 운영자가 아닙니다.
// 값에 따옴표·빈칸·줄바꿈·"이름 <메일>"·"ADMIN_EMAILS=" 같은 군더더기가 있어도 이메일 모양만 골라 씁니다
export function adminEmails(raw?: string): string[] {
  return ((raw || "").normalize("NFKC").match(/[^\s"'`<>,;=:()\[\]]+@[^\s"'`<>,;=:()\[\]]+\.[a-z]{2,}/gi) ?? []).map((s) => s.toLowerCase());
}
export function roleFor(env: { ADMIN_EMAILS?: string }, email: string) {
  return adminEmails(env.ADMIN_EMAILS).includes(email.toLowerCase()) ? "admin" : "user";
}

// 쿠키(웹) 또는 Authorization: Bearer (나중에 앱) 로 로그인한 사람을 찾습니다.
export const session: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("user", null);
  const bearer = c.req.header("Authorization")?.match(/^Bearer\s+([a-f0-9]{64})$/)?.[1];
  const token = bearer || getCookie(c, COOKIE);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const row = await c.env.DB.prepare(
      `SELECT ${USER_COLS_U} FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
    )
      .bind(await sha256(token))
      .first<User>();
    if (row) c.set("user", { ...row, role: roleFor(c.env, row.email) });
  }
  await next();
};

// 다른 사이트에서 몰래 보내는 요청(CSRF) 막기: 쓰기 요청은 우리 화면만 붙이는 헤더가 있어야 합니다.
export const csrf: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("Origin");
    const host = new URL(c.req.url).host;
    if (c.req.header("X-Requested-With") !== "budongpan") fail(403, "csrf", "잘못된 요청이에요");
    if (origin && new URL(origin).host !== host && !origin.startsWith("capacitor://")) fail(403, "csrf", "잘못된 요청이에요");
  }
  await next();
};

export async function startSession(c: C, userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString().replace("T", " ").slice(0, 19);
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(token), userId, expires)
    .run();
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, COOKIE, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86400 });
  return token;
}

export async function endSession(c: C) {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  deleteCookie(c, COOKIE, { path: "/" });
}

export function requireUser(c: C): User {
  const u = c.get("user");
  if (!u) fail(401, "login_required", "로그인이 필요해요");
  return u as User;
}
export function requireLounge(c: C): User {
  const u = requireUser(c);
  if (!u.lounge_verified_at) fail(403, "lounge_verification_required", "업계 라운지는 업계 인증 후에 읽고 쓸 수 있어요");
  return u;
}
export function requireBroker(c: C): User {
  const u = requireUser(c);
  if (!u.broker_verified_at) fail(403, "broker_verification_required", "중개 매물은 중개사 인증 후에 올릴 수 있어요");
  return u;
}
// 매물을 올릴 수 있는 사람: 개업공인중개사 또는 등기부로 확인한 소유자
export function requireSeller(c: C): User {
  const u = requireUser(c);
  if (!u.broker_verified_at && !u.owner_verified_at) {
    fail(403, "seller_verification_required", "매물은 중개사 인증이나 건물주 인증(등기부) 후에 올릴 수 있어요");
  }
  return u;
}
export function requireRecruiter(c: C): User {
  const u = requireUser(c);
  if (!u.recruiter_verified_at) fail(403, "recruiter_verification_required", "채용 공고는 구인 회사 인증 후에 올릴 수 있어요");
  return u;
}
// 운영정책 위반으로 제한 중이면 글·댓글·매물·공고를 새로 올리거나 고칠 수 없어요
export function sqlNow() {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}
export function activeRestriction(u: Pick<User, "restricted_until">): string | null {
  return u.restricted_until && u.restricted_until > sqlNow() ? u.restricted_until : null;
}
export function assertCanWrite(u: User) {
  const until = activeRestriction(u);
  if (!until) return;
  const when = until.startsWith("9999") ? "영구적으로" : `${until.slice(0, 10)}까지`;
  fail(403, "restricted", `운영정책 위반으로 ${when} 글·댓글·매물·공고를 올릴 수 없어요. 내 정보에서 사유를 확인할 수 있고, 이의는 admin@budongpan.com으로 보내 주세요`);
}
export function requireAdmin(c: C): User {
  const u = requireUser(c);
  if (u.role !== "admin") fail(403, "admin_only", "운영자만 볼 수 있어요");
  return u;
}

export function publicUser(u: User | null) {
  if (!u) return null;
  return {
    id: u.id,
    isAdmin: u.role === "admin",
    lounge: u.lounge_verified_at ? { industry: u.lounge_industry, years: u.lounge_years } : null,
    broker: u.broker_verified_at
      ? { office: u.broker_office, regNo: u.broker_reg_no, name: u.broker_name, phone: u.broker_phone, address: u.broker_address }
      : null,
    recruiter: u.recruiter_verified_at ? { company: u.recruiter_company } : null,
    owner: u.owner_verified_at ? { property: u.owner_property } : null,
    earlyBird: !!u.early_bird_at,
    kakao: !!u.kakao_id,
    google: !!u.google_id,
    hasPassword: u.pw_salt !== "oauth",
    restrictedUntil: activeRestriction(u),
    // 소셜 로그인이 이메일을 주지 않은 계정은 임시 주소(@kakao.invalid 등)라 화면에 보이지 않게
    email: u.email.endsWith(".invalid") ? null : u.email,
  };
}
