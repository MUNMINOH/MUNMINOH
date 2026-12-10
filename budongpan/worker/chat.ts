import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { CHAT_KEEP_DAYS, CHAT_MAX_LEN, CHAT_ROOMS, MEMBER_ROLES, OWNER_VERIFIED_TAG, TEAM_TAG } from "../shared/constants";
import { findNameMentions } from "../shared/names";
import { activeRestriction, requireAdmin } from "./lib/auth";
import { type AppEnv, type C, type Env, type User, audit, fail } from "./lib/util";

// 실시간 채팅방
//  - 방마다 Durable Object 하나가 연결(WebSocket)을 붙잡고, 새 메시지를 방 안 모두에게 바로 보내요.
//  - 메시지는 D1 chat_messages 에 남겨서 신고·제재·보관 기간 정리를 글·댓글과 같은 방식으로 해요.
//  - 누가 쓸 수 있는지는 Worker(아래 chat 라우터)가 로그인 정보로 정해서 Durable Object 에 넘겨요.

type Room = (typeof CHAT_ROOMS)[number];
const roomOf = (id: string) => CHAT_ROOMS.find((r) => r.id === id);

// 연결 하나에 붙어 있는 정보 (Durable Object 가 잠들었다 깨도 남아 있음)
type Who = {
  room: string;
  k: string; // 접속자 수를 셀 때 같은 사람으로 보는 키
  uid: number; // 0 = 비회원
  ind: string; // 표시: 업종 id · m:역할 · team
  yrs: string;
  canWrite: boolean;
  why: string; // 못 쓰는 이유 (화면 안내용)
  admin: boolean;
  host?: boolean; // 모임 방장
  h?: string; // 익명 꼬리표
};

type Row = { id: number; user_id: number; author_industry: string; author_years: string; handle: string; body: string; created_at: string; is_host: number };
const view = (r: Row, me: Who) => ({ id: r.id, ind: r.author_industry, yrs: r.author_years, h: r.handle, body: r.body, at: r.created_at, host: !!r.is_host, mine: me.uid > 0 && r.user_id === me.uid });
const COLS = "id, user_id, author_industry, author_years, handle, body, created_at, is_host";
// 말할 수 없는 이유(why 코드)를 사람이 읽을 문장으로
const READONLY_MSG: Record<string, string> = {
  login: "로그인하면 대화할 수 있어요",
  role: "어떤 역할로 보일지 먼저 골라 주세요",
  verify: "업계 인증한 사람만 말할 수 있어요",
  join: "모임에 참여해야 말할 수 있어요",
  restricted: "운영정책 위반으로 지금은 대화에 참여할 수 없어요",
};

// 방 이름: 정해진 방(talk 등) 또는 모임(g + 번호)
export const isRoomKey = (k: string) => /^([a-z]{2,20}|g\d{1,10})$/.test(k);
const groupIdOf = (room: string) => (room.startsWith("g") ? Number(room.slice(1)) : 0);

const HISTORY = 50;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

export class ChatRoom extends DurableObject<Env> {
  // 최근에 보낸 시각 (도배 막기). 잠들면 비워지지만 그 사이엔 보낸 사람이 없었다는 뜻이라 괜찮아요
  private sent = new Map<number, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // 연결 유지용 ping 은 깨우지 않고 바로 답해요 (비용 절약)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const room = url.searchParams.get("room") || "";
    if (url.pathname === "/stats") return Response.json({ online: this.online() });
    // 모임에서 내보내거나 모임이 닫히면 그 사람(또는 모두)의 연결을 끊어요
    if (url.pathname === "/kick" && req.method === "POST") {
      const { uid, all, message } = await req.json<{ uid?: number; all?: boolean; message: string }>();
      for (const ws of this.ctx.getWebSockets()) {
        const w = ws.deserializeAttachment() as Who | null;
        if (!all && w?.uid !== uid) continue;
        try {
          ws.send(JSON.stringify({ t: "kicked", message }));
          ws.close(4001, "kicked");
        } catch {}
      }
      this.each(() => ({ t: "online", n: this.online() }));
      return Response.json({ ok: true });
    }
    if (url.pathname === "/broadcast" && req.method === "POST") {
      const ev = await req.json<Record<string, unknown>>();
      this.each(() => ev);
      return Response.json({ ok: true });
    }
    if (url.pathname !== "/ws" || req.headers.get("Upgrade") !== "websocket") return new Response("not found", { status: 404 });

