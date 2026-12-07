import { Hono } from "hono";
import { LOUNGES } from "../../shared/constants";
import { findNameMentions } from "../../shared/names";
import { requireLounge, requireUser } from "../lib/auth";
import { type AppEnv, type C, HttpError, body, fail, oneOf, rateLimit, str } from "../lib/util";

const r = new Hono<AppEnv>();
const PAGE = 20;

function canRead(c: C) {
  if (c.env.LOUNGE_PUBLIC_READ === "1") return;
  requireLounge(c);
}

// 실명이 들어 있으면 글쓴이가 확인(ackNames)해야 올라갑니다
function checkNames(text: string, ack: unknown) {
  const hits = findNameMentions(text);
  if (hits.length && ack !== true) {
    throw new HttpError(409, "name_warning", "특정 회사나 사람 이름이 들어 있는 것 같아요", { hits });
  }
}

r.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT lounge, COUNT(*) AS posts, MAX(created_at) AS last_at FROM posts WHERE status = 'visible' GROUP BY lounge`,
  ).all<{ lounge: string; posts: number; last_at: string }>();
  const by = Object.fromEntries(results.map((x) => [x.lounge, x]));
  return c.json({ items: LOUNGES.map((l) => ({ ...l, posts: by[l.id]?.posts ?? 0, lastAt: by[l.id]?.last_at ?? null })) });
});

const POST_LIST_COLS = `p.id, p.lounge, p.title, substr(p.body, 1, 120) AS excerpt, p.author_industry, p.author_years,
  p.views, p.comment_count, p.like_count, p.created_at`;

r.get("/posts", async (c) => {
  canRead(c);
  const q = c.req.query();
  const where = ["p.status = 'visible'"];
  const args: (string | number)[] = [];
  if (q.lounge) {
    where.push("p.lounge = ?");
    args.push(oneOf(q.lounge, LOUNGES, "라운지"));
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
  canRead(c);
  const id = Number(c.req.param("id"));
  const u = c.get("user");
  const p = await c.env.DB.prepare(
    `SELECT id, lounge, user_id, author_industry, author_years, title, body, status, views, comment_count, like_count, created_at, updated_at
     FROM posts WHERE id = ? AND status != 'deleted'`,
  )
    .bind(id)
    .first<Record<string, unknown> & { user_id: number; status: string }>();
  if (!p) fail(404, "not_found", "글을 찾을 수 없어요");
  const mine = !!u && u.id === p!.user_id;
  const admin = u?.role === "admin";
  if (p!.status === "removed" && !admin) fail(404, "not_found", "운영 정책에 따라 삭제된 글이에요");
  const hidden = p!.status === "temp_hidden";
  c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE posts SET views = views + 1 WHERE id = ?").bind(id).run());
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
  const u = requireLounge(c);
  await rateLimit(c, "post", String(u.id), 20, 60 * 24);
  const b = await body(c);
  const lounge = oneOf(b.lounge, LOUNGES, "라운지");
  const title = str(b.title, 80, { required: true, name: "제목" });
  const text = str(b.body, 10000, { required: true, name: "내용" });
  checkNames(title + "\n" + text, b.ackNames);
  const row = await c.env.DB.prepare(
    "INSERT INTO posts (lounge, user_id, author_industry, author_years, title, body) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(lounge, u.id, u.lounge_industry, u.lounge_years, title, text)
    .first<{ id: number }>();
  return c.json({ id: row!.id });
});

async function ownPost(c: C, id: number) {
  const u = requireUser(c);
  const p = await c.env.DB.prepare("SELECT id, status FROM posts WHERE id = ? AND user_id = ? AND status != 'deleted'").bind(id, u.id).first<{ status: string }>();
  if (!p) fail(404, "not_found", "내 글이 아니에요");
  return p!;
}

r.put("/posts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const p = await ownPost(c, id);
  if (p.status !== "visible") fail(403, "hidden", "비공개된 글은 고칠 수 없어요. 이의 제기를 이용해 주세요");
  const b = await body(c);
  const title = str(b.title, 80, { required: true, name: "제목" });
  const text = str(b.body, 10000, { required: true, name: "내용" });
  checkNames(title + "\n" + text, b.ackNames);
  await c.env.DB.prepare("UPDATE posts SET title = ?, body = ?, updated_at = datetime('now') WHERE id = ?").bind(title, text, id).run();
  return c.json({ ok: true });
});

r.delete("/posts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await ownPost(c, id);
  await c.env.DB.prepare("UPDATE posts SET status = 'deleted', body = '', updated_at = datetime('now') WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

r.post("/posts/:id/comments", async (c) => {
  const u = requireLounge(c);
  await rateLimit(c, "comment", String(u.id), 200, 60 * 24);
  const id = Number(c.req.param("id"));
  const b = await body(c);
  const text = str(b.body, 2000, { required: true, name: "댓글" });
  checkNames(text, b.ackNames);
  const p = await c.env.DB.prepare("SELECT id FROM posts WHERE id = ? AND status = 'visible'").bind(id).first();
  if (!p) fail(404, "not_found", "댓글을 달 수 없는 글이에요");
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (?, ?, ?, ?, ?)")
      .bind(id, u.id, u.lounge_industry, u.lounge_years, text),
    c.env.DB.prepare("UPDATE posts SET comment_count = comment_count + 1 WHERE id = ?").bind(id),
  ]);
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
  const u = requireLounge(c);
  const id = Number(c.req.param("id"));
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
    `SELECT id, lounge, title, status, comment_count, like_count, views, created_at FROM posts
     WHERE user_id = ? AND status != 'deleted' ORDER BY id DESC LIMIT 100`,
  )
    .bind(u.id)
    .all();
  return c.json({ items: results });
});

export default r;
