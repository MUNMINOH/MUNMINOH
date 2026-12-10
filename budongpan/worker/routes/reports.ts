import { Hono } from "hono";
import { AUTO_HIDE_REPORT_COUNT, IMMEDIATE_HIDE_REASONS, REPORT_REASONS } from "../../shared/constants";
import { chatBroadcast, dropRoomsCache } from "../chat";
import { activeRestriction } from "../lib/auth";
import { notifyAdmins } from "../lib/notify";
import { type AppEnv, body, clientIp, fail, oneOf, rateLimit, sha256, str } from "../lib/util";

const r = new Hono<AppEnv>();

// 비회원 권리침해 신고: 연락처 꼴(메일·전화), 같은 IP 에서 하루에 바로 가릴 수 있는 횟수
const CONTACT_RE = /^([^@\s]+@[^@\s]+\.[^@\s]+|\+?\d{9,13})$/;
const GUEST_IMMEDIATE_PER_DAY = 1;

const TABLE = { listing: "listings", post: "posts", comment: "comments", job: "jobs", chat: "chat_messages", group: "chat_groups" } as const;

// 신고 접수. 로그인 없이도 됩니다 (매수자의 허위매물 신고, 글에 거론된 당사자의 권리침해 신고).
r.post("/", async (c) => {
  const b = await body(c);
  const type = oneOf(b.target_type, ["listing", "post", "comment", "job", "chat", "group"] as const, "신고 대상");
  const id = Number(b.target_id);
  if (!Number.isInteger(id) || id <= 0) fail(400, "bad_target", "신고 대상을 찾을 수 없어요");
  const reasons = type === "comment" || type === "chat" || type === "group" ? REPORT_REASONS.post : REPORT_REASONS[type];
  const reason = oneOf(b.reason, reasons, "신고 사유");
  const detail = str(b.detail, 2000);
  const contact = str(b.contact, 100);
  const u = c.get("user");
  const ipHash = await sha256(clientIp(c));
  await rateLimit(c, "report", u ? String(u.id) : ipHash, 30, 60 * 24);
  if (!u && reason === "rights" && !contact) fail(400, "contact_required", "권리침해 신고는 처리 결과를 알려 드릴 연락처가 필요해요");
  // 비회원 연락처는 메일 주소나 전화번호 꼴이어야 해요 (아무 글자나 넣고 바로 가리는 것 막기)
  if (!u && contact && !CONTACT_RE.test(contact.replace(/[\s-]/g, ""))) fail(400, "bad_contact", "연락처는 이메일 주소나 전화번호로 적어 주세요");

  const target = await c.env.DB.prepare(`SELECT id, status FROM ${TABLE[type]} WHERE id = ?`).bind(id).first<{ status: string }>();
  if (!target) fail(404, "not_found", "신고 대상을 찾을 수 없어요");

  const reporterKey = u ? `u:${u.id}` : `ip:${ipHash}`;
  const ins = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO reports (target_type, target_id, reason, detail, contact, reporter_id, reporter_key)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(type, id, reason, detail, contact, u?.id ?? null, reporterKey)
    .run();
  if (!ins.meta.changes) return c.json({ ok: true, duplicate: true });

  // 임시조치: 글·댓글은 권리침해 신고가 들어오면 확인 전이라도 바로 비공개, 그 밖의 사유는 신고가 쌓이면 비공개.
  // 매물·공고는 운영자가 확인한 뒤에만 비공개로 바꿉니다.
  let hidden = false;
  if ((type === "post" || type === "comment" || type === "chat") && target!.status === "visible") {
    const n = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM reports WHERE target_type = ? AND target_id = ? AND status = 'open'",
    )
      .bind(type, id)
      .first<{ n: number }>();
    // 권리침해 신고로 바로 가리는 건 믿을 만한 신고자일 때만: 업계 인증 회원이거나 가입 3일이 지난 회원, 또는 연락처를 남긴 비회원(당사자).
    // 갓 만든 계정의 권리침해 신고는 운영자 확인 대기열로 보내요 (새 계정으로 글을 몰아 내리는 것 막기)
    // 이용 제한 중인 회원은 믿을 만한 신고자로 치지 않고, 비회원은 같은 IP 에서 하루 한 번만 바로 가려요 (그 뒤로는 운영자 확인 대기)
    let trusted = !u;
    if (u) {
      const age = await c.env.DB.prepare("SELECT created_at <= datetime('now', '-3 days') AS old FROM users WHERE id = ?").bind(u.id).first<{ old: number }>();
      trusted = !activeRestriction(u) && (!!u.lounge_verified_at || !!age?.old || u.role === "admin");
    } else if (IMMEDIATE_HIDE_REASONS.includes(reason)) {
      const used = await c.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM reports WHERE reporter_key = ? AND reason = ? AND created_at > datetime('now', '-1 day')",
      )
        .bind(reporterKey, reason)
        .first<{ n: number }>();
      trusted = (used?.n ?? 0) <= GUEST_IMMEDIATE_PER_DAY;
    }
    const immediate = IMMEDIATE_HIDE_REASONS.includes(reason) && trusted;
    if (immediate || (n?.n ?? 0) >= AUTO_HIDE_REPORT_COUNT) {
      await c.env.DB.prepare(`UPDATE ${TABLE[type]} SET status = 'temp_hidden', hidden_at = datetime('now') WHERE id = ?`).bind(id).run();
      hidden = true;
      // 채팅은 방에 있는 사람들 화면에서도 바로 내려요
      if (type === "chat") {
        const m = await c.env.DB.prepare("SELECT room FROM chat_messages WHERE id = ?").bind(id).first<{ room: string }>();
        if (m) await chatBroadcast(c.env, m.room, { t: "del", id });
        await dropRoomsCache(c);
      }
    }
  }
  // 운영자 기기로 알려요 (가려졌으면 더 급하게)
  const what = { listing: "매물", post: "글", comment: "댓글", job: "공고", chat: "채팅", group: "모임" }[type];
  c.executionCtx.waitUntil(
    notifyAdmins(c.env, {
      title: hidden ? `신고로 임시 비공개: ${what}` : `새 신고: ${what}`,
      body: reason === "rights" ? "권리침해 신고예요. 운영 화면에서 확인해 주세요." : "운영 화면에서 확인해 주세요.",
      url: "/admin",
      tag: "admin-report",
    }),
  );
  return c.json({ ok: true, hidden });
});

export default r;
