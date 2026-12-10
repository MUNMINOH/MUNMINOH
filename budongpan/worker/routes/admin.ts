import { Hono } from "hono";
import { chatBroadcast, chatKick, dropRoomsCache } from "../chat";
import { INDUSTRIES, PERMANENT_UNTIL, PROMO, SANCTION_LEVELS, YEARS_BANDS, kstToday, suggestSanction } from "../../shared/constants";
import { requireAdmin, sqlNow } from "../lib/auth";
import { notifyVerify } from "../lib/notify";
import { type AppEnv, type C, audit, body, fail, oneOf, str } from "../lib/util";

const r = new Hono<AppEnv>();
r.use("*", async (c, next) => {
  requireAdmin(c);
  await next();
});

r.get("/stats", async (c) => {
  const q = (sql: string) => c.env.DB.prepare(sql).first<{ n: number }>().then((x) => x?.n ?? 0);
  // 이번 주(최근 7일) 숫자: 운영팀 글·댓글은 빼고 세요
  const WEEK = "datetime('now', '-7 days')";
  const [users, lounge, brokers, recruiters, listings, posts, jobs, pendingV, openReports, openObj, owners, reviewListings, earlyBirds, pendingExclusive, weekWriters, weekPosts, weekUsers, listingOffices] = await Promise.all([
    q("SELECT COUNT(*) n FROM users WHERE deleted_at IS NULL"),
    q("SELECT COUNT(*) n FROM users WHERE lounge_verified_at IS NOT NULL"),
    q("SELECT COUNT(*) n FROM users WHERE broker_verified_at IS NOT NULL"),
    q("SELECT COUNT(*) n FROM users WHERE recruiter_verified_at IS NOT NULL"),
    q("SELECT COUNT(*) n FROM listings WHERE status = 'active'"),
    q("SELECT COUNT(*) n FROM posts WHERE status = 'visible'"),
    q("SELECT COUNT(*) n FROM jobs WHERE status = 'open'"),
    q("SELECT COUNT(*) n FROM verifications WHERE status = 'pending' AND method = 'doc'"),
    q("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
    q("SELECT COUNT(*) n FROM objections WHERE status = 'open'"),
    q("SELECT COUNT(*) n FROM users WHERE owner_verified_at IS NOT NULL"),
    q("SELECT COUNT(*) n FROM listings WHERE status = 'review'"),
    q("SELECT COUNT(*) n FROM users WHERE early_bird_at IS NOT NULL AND deleted_at IS NULL"),
    q("SELECT COUNT(*) n FROM exclusive_claims WHERE status = 'pending'"),
    q(`SELECT COUNT(*) n FROM (SELECT user_id FROM posts WHERE created_at > ${WEEK} AND author_industry != 'team'
       UNION SELECT user_id FROM comments WHERE created_at > ${WEEK} AND author_industry != 'team')`),
    q(`SELECT COUNT(*) n FROM posts WHERE created_at > ${WEEK} AND author_industry != 'team' AND status != 'deleted'`),
    q(`SELECT COUNT(*) n FROM users WHERE created_at > ${WEEK} AND deleted_at IS NULL`),
    q("SELECT COUNT(DISTINCT broker_id) n FROM listings WHERE status = 'active' AND seller_kind != 'owner'"),
  ]);
  // 가입 경로 (최근 30일, 한국 시간 날짜 기준)
  const { results: sources } = await c.env.DB.prepare(
    `SELECT source, campaign, SUM(n) n, SUM(CASE WHEN day > date('now', '+9 hours', '-7 days') THEN n ELSE 0 END) week
     FROM signup_sources WHERE day > date('now', '+9 hours', '-30 days')
     GROUP BY source, campaign ORDER BY n DESC, source LIMIT 50`,
  ).all<{ source: string; campaign: string; n: number; week: number }>();
  const pushDevices = await q("SELECT COUNT(*) n FROM push_subs");
  return c.json({ users, lounge, brokers, recruiters, listings, posts, jobs, pendingV, openReports, openObj, owners, reviewListings, earlyBirds, pendingExclusive, weekWriters, weekPosts, weekUsers, listingOffices, sources, pushDevices });
});

// ── 인증 서류 확인 ──
// 운영팀 첫 글: 게시판별로 운영팀 글이 이미 있는지
r.get("/team-posts", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT lounge, MIN(id) AS id, COUNT(*) AS n FROM posts WHERE author_industry = 'team' AND status != 'deleted' GROUP BY lounge",
  ).all<{ lounge: string; id: number; n: number }>();
  // '뜨는 이야기' 후보는 제목으로 올렸는지 확인해요
  const titles = await c.env.DB.prepare("SELECT id, title FROM posts WHERE author_industry = 'team' AND status != 'deleted' ORDER BY id DESC LIMIT 500").all<{ id: number; title: string }>();
  return c.json({ items: results, titles: titles.results });
});

