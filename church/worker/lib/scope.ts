import type { C, User } from "./util";
import { fail } from "./util";

// 누가 어떤 성도를 볼 수 있나
// - 관리자·재정: 우리 교회 전체 (재정은 LIMITED 항목만)
// - 교역자·구역장: 맡은 교구·구역과 그 아래 단계에 속한 성도만
export const LIMITED_COLS = "m.id, m.name, m.gender, m.phone, m.office, m.status";
export const FULL_COLS =
  "m.id, m.household_id, m.ext_id, m.name, m.gender, m.birth, m.phone, m.address, m.email, m.office, m.status, m.registered_on, m.baptized_on, m.prev_church, m.relation, m.memo, m.created_at, m.updated_at";

export const seesFull = (u: User) => u.role === "admin" || u.role === "pastor";
export const scoped = (u: User) => u.role === "pastor" || u.role === "leader";

// 맡은 그룹과 그 아래 그룹 (재귀). 바인딩 1개: user_id
const MY_GROUPS = `WITH RECURSIVE g(id) AS (
  SELECT group_id FROM user_groups WHERE user_id = ?
  UNION SELECT k.id FROM groups k JOIN g ON k.parent_id = g.id
) SELECT id FROM g`;

// 성도 목록 WHERE 에 붙일 조건과 바인딩. 항상 church_id 로 거르고, 맡은 범위가 있으면 그 범위로 더 거릅니다.
export function memberScope(u: User): { sql: string; binds: unknown[] } {
  if (!scoped(u)) return { sql: "m.church_id = ?", binds: [u.church_id] };
  return {
    sql: `m.church_id = ? AND m.id IN (SELECT member_id FROM member_groups WHERE group_id IN (${MY_GROUPS}))`,
    binds: [u.church_id, u.id],
  };
}

// 그룹 하나와 그 아래 그룹 (검색 필터용). 바인딩 2개: group_id, church_id
export const SUBTREE = `WITH RECURSIVE g(id) AS (
  SELECT id FROM groups WHERE id = ? AND church_id = ?
  UNION SELECT k.id FROM groups k JOIN g ON k.parent_id = g.id
) SELECT id FROM g`;

// 이 성도를 볼 수 있는지 확인. 못 보면 404 (있는지조차 알리지 않음)
export async function assertCanSee(c: C, u: User, memberId: number) {
  const s = memberScope(u);
  const ok = await c.env.DB.prepare(`SELECT 1 FROM members m WHERE m.id = ? AND ${s.sql}`).bind(memberId, ...s.binds).first();
  if (!ok) fail(404, "not_found", "찾을 수 없어요");
}