    const who = { ...(JSON.parse(req.headers.get("X-Chat-Who") || "{}") as Who), room };
    if (!isRoomKey(room)) return new Response("not found", { status: 404 });
    if (who.uid > 0 && !who.admin) who.h = await this.handle(who.uid);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(who);
    const history = await this.history(room, who);
    server.send(JSON.stringify({
      t: "hello",
      me: { canWrite: who.canWrite, why: who.why, ind: who.ind, yrs: who.yrs, h: who.h ?? "", admin: who.admin },
      ...history,
      online: this.online(),
    }));
    this.each(() => ({ t: "online", n: this.online() }), server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m: { t?: string; body?: unknown; ack?: unknown; before?: unknown };
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const who = ws.deserializeAttachment() as Who;
    const room = who.room;
    if (m.t === "more") {
      const before = Number(m.before);
      if (Number.isInteger(before) && before > 0) ws.send(JSON.stringify({ t: "older", ...(await this.history(room, who, before)) }));
      return;
    }
    if (m.t !== "send") return;
    const err = (code: string, message: string, extra: Record<string, unknown> = {}) => ws.send(JSON.stringify({ t: "err", code, message, ...extra }));
    if (!who.canWrite) return err("readonly", READONLY_MSG[who.why] || "이 방에서는 대화를 볼 수만 있어요");

    const text = String(m.body ?? "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) return;
    if (text.length > CHAT_MAX_LEN) return err("too_long", `한 번에 ${CHAT_MAX_LEN}자까지 보낼 수 있어요`);

    // 대화 중에 제재를 받거나 탈퇴했으면 바로 막아요
    const u = await this.env.DB.prepare("SELECT restricted_until, deleted_at FROM users WHERE id = ?").bind(who.uid).first<{ restricted_until: string | null; deleted_at: string | null }>();
    if (!u || u.deleted_at) return err("login_required", "다시 로그인해 주세요");
    if (!who.admin && activeRestriction(u)) return err("restricted", "운영정책 위반으로 지금은 대화에 참여할 수 없어요. 내 정보에서 사유를 확인할 수 있어요");
    const gid = groupIdOf(room);
    if (gid && !who.admin) {
      const g = await this.env.DB.prepare(
        "SELECT g.status, m.state FROM chat_groups g LEFT JOIN chat_group_members m ON m.group_id = g.id AND m.user_id = ? WHERE g.id = ?",
      )
        .bind(who.uid, gid)
        .first<{ status: string; state: string | null }>();
      if (g?.status !== "visible") return err("closed", "닫힌 모임이에요");
      if (g.state !== "owner" && g.state !== "member") return err("not_member", "모임에 참여해야 말할 수 있어요");
    }

    // 도배 막기: 10초에 5개, 같은 말 연달아 금지
    const now = Date.now();
    const times = (this.sent.get(who.uid) ?? []).filter((t) => now - t < 10_000);
    if (!who.admin && times.length >= 5) return err("slow_down", "조금 천천히 보내 주세요");
    if (!who.admin) {
      const last = await this.env.DB.prepare("SELECT body FROM chat_messages WHERE room = ? AND user_id = ? AND created_at > datetime('now', '-30 seconds') ORDER BY id DESC LIMIT 1")
        .bind(room, who.uid)
        .first<{ body: string }>();
      if (last?.body === text) return err("duplicate", "같은 말을 연달아 보낼 수 없어요");
    }
    // 실명(회사·사람 이름)이 보이면 한 번 확인받아요 (글쓰기와 같은 규칙)
    const hits = findNameMentions(text);
    if (hits.length && m.ack !== true) return err("name_warning", "특정 회사나 사람 이름이 들어 있는 것 같아요", { hits, body: text });

    times.push(now);
    this.sent.set(who.uid, times);
    const row = await this.env.DB.prepare(
      `INSERT INTO chat_messages (room, user_id, author_industry, author_years, handle, body, is_host) VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING ${COLS}`,
    )
      .bind(room, who.uid, who.ind, who.yrs, who.h ?? "", text, who.host ? 1 : 0)
      .first<Row>();
    if (gid) await this.env.DB.prepare("UPDATE chat_groups SET last_msg_at = datetime('now') WHERE id = ?").bind(gid).run();
    if (row) this.each((me) => ({ t: "msg", m: view(row, me) }));
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {}
    this.each(() => ({ t: "online", n: this.online(ws) }), ws);
  }

  async webSocketError(ws: WebSocket) {
    this.each(() => ({ t: "online", n: this.online(ws) }), ws);
  }

  // 방에 있는 사람 수 (같은 사람이 창을 여러 개 열어도 한 명)
  private online(except?: WebSocket) {
    const keys = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      keys.add((ws.deserializeAttachment() as Who | null)?.k ?? "?");
    }
    return keys.size;
  }

