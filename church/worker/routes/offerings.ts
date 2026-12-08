import { Hono } from "hono";
import { RECEIPT } from "../../shared/constants";
import { chosung, isChosungOnly, normDate } from "../../shared/normalize";
import { requireUser } from "../lib/auth";
import { canFinance, requireFinance } from "../lib/finance";
import { type AppEnv, audit, auditStmt, body, fail, idParam, josa, str } from "../lib/util";

// 헌금: 재정 담당만. 금액 기록은 지우지 않고 취소 표시만 남깁니다 (고칠 때는 취소하고 다시 입력).
// 접속 기록(관리자가 봄)에는 금액을 쓰지 않습니다.
const r = new Hono<AppEnv>();
const MAX_AMOUNT = 1_000_000_000;

export function ymd(v: unknown, name = "날짜"): string {
  const s = typeof v === "string" ? v : "";
  return (/^\d{4}-\d{2}-\d{2}$/.test(s) && normDate(s) === s) ? s : fail(400, "bad_date", `${josa(name, "이", "가")} 올바르지 않아요`);
}

// ── 교회 설정: 영수증에 찍을 단체 정보, 관리자도 헌금 보기 ──────────
r.get("/settings", async (c) => {
  const u = requireUser(c);
  if (u.role !== "admin" && u.role !== "finance") fail(403, "finance_only", "재정 담당만 볼 수 있어요");
  const row = await c.env.DB.prepare(
    "SELECT c.name, c.biz_no, c.address, c.rep_name, c.basis, c.admin_finance, c.admin_finance_at, w.name AS admin_finance_by FROM churches c LEFT JOIN users w ON w.id = c.admin_finance_by WHERE c.id = ?",
  )
    .bind(u.church_id)
    .first();
  return c.json({ church: row, defaultBasis: RECEIPT.basis });
});

r.patch("/settings", async (c) => {
  const u = requireUser(c);
  if (u.role !== "admin" && u.role !== "finance") fail(403, "finance_only", "재정 담당만 할 수 있어요");
  const b = await body(c);
  const sets: string[] = [];
  const binds: unknown[] = [];
  if (b.adminFinance !== undefined) {
    sets.push("admin_finance = ?", "admin_finance_by = ?", "admin_finance_at = datetime('now', '+9 hours')");
    binds.push(b.adminFinance === true ? 1 : 0, u.id);
  }
  // 단체 정보는 헌금을 볼 수 있는 사람만
  if (["bizNo", "address", "repName", "basis"].some((k) => b[k] !== undefined)) {
    if (!(await canFinance(c, u))) fail(403, "finance_only", "재정 담당만 할 수 있어요");
    if (b.bizNo !== undefined) {
      const biz = str(b.bizNo, 20, { name: "고유번호" }).replace(/\D/g, "");
      if (biz && biz.length !== 10) fail(400, "bad_biz_no", "고유번호(사업자등록번호)는 숫자 10자리예요");
      sets.push("biz_no = ?");
      binds.push(biz ? `${biz.slice(0, 3)}-${biz.slice(3, 5)}-${biz.slice(5)}` : null);
    }
    if (b.address !== undefined) sets.push("address = ?"), binds.push(str(b.address, 200, { name: "소재지" }) || null);
    if (b.repName !== undefined) sets.push("rep_name = ?"), binds.push(str(b.repName, 40, { name: "대표자" }) || null);
    if (b.basis !== undefined) sets.push("basis = ?"), binds.push(str(b.basis, 100, { name: "근거법령" }) || null); // 비면 기본값
  }
  if (!sets.length) return c.json({ ok: true });
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE churches SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, u.church_id),
    auditStmt(c, u, "finance.settings", "", sets.map((s) => s.split(" ")[0]).filter((k) => !k.startsWith("admin_finance_")).join(",")),
  ]);
  return c.json({ ok: true });
});

// ── 헌금 종류 (교회가 정함. 쓴 종류는 지우지 않고 끕니다) ──────────
r.get("/types", async (c) => {
  const u = await requireFinance(c);
  const { results } = await c.env.DB.prepare("SELECT id, name, sort, active FROM offering_types WHERE church_id = ? ORDER BY sort, id").bind(u.church_id).all();
  return c.json({ items: results });
});

