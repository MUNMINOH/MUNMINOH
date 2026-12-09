import { Hono } from "hono";
import { ROLES, type Role } from "../../shared/constants";
import { requireAdmin } from "../lib/auth";
import { type AppEnv, audit, auditStmt, body, fail, hashPassword, idParam, str } from "../lib/util";
import { email, password } from "./auth";

// 교회 사용자(관리자·교역자·구역장·재정) 관리. 관리자만.
const r = new Hono<AppEnv>();

function role(v: unknown): Role {
  if (!ROLES.some((x) => x.id === v)) fail(400, "bad_role", "역할을 골라 주세요");
  return v as Role;
}
// 맡을 그룹: 우리 교회 그룹만
async function groupIds(c: Parameters<typeof requireAdmin>[0], churchId: number, v: unknown): Promise<number[]> {
  const ids = Array.isArray(v) ? [...new Set(v.map(Number).filter(Number.isInteger))].slice(0, 50) : [];
  if (!ids.length) return [];
  const { results } = await c.env.DB.prepare(`SELECT id FROM groups WHERE church_id = ? AND id IN (${ids.map(() => "?").join(",")})`)
    .bind(churchId, ...ids)
    .all<{ id: number }>();
  if (results.length !== ids.length) fail(400, "bad_group", "없는 교구·구역이 있어요");
  return ids;
}

r.get("/", async (c) => {
  const u = requireAdmin(c);
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role, u.disabled_at, u.created_at,
       (SELECT json_group_array(group_id) FROM user_groups WHERE user_id = u.id) AS group_ids
     FROM users u WHERE u.church_id = ? ORDER BY u.disabled_at IS NOT NULL, u.id`,
  )
    .bind(u.church_id)
    .all<Record<string, unknown> & { group_ids: string }>();
  return c.json({ items: results.map((x) => ({ ...x, group_ids: JSON.parse(x.group_ids) })) });
});

// shortcut: 관리자가 첫 비밀번호를 정해 직접 알려 줍니다. 메일 발송을 붙이면 초대 링크로 바꿉니다.
r.post("/", async (c) => {
  const u = requireAdmin(c);
  const b = await body(c);
  const mail = email(b.email);
  const name = str(b.name, 40, { required: true, name: "이름" });
  const rl = role(b.role);
  const { hash, salt } = await hashPassword(password(b.password));
  const groups = await groupIds(c, u.church_id, b.groupIds);
  if (await c.env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(mail).first()) fail(409, "email_taken", "이미 가입된 이메일이에요");
  const row = await c.env.DB.prepare("INSERT INTO users (church_id, email, name, role, pw_hash, pw_salt) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(u.church_id, mail, name, rl, hash, salt)
    .first<{ id: number }>();
  await c.env.DB.batch([
    ...groups.map((g) => c.env.DB.prepare("INSERT INTO user_groups (user_id, group_id) VALUES (?, ?)").bind(row!.id, g)),
    auditStmt(c, u, "user.create", row!.id, `${name} ${rl}`),
  ]);
  return c.json({ id: row!.id });
});

r.patch("/:id", async (c) => {
  const u = requireAdmin(c);
  const id = idParam(c.req.param("id"));
  const b = await body(c);
  const disabled = b.disabled === undefined ? undefined : b.disabled === true; // 검사와 저장이 같은 값을 쓰게
  const target = await c.env.DB.prepare("SELECT id, role FROM users WHERE id = ? AND church_id = ?").bind(id, u.church_id).first<{ id: number; role: string }>();
  if (!target) fail(404, "not_found", "찾을 수 없어요");
  // 관리자가 한 명도 남지 않는 일을 막습니다
  const losingAdmin = target!.role === "admin" && ((b.role !== undefined && b.role !== "admin") || disabled === true);
  if (losingAdmin) {
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE church_id = ? AND role = 'admin' AND disabled_at IS NULL").bind(u.church_id).first<{ n: number }>();
    if (n!.n <= 1) fail(400, "last_admin", "관리자가 한 명은 있어야 해요");
  }
  const stmts = [];
  if (b.role !== undefined) stmts.push(c.env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(role(b.role), id));
  if (disabled !== undefined) {
    stmts.push(c.env.DB.prepare("UPDATE users SET disabled_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?").bind(disabled ? 1 : 0, id));
    if (disabled) stmts.push(c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id));
  }
  if (b.groupIds !== undefined) {
    const groups = await groupIds(c, u.church_id, b.groupIds);
    stmts.push(c.env.DB.prepare("DELETE FROM user_groups WHERE user_id = ?").bind(id));
    for (const g of groups) stmts.push(c.env.DB.prepare("INSERT INTO user_groups (user_id, group_id) VALUES (?, ?)").bind(id, g));
  }
  if (b.password !== undefined) {
    const { hash, salt } = await hashPassword(password(b.password));
    stmts.push(c.env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?").bind(hash, salt, id));
    stmts.push(c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id));
  }
  if (!stmts.length) return c.json({ ok: true });
  stmts.push(auditStmt(c, u, "user.update", id, Object.keys(b).filter((k) => k !== "password").join(",") + (b.password ? ",password" : "")));
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

export default r;