  private each(make: (me: Who) => unknown, except?: WebSocket) {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try {
        ws.send(JSON.stringify(make(ws.deserializeAttachment() as Who)));
      } catch {}
    }
  }

  private async history(room: string, who: Who, before?: number) {
    const { results } = await this.env.DB.prepare(
      `SELECT ${COLS} FROM chat_messages
       WHERE room = ? AND status = 'visible' AND created_at > datetime('now', ?) ${before ? "AND id < ?" : ""}
       ORDER BY id DESC LIMIT ${HISTORY + 1}`,
    )
      .bind(...(before ? [room, `-${CHAT_KEEP_DAYS} days`, before] : [room, `-${CHAT_KEEP_DAYS} days`]))
      .all<Row>();
    return { items: results.slice(0, HISTORY).reverse().map((r) => view(r, who)), more: results.length > HISTORY };
  }

  // 익명 꼬리표: 방·날짜마다 새로 뽑은 비밀값으로 만들어서, 다른 방·다른 날과는 이어지지 않아요
  private async handle(uid: number) {
    const day = kstDay();
    let salt = await this.ctx.storage.get<string>("salt:" + day);
    if (!salt) {
      salt = crypto.randomUUID();
      const old = await this.ctx.storage.list({ prefix: "salt:" });
      await this.ctx.storage.delete([...old.keys()]);
      await this.ctx.storage.put("salt:" + day, salt);
    }
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${uid}`)));
    return [d[0], d[1], d[2]].map((b) => ALPHA[b % ALPHA.length]).join("");
  }
}

// ── Worker 쪽 ──
const canRead = (room: Room, u: User | null) => room.access === "open" || !!u?.lounge_verified_at || u?.role === "admin";

// 이 사람이 방에서 어떻게 보이고 말할 수 있는지
export function whoFor(room: { access: string }, u: User | null, as: string | undefined, conn: string): Omit<Who, "room"> {
  if (!u) return { k: "g" + conn, uid: 0, ind: "", yrs: "", canWrite: false, why: "login", admin: false };
  const base = { k: "u" + u.id, uid: u.id, admin: u.role === "admin" };
  if (u.role === "admin") return { ...base, ind: TEAM_TAG, yrs: "", canWrite: true, why: "" };
  const restricted = activeRestriction(u);
  const why = restricted ? "restricted" : "";
  if (room.access === "industry" || as === "industry") {
    if (u.lounge_verified_at) return { ...base, ind: u.lounge_industry!, yrs: u.lounge_years!, canWrite: !restricted, why };
    if (room.access === "industry") return { ...base, ind: "", yrs: "", canWrite: false, why: "verify" };
  }
  const role = MEMBER_ROLES.find((r) => r.id === as)?.id;
  if (!role) return { ...base, ind: "", yrs: "", canWrite: false, why: "role" };
  const tag = role === "owner" && u.owner_verified_at ? OWNER_VERIFIED_TAG : role;
  return { ...base, ind: `m:${tag}`, yrs: "", canWrite: !restricted, why };
}

export const stub = (c: C, room: string) => c.env.CHAT.get(c.env.CHAT.idFromName(room));

// 방에 있는 모두에게 알림 (예: 신고·운영자 삭제로 메시지가 내려감)
export async function chatBroadcast(env: Env, room: string, ev: Record<string, unknown>) {
  try {
    await env.CHAT.get(env.CHAT.idFromName(room)).fetch("https://chat/broadcast", { method: "POST", body: JSON.stringify(ev) });
  } catch (e) {
    console.error("chat broadcast", e);
  }
}

export const chat = new Hono<AppEnv>();

// 방 목록: 지금 접속자 수와 마지막 메시지
// 누가 보든 같은 부분(접속자 수·마지막 메시지)은 20초 동안 Cache API 에 두고, 읽을 수 있는지는 사람마다 따로 붙인다.
type RoomStat = { id: string; online: number; today: number; lastBody: string | null; lastAt: string | null };
const ROOMS_CACHE_SEC = 20;
const roomsCache = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
const roomsKey = (c: C) => new Request(`${new URL(c.req.url).origin}/__cache/chat-rooms`);
// 메시지를 내리거나 가리면 방 목록의 '마지막 메시지' 캐시도 바로 지워요 (가린 글이 20초 동안 남지 않게)
export async function dropRoomsCache(c: C) {
  try {
    await roomsCache()?.delete(roomsKey(c));
  } catch {}
}
async function roomStats(c: C): Promise<RoomStat[]> {
  const key = roomsKey(c);
  const cache = roomsCache();
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return await hit.json<RoomStat[]>();
    } catch {}
  }
  const { results } = await c.env.DB.prepare(
    `SELECT m.room, substr(m.body, 1, 60) AS last_body, m.created_at AS last_at,
       (SELECT COUNT(*) FROM chat_messages t WHERE t.room = m.room AND t.status = 'visible' AND t.created_at > datetime('now', '-1 day')) AS today
     FROM chat_messages m
     WHERE m.id IN (SELECT MAX(id) FROM chat_messages WHERE status = 'visible' GROUP BY room)`,
  ).all<{ room: string; last_body: string; last_at: string; today: number }>();
  const by = Object.fromEntries(results.map((r) => [r.room, r]));
  const stats = await Promise.all(
    CHAT_ROOMS.map(async (room) => {
      let online = 0;
      try {
        online = (await (await stub(c, room.id).fetch("https://chat/stats")).json<{ online: number }>()).online;
      } catch {}
      const last = by[room.id];
      return { id: room.id, online, today: last?.today ?? 0, lastBody: last?.last_body ?? null, lastAt: last?.last_at ?? null };
    }),
  );
  if (cache) {
    const res = new Response(JSON.stringify(stats), {
      headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${ROOMS_CACHE_SEC}` },
    });
    c.executionCtx.waitUntil(cache.put(key, res).catch(() => {}));
  }
  return stats;
}

