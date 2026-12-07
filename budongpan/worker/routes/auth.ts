import { Hono } from "hono";
import { endSession, loadUser, publicUser, startSession } from "../lib/auth";
import { type AppEnv, body, clientIp, fail, hashPassword, rateLimit, str, timingSafeEqual } from "../lib/util";

const r = new Hono<AppEnv>();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function adminEmails(raw?: string) {
  return (raw || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

r.get("/me", (c) => c.json({ user: publicUser(c.get("user")) }));

r.post("/signup", async (c) => {
  await rateLimit(c, "signup", clientIp(c), 10, 60);
  const b = await body(c);
  const email = str(b.email, 200, { required: true, name: "이메일" }).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  if (!EMAIL_RE.test(email)) fail(400, "bad_email", "이메일 형식이 맞지 않아요");
  if (password.length < 8 || password.length > 100) fail(400, "weak_password", "비밀번호는 8자 이상으로 정해 주세요");
  if (b.agreeTerms !== true || b.agreePrivacy !== true) fail(400, "agree_required", "이용약관과 개인정보 처리방침에 동의해 주세요");
  const exists = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (exists) fail(409, "email_taken", "이미 가입된 이메일이에요");
  const { hash, salt } = await hashPassword(password);
  const role = adminEmails(c.env.ADMIN_EMAILS).includes(email) ? "admin" : "user";
  const row = await c.env.DB.prepare(
    "INSERT INTO users (email, pw_hash, pw_salt, role, agreed_at) VALUES (?, ?, ?, ?, datetime('now')) RETURNING id",
  )
    .bind(email, hash, salt, role)
    .first<{ id: number }>();
  await startSession(c, row!.id);
  return c.json({ user: publicUser(await loadUser(c, row!.id)) });
});

r.post("/login", async (c) => {
  await rateLimit(c, "login", clientIp(c), 20, 15);
  const b = await body(c);
  const email = str(b.email, 200, { required: true, name: "이메일" }).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  await rateLimit(c, "login_email", email, 10, 15);
  const u = await c.env.DB.prepare("SELECT id, pw_hash, pw_salt, role FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: number; pw_hash: string; pw_salt: string; role: string }>();
  if (!u) fail(401, "bad_login", "이메일 또는 비밀번호가 맞지 않아요");
  const { hash } = await hashPassword(password, u!.pw_salt);
  if (!timingSafeEqual(hash, u!.pw_hash)) fail(401, "bad_login", "이메일 또는 비밀번호가 맞지 않아요");
  // ADMIN_EMAILS 에 나중에 추가된 운영자도 로그인 때 운영자 권한을 받습니다
  if (u!.role !== "admin" && adminEmails(c.env.ADMIN_EMAILS).includes(email)) {
    await c.env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(u!.id).run();
  }
  await startSession(c, u!.id);
  return c.json({ user: publicUser(await loadUser(c, u!.id)) });
});

r.post("/logout", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

export default r;
