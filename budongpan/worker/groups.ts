import { Hono } from "hono";
import { GROUP_MAX_MEMBERS, GROUP_MAX_OWNED, GROUP_TOPICS, MEMBER_ROLES } from "../shared/constants";
import { findNameMentions } from "../shared/names";
import { assertCanWrite, requireUser } from "./lib/auth";
import { type AppEnv, type C, type User, HttpError, audit, body, fail, oneOf, rateLimit, randomToken, str } from "./lib/util";
import { chatBroadcast, chatKick, connect, whoFor } from "./chat";

// 회원이 만드는 모임: 모임마다 채팅방 하나 (Durable Object 이름 = 'g' + 번호)
//  - 공개 모임은 모임 목록에 보이고, '링크로만' 모임은 주소를 아는 사람만 찾아와요.
//  - 바로 참여 모임은 비회원도 대화를 구경할 수 있고, 승인제 모임은 참여한 사람만 대화를 봐요.
//  - 업계 인증 모임은 업계 인증한 회원만 보고 참여해요 (글쓴이 표시는 업종·연차).
//  - 방장은 소개를 고치고, 참여 신청을 승인하고, 메시지를 보고 그 사람을 내보낼 수 있어요. 방장은 운영자가 아니에요.

type Group = {
  id: number; code: string; owner_id: number; name: string; intro: string; topic: string; area: string | null;
  visibility: string; join_mode: string; industry_only: number; member_count: number; last_msg_at: string | null; status: string; created_at: string;
};
type State = "owner" | "member" | "pending" | "banned" | null;

const LIST_COLS = "g.id, g.code, g.name, g.intro, g.topic, g.area, g.visibility, g.join_mode, g.industry_only, g.member_count, g.last_msg_at, g.created_at";
const room = (g: { id: number }) => "g" + g.id;

async function load(c: C, code: string) {
  if (!/^[a-z0-9]{6,16}$/.test(code)) fail(404, "not_found", "없는 모임이에요");
  const g = await c.env.DB.prepare("SELECT * FROM chat_groups WHERE code = ?").bind(code).first<Group>();
  if (!g || (g.status !== "visible" && c.get("user")?.role !== "admin")) fail(404, "not_found", "없거나 닫힌 모임이에요");
  return g!;
}
async function stateOf(c: C, g: Group, u: User | null): Promise<{ state: State; as: string }> {
  if (!u) return { state: null, as: "" };
  const m = await c.env.DB.prepare("SELECT state, as_role FROM chat_group_members WHERE group_id = ? AND user_id = ?").bind(g.id, u.id).first<{ state: State; as_role: string }>();
  return { state: m?.state ?? null, as: m?.as_role ?? "" };
}
const isIn = (s: State) => s === "owner" || s === "member";
// 대화를 볼 수 있는지: 운영자, 참여한 사람, 또는 바로 참여 모임 (업계 인증 모임은 업계 인증한 사람만)
function readable(g: Group, u: User | null, s: State) {
  if (u?.role === "admin" || isIn(s)) return true;
  if (s === "banned") return false;
  if (g.industry_only && !u?.lounge_verified_at) return false;
  return g.join_mode === "open";
}
const pub = (g: Group) => ({
  id: g.id, code: g.code, name: g.name, intro: g.intro, topic: g.topic, area: g.area, visibility: g.visibility, joinMode: g.join_mode,
  industryOnly: !!g.industry_only, members: g.member_count, lastMsgAt: g.last_msg_at, createdAt: g.created_at,
});

function checkText(name: string, intro: string, ack: unknown) {
  const hits = findNameMentions(`${name}\n${intro}`);
  if (hits.length && ack !== true) throw new HttpError(409, "name_warning", "특정 회사나 사람 이름이 들어 있는 것 같아요", { hits });
}
function areaOf(v: unknown): string | null {
  const a = str(v, 12);
  if (!a) return null;
  if (!/^[가-힣A-Za-z0-9 ·]+$/.test(a)) fail(400, "bad_area", "동네는 한글·영문·숫자로 12자까지 적어 주세요 (예: 성수동)");
  return a;
}
// 모임에서 보일 역할: 업계 인증 모임은 업종·연차, 그 밖에는 고른 역할 (업계 인증한 사람은 업종·연차도 가능)
function roleOf(g: { industry_only: number }, u: User, v: unknown): string {
  if (g.industry_only || v === "industry") {
    if (!u.lounge_verified_at) fail(403, "lounge_verification_required", "업계 인증한 회원만 업종·연차로 참여할 수 있어요");
    return "industry";
  }
  return oneOf(v, MEMBER_ROLES.map((r) => r.id), "모임에서 보일 역할") as string;
}

