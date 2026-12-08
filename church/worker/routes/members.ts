import { Hono } from "hono";
import { HIDDEN_STATUSES, MEMBER_FIELDS, STATUSES } from "../../shared/constants";
import { chosung, csvCell, isChosungOnly } from "../../shared/normalize";
import { requireAdmin, requireUser } from "../lib/auth";
import { cleanMember, dbValues } from "../lib/member";
import { FULL_COLS, LIMITED_COLS, SUBTREE, assertCanSee, memberScope, seesFull } from "../lib/scope";
import { type AppEnv, type C, type User, audit, auditStmt, body, fail, idParam } from "../lib/util";

const r = new Hono<AppEnv>();
const PAGE = 50;

// 검색 조건 → WHERE. q: 이름 / 초성(ㄱㅁㅅ) / 전화번호 숫자
function where(c: C, u: User) {
  const s = memberScope(u);
  const conds = [s.sql];
  const binds = [...s.binds];
  const q = (c.req.query("q") || "").trim().slice(0, 40);
  if (q) {
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 3 && digits.length === q.replace(/[\s-]/g, "").length) {
      conds.push(digits.length === 4 ? "m.phone_tail = ?" : "replace(m.phone, '-', '') LIKE ?");
      binds.push(digits.length === 4 ? digits : `%${digits}%`);
    } else if (isChosungOnly(q.replace(/\s/g, ""))) {
      conds.push("m.name_cho LIKE ?");
      binds.push(`${chosung(q.replace(/\s/g, ""))}%`);
    } else {
      conds.push("m.name LIKE ?");
      binds.push(`%${q.replace(/[%_]/g, "")}%`);
    }
  }
  const group = c.req.query("group");
  if (group) {
    if (group === "none") conds.push("NOT EXISTS (SELECT 1 FROM member_groups WHERE member_id = m.id)");
    else {
      conds.push(`m.id IN (SELECT member_id FROM member_groups WHERE group_id IN (${SUBTREE}))`);
      binds.push(Number(group) || 0, u.church_id);
    }
  }
  const status = c.req.query("status");
  if (status && (STATUSES as readonly string[]).includes(status)) {
    conds.push("m.status = ?");
    binds.push(status);
  } else if (c.req.query("all") !== "1") {
    conds.push(`m.status NOT IN (${HIDDEN_STATUSES.map(() => "?").join(",")})`);
    binds.push(...HIDDEN_STATUSES);
  }
  const office = (c.req.query("office") || "").trim().slice(0, 30);
  if (office) {
    conds.push("m.office = ?");
    binds.push(office);
  }
  return { sql: conds.join(" AND "), binds };
}

const GROUPS_COL =
  "(SELECT json_group_array(mg.group_id) FROM member_groups mg JOIN groups g ON g.id = mg.group_id AND g.church_id = m.church_id WHERE mg.member_id = m.id) AS group_ids";
const withGroups = <T extends { group_ids?: unknown }>(x: T) => ({ ...x, group_ids: JSON.parse(String(x.group_ids ?? "[]")) as number[] });

r.get("/", async (c) => {
  const u = requireUser(c);
  const w = where(c, u);
  const offset = Math.max(0, Math.min(100_000, Number(c.req.query("offset")) || 0));
  const cols = seesFull(u) ? "m.id, m.name, m.gender, m.birth, m.phone, m.office, m.status, m.relation, m.household_id" : LIMITED_COLS;
  const [list, total] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT ${cols}, ${GROUPS_COL} FROM members m WHERE ${w.sql} ORDER BY m.name, m.id LIMIT ${PAGE} OFFSET ?`).bind(...w.binds, offset),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM members m WHERE ${w.sql}`).bind(...w.binds),
  ]);
  const items = (list.results as { id: number; group_ids: string }[]).map(withGroups);
  // 목록으로 본 성도도 접속 기록에 남깁니다 (검색 조건 + 보여 준 성도 id)
  const query = new URL(c.req.url).searchParams.toString();
  await audit(c, u, "member.list", items.map((m) => m.id).join(","), query);
  return c.json({ items, total: (total.results[0] as { n: number }).n, page: PAGE });
});

