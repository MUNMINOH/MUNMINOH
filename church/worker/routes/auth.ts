import { Hono } from "hono";
import { FREE_MEMBER_LIMIT } from "../../shared/constants";
import { endSession, requireUser, startSession } from "../lib/auth";
import { type AppEnv, audit, body, clientIp, fail, hashPassword, rateLimit, str, timingSafeEqual, type User } from "../lib/util";

const r = new Hono<AppEnv>();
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
    "SELECT name, (SELECT COUNT(*) FROM members WHERE church_id = ?1 AND status NOT IN ('이명','별세','제적')) AS members FROM churches WHERE id = ?1",
  )
    .bind(u.church_id)
    .first<{ name: string; members: number }>();
  return c.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role }, church: { ...church, freeLimit: FREE_MEMBER_LIMIT } });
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
    "INSERT INTO users (church_id, email, name, role, pw_hash, pw_salt) VALUES (?, ?, ?, 'admin', ?, ?) RETURNING id",
  )
    .bind(church!.id, mail, name, hash, salt)
    .first<{ id: number }>();
  await startSession(c, user!.id);
  await audit(c, { id: user!.id, church_id: church!.id, email: mail, name, role: "admin" }, "church.signup", church!.id);
  return c.json({ ok: true });
});

r.post("/login", async (c) => {
  await rateLimit(c, "login", clientIp(c), 20, 15);
  const b = await body(c);
  const mail = str(b.email, 200, { required: true, name: "이메일" }).toLowerCase();
  await rateLimit(c, "login_email", mail, 10, 15);
  const pw = typeof b.password === "string" ? b.password : "";
  const u = await c.env.DB.prepare("SELECT id, church_id, email, name, role, pw_hash, pw_salt FROM users WHERE email = ? AND disabled_at IS NULL")
    .bind(mail)
    .first<User & { pw_hash: string; pw_salt: string }>();
  const { hash } = await hashPassword(pw, u?.pw_salt ?? "0".repeat(32)); // 없는 계정도 같은 시간이 걸리게
  if (!u || !timingSafeEqual(hash, u.pw_hash)) fail(401, "bad_login", "이메일 또는 비밀번호가 맞지 않아요");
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
