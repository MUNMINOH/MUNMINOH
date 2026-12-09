import { Hono } from "hono";
import { requireAdmin } from "../lib/auth";
import type { AppEnv } from "../lib/util";

// 접속 기록 보기 (관리자). 고치거나 지우는 API 는 없습니다.
const r = new Hono<AppEnv>();

r.get("/", async (c) => {
  const u = requireAdmin(c);
  const before = Number(c.req.query("before")) || 2 ** 53;
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.target, a.note, a.ip, a.at, us.name AS actor, m.name AS member
     FROM audit_logs a LEFT JOIN users us ON us.id = a.actor_id
     LEFT JOIN members m ON a.action LIKE 'member.%' AND m.id = CAST(a.target AS INTEGER) AND m.church_id = a.church_id
     WHERE a.church_id = ? AND a.id < ? ORDER BY a.id DESC LIMIT 100`,
  )
    .bind(u.church_id, before)
    .all();
  return c.json({ items: results });
});

export default r;