r.post("/types", async (c) => {
  const u = await requireFinance(c);
  const name = str((await body(c)).name, 30, { required: true, name: "헌금 종류" });
  const row = await c.env.DB.prepare(
    "INSERT INTO offering_types (church_id, name, sort) VALUES (?1, ?2, (SELECT COALESCE(MAX(sort), 0) + 1 FROM offering_types WHERE church_id = ?1)) ON CONFLICT DO NOTHING RETURNING id",
  )
    .bind(u.church_id, name)
    .first<{ id: number }>();
  if (!row) fail(409, "duplicate", "이미 있는 헌금 종류예요");
  return c.json({ id: row!.id });
});

r.patch("/types/:id", async (c) => {
  const u = await requireFinance(c);
  const id = idParam(c.req.param("id"));
  const b = await body(c);
  const name = b.name === undefined ? null : str(b.name, 30, { required: true, name: "헌금 종류" });
  const active = b.active === undefined ? null : b.active === true ? 1 : 0;
  const res = await c.env.DB.prepare("UPDATE offering_types SET name = COALESCE(?, name), active = COALESCE(?, active) WHERE id = ? AND church_id = ?")
    .bind(name, active, id, u.church_id)
    .run()
    .catch(() => fail(409, "duplicate", "이미 있는 헌금 종류예요"));
  if (!res.meta.changes) fail(404, "not_found", "찾을 수 없어요");
  return c.json({ ok: true });
});

// ── 헌금자 찾기: 이름 / 초성 / 전화 뒷자리. 동명이인은 생년월일·구역으로 구분 ──
r.get("/donors", async (c) => {
  const u = await requireFinance(c);
  const q = (c.req.query("q") || "").replace(/\s/g, "").slice(0, 20);
  if (!q) return c.json({ items: [] });
  const [cond, val] = /^\d{4}$/.test(q)
    ? ["m.phone_tail = ?", q]
    : isChosungOnly(q)
      ? ["m.name_cho LIKE ?", `${chosung(q)}%`]
      : ["m.name LIKE ?", `${q.replace(/[%_]/g, "")}%`];
  const { results } = await c.env.DB.prepare(
    `SELECT m.id, m.name, m.birth, m.office, m.status,
       (SELECT json_group_array(mg.group_id) FROM member_groups mg JOIN groups g ON g.id = mg.group_id AND g.church_id = m.church_id WHERE mg.member_id = m.id) AS group_ids
     FROM members m WHERE m.church_id = ? AND ${cond}
     ORDER BY m.status IN ('이명','별세','제적'), m.name, m.birth LIMIT 20`,
  )
    .bind(u.church_id, val)
    .all<Record<string, unknown>>();
  return c.json({ items: results.map((x) => ({ ...x, group_ids: JSON.parse(String(x.group_ids ?? "[]")) })) });
});

