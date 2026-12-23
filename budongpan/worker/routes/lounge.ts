import { Hono } from "hono";
import type { AreaData, AreaStats } from "../../shared/areaStats";
import { areaFromAddress, LOUNGES, MEMBER_ROLES, ASK_TAGS, NOTICE_TAG, OWNER_VERIFIED_TAG, TEAM_TAG, boardTags, isAskTag, isIndustryBoard, loungeGroup } from "../../shared/constants";
import { findNameMentions } from "../../shared/names";
import { assertCanWrite, requireLounge, requireUser } from "../lib/auth";
import { notifyComment, notifySolved } from "../lib/notify";
import { type AppEnv, type C, HttpError, type User, body, fail, oneOf, rateLimit, str } from "../lib/util";

const r = new Hono<AppEnv>();
const PAGE = 20;

// 업계 라운지는 설정에 따라 읽기를 막을 수 있고, 토픽·건물주·임차인 모임은 언제나 누구나 읽어요
const publicRead = (c: C) => c.env.LOUNGE_PUBLIC_READ === "1" || !!c.get("user")?.lounge_verified_at || c.get("user")?.role === "admin";
function canRead(c: C, lounge: string) {
  if (!isIndustryBoard(lounge) || publicRead(c)) return;
  requireLounge(c);
}

// 글쓴이 표시: 업계 라운지는 업종·연차, 토픽·건물주·임차인 모임은 고른 역할 (업계 인증한 사람은 업종·연차도 고를 수 있음)
// 토픽에서 역할을 안 고르면 업계 인증한 사람은 업종·연차로 보여요
// 운영자는 어느 게시판이든 '부동판 운영팀'으로만 써요
function authorFor(c: C, lounge: string, role: unknown): { u: User; industry: string; years: string } {
  const cur = c.get("user");
  if (cur?.role === "admin") return { u: cur, industry: TEAM_TAG, years: "" };
  if (isIndustryBoard(lounge)) {
    const u = requireLounge(c);
    return { u, industry: u.lounge_industry!, years: u.lounge_years! };
  }
  const u = requireUser(c);
  if ((role == null || role === "") && loungeGroup(lounge) === "topic" && u.lounge_verified_at) role = "industry";
  if (role === "industry") {
    if (!u.lounge_verified_at) fail(403, "lounge_verification_required", "업계 인증 후에 업종·연차로 쓸 수 있어요");
    return { u, industry: u.lounge_industry!, years: u.lounge_years! };
  }
  const id = oneOf(role, MEMBER_ROLES, "보일 역할");
  // 등기부로 확인한 건물주는 '등기 확인' 표시
  const tag = id === "owner" && u.owner_verified_at ? OWNER_VERIFIED_TAG : id;
  return { u, industry: `m:${tag}`, years: "" };
}

function areaOf(v: unknown): string | null {
  if (v == null || v === "") return null;
  const a = String(v).trim().replace(/\s+/g, " ").slice(0, 12);
  if (!/^[가-힣A-Za-z0-9 ·]+$/.test(a)) fail(400, "bad_area", "동네는 한글·영문·숫자로 12자까지 적어 주세요 (예: 성수동)");
  return a;
}

// 말머리: 게시판마다 정해진 것 중 하나 (안 고르면 없음)
function tagOf(lounge: string, v: unknown, admin = false): string | null {
  if (v == null || v === "") return null;
  if (admin && v === NOTICE_TAG) return NOTICE_TAG;
  if (typeof v !== "string" || !boardTags(lounge).includes(v)) fail(400, "bad_tag", "말머리를 다시 골라 주세요");
  return v as string;
}

// 실명이 들어 있으면 글쓴이가 확인(ackNames)해야 올라갑니다
function checkNames(text: string, ack: unknown) {
  const hits = findNameMentions(text);
  if (hits.length && ack !== true) {
    throw new HttpError(409, "name_warning", "특정 회사나 사람 이름이 들어 있는 것 같아요", { hits });
  }
}

