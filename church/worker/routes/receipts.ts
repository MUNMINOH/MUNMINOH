import { Hono } from "hono";
import { RECEIPT, RRN_VIA } from "../../shared/constants";
import { csvCell, fmtRrn, maskRrn, normRrn } from "../../shared/normalize";
import { decryptRrn, encryptRrn, requireFinance } from "../lib/finance";
import { type AppEnv, type C, audit, auditStmt, body, fail, idParam } from "../lib/util";

// 기부금영수증: 연도별 성도 합계 → 발급(일련번호) → 인쇄. 영수증에는 발급 당시 기부자·교회 정보·금액·주민번호를 그대로 남깁니다.
// 금액이나 주민번호가 바뀌면 새 번호로 다시 발급하고(예전 것은 replaced_by), 헌금이 모두 취소되면 무효(voided_at)로 합니다.
// '지금 영수증' = replaced_by IS NULL AND voided_at IS NULL
const r = new Hono<AppEnv>();
const CURRENT = "replaced_by IS NULL AND voided_at IS NULL";

const year = (v: unknown) => {
  const y = Number(v);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : fail(400, "bad_year", "연도가 올바르지 않아요");
};
const span = (y: number) => [`${y}-01-01`, `${y}-12-31`];

// 연도별 대상: 그해 헌금이 있거나 지금 영수증이 있는 성도. needs: 새로 발급·다시 발급·무효 처리가 필요함
r.get("/", async (c) => {
  const u = await requireFinance(c);
  const y = year(c.req.query("year"));
  const [from, to] = span(y);
  const { results } = await c.env.DB.prepare(
    `SELECT q.*, CASE WHEN q.receipt_id IS NULL THEN q.total > 0 ELSE q.receipt_amount != q.total OR q.rrn_changed END AS needs FROM (
     SELECT m.id, m.name, m.birth, x.rrn_masked, x.requested_via,
       (SELECT COALESCE(SUM(o.amount), 0) FROM offerings o WHERE o.church_id = ?1 AND o.member_id = m.id AND o.canceled_at IS NULL AND o.date BETWEEN ?2 AND ?3) AS total,
       rc.id AS receipt_id, rc.serial, rc.amount AS receipt_amount, rc.issued_at, (rc.id IS NOT NULL AND rc.rrn_enc IS NOT x.rrn_enc) AS rrn_changed,
       (SELECT COUNT(*) FROM receipts p WHERE p.church_id = ?1 AND p.member_id = m.id AND p.year = ?4) AS issued_count
     FROM members m
     LEFT JOIN member_rrn x ON x.member_id = m.id AND x.church_id = ?1
     LEFT JOIN receipts rc ON rc.church_id = ?1 AND rc.member_id = m.id AND rc.year = ?4 AND rc.replaced_by IS NULL AND rc.voided_at IS NULL
     WHERE m.church_id = ?1 AND (rc.id IS NOT NULL OR EXISTS (
       SELECT 1 FROM offerings o WHERE o.church_id = ?1 AND o.member_id = m.id AND o.canceled_at IS NULL AND o.date BETWEEN ?2 AND ?3))
     ) q ORDER BY q.name, q.id`,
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

// 주민등록번호 넣기·지우기. 본인이 영수증을 신청했을 때만, 신청 방법을 함께 남깁니다 (개인정보보호법 제24조의2: 소득세법상 영수증·발급명세).
// 접속 기록에 번호는 남기지 않습니다.
r.put("/rrn/:memberId", async (c) => {
  const u = await requireFinance(c);
  const id = idParam(c.req.param("memberId"));
  if (!(await c.env.DB.prepare("SELECT 1 FROM members WHERE id = ? AND church_id = ?").bind(id, u.church_id).first())) fail(404, "not_found", "찾을 수 없어요");
  const b = await body(c);
  const rrn = normRrn(String(b.rrn ?? "")) ?? fail(400, "bad_rrn", "주민등록번호 13자리를 확인해 주세요");
  const via = (RRN_VIA as readonly string[]).includes(String(b.via)) ? String(b.via) : fail(400, "bad_via", "본인이 어떻게 신청했는지 골라 주세요");
  const old = await c.env.DB.prepare("SELECT rrn_enc FROM member_rrn WHERE member_id = ? AND church_id = ?").bind(id, u.church_id).first<{ rrn_enc: string }>();
  // 같은 번호를 다시 넣으면 암호문을 바꾸지 않음 (영수증을 괜히 다시 발급하지 않게)
  const enc = old && (await decryptRrn(c, u.church_id, id, old.rrn_enc)) === rrn ? old.rrn_enc : await encryptRrn(c, u.church_id, id, rrn);
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO member_rrn (member_id, church_id, rrn_enc, rrn_masked, requested_via) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(member_id) DO UPDATE SET rrn_enc = excluded.rrn_enc, rrn_masked = excluded.rrn_masked, requested_via = excluded.requested_via,
         requested_at = datetime('now'), updated_at = datetime('now')`,
    ).bind(id, u.church_id, enc, maskRrn(rrn), via),
    auditStmt(c, u, "rrn.set", id, via),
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

// 발급: 영수증이 없거나 금액·주민번호가 바뀐 성도에게 새 일련번호로 발급하고, 헌금이 0원이 된 성도의 영수증은 무효로.
// memberId 를 주면 그 성도만. D1 batch 는 한 트랜잭션이라 일련번호가 겹치지 않습니다 (UNIQUE 로도 막음).
r.post("/issue", async (c) => {
  const u = await requireFinance(c);
  const b = await body(c);
  const y = year(b.year);
  const one = b.memberId == null ? null : idParam(String(b.memberId));
  const church = await c.env.DB.prepare("SELECT biz_no FROM churches WHERE id = ?").bind(u.church_id).first<{ biz_no: string | null }>();
  if (!church?.biz_no) fail(400, "no_biz_no", "교회 고유번호(사업자등록번호)를 먼저 넣어 주세요");
  const [from, to] = span(y);
  const latest = "(SELECT MAX(n.id) FROM receipts n WHERE n.church_id = receipts.church_id AND n.member_id = receipts.member_id AND n.year = receipts.year)";
  const [ins, , voided] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO receipts (church_id, member_id, year, serial, donor_name, donor_address, rrn_enc, amount,
         church_name, church_biz_no, church_address, church_rep, basis, issued_by)
       SELECT ?1, t.member_id, ?2,
         printf('%d-%04d', ?2, (SELECT COALESCE(MAX(CAST(substr(serial, 6) AS INTEGER)), 0) FROM receipts WHERE church_id = ?1 AND year = ?2)
           + ROW_NUMBER() OVER (ORDER BY m.name, m.id)),
         m.name, m.address, x.rrn_enc, t.total, ch.name, ch.biz_no, ch.address, ch.rep_name, COALESCE(ch.basis, ?7), ?3
       FROM (SELECT member_id, SUM(amount) AS total FROM offerings
             WHERE church_id = ?1 AND member_id IS NOT NULL AND canceled_at IS NULL AND date BETWEEN ?4 AND ?5 GROUP BY member_id) t
       JOIN members m ON m.id = t.member_id AND m.church_id = ?1
       JOIN churches ch ON ch.id = ?1
       LEFT JOIN member_rrn x ON x.member_id = t.member_id AND x.church_id = ?1
       WHERE (?6 IS NULL OR t.member_id = ?6)
         AND NOT EXISTS (SELECT 1 FROM receipts p WHERE p.church_id = ?1 AND p.year = ?2 AND p.member_id = t.member_id
                         AND p.replaced_by IS NULL AND p.voided_at IS NULL AND p.amount = t.total AND p.rrn_enc IS x.rrn_enc)`,
    ).bind(u.church_id, y, u.id, from, to, one, RECEIPT.basis),
    c.env.DB.prepare(`UPDATE receipts SET replaced_by = ${latest} WHERE church_id = ? AND year = ? AND ${CURRENT} AND id < ${latest}`).bind(u.church_id, y),
    c.env.DB.prepare(
      `UPDATE receipts SET voided_at = datetime('now', '+9 hours') WHERE church_id = ?1 AND year = ?2 AND ${CURRENT} AND (?3 IS NULL OR member_id = ?3)
       AND NOT EXISTS (SELECT 1 FROM offerings o WHERE o.church_id = ?1 AND o.member_id = receipts.member_id AND o.canceled_at IS NULL AND o.date BETWEEN ?4 AND ?5)`,
    ).bind(u.church_id, y, one, from, to),
  ]);
  const issued = ins.meta.changes ?? 0;
  const void_ = voided.meta.changes ?? 0;
  if (issued || void_) await audit(c, u, "receipt.issue", y, `발급 ${issued}건, 무효 ${void_}건`);
  return c.json({ issued, voided: void_ });
});

