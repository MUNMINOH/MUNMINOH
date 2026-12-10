// 크리에이터 포털 API (Go Prep 방식: 선지급 0원, 조회수 연동 정산).
// 크리에이터는 가입 때 받은 비밀 열쇠(token)로 자기 실적만 봄. 운영자는 ADMIN_KEY 로 영상 조회수를 확인·승인.

import ccopy from "../content/creator-copy.json" with { type: "json" };

// 정산 조건: 게시 7일 뒤 조회수 기준, 2,000뷰 미만 0원, 기본 5달러 + 1,000뷰당 0.4달러, 영상당 상한 500달러
export const PAY = { minViews: 2000, base: 5, per1k: 0.4, cap: 500 };
export function payout(views) {
  if (!(views >= PAY.minViews)) return 0;
  return Math.min(PAY.cap, Math.round((PAY.base + (views / 1000) * PAY.per1k) * 100) / 100);
}

// 전체 링크만 받음(단축링크 X): 링크의 @계정이 가입한 계정과 같아야 하고, 영상 번호로 중복을 막음
const TIKTOK = /^https:\/\/(?:www\.|m\.)?tiktok\.com\/@([A-Za-z0-9._]{2,24})\/video\/(\d{8,25})(?:[/?#][^\s<>"]*)?$/;
const FUNNEL = ["landing", "quiz_done", "paywall", "checkout"];

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const str = (v, max) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);

// 비교 시간을 일정하게 (운영자 열쇠 추측 방지)
async function sameKey(a, b) {
  const [x, y] = await Promise.all([sha(a || ""), sha(b || "")]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

async function me(req, env) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!/^[a-f0-9]{48}$/.test(t)) return null;
  return env.DB.prepare("SELECT code, name, tiktok FROM creators WHERE token_hash = ?").bind(await sha(t)).first();
}

export async function creatorApi(req, env, p, body, json) {
  const now = Date.now();

  if (p === "/api/creator/content" && req.method === "GET") {
    return json({ copy: ccopy, pay: PAY, open: !!(env.CONTACT_EMAIL && env.OPERATOR), operator: env.OPERATOR || "", contact: env.CONTACT_EMAIL || "" });
  }

  if (p === "/api/creator/join" && req.method === "POST") {
    // 운영자 연락처(개인정보 고지)가 없으면 가입을 받지 않음
    if (!env.CONTACT_EMAIL || !env.OPERATOR) return json({ error: "closed" }, 400);
    const b = await body(req);
    const name = str(b?.name, 60);
    const tiktok = str(b?.tiktok, 40)?.replace(/^@/, "");
    const contact = str(b?.contact, 120);
    if (!name || !tiktok || !/^[a-z0-9._]{2,24}$/i.test(tiktok) || !contact || b.adult !== true || b.consent !== true) {
      return json({ error: "bad" }, 400);
    }
    const token = hex(crypto.getRandomValues(new Uint8Array(24)));
    const base = tiktok.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16) || "c";
    for (let i = 0; i < 5; i++) {
      const code = `${base}-${hex(crypto.getRandomValues(new Uint8Array(2)))}`;
      try {
        await env.DB.prepare("INSERT INTO creators (code, token_hash, name, tiktok, contact, ts) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(code, await sha(token), name, tiktok, contact, now)
          .run();
        return json({ code, token });
      } catch {} // 코드가 겹치면 다시 뽑음
    }
    return json({ error: "retry" }, 500);
  }

  if (p === "/api/creator/me" && req.method === "GET") {
    const c = await me(req, env);
    if (!c) return json({ error: "auth" }, 401);
    const [ev, vids] = await Promise.all([
      env.DB.prepare("SELECT type, COUNT(*) AS n FROM events WHERE ref = ? GROUP BY type").bind(c.code).all(),
      env.DB.prepare("SELECT id, url, views, verified_views, status, ts FROM videos WHERE code = ? ORDER BY id DESC").bind(c.code).all(),
    ]);
    const funnel = Object.fromEntries(FUNNEL.map((t) => [t, ev.results.find((r) => r.type === t)?.n || 0]));
    const videos = vids.results.map((v) => ({
      ...v,
      payout: v.status === "approved" ? payout(v.verified_views) : 0,
      estimate: v.status === "pending" ? payout(v.views) : 0,
    }));
    const earned = Math.round(videos.reduce((s, v) => s + v.payout, 0) * 100) / 100;
    return json({ ...c, funnel, videos, earned, pay: PAY });
  }

  // 영상 제출, 또는 아직 확인 전인 내 영상의 조회수 고쳐 적기
  if (p === "/api/creator/video" && req.method === "POST") {
    const c = await me(req, env);
    if (!c) return json({ error: "auth" }, 401);
    const b = await body(req);
    const url = str(b?.url, 240);
    const m = url?.match(TIKTOK);
    const views = b?.views === undefined ? 0 : b.views;
    if (!m || m[1].toLowerCase() !== c.tiktok.toLowerCase() || !Number.isInteger(views) || views < 0 || views > 1e9) {
      return json({ error: "bad" }, 400);
    }
    const r = await env.DB.prepare(
      "INSERT INTO videos (code, video_id, url, views, ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT (video_id) DO UPDATE SET views = excluded.views WHERE videos.code = excluded.code AND videos.status = 'pending'",
    )
      .bind(c.code, m[2], url.split(/[?#]/)[0], views, now)
      .run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "taken" }, 409);
  }

  // 운영자: ADMIN_KEY 가 없으면 운영자 기능 자체가 없음
  if (p.startsWith("/api/admin/")) {
    if (!env.ADMIN_KEY || !(await sameKey(req.headers.get("x-admin-key"), env.ADMIN_KEY))) return json({ error: "not found" }, 404);

    if (p === "/api/admin/videos" && req.method === "GET") {
      const r = await env.DB.prepare(
        "SELECT v.id, v.code, c.tiktok, v.url, v.views, v.verified_views, v.status, v.ts, v.paid_ts, (SELECT COUNT(*) FROM events e WHERE e.ref = v.code AND e.type = 'landing') AS visits FROM videos v JOIN creators c USING (code) ORDER BY v.status = 'pending' DESC, v.id DESC LIMIT 500",
      ).all();
      return json({ videos: r.results.map((v) => ({ ...v, payout: v.status === "approved" ? payout(v.verified_views) : 0 })) });
    }

    if (p === "/api/admin/video" && req.method === "POST") {
      const b = await body(req);
      const ok = Number.isInteger(b?.id) && ["approved", "rejected"].includes(b.status);
      const vv = b?.status === "approved" ? b.verified_views : null;
      if (!ok || (vv !== null && (!Number.isInteger(vv) || vv < 0 || vv > 1e9))) return json({ error: "bad" }, 400);
      await env.DB.prepare("UPDATE videos SET status = ?, verified_views = ?, reviewed_ts = ? WHERE id = ?").bind(b.status, vv, now, b.id).run();
      return json({ ok: true });
    }

    // 정산표: 크리에이터별 '승인됐고 아직 안 보낸' 영상 합계 (월 1회 송금할 때 봄)
    if (p === "/api/admin/payouts" && req.method === "GET") {
      const r = await env.DB.prepare(
        "SELECT c.code, c.name, c.tiktok, c.contact, v.verified_views FROM videos v JOIN creators c USING (code) WHERE v.status = 'approved' AND v.paid_ts IS NULL",
      ).all();
      const by = {};
      for (const v of r.results) {
        const k = (by[v.code] ||= { code: v.code, name: v.name, tiktok: v.tiktok, contact: v.contact, videos: 0, usd: 0 });
        k.videos++;
        k.usd = Math.round((k.usd + payout(v.verified_views)) * 100) / 100;
      }
      return json({ payouts: Object.values(by).sort((a, b) => b.usd - a.usd) });
    }

    // 송금 완료: 그 크리에이터의 승인·미송금 영상을 모두 '보냄'으로 표시
    if (p === "/api/admin/paid" && req.method === "POST") {
      const b = await body(req);
      if (typeof b?.code !== "string") return json({ error: "bad" }, 400);
      await env.DB.prepare("UPDATE videos SET paid_ts = ? WHERE code = ? AND status = 'approved' AND paid_ts IS NULL").bind(now, b.code).run();
      return json({ ok: true });
    }
  }
  return null;
}
