import { Hono } from "hono";
import { csvCell, fmtRrn, maskRrn, normRrn } from "../../shared/normalize";
import { decryptRrn, encryptRrn, requireFinance } from "../lib/finance";
import { type AppEnv, type C, audit, auditStmt, body, fail, idParam } from "../lib/util";

// 기부금영수증: 연도별 성도 합계 → 발급(일련번호) → 인쇄. 발급한 영수증은 그때 이름·주소·금액을 그대로 남기고,
// 금액이 바뀌어 다시 발급하면 새 번호를 주고 예전 것에 '다시 발급됨' 표시를 합니다.
const r = new Hono<AppEnv>();

const year = (v: unknown) => {
  const y = Number(v);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : fail(400, "bad_year", "연도가 올바르지 않아요");
};
const span = (y: number) => [`${y}-01-01`, `${y}-12-31`];

async function ownMember(c: C, churchId: number, id: number) {
  const m = await c.env.DB.prepare("SELECT id FROM members WHERE id = ? AND church_id = ?").bind(id, churchId).first();
  if (!m) fail(404, "not_found", "찾을 수 없어요");
}

// 연도별 대상: 그해 헌금이 있거나 영수증을 받은 성도
r.get("/", async (c) => {
  const u = await requireFinance(c);
  const y = year(c.req.query("year"));
  const [from, to] = span(y);
  const { results } = await c.env.DB.prepare(
    `SELECT m.id, m.name, m.birth, m.address, x.rrn_masked,
       (SELECT COALESCE(SUM(o.amount), 0) FROM offerings o WHERE o.church_id = ?1 AND o.member_id = m.id AND o.canceled_at IS NULL AND o.date BETWEEN ?2 AND ?3) AS total,
       rc.id AS receipt_id, rc.serial, rc.amount AS receipt_amount, rc.issued_at,
       (SELECT COUNT(*) FROM receipts p WHERE p.church_id = ?1 AND p.member_id = m.id AND p.year = ?4) AS issued_count
     FROM members m
     LEFT JOIN member_rrn x ON x.member_id = m.id AND x.church_id = ?1
     LEFT JOIN receipts rc ON rc.church_id = ?1 AND rc.member_id = m.id AND rc.year = ?4 AND rc.replaced_by IS NULL
     WHERE m.church_id = ?1 AND (rc.id IS NOT NULL OR EXISTS (
       SELECT 1 FROM offerings o WHERE o.church_id = ?1 AND o.member_id = m.id AND o.canceled_at IS NULL AND o.date BETWEEN ?2 AND ?3))
     ORDER BY m.name, m.id`,
  )
    .bind(u.church_id, from, to, y)
    .all();
  const anon = await c.env.DB.prepare(
    "SELECT COALESCE(SUM(amount), 0) AS total FROM offerings WHERE church_id = ? AND member_id IS NULL AND canceled_at IS NULL AND date BETWEEN ? AND ?",
  )
    .bind(u.church_id, from, to)
    .first<{ total: number }>();
  return c.json({ items: results, anonymous: anon?.total ?? 0 });
});

// 주민등록번호 넣기·지우기 (영수증을 원하는 성도만). 접속 기록에 번호는 남기지 않습니다.
r.put("/rrn/:memberId", async (c) => {
  const u = await requireFinance(c);
  const id = idParam(c.req.param("memberId"));
  await ownMember(c, u.church_id, id);
  const rrn = normRrn(String((await body(c)).rrn ?? "")) ?? fail(400, "bad_rrn", "주민등록번호 13자리를 확인해 주세요");
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO member_rrn (member_id, church_id, rrn_enc, rrn_masked) VALUES (?, ?, ?, ?)
       ON CONFLICT(member_id) DO UPDATE SET rrn_enc = excluded.rrn_enc, rrn_masked = excluded.rrn_masked, updated_at = datetime('now')`,
    ).bind(id, u.church_id, await encryptRrn(c, u.church_id, id, rrn), maskRrn(rrn)),
    auditStmt(c, u, "rrn.set", id),
  ]);
  return c.json({ masked: maskRrn(rrn) });
});

r.delete("/rrn/:memberId", async (c) => {
  const u = await requireFinance(c);
  const id = idParam(c.req.param("memberId"));
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM member_rrn WHERE member_id = ? AND church_id = ?").bind(id, u.church_id),
    auditStmt(c, u, "rrn.delete", id),
  ]);
  return c.json({ ok: true });
});

// 발급: 아직 영수증이 없거나 금액이 바뀐 성도에게 새 일련번호로 발급. memberId 를 주면 그 성도만.
r.post("/issue", async (c) => {
  const u = await requireFinance(c);
  const b = await body(c);
  const y = year(b.year);
  const one = b.memberId == null ? null : idParam(String(b.memberId));
  const church = await c.env.DB.prepare("SELECT biz_no FROM churches WHERE id = ?").bind(u.church_id).first<{ biz_no: string | null }>();
  if (!church?.biz_no) fail(400, "no_biz_no", "교회 고유번호(사업자등록번호)를 먼저 넣어 주세요");
  const [from, to] = span(y);
  const latest = "(SELECT MAX(n.id) FROM receipts n WHERE n.church_id = receipts.church_id AND n.member_id = receipts.member_id AND n.year = receipts.year)";
  const [ins] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO receipts (church_id, member_id, year, serial, donor_name, donor_address, amount, issued_by)
       SELECT ?1, t.member_id, ?2,
         printf('%d-%04d', ?2, (SELECT COALESCE(MAX(CAST(substr(serial, 6) AS INTEGER)), 0) FROM receipts WHERE church_id = ?1 AND year = ?2)
           + ROW_NUMBER() OVER (ORDER BY m.name, m.id)),
         m.name, m.address, t.total, ?3
       FROM (SELECT member_id, SUM(amount) AS total FROM offerings
             WHERE church_id = ?1 AND member_id IS NOT NULL AND canceled_at IS NULL AND date BETWEEN ?4 AND ?5 GROUP BY member_id) t
       JOIN members m ON m.id = t.member_id AND m.church_id = ?1
       WHERE (?6 IS NULL OR t.member_id = ?6)
         AND NOT EXISTS (SELECT 1 FROM receipts p WHERE p.church_id = ?1 AND p.year = ?2 AND p.member_id = t.member_id AND p.replaced_by IS NULL AND p.amount = t.total)`,
    ).bind(u.church_id, y, u.id, from, to, one),
    c.env.DB.prepare(`UPDATE receipts SET replaced_by = ${latest} WHERE church_id = ? AND year = ? AND replaced_by IS NULL AND id < ${latest}`).bind(u.church_id, y),
  ]);
  const n = ins.meta.changes ?? 0;
  if (n) await audit(c, u, "receipt.issue", y, `${n}건`);
  return c.json({ issued: n });
});

