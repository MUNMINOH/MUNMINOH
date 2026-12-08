import { Hono } from "hono";
import { phoneTail } from "../../shared/normalize";
import { requireAdmin } from "../lib/auth";
import { type MemberRow, cleanMember, dbValues } from "../lib/member";
import { type AppEnv, type C, HttpError, audit, body, fail, str } from "../lib/util";

// 기존 프로그램 엑셀(CSV) 가져오기. 화면이 파일을 읽어 열을 맞춘 뒤 줄 목록을 보냅니다.
// dryRun: 저장하지 않고 줄마다 "새로 등록 / 기존 성도 갱신 / 오류"만 알려 줍니다 (미리보기).
// 같은 파일을 다시 올려도(병행 기간 매주 갱신) 교적번호 → 이름+생년월일 → 이름+전화 순으로 같은 사람을 찾아 갱신합니다.
const r = new Hono<AppEnv>();
const MAX_ROWS = 5000; // 미리보기 한 번에 받는 줄 수
const MAX_COMMIT = 200; // 저장은 나눠서

type Existing = { id: number; ext_id: string | null; name: string; birth: string | null; phone: string | null };
type Result = { row: number; action: "create" | "update" | "error"; id?: number; error?: string; warnings: string[] };

const k = (...p: (string | null | undefined)[]) => p.map((x) => (x ?? "").replace(/\s/g, "")).join("|");