r.get("/verifications", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT v.id, v.kind, v.method, v.status, v.payload, v.doc_type, v.doc_key IS NOT NULL AS has_doc, v.created_at, u.email
     FROM verifications v JOIN users u ON u.id = v.user_id
     WHERE v.status = 'pending' AND v.method = 'doc' ORDER BY v.id ASC LIMIT 100`,
  ).all<{ payload: string }>();
  return c.json({ items: results.map((x) => ({ ...x, payload: JSON.parse(x.payload) })) });
});

// 서류 보기. 브라우저에 남지 않도록 캐시하지 않습니다.
r.get("/verifications/:id/doc", async (c) => {
  const v = await c.env.DB.prepare("SELECT doc_key, doc_type FROM verifications WHERE id = ? AND status = 'pending'")
    .bind(Number(c.req.param("id")))
    .first<{ doc_key: string | null; doc_type: string }>();
  if (!v?.doc_key) fail(404, "not_found", "서류가 없어요 (이미 확인이 끝나 지웠을 수 있어요)");
  const obj = await c.env.DOCS.get(v!.doc_key!);
  if (!obj) fail(404, "not_found", "서류 파일이 없어요");
  return new Response(obj!.body, {
    headers: { "Content-Type": v!.doc_type, "Cache-Control": "no-store", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" },
  });
});

async function closeVerification(c: C, id: number, status: "approved" | "rejected", reason: string | null) {
  const v = await c.env.DB.prepare("SELECT id, user_id, kind, payload, doc_key FROM verifications WHERE id = ? AND status = 'pending'")
    .bind(id)
    .first<{ id: number; user_id: number; kind: string; payload: string; doc_key: string | null }>();
  if (!v) fail(404, "not_found", "확인할 신청이 없어요");
  // 확인이 끝나면 서류는 바로 지웁니다 (승인·반려 모두)
  if (v!.doc_key) await c.env.DOCS.delete(v!.doc_key);
  await c.env.DB.prepare(
    `UPDATE verifications SET status = ?, reject_reason = ?, reviewer_id = ?, reviewed_at = datetime('now'),
       doc_key = NULL, doc_deleted_at = datetime('now') WHERE id = ?`,
  )
    .bind(status, reason, c.get("user")!.id, id)
    .run();
  return { ...v!, payload: JSON.parse(v!.payload) as Record<string, string> };
}

r.post("/verifications/:id/approve", async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body(c);
  const v = await closeVerification(c, id, "approved", null);
  const p = v.payload;
  if (v.kind === "lounge") {
    // 운영자가 서류를 보고 업종·연차를 고칠 수 있습니다
    const industry = b.industry ? oneOf(b.industry, INDUSTRIES, "업종") : p.industry;
    const years = b.years ? oneOf(b.years, YEARS_BANDS, "연차") : p.years;
    await c.env.DB.prepare("UPDATE users SET lounge_industry = ?, lounge_years = ?, lounge_verified_at = datetime('now') WHERE id = ?")
      .bind(industry, years, v.user_id)
      .run();
  } else if (v.kind === "broker") {
    await c.env.DB.prepare(
      `UPDATE users SET broker_verified_at = datetime('now'), broker_office = ?, broker_reg_no = ?, broker_name = ?,
         broker_phone = ?, broker_address = ? WHERE id = ?`,
    )
      .bind(p.office, p.regNo, p.name, p.phone, p.address, v.user_id)
      .run();
  } else if (v.kind === "owner") {
    // 운영자가 등기부를 보고 소재지를 고쳐 적을 수 있습니다 (매물 검수 때 이 주소와 비교)
    const property = b.property ? str(b.property, 120) : p.property;
    await c.env.DB.prepare("UPDATE users SET owner_verified_at = datetime('now'), owner_name = ?, owner_phone = ?, owner_property = ? WHERE id = ?")
      .bind(p.name, p.phone, property, v.user_id)
      .run();
  } else if (v.kind === "recruiter") {
    await c.env.DB.prepare("UPDATE users SET recruiter_verified_at = datetime('now'), recruiter_company = ?, recruiter_biz_no = ? WHERE id = ?")
      .bind(p.company, p.bizNo, v.user_id)
      .run();
  }
  // 라운지 인증은 승인 후 업종·연차 말고는 남기지 않습니다
  if (v.kind === "lounge") await c.env.DB.prepare("UPDATE verifications SET payload = '{}' WHERE id = ?").bind(id).run();
  await audit(c, "verification_approve", `verification:${id}`, v.kind);
  c.executionCtx.waitUntil(notifyVerify(c.env, v.user_id, v.kind, true, null));
  return c.json({ ok: true });
});

r.post("/verifications/:id/reject", async (c) => {
  const id = Number(c.req.param("id"));
  const reason = str((await body(c)).reason, 200, { required: true, name: "반려 사유" });
  const v = await closeVerification(c, id, "rejected", reason);
  if (v.kind === "lounge") await c.env.DB.prepare("UPDATE verifications SET payload = '{}' WHERE id = ?").bind(id).run();
  await audit(c, "verification_reject", `verification:${id}`, reason);
  c.executionCtx.waitUntil(notifyVerify(c.env, v.user_id, v.kind, false, reason));
  return c.json({ ok: true });
});

// ── 건물주 직접 매물 검수: 인증한 부동산과 같은 매물인지 확인 후 공개 ──
r.get("/listings/review", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l.id, l.title, l.address, l.property_type, l.deal_type, l.price, l.monthly_rent, l.land_area, l.floor_area, l.created_at,
       u.email, u.owner_name, u.owner_property
     FROM listings l JOIN users u ON u.id = l.broker_id WHERE l.status = 'review' ORDER BY l.id ASC LIMIT 100`,
  ).all();
  return c.json({ items: results });
});

