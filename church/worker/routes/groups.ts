import { Hono } from "hono";
import { requireAdmin, requireUser } from "../lib/auth";
import { scoped } from "../lib/scope";
import { type AppEnv, audit, body, fail, idParam, str } from "../lib/util";

// 교구·구역·선교회 등 조직. 이름 목록은 교회 사용자 모두 보고, 만들고 고치는 것은 관리자만.
const r = new Hono<AppEnv>();

r.get("/", async (c) => {
  const u = requireUser(c);
  // 교역자·구역장은 맡은 그룹과 그 아래만 (교회 전체 조직·인원수를 보지 않게)
  const mine = scoped(u)
    ? `AND g.id IN (WITH RECURSIVE t(id) AS (SELECT group_id FROM user_groups WHERE user_id = ?
         UNION SELECT k.id FROM groups k JOIN t ON k.parent_id = t.id) SELECT id FROM t)`
    : "";
  const { results } = await c.env.DB.prepare(
    `SELECT g.id, g.parent_id, g.name, g.sort,
       (SELECT COUNT(*) FROM member_groups WHERE group_id = g.id) AS members
     FROM groups g WHERE g.church_id = ? ${mine} ORDER BY g.sort, g.name`,
  )
    .bind(u.church_id, ...(scoped(u) ? [u.id] : []))
    .all();
  return c.json({ items: results });
});

async function parent(c: Parameters<typeof requireUser>[0], churchId: number, v: unknown): Promise<number | null> {
  if (v == null || v === "") return null;
  const p = await c.env.DB.prepare("SELECT id FROM groups WHERE id = ? AND church_id = ?").bind(Number(v), churchId).first<{ id: number }>();
  return p?.id ?? fail(400, "bad_parent", "위 단계 그룹을 찾을 수 없어요");
}

r.post("/", async (c) => {
  const u = requireAdmin(c);
  const b = await body(c);
  const name = str(b.name, 40, { required: true, name: "이름" });
  const parentId = await parent(c, u.church_id, b.parentId);
  const row = await c.env.DB.prepare("INSERT INTO groups (church_id, parent_id, name) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id")
    .bind(u.church_id, parentId, name)
    .first<{ id: number }>();
  if (!row) fail(409, "exists", "같은 이름이 이미 있어요");
  await audit(c, u, "group.create", row!.id, name);
  return c.json({ id: row!.id });
});

r.patch("/:id", async (c) => {
  const u = requireAdmin(c);
  const id = idParam(c.req.param("id"));
  const b = await body(c);
  const name = str(b.name, 40, { required: true, name: "이름" });
  const res = await c.env.DB.prepare("UPDATE groups SET name = ?, sort = COALESCE(?, sort) WHERE id = ? AND church_id = ?")
    .bind(name, Number.isInteger(b.sort) ? b.sort : null, id, u.church_id)
    .run();
  if (!res.meta.changes) fail(404, "not_found", "찾을 수 없어요");
  await audit(c, u, "group.update", id, name);
  return c.json({ ok: true });
});

// 성도나 아래 그룹이 있으면 지우지 않습니다 (먼저 옮기기)
r.delete("/:id", async (c) => {
  const u = requireAdmin(c);
  const id = idParam(c.req.param("id"));
  const g = await c.env.DB.prepare(
    `SELECT name, (SELECT COUNT(*) FROM groups WHERE parent_id = ?1) AS kids, (SELECT COUNT(*) FROM member_groups WHERE group_id = ?1) AS members
     FROM groups WHERE id = ?1 AND church_id = ?2`,
  )
    .bind(id, u.church_id)
    .first<{ name: string; kids: number; members: number }>();
  if (!g) fail(404, "not_found", "찾을 수 없어요");
  if (g!.kids || g!.members) fail(400, "not_empty", "아래 그룹이나 속한 성도가 있으면 지울 수 없어요. 먼저 옮겨 주세요");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM user_groups WHERE group_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM groups WHERE id = ?").bind(id),
  ]);
  await audit(c, u, "group.delete", id, g!.name);
  return c.json({ ok: true });
});

export default r;