// ── 하루치 헌금 목록 (입력 화면) ─────────────────────────────
r.get("/", async (c) => {
  const u = await requireFinance(c);
  const date = ymd(c.req.query("date"));
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.member_id, COALESCE(m.name, o.donor_name) AS name, m.birth, o.type_id, t.name AS type, o.amount, o.memo,
       o.created_at, w.name AS created_by, o.canceled_at, o.cancel_reason
     FROM offerings o JOIN offering_types t ON t.id = o.type_id
     LEFT JOIN members m ON m.id = o.member_id LEFT JOIN users w ON w.id = o.created_by
     WHERE o.church_id = ? AND o.date = ? ORDER BY o.id DESC`,
  )
    .bind(u.church_id, date)
    .all();
  return c.json({ items: results });
});

// 여러 건 한 번에 입력. items: [{ memberId | null(무명), donorName?, typeId, amount, memo? }]
r.post("/", async (c) => {
  const u = await requireFinance(c);
  const b = await body<{ date?: unknown; items?: unknown }>(c);
  const date = ymd(b.date);
  const items = Array.isArray(b.items) ? (b.items as Record<string, unknown>[]) : [];
  // shortcut: D1 무료 요금제는 호출당 쿼리 50개라 한 번에 40건까지, 많이 넣는 화면(엑셀 붙여넣기)을 만들면 나눠 보내기
  if (!items.length || items.length > 40) fail(400, "bad_items", "한 번에 1~40건까지 넣을 수 있어요");
  const memberIds = [...new Set(items.map((x) => x?.memberId).filter((v) => v != null).map(Number))];
  const typeIds = [...new Set(items.map((x) => Number(x?.typeId)))];
  const names = new Map<number, string>();
  if (memberIds.length) {
    const { results } = await c.env.DB.prepare("SELECT id, name FROM members WHERE church_id = ? AND id IN (SELECT value FROM json_each(?))")
      .bind(u.church_id, JSON.stringify(memberIds))
      .all<{ id: number; name: string }>();
    for (const m of results) names.set(m.id, m.name);
  }
  const { results: types } = await c.env.DB.prepare("SELECT id FROM offering_types WHERE church_id = ? AND active = 1 AND id IN (SELECT value FROM json_each(?))")
    .bind(u.church_id, JSON.stringify(typeIds))
    .all<{ id: number }>();
  const okTypes = new Set(types.map((t) => t.id));
  const stmts = items.map((x, i) => {
    const n = `${i + 1}번째 줄`;
    if (!x || typeof x !== "object") return fail(400, "bad_item", `${n}: 형식이 잘못됐어요`);
    const memberId = x.memberId == null ? null : Number(x.memberId);
    if (memberId !== null && !names.has(memberId)) fail(400, "bad_member", `${n}: 성도를 찾을 수 없어요`);
    if (!okTypes.has(Number(x.typeId))) fail(400, "bad_type", `${n}: 헌금 종류를 골라 주세요`);
    const amount = Number(x.amount);
    if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) fail(400, "bad_amount", `${n}: 금액은 1원 이상 10억 원 이하 정수로 넣어 주세요`);
    const donor = memberId !== null ? names.get(memberId)! : str(x.donorName, 40, { name: "이름" }) || null;
    return c.env.DB.prepare(
      "INSERT INTO offerings (church_id, member_id, donor_name, type_id, amount, date, memo, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    ).bind(u.church_id, memberId, donor, Number(x.typeId), amount, date, str(x.memo, 200, { name: "메모" }) || null, u.id);
  });
  const res = await c.env.DB.batch([...stmts, auditStmt(c, u, "offering.add", date, `${items.length}건`)]);
  return c.json({ ids: res.slice(0, items.length).map((x) => (x.results[0] as { id: number }).id) });
});

// 취소 (지우지 않음). 금액을 고칠 때는 취소하고 다시 넣습니다.
r.post("/:id/cancel", async (c) => {
  const u = await requireFinance(c);
  const id = idParam(c.req.param("id"));
  const reason = str((await body(c)).reason, 100, { name: "취소 사유" }) || null;
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE offerings SET canceled_at = datetime('now'), canceled_by = ?, cancel_reason = ? WHERE id = ? AND church_id = ? AND canceled_at IS NULL").bind(
      u.id, reason, id, u.church_id,
    ),
    auditStmt(c, u, "offering.cancel", id),
  ]);
  if (!res.meta.changes) fail(404, "not_found", "없거나 이미 취소된 헌금이에요");
  return c.json({ ok: true });
});

// ── 합계: 성도별 / 종류별 / 날짜(주일)별 / 달별 ─────────────────
const BY: Record<string, { key: string; label: string; join: string; order: string }> = {
  member: { key: "o.member_id", label: "COALESCE(m.name, '무명·기타') AS label, m.birth", join: "LEFT JOIN members m ON m.id = o.member_id", order: "label, k" },
  type: { key: "o.type_id", label: "t.name AS label", join: "JOIN offering_types t ON t.id = o.type_id", order: "MIN(t.sort), k" },
  date: { key: "o.date", label: "o.date AS label", join: "", order: "k" },
  month: { key: "substr(o.date, 1, 7)", label: "substr(o.date, 1, 7) AS label", join: "", order: "k" },
};

r.get("/summary", async (c) => {
  const u = await requireFinance(c);
  const from = ymd(c.req.query("from"), "시작일");
  const to = ymd(c.req.query("to"), "끝날");
  const by = Object.hasOwn(BY, c.req.query("by") || "") ? BY[c.req.query("by")!] : fail(400, "bad_by", "합계 기준을 골라 주세요");
  const { results } = await c.env.DB.prepare(
    `SELECT ${by.key} AS k, ${by.label}, COUNT(*) AS count, SUM(o.amount) AS total
     FROM offerings o ${by.join}
     WHERE o.church_id = ? AND o.canceled_at IS NULL AND o.date BETWEEN ? AND ?
     GROUP BY ${by.key} ORDER BY ${by.order}`,
  )
    .bind(u.church_id, from, to)
    .all();
  await audit(c, u, "offering.summary", `${from}~${to}`, String(c.req.query("by")));
  return c.json({ items: results });
});

export default r;