type Rc = {
  id: number; member_id: number; year: number; serial: string; donor_name: string; donor_address: string | null; amount: number;
  church_name: string; church_biz_no: string; church_address: string | null; church_rep: string | null; basis: string;
  issued_at: string; replaced_by: number | null; voided_at: string | null; rrn_enc: string | null;
};
const rrnOf = async (c: C, churchId: number, rc: Rc) => (rc.rrn_enc ? fmtRrn(await decryptRrn(c, churchId, rc.member_id, rc.rrn_enc)) : null);

// 인쇄용: id 하나, 또는 그해 지금 영수증 전부. 주민등록번호는 여기와 발급명세에서만 풀어서 보냅니다.
r.get("/print", async (c) => {
  const u = await requireFinance(c);
  const id = c.req.query("id");
  const { results } = id
    ? await c.env.DB.prepare("SELECT * FROM receipts WHERE church_id = ? AND id = ?").bind(u.church_id, idParam(id)).all<Rc>()
    : await c.env.DB.prepare(`SELECT * FROM receipts WHERE church_id = ? AND year = ? AND ${CURRENT} ORDER BY serial`).bind(u.church_id, year(c.req.query("year"))).all<Rc>();
  if (id && !results.length) fail(404, "not_found", "찾을 수 없어요");
  const items = [];
  for (const rc of results) {
    const { rrn_enc: _, ...rest } = rc;
    items.push({ ...rest, rrn: await rrnOf(c, u.church_id, rc) });
  }
  await audit(c, u, "receipt.print", id ?? c.req.query("year"), `${items.length}건`);
  return c.json({ items });
});