// 동네 숫자: 매거진 빌드가 만드는 공개 자료 요약(magazine/scripts/build_site.py 의 area_numbers)을 읽어요
const AREA_DATA = "https://cadence.bldgrunner.com/data/areas.json";
export function pickArea(d: AreaData, area: string): AreaStats | null {
  const key = [area, `${area}동`, areaFromAddress(area) ?? ""].find((k) => Object.hasOwn(d.areas, k)); // "성수"·"성수동2가"로 찾아도 성수동
  // "대구 중구 남산동"처럼 다른 도시를 적으면 이름이 같은 서울 동네 숫자를 붙이지 않아요
  const [first, ...more] = area.split(" ");
  if (key && more.length && !first.startsWith("서울") && !first.startsWith(key) && !d.areas[key].some((x) => x.gu === first)) return null;
  return key ? { area: key, asOf: d.asOf, months: d.months, shareOut: d.shareOut, rentLabel: d.rentLabel, items: d.areas[key] } : null;
}
export const numberAreas = (d: AreaData) =>
  Object.entries(d.areas).filter(([, v]) => v.some((x) => x.n >= 3 && x.rent.length > 0)).map(([k]) => k);
export async function areaData(ms = 5000): Promise<AreaData> {
  const res = await fetch(AREA_DATA, { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 3600, "300-599": 0 } }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json<AreaData>();
}
r.get("/area-stats", async (c) => {
  const area = areaOf(c.req.query("area"));
  if (!area) return c.json({ stats: null });
  try {
    const stats = pickArea(await areaData(), area);
    c.header("Cache-Control", "public, max-age=3600");
    return c.json({ stats });
  } catch (e) {
    // 숫자는 곁들이는 자료라, 못 받으면 칸만 숨기고 동네 글은 그대로 보여 줘요
    console.log("동네 숫자", String((e as Error).message || e));
    c.header("Cache-Control", "no-store");
    return c.json({ stats: null });
  }
});