type Rc = { id: number; member_id: number | null; year: number; serial: string; donor_name: string; donor_address: string | null; amount: number; issued_at: string; replaced_by: number | null; rrn_enc: string | null };

// 인쇄용: id 하나, 또는 그해 현재 영수증 전부. 주민등록번호는 여기서만 풀어서 보냅니다.
r.get("/print", async (c) => {
  const u = await requireFinance(c);
  const id = c.req.query("id");
  const sel = `SELECT rc.id, rc.member_id, rc.year, rc.serial, rc.donor_name, rc.donor_address, rc.amount, rc.issued_at, rc.replaced_by, x.rrn_enc
     FROM receipts rc LEFT JOIN member_rrn x ON x.member_id = rc.member_id AND x.church_id = rc.church_id WHERE rc.church_id = ?`;
  const { results } = id
    ? await c.env.DB.prepare(`${sel} AND rc.id = ?`).bind(u.church_id, idParam(id)).all<Rc>()
    : await c.env.DB.prepare(`${sel} AND rc.year = ? AND rc.replaced_by IS NULL ORDER BY rc.serial`).bind(u.church_id, year(c.req.query("year"))).all<Rc>();
  if (id && !results.length) fail(404, "not_found", "찾을 수 없어요");
  const church = await c.env.DB.prepare("SELECT name, biz_no, address, rep_name FROM churches WHERE id = ?").bind(u.church_id).first();
  const items = [];
  for (const { rrn_enc, ...rc } of results) {
    items.push({ ...rc, rrn: rrn_enc && rc.member_id ? fmtRrn(await decryptRrn(c, u.church_id, rc.member_id, rrn_enc)) : null });
  }
  await audit(c, u, "receipt.print", id ?? c.req.query("year"), `${items.length}건`);
  return c.json({ church, items });
});

// 발급명세 (세법상 5년 보관). 주민등록번호가 들어 있어 내려받기는 접속 기록에 남깁니다.
// shortcut: 홈택스 제출용 전자파일(발급합계표·연말정산 간소화) 형식이 아니라 보관용 CSV, 국세청 형식 확인 뒤 추가
r.get("/export.csv", async (c) => {
  const u = await requireFinance(c);
  const y = year(c.req.query("year"));
  const { results } = await c.env.DB.prepare(
    `SELECT rc.*, x.rrn_enc, n.serial AS new_serial FROM receipts rc
     LEFT JOIN member_rrn x ON x.member_id = rc.member_id AND x.church_id = rc.church_id
     LEFT JOIN receipts n ON n.id = rc.replaced_by
     WHERE rc.church_id = ? AND rc.year = ? ORDER BY rc.serial`,
  )
    .bind(u.church_id, y)
    .all<Rc & { new_serial: string | null }>();
  const lines = [["일련번호", "발급일", "성명", "주민등록번호", "주소", "기부금액", "비고"]];
  for (const rc of results) {
    const rrn = rc.rrn_enc && rc.member_id ? fmtRrn(await decryptRrn(c, u.church_id, rc.member_id, rc.rrn_enc)) : "";
    lines.push([rc.serial, rc.issued_at.slice(0, 10), rc.donor_name, rrn, rc.donor_address ?? "", String(rc.amount), rc.new_serial ? `${rc.new_serial}로 다시 발급` : ""]);
  }
  await audit(c, u, "receipt.export", y, `${results.length}건`);
  return new Response("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="receipts-${y}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});

export default r;