// 발급명세 (소득세법 제160조의3: 5년 보관). 주민등록번호가 들어 있어 내려받기는 접속 기록에 남깁니다.
// shortcut: 홈택스 제출용 전자파일(발급합계표·연말정산 간소화) 형식이 아니라 보관용 CSV, 국세청 형식 확인 뒤 추가
r.get("/export.csv", async (c) => {
  const u = await requireFinance(c);
  const y = year(c.req.query("year"));
  const { results } = await c.env.DB.prepare(
    "SELECT rc.*, n.serial AS new_serial FROM receipts rc LEFT JOIN receipts n ON n.id = rc.replaced_by WHERE rc.church_id = ? AND rc.year = ? ORDER BY rc.serial",
  )
    .bind(u.church_id, y)
    .all<Rc & { new_serial: string | null }>();
  const lines = [["일련번호", "발급일", "성명", "주민등록번호", "주소", "기부금액", "비고"]];
  for (const rc of results) {
    const note = rc.new_serial ? `${rc.new_serial}로 다시 발급` : rc.voided_at ? `무효 (${rc.voided_at.slice(0, 10)}, 헌금 취소)` : "";
    lines.push([rc.serial, rc.issued_at.slice(0, 10), rc.donor_name, (await rrnOf(c, u.church_id, rc)) ?? "", rc.donor_address ?? "", String(rc.amount), note]);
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