export const groups = new Hono<AppEnv>();

// 모임 목록: 공개 모임 (주제·동네·검색), mine=1 이면 내가 만들었거나 참여한 모임
groups.get("/", async (c) => {
  const q = c.req.query();
  const u = c.get("user");
  if (q.mine === "1") {
    if (!u) return c.json({ items: [] });
    const { results } = await c.env.DB.prepare(
      `SELECT ${LIST_COLS}, m.state FROM chat_groups g JOIN chat_group_members m ON m.group_id = g.id AND m.user_id = ?
       WHERE g.status = 'visible' AND m.state IN ('owner', 'member', 'pending') ORDER BY COALESCE(g.last_msg_at, g.created_at) DESC LIMIT 50`,
    )
      .bind(u.id)
      .all<Group & { state: State }>();
    return c.json({ items: results.map((g) => ({ ...pub(g), state: g.state })) });
  }
  const where = ["g.status = 'visible'", "g.visibility = 'public'"];
  const args: (string | number)[] = [];
  if (q.topic && GROUP_TOPICS.some((t) => t.id === q.topic)) {
    where.push("g.topic = ?");
    args.push(q.topic);
  }
  if (q.q) {
    const k = `%${String(q.q).slice(0, 30).replace(/[%_]/g, "")}%`;
    where.push("(g.name LIKE ? OR g.intro LIKE ? OR g.area LIKE ?)");
    args.push(k, k, k);
  }
  const order = q.sort === "new" ? "g.id DESC" : q.sort === "big" ? "g.member_count DESC, g.id DESC" : "COALESCE(g.last_msg_at, g.created_at) DESC";
  const page = Math.max(1, Number(q.page) || 1);
  const { results } = await c.env.DB.prepare(`SELECT ${LIST_COLS} FROM chat_groups g WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT 31 OFFSET ?`)
    .bind(...args, (page - 1) * 30)
    .all<Group>();
  return c.json({ items: results.slice(0, 30).map(pub), hasMore: results.length > 30 });
});

// 모임 만들기
groups.post("/", async (c) => {
  const u = requireUser(c);
  assertCanWrite(u);
  if (u.role === "admin") fail(403, "admin_group", "운영자 계정은 모임을 만들지 않아요. 안내가 필요하면 정해진 채팅방에서 운영팀으로 말해 주세요");
  await rateLimit(c, "group_create", String(u.id), 5, 60 * 24);
  const b = await body(c);
  const name = str(b.name, 30, { required: true, name: "모임 이름" });
  if (name.length < 2) fail(400, "short_name", "모임 이름은 2자 이상 적어 주세요");
  const intro = str(b.intro, 300);
  const topic = oneOf(b.topic, GROUP_TOPICS.map((t) => t.id), "주제") as string;
  const area = areaOf(b.area);
  const visibility = oneOf(b.visibility ?? "public", ["public", "link"] as const, "공개 범위");
  const joinMode = oneOf(b.joinMode ?? "open", ["open", "approve"] as const, "참여 방식");
  const industryOnly = b.industryOnly === true ? 1 : 0;
  if (industryOnly && !u.lounge_verified_at) fail(403, "lounge_verification_required", "업계 인증 모임은 업계 인증한 회원만 만들 수 있어요");
  const as = roleOf({ industry_only: industryOnly }, u, b.as);
  checkText(name, intro, b.ackNames);
  const owned = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM chat_groups WHERE owner_id = ? AND status = 'visible'").bind(u.id).first<{ n: number }>();
  if ((owned?.n ?? 0) >= GROUP_MAX_OWNED) fail(409, "too_many_groups", `모임은 한 사람이 ${GROUP_MAX_OWNED}개까지 만들 수 있어요`);
  const code = randomToken(5); // 10자리 (추측하기 어려운 주소)
  const g = await c.env.DB.prepare(
    `INSERT INTO chat_groups (code, owner_id, name, intro, topic, area, visibility, join_mode, industry_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, code`,
  )
    .bind(code, u.id, name, intro, topic, area, visibility, joinMode, industryOnly)
    .first<{ id: number; code: string }>();
  await c.env.DB.prepare("INSERT INTO chat_group_members (group_id, user_id, state, as_role) VALUES (?, ?, 'owner', ?)").bind(g!.id, u.id, as).run();
  return c.json({ code: g!.code });
});