r.post("/listings/:id/review", async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body(c);
  const decision = oneOf(b.decision, ["approve", "reject"] as const, "결정");
  const reason = decision === "reject" ? str(b.reason, 200, { required: true, name: "반려 사유" }) : null;
  const res = await c.env.DB.prepare(
    "UPDATE listings SET status = ?, review_note = ?, updated_at = datetime('now') WHERE id = ? AND status = 'review'",
  )
    .bind(decision === "approve" ? "active" : "rejected", reason, id)
    .run();
  if (!res.meta.changes) fail(404, "not_found", "검수할 매물이 없어요");
  // 건물주 매물: 이벤트 기간(한국 날짜)에 올린 매물이 공개 승인되면 얼리버드 확정
  if (decision === "approve") {
    await c.env.DB.prepare(
      `UPDATE users SET early_bird_at = datetime('now') WHERE early_bird_at IS NULL AND id =
         (SELECT broker_id FROM listings WHERE id = ? AND date(created_at, '+9 hours') BETWEEN ? AND ?)`,
    )
      .bind(id, PROMO.start, PROMO.end)
      .run();
  }
  await audit(c, `listing_review_${decision}`, `listing:${id}`, reason ?? undefined);
  return c.json({ ok: true });
});

// ── 전속 표시 확인: 전속중개계약서와 등기부를 대조해 승인하면 매물에 '전속'이 계약 만료일까지 붙어요. 서류는 처리 즉시 삭제 ──
r.get("/exclusive", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT e.id, e.listing_id, e.contract_start, e.contract_end, e.created_at, l.title, l.address,
       u.broker_office, u.broker_name, u.broker_reg_no, u.email
     FROM exclusive_claims e JOIN listings l ON l.id = e.listing_id JOIN users u ON u.id = e.user_id
     WHERE e.status = 'pending' ORDER BY e.id ASC LIMIT 100`,
  ).all();
  return c.json({ items: results });
});

r.get("/exclusive/:id/:doc", async (c) => {
  const id = Number(c.req.param("id"));
  const doc = oneOf(c.req.param("doc"), ["contract", "registry"] as const, "서류");
  const e = await c.env.DB.prepare(`SELECT ${doc}_key AS k, ${doc}_type AS t FROM exclusive_claims WHERE id = ? AND status = 'pending'`)
    .bind(id)
    .first<{ k: string | null; t: string }>();
  if (!e?.k) fail(404, "not_found", "서류가 없어요 (이미 확인이 끝나 지웠을 수 있어요)");
  const obj = await c.env.DOCS.get(e!.k!);
  if (!obj) fail(404, "not_found", "서류 파일을 찾을 수 없어요");
  return new Response(obj!.body, {
    headers: {
      "Content-Type": e!.t,
      "Cache-Control": "no-store",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
});

r.post("/exclusive/:id/:decision", async (c) => {
  const id = Number(c.req.param("id"));
  const decision = oneOf(c.req.param("decision"), ["approve", "reject"] as const, "결정");
  const b = await body(c);
  const reason = decision === "reject" ? str(b.reason, 200, { required: true, name: "반려 사유" }) : null;
  const e = await c.env.DB.prepare("SELECT id, listing_id, contract_end, contract_key, registry_key FROM exclusive_claims WHERE id = ? AND status = 'pending'")
    .bind(id)
    .first<{ id: number; listing_id: number; contract_end: string; contract_key: string | null; registry_key: string | null }>();
  if (!e) fail(404, "not_found", "확인할 신청이 없어요");
  if (decision === "approve" && e!.contract_end < kstToday()) fail(400, "expired", "유효기간이 이미 끝난 계약이라 승인할 수 없어요. 반려해 주세요");
  for (const k of [e!.contract_key, e!.registry_key]) if (k) await c.env.DOCS.delete(k);
  const stmts = [
    c.env.DB.prepare(
      `UPDATE exclusive_claims SET status = ?, reject_reason = ?, reviewer_id = ?, reviewed_at = datetime('now'),
         contract_key = NULL, registry_key = NULL, doc_deleted_at = datetime('now') WHERE id = ?`,
    ).bind(decision === "approve" ? "approved" : "rejected", reason, c.get("user")!.id, id),
  ];
  if (decision === "approve") stmts.push(c.env.DB.prepare("UPDATE listings SET exclusive_until = ? WHERE id = ?").bind(e!.contract_end, e!.listing_id));
  await c.env.DB.batch(stmts);
  await audit(c, `exclusive_${decision}`, `listing:${e!.listing_id}`, reason ?? undefined);
  return c.json({ ok: true });
});

// ── 신고 처리 ──
const TABLE: Record<string, string> = { listing: "listings", post: "posts", comment: "comments", job: "jobs", chat: "chat_messages", group: "chat_groups" };
const AUTHOR: Record<string, string> = { listing: "broker_id", post: "user_id", comment: "user_id", job: "company_id", chat: "user_id", group: "owner_id" };

// 최근 1년 처분 횟수 (해제는 빼고). 1년이 지나면 횟수에서 빠져요
async function strikes(c: C, userId: number) {
  const row = await c.env.DB.prepare(
    "SELECT COUNT(*) n FROM sanctions WHERE user_id = ? AND level != 'lift' AND created_at > datetime('now', '-1 year')",
  )
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// 작성자 제재: 경고는 기록만, 기간 제한은 지금 남은 제한보다 길 때만 늘려요
async function sanction(c: C, userId: number, level: string, reason: string, target: string) {
  const lv = SANCTION_LEVELS.find((x) => x.id === level);
  if (!lv) fail(400, "bad_level", "제재 단계를 골라 주세요");
  const until = lv!.days === null ? PERMANENT_UNTIL : lv!.days ? new Date(Date.now() + lv!.days * 86400e3).toISOString().replace("T", " ").slice(0, 19) : null;
  await c.env.DB.prepare("INSERT INTO sanctions (user_id, level, reason, target, until, admin_id) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(userId, lv!.id, reason, target, until, c.get("user")!.id)
    .run();
  if (until) {
    await c.env.DB.prepare("UPDATE users SET restricted_until = ? WHERE id = ? AND (restricted_until IS NULL OR restricted_until < ?)")
      .bind(until, userId, until)
      .run();
  }
  await audit(c, `sanction_${lv!.id}`, `user:${userId}`, `${target} ${reason}`);
}

// 권리침해 신고를 맨 위로 (임시조치 대상이라 24시간 안에 확인)
r.get("/reports", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT target_type, target_id, COUNT(*) AS n, GROUP_CONCAT(reason) AS reasons, MIN(created_at) AS first_at,
       GROUP_CONCAT(CASE WHEN detail != '' THEN detail END, ' / ') AS details,
       GROUP_CONCAT(CASE WHEN contact != '' THEN contact END, ', ') AS contacts
     FROM reports WHERE status = 'open' GROUP BY target_type, target_id
     ORDER BY MAX(reason = 'rights') DESC, first_at ASC LIMIT 100`,
  ).all<{ target_type: string; target_id: number }>();
  const items = await Promise.all(
    results.map(async (x) => {
      const t = TABLE[x.target_type];
      const col = x.target_type === "comment" || x.target_type === "chat" ? "substr(body, 1, 200)" : x.target_type === "group" ? "name" : "title";
      const row = await c.env.DB.prepare(
        `SELECT ${col} AS summary, status, ${AUTHOR[x.target_type]} AS author_id${x.target_type === "comment" ? ", post_id" : x.target_type === "chat" ? ", room, (SELECT code FROM chat_groups WHERE 'g' || chat_groups.id = room) AS gcode" : x.target_type === "group" ? ", code AS gcode" : ""} FROM ${t} WHERE id = ?`,
      )
        .bind(x.target_id)
        .first<{ author_id: number }>();
      const n = row ? await strikes(c, row.author_id) : 0;
      return { ...x, target: row, strikes: n, suggest: suggestSanction(n) };
    }),
  );
  return c.json({ items });
});