chat.get("/rooms", async (c) => {
  const u = c.get("user");
  const stats = Object.fromEntries((await roomStats(c)).map((s) => [s.id, s]));
  const items = CHAT_ROOMS.map((room) => {
    const s = stats[room.id];
    const readable = canRead(room, u);
    return {
      ...room,
      online: s?.online ?? 0,
      readable,
      today: s?.today ?? 0,
      lastBody: readable ? (s?.lastBody ?? null) : null,
      lastAt: s?.lastAt ?? null,
    };
  });
  return c.json({ items });
});

// WebSocket 을 방(Durable Object)에 넘겨요
export async function connect(c: C, room: string, who: Omit<Who, "room">) {
  // 다른 사이트가 로그인 쿠키로 몰래 접속하지 못하게
  const origin = c.req.header("Origin");
  if (origin && new URL(origin).host !== new URL(c.req.url).host && !origin.startsWith("capacitor://")) fail(403, "csrf", "잘못된 요청이에요");
  if (c.req.header("Upgrade") !== "websocket") fail(426, "upgrade_required", "채팅 연결이 필요해요");
  const res = await stub(c, room).fetch(`https://chat/ws?room=${room}`, {
    headers: { Upgrade: "websocket", "X-Chat-Who": JSON.stringify(who) },
  });
  if (res.status !== 101 || !res.webSocket) return new Response(res.body, { status: res.status });
  return new Response(null, { status: 101, webSocket: res.webSocket });
}

export async function chatKick(env: Env, room: string, opts: { uid?: number; all?: boolean; message: string }) {
  try {
    await env.CHAT.get(env.CHAT.idFromName(room)).fetch("https://chat/kick", { method: "POST", body: JSON.stringify(opts) });
  } catch (e) {
    console.error("chat kick", e);
  }
}

// 방 들어가기 (WebSocket)
chat.get("/rooms/:id/ws", async (c) => {
  const room = roomOf(c.req.param("id"));
  if (!room) fail(404, "not_found", "없는 채팅방이에요");
  const u = c.get("user");
  if (!canRead(room!, u)) fail(403, "lounge_verification_required", "업계 인증한 사람만 들어갈 수 있어요");
  return connect(c, room!.id, whoFor(room!, u, c.req.query("as"), crypto.randomUUID()));
});

// 운영자: 메시지 내리기 (방에서 바로 사라짐)
chat.delete("/messages/:id", async (c) => {
  requireAdmin(c);
  const id = Number(c.req.param("id"));
  const row = await c.env.DB.prepare("SELECT room FROM chat_messages WHERE id = ?").bind(id).first<{ room: string }>();
  if (!row) fail(404, "not_found", "메시지를 찾을 수 없어요");
  await c.env.DB.prepare("UPDATE chat_messages SET status = 'removed', hidden_at = datetime('now') WHERE id = ?").bind(id).run();
  await audit(c, "chat_remove", `chat:${id}`);
  await chatBroadcast(c.env, row!.room, { t: "del", id });
  await dropRoomsCache(c);
  return c.json({ ok: true });
});
