import { isIndustryBoard } from "../../shared/constants";
import { adminEmails } from "./auth";
import { type PushMessage, makeVapidKeys, sendPush } from "./push";
import type { Env } from "./util";

// 알림 만들기 + 푸시 보내기. 응답을 늦추지 않도록 waitUntil 안에서 돌려요.

type Keys = { publicKey: string; privateJwk: JsonWebKey };

export async function vapidKeys(env: Env): Promise<Keys> {
  const get = () => env.DB.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first<{ value: string }>();
  let row = await get();
  if (!row) {
    // 동시에 두 번 만들어도 먼저 들어간 하나만 남아요
    await env.DB.prepare("INSERT OR IGNORE INTO app_keys (name, value) VALUES ('vapid', ?)").bind(JSON.stringify(await makeVapidKeys())).run();
    row = await get();
  }
  return JSON.parse(row!.value) as Keys;
}

type Kind = "comment" | "reply" | "solved";

// 같은 글의 안 읽은 알림이 있으면 개수만 올리고(푸시 안 함), 없으면 새로 만들고 푸시해요
async function upsert(env: Env, userId: number, kind: Kind, postId: number, commentId: number) {
  const up = await env.DB.prepare(
    `UPDATE notifications SET n = n + 1, comment_id = ?, created_at = datetime('now')
     WHERE user_id = ? AND kind = ? AND post_id = ? AND read_at IS NULL`,
  )
    .bind(commentId, userId, kind, postId)
    .run();
  if (up.meta.changes > 0) return false;
  await env.DB.prepare("INSERT INTO notifications (user_id, kind, post_id, comment_id) VALUES (?, ?, ?, ?)").bind(userId, kind, postId, commentId).run();
  return true;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

async function pushTo(env: Env, userIds: number[], msg: (uid: number) => PushMessage) {
  if (!userIds.length) return;
  const { results } = await env.DB.prepare(
    `SELECT id, user_id, endpoint, p256dh, auth FROM push_subs WHERE user_id IN (${userIds.map(() => "?").join(",")})`,
  )
    .bind(...userIds)
    .all<{ id: number; user_id: number; endpoint: string; p256dh: string; auth: string }>();
  if (!results.length) return;
  const keys = await vapidKeys(env);
  await Promise.all(
    results.map(async (s) => {
      try {
        const r = await sendPush(s, msg(s.user_id), keys);
        if (r.gone) await env.DB.prepare("DELETE FROM push_subs WHERE id = ?").bind(s.id).run();
        else if (r.status >= 400) await env.DB.prepare("UPDATE push_subs SET fails = fails + 1 WHERE id = ?").bind(s.id).run();
        else await env.DB.prepare("UPDATE push_subs SET fails = 0 WHERE id = ? AND fails > 0").bind(s.id).run();
      } catch (e) {
        console.error("push", e);
        await env.DB.prepare("UPDATE push_subs SET fails = fails + 1 WHERE id = ?").bind(s.id).run();
      }
    }),
  );
}

// 새 댓글: 글쓴이에게 '내 글에 새 댓글', 먼저 댓글 단 사람들에게 '댓글 단 글에 새 댓글'
export async function notifyComment(env: Env, postId: number, commentId: number, actorId: number) {
  try {
    const p = await env.DB.prepare("SELECT user_id, lounge, title FROM posts WHERE id = ? AND status = 'visible'")
      .bind(postId)
      .first<{ user_id: number; lounge: string; title: string }>();
    if (!p) return;
    const cm = await env.DB.prepare("SELECT body FROM comments WHERE id = ?").bind(commentId).first<{ body: string }>();
    const { results: others } = await env.DB.prepare(
      `SELECT DISTINCT c.user_id FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.post_id = ? AND c.status = 'visible' AND c.user_id NOT IN (?, ?) AND u.deleted_at IS NULL LIMIT 50`,
    )
      .bind(postId, actorId, p.user_id)
      .all<{ user_id: number }>();
    const author = p.user_id !== actorId ? [p.user_id] : [];
    const fresh: number[] = [];
    for (const uid of author) if (await upsert(env, uid, "comment", postId, commentId)) fresh.push(uid);
    for (const { user_id } of others) if (await upsert(env, user_id, "reply", postId, commentId)) fresh.push(user_id);
    // 업계 라운지 글은 잠금 화면에 댓글 내용을 띄우지 않아요
    const snippet = isIndustryBoard(p.lounge) ? "" : ` ${clip((cm?.body || "").replace(/\s+/g, " "), 60)}`;
    await pushTo(env, fresh, (uid) => ({
      title: uid === p.user_id ? "내 글에 새 댓글" : "댓글 단 글에 새 댓글",
      body: `「${clip(p.title, 30)}」${snippet}`,
      url: `/lounge/post/${postId}`,
      tag: `post-${postId}`,
    }));
  } catch (e) {
    console.error("notifyComment", e);
  }
}

export async function notifySolved(env: Env, postId: number, commentId: number) {
  try {
    const row = await env.DB.prepare(
      "SELECT c.user_id, p.title FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ? AND c.post_id = ?",
    )
      .bind(commentId, postId)
      .first<{ user_id: number; title: string }>();
    if (!row) return;
    if (await upsert(env, row.user_id, "solved", postId, commentId)) {
      await pushTo(env, [row.user_id], () => ({
        title: "내 답이 채택됐어요",
        body: `「${clip(row.title, 30)}」`,
        url: `/lounge/post/${postId}`,
        tag: `post-${postId}`,
      }));
    }
  } catch (e) {
    console.error("notifySolved", e);
  }
}

// 운영자 기기로 푸시: 인증 서류 접수, 신고, 권리침해로 임시 비공개 (운영 화면을 열지 않아도 알게)
export async function notifyAdmins(env: Env, msg: PushMessage) {
  try {
    const emails = adminEmails(env.ADMIN_EMAILS);
    if (!emails.length) return;
    const { results } = await env.DB.prepare(`SELECT id FROM users WHERE lower(email) IN (${emails.map(() => "?").join(",")}) AND deleted_at IS NULL`)
      .bind(...emails)
      .all<{ id: number }>();
    await pushTo(env, results.map((r) => r.id), () => msg);
  } catch (e) {
    console.error("notifyAdmins", e);
  }
}

export const VERIFY_LABEL: Record<string, string> = { lounge: "업계 인증", broker: "중개사 인증", owner: "건물주 인증", recruiter: "구인 회사 인증" };

// 인증 승인·반려를 신청한 사람에게 알려요 (알림함 + 푸시)
export async function notifyVerify(env: Env, userId: number, kind: string, ok: boolean, reason: string | null) {
  try {
    const note = ok ? `ok|${kind}` : `no|${kind}|${(reason || "").replace(/\|/g, "/")}`;
    await env.DB.prepare("INSERT INTO notifications (user_id, kind, post_id, note) VALUES (?, 'verify', 0, ?)").bind(userId, note).run();
    const label = VERIFY_LABEL[kind] ?? "인증";
    await pushTo(env, [userId], () => ({
      title: ok ? `${label}이 승인됐어요` : `${label}이 반려됐어요`,
      body: ok ? (kind === "lounge" ? "이제 업계 라운지에서 읽고 쓸 수 있어요." : "내 정보에서 확인해 주세요.") : clip(reason || "사유를 확인하고 다시 신청해 주세요.", 80),
      url: ok && kind === "lounge" ? "/lounge?ch=industry" : "/verify",
      tag: `verify-${kind}`,
    }));
  } catch (e) {
    console.error("notifyVerify", e);
  }
}

export async function pushTest(env: Env, userId: number) {
  await pushTo(env, [userId], () => ({ title: "부동판 알림이 켜졌어요", body: "내 글에 댓글이 달리면 이렇게 알려 드려요.", url: "/notifications", tag: "test" }));
}