r.post("/", async (c) => {
  const u = requireAdmin(c);
  const b = await body<{ rows?: unknown; dryRun?: unknown; fileName?: unknown }>(c);
  if (!Array.isArray(b.rows) || !b.rows.length) fail(400, "empty", "가져올 줄이 없어요");
  const rows = b.rows as Record<string, unknown>[];
  const dryRun = b.dryRun !== false;
  if (rows.length > (dryRun ? MAX_ROWS : MAX_COMMIT)) fail(400, "too_many", `한 번에 ${dryRun ? MAX_ROWS : MAX_COMMIT}줄까지 보낼 수 있어요`);

  const { results: existing } = await c.env.DB.prepare("SELECT id, ext_id, name, birth, phone FROM members WHERE church_id = ?")
    .bind(u.church_id)
    .all<Existing>();
  const byExt = new Map<string, Existing>();
  const byNameBirth = new Map<string, Existing[]>();
  const byNamePhone = new Map<string, Existing[]>();
  const push = (m: Map<string, Existing[]>, key: string, e: Existing) => m.set(key, [...(m.get(key) ?? []), e]);
  for (const e of existing) {
    if (e.ext_id) byExt.set(e.ext_id, e);
    if (e.birth) push(byNameBirth, k(e.name, e.birth), e);
    if (e.phone) push(byNamePhone, k(e.name, phoneTail(e.phone)), e);
  }

  const seen = new Map<string, number>(); // 파일 안 중복
  const results: Result[] = [];
  const prepared: { res: Result; row: MemberRow; extId: string | null; household: string | null; g1: string | null; g2: string | null }[] = [];
  rows.forEach((raw, i) => {
    const rowNo = Number(raw.__row) || i + 1;
    try {
      if (typeof raw !== "object" || raw === null) fail(400, "bad_row", "줄 형식이 잘못됐어요");
      const { row, warnings } = cleanMember(raw);
      const extId = str(raw.ext_id, 40) || null;
      const keys = [extId && `x:${extId}`, row.birth && `b:${k(row.name, row.birth)}`, row.phone && `p:${k(row.name, phoneTail(row.phone))}`].filter(Boolean) as string[];
      const dup = keys.map((key) => seen.get(key)).find((x) => x !== undefined);
      if (dup !== undefined) fail(400, "dup_in_file", `${dup}번째 줄과 같은 사람으로 보여요`);
      keys.forEach((key) => seen.set(key, rowNo));
      let match: Existing | undefined = extId ? byExt.get(extId) : undefined;
      if (!match) {
        const cands = (row.birth && byNameBirth.get(k(row.name, row.birth))) || (row.phone && byNamePhone.get(k(row.name, phoneTail(row.phone)))) || [];
        if (cands.length > 1) fail(400, "ambiguous", "같은 이름·생년월일(전화)의 성도가 여럿이라 누구인지 정할 수 없어요");
        match = cands[0];
      }
      if (match && extId && match.ext_id && match.ext_id !== extId) fail(400, "ext_conflict", `이미 다른 교적번호(${match.ext_id})로 등록된 같은 사람이 있어요`);
      const res: Result = { row: rowNo, action: match ? "update" : "create", id: match?.id, warnings };
      results.push(res);
      prepared.push({
        res, row, extId,
        household: str(raw.household, 60) || null,
        g1: str(raw.group1, 40) || null,
        g2: str(raw.group2, 40) || null,
      });
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      results.push({ row: rowNo, action: "error", error: e.message, warnings: [] });
    }
  });

  const summary = {
    create: results.filter((x) => x.action === "create").length,
    update: results.filter((x) => x.action === "update").length,
    error: results.filter((x) => x.action === "error").length,
  };
  if (dryRun) return c.json({ results, summary });

  // ── 저장 ─────────────────────────────────
  const groupId = await groupResolver(c, u.church_id);
  const householdId = await householdResolver(c, u.church_id);
  for (const p of prepared) {
    const v: Record<string, unknown> = dbValues(p.row);
    if (p.extId) v.ext_id = p.extId;
    if (p.household) v.household_id = await householdId(p.household);
    let id = p.res.id;
    if (p.res.action === "create") {
      const cols = Object.keys(v);
      id = (await c.env.DB.prepare(`INSERT INTO members (church_id, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")}) RETURNING id`)
        .bind(u.church_id, ...Object.values(v))
        .first<{ id: number }>())!.id;
      p.res.id = id;
    } else {
      // 엑셀에 값이 있는 칸만 덮어씁니다 (빈 칸으로 기존 값을 지우지 않음)
      const set = Object.entries(v).filter(([, x]) => x != null && x !== "");
      if (set.length) {
        await c.env.DB.prepare(`UPDATE members SET ${set.map(([col]) => `${col} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ? AND church_id = ?`)
          .bind(...set.map(([, x]) => x), id, u.church_id)
          .run();
      }
    }
    const top = p.g1 ? await groupId(p.g1, null) : null;
    const leaf = p.g2 ? await groupId(p.g2, top) : top;
    if (leaf) {
      // 엑셀의 교구·구역이 기준: 가져오기가 관리하는 그룹 안의 예전 소속은 빼고 새 소속을 넣습니다 (화면에서 만든 선교회 등은 그대로)
      await c.env.DB.batch([
        c.env.DB.prepare("DELETE FROM member_groups WHERE member_id = ? AND group_id IN (SELECT id FROM groups WHERE church_id = ? AND imported = 1)").bind(id, u.church_id),
        c.env.DB.prepare("INSERT OR IGNORE INTO member_groups (member_id, group_id) VALUES (?, ?)").bind(id, leaf),
      ]);
    }
  }
  await audit(c, u, "member.import", "", `${str(b.fileName, 100)} 새로 ${summary.create} · 갱신 ${summary.update} · 오류 ${summary.error}`);
  return c.json({ results, summary });
});

// 교구·구역 이름 → id (없으면 만듦)
async function groupResolver(c: C, churchId: number) {
  const { results } = await c.env.DB.prepare("SELECT id, parent_id, name, imported FROM groups WHERE church_id = ?")
    .bind(churchId)
    .all<{ id: number; parent_id: number | null; name: string; imported: number }>();
  const map = new Map(results.map((g) => [`${g.parent_id ?? 0}|${g.name}`, { id: g.id, imported: g.imported }]));
  return async (name: string, parentId: number | null) => {
    const key = `${parentId ?? 0}|${name}`;
    const g = map.get(key);
    if (!g) {
      const row = await c.env.DB.prepare("INSERT INTO groups (church_id, parent_id, name, imported) VALUES (?, ?, ?, 1) RETURNING id")
        .bind(churchId, parentId, name)
        .first<{ id: number }>();
      map.set(key, { id: row!.id, imported: 1 });
    } else if (!g.imported) {
      await c.env.DB.prepare("UPDATE groups SET imported = 1 WHERE id = ?").bind(g.id).run();
      g.imported = 1;
    }
    return map.get(key)!.id;
  };
}

// 엑셀 가족번호 → 가구 id (없으면 만듦)
async function householdResolver(c: C, churchId: number) {
  const cache = new Map<string, number>();
  return async (ext: string) => {
    if (!cache.has(ext)) {
      const row = await c.env.DB.prepare(
        "INSERT INTO households (church_id, ext_key) VALUES (?, ?) ON CONFLICT (church_id, ext_key) DO UPDATE SET ext_key = excluded.ext_key RETURNING id",
      )
        .bind(churchId, ext)
        .first<{ id: number }>();
      cache.set(ext, row!.id);
    }
    return cache.get(ext)!;
  };
}

export default r;