r.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT lounge, COUNT(*) AS posts, MAX(created_at) AS last_at FROM posts WHERE status = 'visible' GROUP BY lounge`,
  ).all<{ lounge: string; posts: number; last_at: string }>();
  const by = Object.fromEntries(results.map((x) => [x.lounge, x]));
  const { results: areas } = await c.env.DB.prepare(
    // 업계 라운지 글은 인증한 사람에게만 세어 보여요 (글이 있다는 것도 비인증자에게 드러나지 않게)
    `SELECT area, COUNT(*) AS n FROM posts WHERE status = 'visible' AND area IS NOT NULL
     ${publicRead(c) ? "" : `AND lounge IN (${LOUNGES.filter((l) => l.group !== "industry").map((l) => `'${l.id}'`).join(",")})`}
     GROUP BY area ORDER BY n DESC LIMIT 16`,
  ).all<{ area: string; n: number }>();
  return c.json({ items: LOUNGES.map((l) => ({ ...l, posts: by[l.id]?.posts ?? 0, lastAt: by[l.id]?.last_at ?? null })), areas });
});

const POST_LIST_COLS = `p.id, p.lounge, p.title, substr(p.body, 1, 120) AS excerpt, p.author_industry, p.author_years,
  p.views, p.comment_count, p.like_count, p.created_at, p.area, p.tag, (p.solved_comment_id IS NOT NULL) AS solved`;

r.get("/posts", async (c) => {
  const q = c.req.query();
  const where = ["p.status = 'visible'"];
  const args: (string | number)[] = [];
  const inGroup = (g: string) => {
    const ids = LOUNGES.filter((l) => l.group === g).map((l) => l.id);
    where.push(`p.lounge IN (${ids.map(() => "?").join(",")})`);
    args.push(...ids);
  };
  if (q.lounge) {
    const lounge = oneOf(q.lounge, LOUNGES, "게시판");
    canRead(c, lounge);
    where.push("p.lounge = ?");
    args.push(lounge);
  } else if (q.group === "open" || q.group === "industry" || q.group === "topic") {
    if (q.group === "industry") canRead(c, "building");
    inGroup(q.group);
  } else if (!publicRead(c)) {
    // 업계 라운지를 못 읽는 사람에게는 토픽·건물주·임차인 모임 글만
    const ids = LOUNGES.filter((l) => l.group !== "industry").map((l) => l.id);
    where.push(`p.lounge IN (${ids.map(() => "?").join(",")})`);
    args.push(...ids);
  }
  if (q.tag && q.lounge) {
    where.push("p.tag = ?");
    args.push(tagOf(q.lounge, q.tag, true)!);
  }
  // 답을 기다리는 질문: 질문 말머리인데 아직 댓글이 없는 글
  if (q.unanswered === "1") {
    where.push(`p.tag IN (${ASK_TAGS.map(() => "?").join(",")}) AND p.comment_count = 0 AND p.solved_comment_id IS NULL`);
    args.push(...ASK_TAGS);
  }
  if (q.area) {
    where.push("p.area = ?");
    args.push(areaOf(q.area)!);
  }
  // 동네 이야기: 동네를 붙인 글만 (게시판 상관없이)
  if (q.local === "1") where.push("p.area IS NOT NULL");
  // 실시간 새 글 확인: 화면에 있는 가장 최근 글보다 뒤에 올라온 글만 (커뮤니티 피드가 15초마다 물어봐요)
  if (q.after) {
    where.push("p.id > ?");
    args.push(Math.max(0, Number(q.after) || 0));
  }
  if (q.q) {
    where.push("(p.title LIKE ? OR p.body LIKE ?)");
    const like = `%${q.q.slice(0, 40).replace(/[%_]/g, "")}%`;
    args.push(like, like);
  }
  let order = "p.created_at DESC";
  if (q.sort === "hot") {
    where.push("p.created_at > datetime('now', '-7 days')");
    order = "(p.like_count * 3 + p.comment_count * 2 + p.views / 20) DESC, p.created_at DESC";
  }
  const page = Math.max(1, Number(q.page) || 1);
  const { results } = await c.env.DB.prepare(
    `SELECT ${POST_LIST_COLS} FROM posts p WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}`,
  )
    .bind(...args)
    .all();
  return c.json({ items: results.slice(0, PAGE), hasMore: results.length > PAGE, page });
});

r.get("/posts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const u = c.get("user");
  const p = await c.env.DB.prepare(
    `SELECT id, lounge, user_id, author_industry, author_years, title, body, status, views, comment_count, like_count, created_at, updated_at, area, tag, solved_comment_id
     FROM posts WHERE id = ? AND status != 'deleted'`,
  )
    .bind(id)
    .first<Record<string, unknown> & { user_id: number; status: string }>();
  if (!p) fail(404, "not_found", "글을 찾을 수 없어요");
  canRead(c, p!.lounge as string);
  const mine = !!u && u.id === p!.user_id;
  const admin = u?.role === "admin";
  if (p!.status === "removed" && !admin) fail(404, "not_found", "운영정책에 따라 삭제된 글이에요");
  const hidden = p!.status === "temp_hidden";
  // 검색 로봇이 연 것은 조회수로 세지 않아요
  if (!/bot|crawl|spider|yeti/i.test(c.req.header("user-agent") || "")) c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE posts SET views = views + 1 WHERE id = ?").bind(id).run());
  const { results: comments } = await c.env.DB.prepare(
    `SELECT id, user_id, author_industry, author_years, body, status, created_at FROM comments
     WHERE post_id = ? AND status != 'deleted' ORDER BY id ASC`,
  )
    .bind(id)
    .all<{ id: number; user_id: number; status: string; body: string }>();
  const liked = u
    ? !!(await c.env.DB.prepare("SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?").bind(id, u.id).first())
    : false;
  const { user_id, ...post } = p!;
  // 임시조치된 글은 댓글도 함께 가립니다 (댓글에 같은 내용이 옮겨 적혀 있을 수 있음)
  const showComments = !hidden || mine || admin;
  return c.json({
    post: { ...post, body: hidden && !mine && !admin ? "" : post.body, title: hidden && !mine && !admin ? "임시 비공개된 글" : post.title, mine, liked },
    comments: (showComments ? comments : []).map(({ user_id: cu, ...cm }) => ({
      ...cm,
      body: cm.status === "visible" || admin || (u && u.id === cu) ? cm.body : "",
      isAuthor: cu === user_id,
      mine: !!u && u.id === cu,
    })),
  });
});

r.post("/posts", async (c) => {
  const b = await body(c);
  const lounge = oneOf(b.lounge, LOUNGES, "게시판");
  const a = authorFor(c, lounge, b.role);
  const u = a.u;
  assertCanWrite(u);
  await rateLimit(c, "post", String(u.id), 20, 60 * 24);
  const area = areaOf(b.area);
  const tag = tagOf(lounge, b.tag, u.role === "admin");
  // 업계 라운지 글은 실제 업계 사람이 써요. 운영팀은 게시판 안내(공지)만 올려요
  if (u.role === "admin" && isIndustryBoard(lounge) && tag !== NOTICE_TAG) fail(403, "team_industry", "업계 라운지 글은 업계 사람이 직접 써요. 운영팀은 공지만 올릴 수 있어요");
  const title = str(b.title, 80, { required: true, name: "제목" });
  const text = str(b.body, 10000, { required: true, name: "내용" });
  checkNames(title + "\n" + text, b.ackNames);
  const row = await c.env.DB.prepare(
    "INSERT INTO posts (lounge, user_id, author_industry, author_years, title, body, area, tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(lounge, u.id, a.industry, a.years, title, text, area, tag)
    .first<{ id: number }>();
  return c.json({ id: row!.id });
});

async function ownPost(c: C, id: number) {
  const u = requireUser(c);
  const p = await c.env.DB.prepare("SELECT id, status, lounge, tag FROM posts WHERE id = ? AND user_id = ? AND status != 'deleted'")
    .bind(id, u.id)
    .first<{ status: string; lounge: string; tag: string | null }>();
  if (!p) fail(404, "not_found", "내 글이 아니에요");
  return p!;
}

r.put("/posts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const p = await ownPost(c, id);
  assertCanWrite(requireUser(c));
  if (p.status !== "visible") fail(403, "hidden", "비공개된 글은 고칠 수 없어요. 이의 제기를 이용해 주세요");
  const b = await body(c);
  const title = str(b.title, 80, { required: true, name: "제목" });
  const text = str(b.body, 10000, { required: true, name: "내용" });
  checkNames(title + "\n" + text, b.ackNames);
  const tag = "tag" in b ? tagOf(p.lounge, b.tag, c.get("user")?.role === "admin") : p.tag;
  const area = "area" in b ? areaOf(b.area) : undefined;
  await c.env.DB.prepare(
    `UPDATE posts SET title = ?, body = ?, tag = ?${area !== undefined ? ", area = ?" : ""}, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(title, text, tag, ...(area !== undefined ? [area] : []), id)
    .run();
  return c.json({ ok: true });
});