// 모임 정보 + 내 참여 상태 (방장이면 참여 신청 목록)
groups.get("/:code", async (c) => {
  const g = await load(c, c.req.param("code"));
  const u = c.get("user");
  const { state, as } = await stateOf(c, g, u);
  let pending: { uid: number; as: string; note: string; at: string; ind: string | null; yrs: string | null }[] = [];
  if (state === "owner") {
    const { results } = await c.env.DB.prepare(
      `SELECT m.user_id AS uid, m.as_role AS "as", m.note, m.joined_at AS at, u.lounge_industry AS ind, u.lounge_years AS yrs
       FROM chat_group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.state = 'pending' ORDER BY m.joined_at LIMIT 100`,
    )
      .bind(g.id)
      .all<(typeof pending)[number]>();
    // 업종·연차는 업계 인증 참여일 때만 보여 줘요
    pending = results.map((p) => (p.as === "industry" ? p : { ...p, ind: null, yrs: null }));
  }
  return c.json({ group: pub(g), state, as, readable: readable(g, u, state), isHost: state === "owner", pending });
});

// 고치기 (방장)
groups.patch("/:code", async (c) => {
  const u = requireUser(c);
  assertCanWrite(u);
  const g = await load(c, c.req.param("code"));
  if (g.owner_id !== u.id) fail(403, "host_only", "방장만 고칠 수 있어요");
  const b = await body(c);
  const name = str(b.name, 30, { required: true, name: "모임 이름" });
  if (name.length < 2) fail(400, "short_name", "모임 이름은 2자 이상 적어 주세요");
  const intro = str(b.intro, 300);
  checkText(name, intro, b.ackNames);
  await c.env.DB.prepare("UPDATE chat_groups SET name = ?, intro = ?, topic = ?, area = ?, visibility = ?, join_mode = ? WHERE id = ?")
    .bind(
      name, intro,
      oneOf(b.topic, GROUP_TOPICS.map((t) => t.id), "주제"),
      areaOf(b.area),
      oneOf(b.visibility, ["public", "link"] as const, "공개 범위"),
      oneOf(b.joinMode, ["open", "approve"] as const, "참여 방식"),
      g.id,
    )
    .run();
  return c.json({ ok: true });
});

// 모임 닫기 (방장 또는 운영자)
groups.delete("/:code", async (c) => {
  const u = requireUser(c);
  const g = await load(c, c.req.param("code"));
  if (g.owner_id !== u.id && u.role !== "admin") fail(403, "host_only", "방장만 모임을 닫을 수 있어요");
  await c.env.DB.prepare("UPDATE chat_groups SET status = 'removed', hidden_at = datetime('now') WHERE id = ?").bind(g.id).run();
  if (u.role === "admin") await audit(c, "group_remove", `group:${g.id}`);
  await chatKick(c.env, room(g), { all: true, message: "모임이 닫혔어요" });
  return c.json({ ok: true });
});

// 참여하기 (바로 참여 / 승인제는 신청)
groups.post("/:code/join", async (c) => {
  const u = requireUser(c);
  assertCanWrite(u);
  const g = await load(c, c.req.param("code"));
  const b = await body(c);
  const { state } = await stateOf(c, g, u);
  if (state === "banned") fail(403, "banned", "이 모임에는 다시 참여할 수 없어요");
  if (isIn(state)) return c.json({ state });
  if (state === "pending") return c.json({ state });
  if (g.member_count >= GROUP_MAX_MEMBERS) fail(409, "full", `모임은 ${GROUP_MAX_MEMBERS}명까지 참여할 수 있어요`);
  const as = roleOf(g, u, b.as);
  const note = str(b.note, 100);
  await rateLimit(c, "group_join", String(u.id), 30, 60);
  if (g.join_mode === "approve") {
    await c.env.DB.prepare("INSERT INTO chat_group_members (group_id, user_id, state, as_role, note) VALUES (?, ?, 'pending', ?, ?)").bind(g.id, u.id, as, note).run();
    return c.json({ state: "pending" });
  }
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO chat_group_members (group_id, user_id, state, as_role) VALUES (?, ?, 'member', ?)").bind(g.id, u.id, as),
    c.env.DB.prepare("UPDATE chat_groups SET member_count = member_count + 1 WHERE id = ?").bind(g.id),
  ]);
  return c.json({ state: "member" });
});

