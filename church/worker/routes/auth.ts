import { Hono } from "hono";
import { FREE_MEMBER_LIMIT } from "../../shared/constants";
import { endSession, requireUser, startSession } from "../lib/auth";
import { type AppEnv, audit, body, clientIp, fail, hashPassword, rateLimit, str, timingSafeEqual, type User } from "../lib/util";

const r = new Hono<AppEnv>();
const failWindow = () => String(Math.floor(Date.now() / (15 * 60_000)) * 15);
export const TERMS_VERSION = "draft-2026-12-08"; // shortcut: 약관·처리방침 문서가 나오면 그 버전으로
const DEFAULT_TYPES = ["주일헌금", "십일조", "감사헌금", "선교헌금", "건축헌금"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function password(v: unknown): string {
  const pw = typeof v === "string" ? v : "";
  if (pw.length < 8 || pw.length > 100) fail(400, "weak_password", "비밀번호는 8자 이상 100자 이하로 정해 주세요");
  return pw;
}
export function email(v: unknown): string {
  const e = str(v, 200, { required: true, name: "이메일" }).toLowerCase();
  if (!EMAIL_RE.test(e)) fail(400, "bad_email", "이메일 형식이 맞지 않아요");
  return e;
}

r.get("/me", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ user: null });
  const church = await c.env.DB.prepare(
    "SELECT name, admin_finance, (SELECT COUNT(*) FROM members WHERE church_id = ?1 AND status NOT IN ('이명','별세','제적')) AS members FROM churches WHERE id = ?1",
  )
    .bind(u.church_id)
    .first<{ name: string; members: number; admin_finance: number }>();
  const finance = u.role === "finance" || (u.role === "admin" && !!church?.admin_finance);
  return c.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role }, church: { name: church?.name, members: church?.members, freeLimit: FREE_MEMBER_LIMIT, adminFinance: !!church?.admin_finance }, finance });
});

// 교회 가입: 교회 하나와 첫 관리자 계정을 같이 만듭니다.
r.post("/signup", async (c) => {
  await rateLimit(c, "signup", clientIp(c), 5, 60);
  const b = await body(c);
  const churchName = str(b.churchName, 60, { required: true, name: "교회 이름" });
  const name = str(b.name, 40, { required: true, name: "이름" });
  const mail = email(b.email);
  const pw = password(b.password);
  if (b.agreeTerms !== true || b.agreePrivacy !== true) fail(400, "agree_required", "이용약관과 개인정보 처리방침에 동의해 주세요");
  if (await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(mail).first()) fail(409, "email_taken", "이미 가입된 이메일이에요");
  const { hash, salt } = await hashPassword(pw);
  const church = await c.env.DB.prepare("INSERT INTO churches (name) VALUES (?) RETURNING id").bind(churchName).first<{ id: number }>();
  const user = await c.env.DB.prepare(
    "INSERT INTO users (church_id, email, name, role, pw_hash, pw_salt, agreed_at, terms_version) VALUES (?, ?, ?, 'admin', ?, ?, datetime('now'), ?) RETURNING id",
  )
    .bind(church!.id, mail, name, hash, salt, TERMS_VERSION)
    .first<{ id: number }>();
  // 기본 헌금 종류 (재정 화면에서 바꿀 수 있음)
  await c.env.DB.prepare(`INSERT INTO offering_types (church_id, name, sort) VALUES ${DEFAULT_TYPES.map((_, i) => `(?1, ?${i + 2}, ${i + 1})`).join(", ")}`)
    .bind(church!.id, ...DEFAULT_TYPES)
    .run();
  await startSession(c, user!.id);
  await audit(c, { id: user!.id, church_id: church!.id, email: mail, name, role: "admin" }, "church.signup", church!.id);
  return c.json({ ok: true });
});

r.post("/login", async (c) => {
  await rateLimit(c, "login", clientIp(c), 20, 15);
  const b = await body(c);
  const mail = str(b.email, 200, { required: true, name: "이메일" }).toLowerCase();
  // 실패한 시도만 셉니다. 이메일+IP 로 세서 남이 틀린 비밀번호를 넣어 진짜 사용자를 막지 못하게
  const failKey = `${mail}|${clientIp(c)}`;
  const fails = await c.env.DB.prepare("SELECT n FROM rate_limits WHERE bucket = 'login_fail' AND key = ? AND window = ?")
    .bind(failKey, failWindow())
    .first<{ n: number }>();
  if ((fails?.n ?? 0) >= 10) fail(429, "rate_limited", "비밀번호를 여러 번 틀렸어요. 15분 뒤에 다시 시도해 주세요");
  const pw = typeof b.password === "string" ? b.password : "";
  const u = await c.env.DB.prepare("SELECT id, church_id, email, name, role, pw_hash, pw_salt FROM users WHERE email = ? AND disabled_at IS NULL")
    .bind(mail)
    .first<User & { pw_hash: string; pw_salt: string }>();
  const { hash } = await hashPassword(pw, u?.pw_salt ?? "0".repeat(32)); // 없는 계정도 같은 시간이 걸리게
  if (!u || !timingSafeEqual(hash, u.pw_hash)) {
    await c.env.DB.prepare(
      "INSERT INTO rate_limits (bucket, key, window, n) VALUES ('login_fail', ?, ?, 1) ON CONFLICT(bucket, key, window) DO UPDATE SET n = n + 1",
    )
      .bind(failKey, failWindow())
      .run();
    if (u) await audit(c, u, "login.fail");
    fail(401, "bad_login", "이메일 또는 비밀번호가 맞지 않아요");
  }
  await startSession(c, u!.id);
  await audit(c, u!, "login");
  return c.json({ ok: true });
});

r.post("/logout", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

r.post("/password", async (c) => {
  const u = requireUser(c);
  await rateLimit(c, "password", String(u.id), 10, 60);
  const b = await body(c);
  const row = await c.env.DB.prepare("SELECT pw_hash, pw_salt FROM users WHERE id = ?").bind(u.id).first<{ pw_hash: string; pw_salt: string }>();
  const { hash } = await hashPassword(typeof b.current === "string" ? b.current : "", row!.pw_salt);
  if (!timingSafeEqual(hash, row!.pw_hash)) fail(400, "bad_password", "지금 비밀번호가 맞지 않아요");
  const next = await hashPassword(password(b.next));
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?").bind(next.hash, next.salt, u.id),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
  ]);
  await startSession(c, u.id);
  await audit(c, u, "password.change");
  return c.json({ ok: true });
});

export default r;