// 교적 전체 내보내기 (CSV, 엑셀에서 바로 열림). 관리자만, 매번 접속 기록.
r.get("/export.csv", async (c) => {
  const u = requireAdmin(c);
  const { results } = await c.env.DB.prepare(
    `SELECT ${FULL_COLS},
       (SELECT group_concat(g.name, ' / ') FROM member_groups mg JOIN groups g ON g.id = mg.group_id AND g.church_id = m.church_id WHERE mg.member_id = m.id) AS groups
     FROM members m WHERE m.church_id = ? ORDER BY m.name, m.id`,
  )
    .bind(u.church_id)
    .all<Record<string, unknown>>();
  const head = ["교적번호", ...MEMBER_FIELDS.map((f) => f.label), "가족번호", "교구·구역"];
  const lines = [head, ...results.map((m) => [m.ext_id ?? m.id, ...MEMBER_FIELDS.map((f) => m[f.id]), m.household_id, m.groups])];
  await audit(c, u, "member.export", "", `${results.length}명`);
  return new Response("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="members-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});

r.get("/:id", async (c) => {
  const u = requireUser(c);
  const id = idParam(c.req.param("id"));
  await assertCanSee(c, u, id);
  const full = seesFull(u);
  const m = await c.env.DB.prepare(`SELECT ${full ? FULL_COLS : LIMITED_COLS}, ${GROUPS_COL} FROM members m WHERE m.id = ?`).bind(id).first<Record<string, unknown>>();
  let family: unknown[] = [];
  let history: unknown[] = [];
  if (full && m!.household_id) {
    const s = memberScope(u);
    family = (
      await c.env.DB.prepare(`SELECT m.id, m.name, m.relation, m.birth, m.status FROM members m WHERE m.household_id = ? AND m.id != ? AND ${s.sql} ORDER BY m.birth`)
        .bind(m!.household_id, id, ...s.binds)
        .all()
    ).results;
  }
  if (full) {
    history = (
      await c.env.DB.prepare(
        `SELECT h.field, h.old_value, h.new_value, h.at, u.name AS actor FROM member_history h LEFT JOIN users u ON u.id = h.actor_id
         WHERE h.member_id = ? AND h.church_id = ? ORDER BY h.id DESC LIMIT 50`,
      )
        .bind(id, u.church_id)
        .all()
    ).results;
  }
  await audit(c, u, "member.view", id);
  return c.json({ member: withGroups(m!), family, history });
});

// 그룹 id 목록 → 우리 교회 그룹만 남김
async function ownGroups(c: C, churchId: number, v: unknown): Promise<number[] | undefined> {
  if (v === undefined) return undefined;
  const ids = Array.isArray(v) ? [...new Set(v.map(Number).filter(Number.isInteger))].slice(0, 20) : [];
  if (!ids.length) return [];
  const { results } = await c.env.DB.prepare(`SELECT id FROM groups WHERE church_id = ? AND id IN (${ids.map(() => "?").join(",")})`)
    .bind(churchId, ...ids)
    .all<{ id: number }>();
  if (results.length !== ids.length) fail(400, "bad_group", "없는 교구·구역이 있어요");
  return ids;
}

// 가족 묶기: familyOf = 같은 가족으로 묶을 성도 id (없으면 새 가구), null = 가족에서 빼기
async function household(c: C, u: User, familyOf: unknown, selfId?: number): Promise<number | null | undefined> {
  if (familyOf === undefined) return undefined;
  if (familyOf === null) return null;
  const other = await c.env.DB.prepare("SELECT id, household_id FROM members WHERE id = ? AND church_id = ?")
    .bind(Number(familyOf), u.church_id)
    .first<{ id: number; household_id: number | null }>();
  if (!other || other.id === selfId) fail(400, "bad_family", "가족으로 묶을 성도를 찾을 수 없어요");
  if (other!.household_id) return other!.household_id;
  const h = await c.env.DB.prepare("INSERT INTO households (church_id) VALUES (?) RETURNING id").bind(u.church_id).first<{ id: number }>();
  await c.env.DB.prepare("UPDATE members SET household_id = ? WHERE id = ?").bind(h!.id, other!.id).run();
  return h!.id;
}

r.post("/", async (c) => {
  const u = requireAdmin(c);
  const b = await body(c);
  const { row, warnings } = cleanMember(b);
  const groups = await ownGroups(c, u.church_id, b.groupIds);
  const hh = await household(c, u, b.familyOf);
  const v = { ...dbValues(row), household_id: hh ?? null };
  const cols = Object.keys(v);
  const created = await c.env.DB.prepare(
    `INSERT INTO members (church_id, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")}) RETURNING id`,
  )
    .bind(u.church_id, ...Object.values(v))
    .first<{ id: number }>();
  await c.env.DB.batch([
    ...(groups ?? []).map((g) => c.env.DB.prepare("INSERT INTO member_groups (member_id, group_id) VALUES (?, ?)").bind(created!.id, g)),
    auditStmt(c, u, "member.create", created!.id),
  ]);
  return c.json({ id: created!.id, warnings });
});

r.patch("/:id", async (c) => {
  const u = requireAdmin(c);
  const id = idParam(c.req.param("id"));
  const old = await c.env.DB.prepare(`SELECT ${FULL_COLS}, ${GROUPS_COL} FROM members m WHERE m.id = ? AND m.church_id = ?`)
    .bind(id, u.church_id)
    .first<Record<string, unknown>>();
  if (!old) fail(404, "not_found", "찾을 수 없어요");
  const b = await body(c);
  const { row, warnings } = cleanMember(b, { partial: true });
  const groups = await ownGroups(c, u.church_id, b.groupIds);
  const hh = await household(c, u, b.familyOf, id);
  const v: Record<string, unknown> = dbValues(row);
  if (hh !== undefined) v.household_id = hh;
  const stmts = [];
  const changed = Object.keys(v).filter((k) => !["name_cho", "phone_tail"].includes(k) && (old![k] ?? null) !== (v[k] ?? null));
  if (Object.keys(v).length) {
    stmts.push(
      c.env.DB.prepare(`UPDATE members SET ${Object.keys(v).map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`).bind(...Object.values(v), id),
    );
  }
  for (const k of changed) {
    stmts.push(
      c.env.DB.prepare("INSERT INTO member_history (church_id, member_id, field, old_value, new_value, actor_id) VALUES (?, ?, ?, ?, ?, ?)").bind(
        u.church_id, id, k, old![k] == null ? null : String(old![k]), v[k] == null ? null : String(v[k]), u.id,
      ),
    );
  }
  if (groups) {
    const before = JSON.parse(String(old!.group_ids)) as number[];
    stmts.push(c.env.DB.prepare("DELETE FROM member_groups WHERE member_id = ?").bind(id));
    for (const g of groups) stmts.push(c.env.DB.prepare("INSERT INTO member_groups (member_id, group_id) VALUES (?, ?)").bind(id, g));
    if (before.sort().join() !== [...groups].sort().join()) {
      stmts.push(
        c.env.DB.prepare("INSERT INTO member_history (church_id, member_id, field, old_value, new_value, actor_id) VALUES (?, ?, 'groups', ?, ?, ?)").bind(
          u.church_id, id, before.join(","), groups.join(","), u.id,
        ),
      );
    }
  }
  stmts.push(auditStmt(c, u, "member.update", id, changed.join(",")));
  await c.env.DB.batch(stmts);
  return c.json({ ok: true, warnings });
});

// 완전 삭제 (성도 본인의 삭제 요청 등). 보통은 상태를 '제적'으로 바꿉니다.
r.delete("/:id", async (c) => {
  const u = requireAdmin(c);
  const id = idParam(c.req.param("id"));
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM members WHERE id = ? AND church_id = ?").bind(id, u.church_id),
    c.env.DB.prepare("DELETE FROM member_history WHERE member_id = ? AND church_id = ?").bind(id, u.church_id),
    c.env.DB.prepare("DELETE FROM households WHERE church_id = ? AND id NOT IN (SELECT household_id FROM members WHERE church_id = ? AND household_id IS NOT NULL)").bind(u.church_id, u.church_id),
  ]);
  if (!res.meta.changes) fail(404, "not_found", "찾을 수 없어요");
  await auditStmt(c, u, "member.delete", id).run();
  return c.json({ ok: true });
});

export default r;