// 답변 채택: 질문 글을 쓴 사람이 가장 도움 된 댓글 하나를 고르거나(같은 댓글을 다시 누르면) 취소해요
r.post("/posts/:id/solve", async (c) => {
  const id = Number(c.req.param("id"));
  const u = requireUser(c);
  const p = await c.env.DB.prepare("SELECT user_id, tag, status, solved_comment_id FROM posts WHERE id = ? AND status = 'visible'")
    .bind(id)
    .first<{ user_id: number; tag: string | null; solved_comment_id: number | null }>();
  if (!p || p.user_id !== u.id) fail(404, "not_found", "내 글이 아니에요");
  if (!isAskTag(p!.tag)) fail(400, "not_question", "질문 말머리 글에서만 답을 채택할 수 있어요");
  const b = await body(c);
  const cid = Number(b.commentId);
  const cm = await c.env.DB.prepare("SELECT user_id FROM comments WHERE id = ? AND post_id = ? AND status = 'visible'")
    .bind(cid, id)
    .first<{ user_id: number }>();
  if (!cm) fail(404, "not_found", "채택할 댓글을 찾을 수 없어요");
  if (cm!.user_id === u.id) fail(400, "own_comment", "내 댓글은 채택할 수 없어요");
  const next = p!.solved_comment_id === cid ? null : cid;
  await c.env.DB.prepare("UPDATE posts SET solved_comment_id = ? WHERE id = ?").bind(next, id).run();
  if (next) c.executionCtx.waitUntil(notifySolved(c.env, id, next));
  return c.json({ solvedCommentId: next });
});

