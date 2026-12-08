import { Hono } from "hono";
import { endSession, loadUser, publicUser, requireUser, roleFor, startSession } from "../lib/auth";
import { type AppEnv, body, clientIp, fail, hashPassword, randomToken, rateLimit, recordSignupSource, str, timingSafeEqual } from "../lib/util";

const r = new Hono<AppEnv>();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

r.get("/me", (c) => c.json({ user: publicUser(c.get("user")) }));

r.post("/signup", async (c) => {
  await rateLimit(c, "signup", clientIp(c), 10, 60);
  const b = await body(c);
  const email = str(b.email, 200, { required: true, name: "이메일" }).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  if (!EMAIL_RE.test(email)) fail(400, "bad_email", "이메일 형식이 맞지 않아요");
  if (password.length < 8 || password.length > 100) fail(400, "weak_password", "비밀번호는 8자 이상 100자 이하로 정해 주세요");
  if (b.agreeTerms !== true || b.agreePrivacy !== true) fail(400, "agree_required", "이용약관과 개인정보 처리방침에 동의해 주세요");
  const exists = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (exists) fail(409, "email_taken", "이미 가입된 이메일이에요");
  const { hash, salt } = await hashPassword(password);
  const role = roleFor(c.env, email);
  const row = await c.env.DB.prepare(
    "INSERT INTO users (email, pw_hash, pw_salt, role, agreed_at) VALUES (?, ?, ?, ?, datetime('now')) RETURNING id",
  )
    .bind(email, hash, salt, role)
    .first<{ id: number }>();
  await recordSignupSource(c, b.src);
  await startSession(c, row!.id);
  return c.json({ user: publicUser(await loadUser(c, row!.id)) });
});

r.post("/login", async (c) => {
  await rateLimit(c, "login", clientIp(c), 20, 15);
  const b = await body(c);
  const email = str(b.email, 200, { required: true, name: "이메일" }).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  await rateLimit(c, "login_email", email, 10, 15);
  const u = await c.env.DB.prepare("SELECT id, pw_hash, pw_salt, role FROM users WHERE email = ? AND deleted_at IS NULL")
    .bind(email)
    .first<{ id: number; pw_hash: string; pw_salt: string; role: string }>();
  if (!u) fail(401, "bad_login", "이메일 또는 비밀번호가 맞지 않아요");
  if (u!.pw_salt === "oauth") fail(400, "social_account", "카카오나 구글로 가입한 계정이에요. 가입한 방법으로 로그인해 주세요");
  const { hash } = await hashPassword(password, u!.pw_salt);
  if (!timingSafeEqual(hash, u!.pw_hash)) fail(401, "bad_login", "이메일 또는 비밀번호가 맞지 않아요");
  // 저장된 역할을 ADMIN_EMAILS 에 맞춰 둡니다 (추가되면 운영자, 빠지면 일반 회원). 권한 판단 자체는 매 요청 roleFor 로 합니다
  const role = roleFor(c.env, email);
  if (u!.role !== role) await c.env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(role, u!.id).run();
  await startSession(c, u!.id);
  return c.json({ user: publicUser(await loadUser(c, u!.id)) });
});

