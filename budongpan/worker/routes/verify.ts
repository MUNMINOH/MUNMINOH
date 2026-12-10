import { Hono } from "hono";
import { FREE_EMAIL_DOMAINS, INDUSTRIES, YEARS_BANDS } from "../../shared/constants";
import { isPlainEmail, isRealtyEmailDomain } from "../../shared/realtyDomains";
import { loadUser, publicUser, requireUser } from "../lib/auth";
import { sendMail } from "../lib/mail";
import { VERIFY_LABEL, notifyAdmins } from "../lib/notify";
import {
  type AppEnv, type C, body, fail, isDev, oneOf, randomCode, randomToken, rateLimit, sha256, str, timingSafeEqual,
} from "../lib/util";

const r = new Hono<AppEnv>();

export const DOC_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf",
};
export const MAX_DOC = 5 * 1024 * 1024;

// 사업자등록번호 검증 (국세청 체크섬)
export function validBizNo(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 10) return null;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(d[i]) * w[i];
  s += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (s % 10)) % 10 === Number(d[9]) ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : null;
}

// 중개사무소 등록번호: 보통 "11680-2019-00123" 형태 (시군구코드-연도-일련번호). 지역마다 달라 느슨하게 봅니다.
function validRegNo(raw: string): string | null {
  const s = raw.replace(/\s/g, "");
  return /^[0-9가-힣-]{6,30}$/.test(s) && /\d{4,}/.test(s) ? s : null;
}

async function hasPending(c: C, userId: number, kind: string) {
  return c.env.DB.prepare("SELECT id FROM verifications WHERE user_id = ? AND kind = ? AND status = 'pending'")
    .bind(userId, kind)
    .first();
}