// action: hide(비공개 유지·전환) | restore(다시 공개) | dismiss(신고 기각, 상태 그대로)
r.post("/reports/resolve", async (c) => {
  const b = await body(c);
  const type = oneOf(b.target_type, ["listing", "post", "comment", "job", "chat", "group"] as const, "대상");
  const id = Number(b.target_id);
  const action = oneOf(b.action, ["hide", "restore", "dismiss"] as const, "처리");
  const t = TABLE[type];
  // 삭제·비공개와 함께 작성자에게 경고·이용 제한을 줄 수 있어요 (운영정책의 제재 단계)
  if (action === "hide" && b.sanction) {
    const reason = str(b.reason, 200, { required: true, name: "제재 사유" });
    const row = await c.env.DB.prepare(`SELECT ${AUTHOR[type]} AS author_id FROM ${t} WHERE id = ?`).bind(id).first<{ author_id: number }>();
    if (!row) fail(404, "not_found", "대상을 찾을 수 없어요");
    const author = await c.env.DB.prepare("SELECT role FROM users WHERE id = ?").bind(row!.author_id).first<{ role: string }>();
    if (author?.role !== "admin") await sanction(c, row!.author_id, String(b.sanction), reason, `${type}:${id}`);
  }
  if (action === "hide") {
    const hiddenStatus = type === "post" || type === "comment" || type === "chat" || type === "group" ? "removed" : "hidden";
    await c.env.DB.prepare(`UPDATE ${t} SET status = ? WHERE id = ?`).bind(hiddenStatus, id).run();
    if (type === "chat") {
      const m = await c.env.DB.prepare("SELECT room FROM chat_messages WHERE id = ?").bind(id).first<{ room: string }>();
      if (m) await chatBroadcast(c.env, m.room, { t: "del", id });
      await dropRoomsCache(c);
    }
    if (type === "group") await chatKick(c.env, `g${id}`, { all: true, message: "운영정책에 따라 모임이 닫혔어요" });
  } else if (action === "restore") {
    const visible = type === "listing" ? "active" : type === "job" ? "open" : "visible";
    await c.env.DB.prepare(`UPDATE ${t} SET status = ? WHERE id = ?`).bind(visible, id).run();
  }
  await c.env.DB.prepare(
    "UPDATE reports SET status = ?, resolved_at = datetime('now'), resolver_id = ? WHERE target_type = ? AND target_id = ? AND status = 'open'",
  )
    .bind(action === "dismiss" || action === "restore" ? "dismissed" : "accepted", c.get("user")!.id, type, id)
    .run();
  await audit(c, `report_${action}`, `${type}:${id}`);
  return c.json({ ok: true });
});