r.delete("/posts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await ownPost(c, id);
  await c.env.DB.prepare("UPDATE posts SET status = 'deleted', body = '', updated_at = datetime('now') WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

r.post("/posts/:id/comments", async (c) => {
  const id = Number(c.req.param("id"));
  const p = await c.env.DB.prepare("SELECT id, lounge FROM posts WHERE id = ? AND status = 'visible'").bind(id).first<{ lounge: string }>();
  if (!p) fail(404, "not_found", "댓글을 달 수 없는 글이에요");
  const b = await body(c);
  const a = authorFor(c, p!.lounge, b.role);
  const u = a.u;
  assertCanWrite(u);
  await rateLimit(c, "comment", String(u.id), 200, 60 * 24);
  const text = str(b.body, 2000, { required: true, name: "댓글" });
  checkNames(text, b.ackNames);
  const [ins] = await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind(id, u.id, a.industry, a.years, text),
    c.env.DB.prepare("UPDATE posts SET comment_count = comment_count + 1 WHERE id = ?").bind(id),
  ]);
  const cid = (ins.results as { id: number }[])[0]?.id;
  if (cid) c.executionCtx.waitUntil(notifyComment(c.env, id, cid, u.id));
  return c.json({ ok: true });
});

r.delete("/comments/:id", async (c) => {
  const u = requireUser(c);
  const id = Number(c.req.param("id"));
  const cm = await c.env.DB.prepare("SELECT post_id FROM comments WHERE id = ? AND user_id = ? AND status != 'deleted'").bind(id, u.id).first<{ post_id: number }>();
  if (!cm) fail(404, "not_found", "내 댓글이 아니에요");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE comments SET status = 'deleted', body = '' WHERE id = ?").bind(id),
    c.env.DB.prepare("UPDATE posts SET comment_count = MAX(comment_count - 1, 0) WHERE id = ?").bind(cm!.post_id),
  ]);
  return c.json({ ok: true });
});

r.post("/posts/:id/like", async (c) => {
  const id = Number(c.req.param("id"));
  const p = await c.env.DB.prepare("SELECT lounge FROM posts WHERE id = ? AND status = 'visible'").bind(id).first<{ lounge: string }>();
  if (!p) fail(404, "not_found", "글을 찾을 수 없어요");
  const u = !isIndustryBoard(p!.lounge) || c.get("user")?.role === "admin" ? requireUser(c) : requireLounge(c);
  const had = await c.env.DB.prepare("SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?").bind(id, u.id).first();
  if (had) {
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?").bind(id, u.id),
      c.env.DB.prepare("UPDATE posts SET like_count = MAX(like_count - 1, 0) WHERE id = ?").bind(id),
    ]);
  } else {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT OR IGNORE INTO post_likes (post_id, user_id) VALUES (?, ?)").bind(id, u.id),
      c.env.DB.prepare("UPDATE posts SET like_count = like_count + 1 WHERE id = ?").bind(id),
    ]);
  }
  return c.json({ liked: !had });
});

// 임시조치된 내 글에 대해 다시 공개해 달라고 요청 (이의 제기)
r.post("/posts/:id/objection", async (c) => {
  const id = Number(c.req.param("id"));
  const u = requireUser(c);
  const p = await ownPost(c, id);
  if (p.status !== "temp_hidden") fail(400, "not_hidden", "임시 비공개된 글만 이의를 제기할 수 있어요");
  const b = await body(c);
  const text = str(b.body, 2000, { required: true, name: "이의 내용" });
  const open = await c.env.DB.prepare("SELECT id FROM objections WHERE target_type = 'post' AND target_id = ? AND status = 'open'").bind(id).first();
  if (open) fail(409, "already_open", "이미 접수된 이의가 있어요");
  await c.env.DB.prepare("INSERT INTO objections (target_type, target_id, user_id, body) VALUES ('post', ?, ?, ?)").bind(id, u.id, text).run();
  return c.json({ ok: true });
});

r.get("/mine", async (c) => {
  const u = requireUser(c);
  const { results } = await c.env.DB.prepare(
    `SELECT id, lounge, title, status, comment_count, like_count, views, created_at, tag FROM posts
     WHERE user_id = ? AND status != 'deleted' ORDER BY id DESC LIMIT 100`,
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

export default r;