r.get("/mine", async (c) => {
  const u = requireUser(c);
  const { results } = await c.env.DB.prepare(
    `SELECT id, kind, method, status, reject_reason, created_at, reviewed_at,
            CASE WHEN email_code_hash IS NOT NULL AND status = 'pending' THEN 1 ELSE 0 END AS awaiting_code
     FROM verifications WHERE user_id = ? ORDER BY id DESC LIMIT 20`,
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

// 라운지 인증 1: 회사 이메일로 인증번호 받기
r.post("/lounge/email", async (c) => {
  const u = requireUser(c);
  await rateLimit(c, "verify_email", String(u.id), 5, 60);
  const b = await body(c);
  const industry = oneOf(b.industry, INDUSTRIES, "업종");
  const years = oneOf(b.years, YEARS_BANDS, "연차");
  const email = str(b.email, 200, { required: true, name: "회사 이메일" }).toLowerCase();
  const domain = email.split("@")[1] || "";
  if (!isPlainEmail(email)) fail(400, "bad_email", "이메일 형식이 맞지 않아요");
  if (FREE_EMAIL_DOMAINS.includes(domain)) {
    fail(400, "free_email", "개인 메일(네이버·지메일 등)은 쓸 수 없어요. 회사 메일이 없으면 명함이나 재직증명으로 인증해 주세요");
  }
  // 회사 메일로 바로 인증하는 건 부동산 회사 메일만 (2026-12-08 대표 결정). 그 밖의 회사는 명함·재직증명서로 확인해요
  if (!isRealtyEmailDomain(domain)) {
    fail(400, "not_realty_email", "부동산 회사 메일로 확인되지 않는 주소예요. 명함이나 재직증명서로 인증해 주세요");
  }
  // 새로 요청하면 이전 요청은 끝내고, 회사 메일 흔적(해시)도 바로 지워요
  await c.env.DB.prepare(
    "UPDATE verifications SET status = 'expired', email_code_hash = NULL, payload = json_remove(payload, '$.mailHash') WHERE user_id = ? AND kind = 'lounge' AND method = 'email' AND status = 'pending'",
  )
    .bind(u.id)
    .run();
  const code = randomCode();
  const row = await c.env.DB.prepare(
    `INSERT INTO verifications (user_id, kind, method, payload, email_code_hash, email_code_expires)
     VALUES (?, 'lounge', 'email', ?, ?, datetime('now', '+10 minutes')) RETURNING id`,
  )
    .bind(u.id, JSON.stringify({ industry, years }), await sha256(code + ":" + email))
    .first<{ id: number }>();
  const sent = await sendMail(
    c.env,
    email,
    `[${c.env.APP_NAME}] 업계 인증번호`,
    `인증번호: ${code}\n10분 안에 입력해 주세요.\n회사 이메일 주소는 저장하지 않고, 커뮤니티 글에는 업종과 연차만 보여요.\n직접 요청하지 않았다면 이 메일은 무시해 주세요.`,
  );
  if (!sent && !isDev(c.env)) fail(503, "mail_unavailable", "지금은 메일을 보낼 수 없어요. 명함이나 재직증명으로 인증해 주세요");
  // 회사 이메일은 확인용으로만 잠시 씁니다. 저장하는 건 인증번호의 해시뿐이에요.
  await c.env.DB.prepare("UPDATE verifications SET payload = json_set(payload, '$.mailHash', ?) WHERE id = ?")
    .bind(await sha256(email), row!.id)
    .run();
  return c.json({ id: row!.id, sent, devCode: !sent && isDev(c.env) ? code : undefined, email });
});

// 라운지 인증 2: 인증번호 확인 → 바로 승인
r.post("/:id/code", async (c) => {
  const u = requireUser(c);
  const id = Number(c.req.param("id"));
  const b = await body(c);
  const code = str(b.code, 10, { required: true, name: "인증번호" });
  const email = str(b.email, 200, { required: true, name: "회사 이메일" }).toLowerCase();
  const v = await c.env.DB.prepare(
    `SELECT id, payload, email_code_hash, email_tries, email_code_expires > datetime('now') AS alive
     FROM verifications WHERE id = ? AND user_id = ? AND method = 'email' AND status = 'pending'`,
  )
    .bind(id, u.id)
    .first<{ id: number; payload: string; email_code_hash: string; email_tries: number; alive: number }>();
  if (!v) fail(404, "not_found", "인증 요청을 찾을 수 없어요. 다시 받아 주세요");
  if (!v!.alive) fail(400, "code_expired", "인증번호 시간이 지났어요. 다시 받아 주세요");
  if (v!.email_tries >= 5) fail(429, "too_many_tries", "여러 번 틀렸어요. 인증번호를 다시 받아 주세요");
  const ok = timingSafeEqual(await sha256(code + ":" + email), v!.email_code_hash);
  if (!ok) {
    await c.env.DB.prepare("UPDATE verifications SET email_tries = email_tries + 1 WHERE id = ?").bind(id).run();
    fail(400, "bad_code", "인증번호가 맞지 않아요");
  }
  const p = JSON.parse(v!.payload) as { industry: string; years: string };
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE verifications SET status = 'approved', reviewed_at = datetime('now'), email_code_hash = NULL,
       payload = json_remove(payload, '$.mailHash') WHERE id = ?`,
    ).bind(id),
    c.env.DB.prepare("UPDATE users SET lounge_industry = ?, lounge_years = ?, lounge_verified_at = datetime('now') WHERE id = ?")
      .bind(p.industry, p.years, u.id),
  ]);
  return c.json({ user: publicUser(await loadUser(c, u.id)) });
});

// 서류 인증 (라운지: 명함·재직증명 / 중개사: 중개사무소등록증·사업자등록증 / 구인 회사: 사업자등록증명원
//            / 건물주: 등기사항전부증명서, 발급 1개월 이내)
r.post("/doc", async (c) => {
  const u = requireUser(c);
  await rateLimit(c, "verify_doc", String(u.id), 10, 60 * 24);
  const form = await c.req.formData().catch(() => fail(400, "bad_form", "요청 형식이 잘못됐어요"));
  const kind = oneOf(form.get("kind"), ["lounge", "broker", "recruiter", "owner"] as const, "인증 종류");
  if ((kind === "broker" || kind === "owner") && c.env.MARKET_OPEN !== "1") fail(400, "market_closed", "지도·매물이 아직 열리지 않아 중개사·건물주 인증은 받지 않아요");
  if (kind === "recruiter" && c.env.JOBS_OPEN !== "1") fail(400, "jobs_closed", "채용 게시판이 아직 열리지 않아 구인 회사 인증은 받지 않아요");
  if (await hasPending(c, u.id, kind)) fail(409, "already_pending", "이미 확인 중인 신청이 있어요");
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) fail(400, "file_required", "서류 사진이나 PDF를 올려 주세요");
  const f = file as File;
  if (f.size > MAX_DOC) fail(400, "file_too_big", "파일은 5MB까지 올릴 수 있어요");
  const ext = DOC_TYPES[f.type];
  if (!ext) fail(400, "bad_file_type", "JPG·PNG·PDF 파일만 올릴 수 있어요");

  let payload: Record<string, string> = {};
  if (kind === "lounge") {
    payload = {
      industry: oneOf(form.get("industry"), INDUSTRIES, "업종"),
      years: oneOf(form.get("years"), YEARS_BANDS, "연차"),
    };
  } else if (kind === "broker") {
    const regNo = validRegNo(str(form.get("regNo"), 40, { required: true, name: "중개사무소 등록번호" }));
    if (!regNo) fail(400, "bad_reg_no", "중개사무소 등록번호를 확인해 주세요 (예: 11680-2019-00123)");
    const bizNo = validBizNo(str(form.get("bizNo"), 20, { required: true, name: "사업자등록번호" }));
    if (!bizNo) fail(400, "bad_biz_no", "사업자등록번호가 맞지 않아요");
    payload = {
      office: str(form.get("office"), 60, { required: true, name: "중개사무소 이름" }),
      regNo: regNo!,
      bizNo: bizNo!,
      name: str(form.get("name"), 30, { required: true, name: "대표 공인중개사 이름" }),
      phone: str(form.get("phone"), 20, { required: true, name: "사무소 전화번호" }),
      address: str(form.get("address"), 120, { required: true, name: "사무소 소재지" }),
    };
  } else if (kind === "owner") {
    const phone = str(form.get("phone"), 20, { required: true, name: "연락처" });
    if (!/^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(phone.replace(/\s/g, ""))) fail(400, "bad_phone", "연락처를 010-1234-5678처럼 적어 주세요");
    payload = {
      name: str(form.get("name"), 30, { required: true, name: "소유자 이름" }),
      phone,
      property: str(form.get("property"), 120, { required: true, name: "부동산 소재지" }),
    };
  } else {
    const bizNo = validBizNo(str(form.get("bizNo"), 20, { required: true, name: "사업자등록번호" }));
    if (!bizNo) fail(400, "bad_biz_no", "사업자등록번호가 맞지 않아요");
    payload = { company: str(form.get("company"), 60, { required: true, name: "회사 이름" }), bizNo: bizNo! };
  }

  const key = `verify/${u.id}/${kind}-${randomToken(12)}.${ext}`;
  await c.env.DOCS.put(key, f.stream(), { httpMetadata: { contentType: f.type } });
  const row = await c.env.DB.prepare(
    "INSERT INTO verifications (user_id, kind, method, payload, doc_key, doc_type) VALUES (?, ?, 'doc', ?, ?, ?) RETURNING id",
  )
    .bind(u.id, kind, JSON.stringify(payload), key, f.type)
    .first<{ id: number }>();
  // 운영자 기기로 알려요. 서류 확인이 늦으면 인증하려던 사람이 떠나요
  c.executionCtx.waitUntil(
    notifyAdmins(c.env, { title: `인증 서류가 들어왔어요 (${VERIFY_LABEL[kind] ?? kind})`, body: "운영 화면 '인증 서류'에서 확인해 주세요.", url: "/admin", tag: "admin-verify" }),
  );
  return c.json({ id: row!.id, status: "pending" });
});

export default r;