// ── 이용 제한 중인 회원 (소명이 받아들여지면 해제) ──
r.get("/restricted", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.restricted_until,
       (SELECT reason FROM sanctions s WHERE s.user_id = u.id AND s.level != 'lift' ORDER BY s.id DESC LIMIT 1) AS reason
     FROM users u WHERE u.restricted_until > ? AND u.deleted_at IS NULL ORDER BY u.restricted_until DESC LIMIT 100`,
  )
    .bind(sqlNow())
    .all();
  return c.json({ items: results });
});
r.post("/users/:id/lift", async (c) => {
  const id = Number(c.req.param("id"));
  const reason = str((await body(c)).reason, 200, { name: "해제 사유" }) || "소명 확인";
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET restricted_until = NULL WHERE id = ?").bind(id),
    c.env.DB.prepare("INSERT INTO sanctions (user_id, level, reason, admin_id) VALUES (?, 'lift', ?, ?)").bind(id, reason, c.get("user")!.id),
  ]);
  await audit(c, "sanction_lift", `user:${id}`, reason);
  return c.json({ ok: true });
});

// ── 임시조치 이의 제기 ──
r.get("/objections", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.target_type, o.target_id, o.body, o.created_at, p.title, substr(p.body, 1, 300) AS post_body
     FROM objections o LEFT JOIN posts p ON o.target_type = 'post' AND p.id = o.target_id
     WHERE o.status = 'open' ORDER BY o.id ASC`,
  ).all();
  return c.json({ items: results });
});

r.post("/objections/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const decision = oneOf((await body(c)).decision, ["restore", "keep_hidden"] as const, "결정");
  const o = await c.env.DB.prepare("SELECT target_type, target_id FROM objections WHERE id = ? AND status = 'open'")
    .bind(id)
    .first<{ target_type: string; target_id: number }>();
  if (!o) fail(404, "not_found", "처리할 이의가 없어요");
  if (decision === "restore") {
    await c.env.DB.prepare(`UPDATE ${TABLE[o!.target_type]} SET status = 'visible', hidden_at = NULL WHERE id = ?`).bind(o!.target_id).run();
    await c.env.DB.prepare(
      "UPDATE reports SET status = 'dismissed', resolved_at = datetime('now') WHERE target_type = ? AND target_id = ? AND status = 'open'",
    )
      .bind(o!.target_type, o!.target_id)
      .run();
  }
  await c.env.DB.prepare("UPDATE objections SET status = ?, resolved_at = datetime('now') WHERE id = ?")
    .bind(decision === "restore" ? "restored" : "kept_hidden", id)
    .run();
  await audit(c, `objection_${decision}`, `${o!.target_type}:${o!.target_id}`);
  return c.json({ ok: true });
});

export default r;