r.post("/logout", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

// 내가 받은 운영 조치 (경고·이용 제한·해제) — 내 정보에서 사유를 볼 수 있게
r.get("/sanctions", async (c) => {
  const u = requireUser(c);
  const { results } = await c.env.DB.prepare(
    "SELECT level, reason, until, created_at FROM sanctions WHERE user_id = ? AND created_at > datetime('now', '-1 year') ORDER BY id DESC LIMIT 20",
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

// 회원 탈퇴: 비밀번호를 한 번 더 확인하고(카카오로 가입한 계정은 "탈퇴" 입력) 개인정보를 지웁니다.
// 라운지 글·댓글은 업종·연차만 보이는 익명 글이라 남고, 매물은 비공개·공고는 마감으로 바뀌어요.
r.post("/withdraw", async (c) => {
  const u = requireUser(c);
  await rateLimit(c, "withdraw", String(u.id), 5, 60);
  const b = await body(c);
  const password = typeof b.password === "string" ? b.password : "";
  const row = await c.env.DB.prepare("SELECT pw_hash, pw_salt FROM users WHERE id = ?").bind(u.id).first<{ pw_hash: string; pw_salt: string }>();
  if (row!.pw_salt === "oauth") {
    if (b.confirm !== "탈퇴") fail(400, "bad_confirm", "확인 칸에 \"탈퇴\"라고 적어 주세요");
  } else {
    const { hash } = await hashPassword(password, row!.pw_salt);
    if (!timingSafeEqual(hash, row!.pw_hash)) fail(400, "bad_password", "비밀번호가 맞지 않아요");
  }

  const docs = await c.env.DB.prepare("SELECT doc_key FROM verifications WHERE user_id = ? AND doc_key IS NOT NULL")
    .bind(u.id)
    .all<{ doc_key: string }>();
  for (const d of docs.results) await c.env.DOCS.delete(d.doc_key);
  // 전속 표시 신청 서류(의뢰인 이름 등이 든 계약서·등기부)도 지우고, 확인 전 신청은 끝냄
  const ex = await c.env.DB.prepare("SELECT contract_key, registry_key FROM exclusive_claims WHERE user_id = ? AND (contract_key IS NOT NULL OR registry_key IS NOT NULL)")
    .bind(u.id)
    .all<{ contract_key: string | null; registry_key: string | null }>();
  for (const e of ex.results) for (const k of [e.contract_key, e.registry_key]) if (k) await c.env.DOCS.delete(k);
  const gone = await hashPassword(randomToken());
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM verifications WHERE user_id = ?").bind(u.id),
    c.env.DB.prepare(
      `UPDATE exclusive_claims SET status = CASE WHEN status = 'pending' THEN 'expired' ELSE status END,
         contract_key = NULL, registry_key = NULL, doc_deleted_at = COALESCE(doc_deleted_at, datetime('now')) WHERE user_id = ?`,
    ).bind(u.id),
    c.env.DB.prepare("DELETE FROM favorites WHERE user_id = ?").bind(u.id),
    // 내 매물로 들어온 문의(다른 사람의 이름·연락처)는 지웁니다
    c.env.DB.prepare("DELETE FROM inquiries WHERE listing_id IN (SELECT id FROM listings WHERE broker_id = ?)").bind(u.id),
    c.env.DB.prepare("UPDATE inquiries SET user_id = NULL WHERE user_id = ?").bind(u.id),
    c.env.DB.prepare("UPDATE listings SET status = 'hidden' WHERE broker_id = ?").bind(u.id),
    c.env.DB.prepare("UPDATE jobs SET status = 'closed' WHERE company_id = ?").bind(u.id),
    // 모임: 내가 만든 모임은 닫고, 참여한 모임에서는 빠져요
    c.env.DB.prepare("UPDATE chat_groups SET status = 'removed' WHERE owner_id = ?").bind(u.id),
    c.env.DB.prepare(
      "UPDATE chat_groups SET member_count = member_count - 1 WHERE id IN (SELECT group_id FROM chat_group_members WHERE user_id = ? AND state = 'member')",
    ).bind(u.id),
    c.env.DB.prepare("DELETE FROM chat_group_members WHERE user_id = ?").bind(u.id),
    c.env.DB.prepare("DELETE FROM push_subs WHERE user_id = ?").bind(u.id),
    c.env.DB.prepare("DELETE FROM notifications WHERE user_id = ?").bind(u.id),
    c.env.DB.prepare(
      `UPDATE users SET email = ?, pw_hash = ?, pw_salt = ?, role = 'user', deleted_at = datetime('now'), kakao_id = NULL, google_id = NULL,
         lounge_industry = NULL, lounge_years = NULL, lounge_verified_at = NULL,
         broker_verified_at = NULL, broker_office = NULL, broker_reg_no = NULL, broker_name = NULL, broker_phone = NULL, broker_address = NULL,
         recruiter_verified_at = NULL, recruiter_company = NULL, recruiter_biz_no = NULL,
         owner_verified_at = NULL, owner_name = NULL, owner_phone = NULL, owner_property = NULL
       WHERE id = ?`,
    ).bind(`deleted-${u.id}-${randomToken(6)}@deleted.invalid`, gone.hash, gone.salt, u.id),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
  ]);
  await endSession(c);
  return c.json({ ok: true });
});

export default r;