// 나가기 (신청 취소도 같은 버튼). 방장은 모임을 닫아야 해요
groups.post("/:code/leave", async (c) => {
  const u = requireUser(c);
  const g = await load(c, c.req.param("code"));
  const { state } = await stateOf(c, g, u);
  if (state === "owner") fail(400, "host_cannot_leave", "방장은 나갈 수 없어요. 모임을 닫아 주세요");
  if (state !== "member" && state !== "pending") return c.json({ ok: true });
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM chat_group_members WHERE group_id = ? AND user_id = ?").bind(g.id, u.id),
    ...(state === "member" ? [c.env.DB.prepare("UPDATE chat_groups SET member_count = member_count - 1 WHERE id = ?").bind(g.id)] : []),
  ]);
  await chatKick(c.env, room(g), { uid: u.id, message: "모임에서 나왔어요" });
  return c.json({ ok: true });
});

// 방장: 참여 신청 승인·거절
groups.post("/:code/requests/:uid", async (c) => {
  const u = requireUser(c);
  const g = await load(c, c.req.param("code"));
  if (g.owner_id !== u.id) fail(403, "host_only", "방장만 할 수 있어요");
  const uid = Number(c.req.param("uid"));
  const action = oneOf((await body(c)).action, ["approve", "reject"] as const, "처리");
  const m = await c.env.DB.prepare("SELECT state FROM chat_group_members WHERE group_id = ? AND user_id = ?").bind(g.id, uid).first<{ state: string }>();
  if (m?.state !== "pending") fail(404, "not_found", "참여 신청을 찾을 수 없어요");
  if (action === "approve") {
    if (g.member_count >= GROUP_MAX_MEMBERS) fail(409, "full", `모임은 ${GROUP_MAX_MEMBERS}명까지 참여할 수 있어요`);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE chat_group_members SET state = 'member', note = '', joined_at = datetime('now') WHERE group_id = ? AND user_id = ?").bind(g.id, uid),
      c.env.DB.prepare("UPDATE chat_groups SET member_count = member_count + 1 WHERE id = ?").bind(g.id),
    ]);
  } else {
    await c.env.DB.prepare("DELETE FROM chat_group_members WHERE group_id = ? AND user_id = ?").bind(g.id, uid).run();
  }
  return c.json({ ok: true });
});

// 방장: 메시지를 보고 그 사람을 내보내기 (다시 참여할 수 없음). 누구인지는 방장에게도 알려 주지 않아요
groups.post("/:code/kick", async (c) => {
  const u = requireUser(c);
  const g = await load(c, c.req.param("code"));
  if (g.owner_id !== u.id) fail(403, "host_only", "방장만 내보낼 수 있어요");
  const msgId = Number((await body(c)).messageId);
  const msg = await c.env.DB.prepare("SELECT user_id FROM chat_messages WHERE id = ? AND room = ?").bind(msgId, room(g)).first<{ user_id: number }>();
  if (!msg) fail(404, "not_found", "메시지를 찾을 수 없어요");
  if (msg!.user_id === u.id) fail(400, "self", "나 자신은 내보낼 수 없어요");
  const m = await c.env.DB.prepare("SELECT state FROM chat_group_members WHERE group_id = ? AND user_id = ?").bind(g.id, msg!.user_id).first<{ state: string }>();
  const wasMember = m?.state === "member";
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO chat_group_members (group_id, user_id, state) VALUES (?, ?, 'banned')
       ON CONFLICT (group_id, user_id) DO UPDATE SET state = 'banned', note = ''`,
    ).bind(g.id, msg!.user_id),
    ...(wasMember ? [c.env.DB.prepare("UPDATE chat_groups SET member_count = member_count - 1 WHERE id = ?").bind(g.id)] : []),
  ]);
  await chatKick(c.env, room(g), { uid: msg!.user_id, message: "방장이 모임에서 내보냈어요" });
  await chatBroadcast(c.env, room(g), { t: "notice", message: "방장이 한 분을 내보냈어요" });
  return c.json({ ok: true });
});

// 모임 채팅 들어가기 (WebSocket)
groups.get("/:code/ws", async (c) => {
  const g = await load(c, c.req.param("code"));
  const u = c.get("user");
  const { state, as } = await stateOf(c, g, u);
  if (!readable(g, u, state)) fail(403, "not_member", "모임에 참여한 사람만 대화를 볼 수 있어요");
  const base = whoFor({ access: as === "industry" || g.industry_only ? "industry" : "open" }, u, as || undefined, crypto.randomUUID());
  // 참여하지 않았으면 구경만 (운영자는 언제나 말할 수 있음)
  const member = isIn(state) || u?.role === "admin";
  const who = { ...base, host: state === "owner", canWrite: base.canWrite && member, why: !u ? "login" : base.why === "restricted" ? "restricted" : member ? base.why : "join" };
  return connect(c, room(g), who);
});
