// 차 없이(가칭) API와 검색용 화면. 화면 파일은 public/.
import data from "../content/plans.json" with { type: "json" };
import { page, about, sitemap } from "./pages.js";

const CITY = new Set(data.plans.map((p) => p.s));
const KIND = new Set(["다녀왔어요", "시간이 달라요", "역에서 가는 법"]);
const ID = /^[a-z0-9]{12,40}$/;
const HIDE_AT = 3; // 서로 다른 접속 주소 3곳에서 신고하면 자동으로 가림
const DAY = 864e5, PAGE = 100;
const LIMIT = { post: [[3, 10 * 6e4], [10, 864e5]], report: [[20, 864e5]] };

const json = (d, status = 200) => Response.json(d, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const rand = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const isOpen = (env) => !!(env.OPERATOR && env.CONTACT_EMAIL && env.ADMIN_KEY); // 가릴 수 있는 사람이 있어야 연다

async function body(req) {
  if (+(req.headers.get("content-length") || 0) > 8000) return null;
  try { const t = await req.text(); const b = t.length > 8000 ? null : JSON.parse(t); return b && typeof b === "object" ? b : null; } catch { return null; }
}
// 글에 넣으면 안 되는 것: 광고 링크, 연락처, 주민등록번호
export function refuse(t) {
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t) || /(?<!\d)(?:\+?82[-.\s]?0?|0)\d{1,3}[-.\s)]{0,2}\d{3,4}[-.\s]?\d{4}(?!\d)/.test(t) || /(?<!\d)\d{6}[-\s]?[1-8]\d{6}(?!\d)/.test(t)) return "전화번호나 메일 같은 개인정보는 넣을 수 없습니다.";
  if (/https?:|www\.|[a-z0-9-]\.[a-z]{2,}/i.test(t)) return "링크는 넣을 수 없습니다.";
  return "";
}
// IPv6 는 한 집이 주소를 수없이 바꿔 쓸 수 있어 앞 64비트만 본다
export function ipKey(ip) {
  const v4 = ip.match(/(\d+\.){3}\d+$/);
  if (v4 || !ip.includes(":")) return v4 ? v4[0] : ip;
  const [a, b] = ip.toLowerCase().split("::"), h = a ? a.split(":") : [], t = b ? b.split(":") : [];
  const all = b === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
async function whoIs(req, env, key) {
  await env.DB.prepare("INSERT OR IGNORE INTO salts (day, v) VALUES (?, ?)").bind(key, rand(16)).run();
  const s = await env.DB.prepare("SELECT v FROM salts WHERE day = ?").bind(key).first();
  return (await hex(s.v + "|" + ipKey(req.headers.get("cf-connecting-ip") || "local"))).slice(0, 32);
}
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
// 신고용 값은 30일 단위로 쓴다. 신고 기록도 30일만 두므로 한 곳에서 아무리 눌러도 2번까지만 센다.
const reportKey = (t) => "r" + Math.floor(t / (30 * DAY));
// 세기와 기록을 한 문장으로 해서 동시에 보내도 넘지 못한다. 날짜가 바뀌어도 어제 쓴 것까지 센다.
async function tooMany(req, env, kind, now) {
  const who = await whoIs(req, env, dayKey(now)), old = await whoIs(req, env, dayKey(now - DAY));
  const cond = LIMIT[kind].map(() => "(SELECT COUNT(*) FROM hits WHERE who IN (?, ?) AND kind = ? AND ts > ?) < ?").join(" AND ");
  const r = await env.DB.prepare(`INSERT INTO hits (who, kind, ts) SELECT ?, ?, ? WHERE ${cond}`).bind(who, kind, now, ...LIMIT[kind].flatMap(([n, ms]) => [who, old, kind, now - ms, n])).run();
  return !r.meta.changes;
}
async function isAdmin(req, env) {
  const k = req.headers.get("x-admin-key") || "";
  return !!env.ADMIN_KEY && (await hex(k)) === (await hex(env.ADMIN_KEY));
}
const view = (r) => ({ id: r.id, city: r.city, kind: r.kind, name: r.name, text: r.body, at: r.ts });

async function api(req, env, url) {
  const p = url.pathname, now = Date.now(), post = req.method === "POST";
  if (post) { const o = req.headers.get("origin"); if (o && o !== url.origin) return json({ error: "다른 사이트에서 보낸 요청입니다." }, 403); }

  if (p === "/api/reviews" && req.method === "GET") {
    const city = url.searchParams.get("city"), before = +url.searchParams.get("before") || now + DAY, sel = "SELECT id, city, kind, name, body, ts FROM reviews WHERE hidden IN (0, 3)";
    if (city !== null) {
      if (!CITY.has(city)) return json({ error: "없는 도시입니다." }, 400);
      const { results } = await env.DB.prepare(`${sel} AND city = ? AND ts < ? ORDER BY ts DESC LIMIT ${PAGE + 1}`).bind(city, before).all();
      return json({ reviews: results.slice(0, PAGE).map(view), more: results.length > PAGE });
    }
    const [a, b] = await env.DB.batch([env.DB.prepare(sel + " ORDER BY ts DESC LIMIT 6"), env.DB.prepare("SELECT city, COUNT(*) AS n FROM reviews WHERE hidden IN (0, 3) GROUP BY city")]);
    return json({ open: isOpen(env), reviews: a.results.map(view), counts: Object.fromEntries(b.results.map((r) => [r.city, r.n])) });
  }
  if (p === "/api/reviews" && post) {
    if (!isOpen(env)) return json({ error: "아직 이야기를 받지 않습니다." }, 403);
    const b = await body(req);
    const text = String(b?.text ?? "").trim(), name = String(b?.name ?? "").trim() || "뚜벅이";
    if (!b || !CITY.has(b.city) || !KIND.has(b.kind)) return json({ error: "다시 시도해 주세요." }, 400);
    if (b.website) return json({ id: "ok", token: "" }); // 사람 눈에 안 보이는 칸을 채운 자동 등록기
    if (text.length < 5 || text.length > 600) return json({ error: "내용은 5자에서 600자까지 쓸 수 있습니다." }, 400);
    if (name.length > 16) return json({ error: "별명은 16자까지 쓸 수 있습니다." }, 400);
    const no = refuse(text + " " + name);
    if (no) return json({ error: no }, 400);
    if (await tooMany(req, env, "post", now)) return json({ error: "짧은 시간에 많이 남기셨습니다. 잠시 뒤 다시 남겨 주세요." }, 429);
    const same = await env.DB.prepare("SELECT 1 AS x FROM reviews WHERE city = ? AND body = ? AND ts > ?").bind(b.city, text, now - 864e5).first();
    if (same) return json({ error: "같은 글이 이미 있습니다." }, 409);
    const id = now.toString(36) + rand(4), token = rand(24);
    await env.DB.prepare("INSERT INTO reviews (id, city, kind, name, body, token_hash, ts) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, b.city, b.kind, name, text, await hex(token), now).run();
    return json({ id, token });
  }
  // 이 브라우저가 열쇠를 가진 글. 가려진 글도 글쓴이는 보고 지울 수 있다.
  if (p === "/api/reviews/mine" && post) {
    const b = await body(req), ks = (Array.isArray(b?.keys) ? b.keys : []).filter((k) => Array.isArray(k) && ID.test(k[0]) && /^[a-f0-9]{48}$/.test(k[1])).slice(0, 50);
    if (!ks.length) return json({ reviews: [] });
    const rs = await env.DB.batch(await Promise.all(ks.map(async ([id, t]) => env.DB.prepare("SELECT * FROM reviews WHERE id = ? AND token_hash = ?").bind(id, await hex(t)))));
    return json({ reviews: rs.flatMap((r) => r.results).sort((x, y) => y.ts - x.ts).map((r) => ({ ...view(r), hidden: r.hidden === 1 || r.hidden === 2 })) });
  }
  const m = p.match(/^\/api\/reviews\/([a-z0-9]+)\/(delete|report)$/);
  if (m && post && ID.test(m[1])) {
    if (m[2] === "delete") {
      const b = await body(req), t = String(b?.token ?? "");
      if (!/^[a-f0-9]{48}$/.test(t)) return json({ error: "이 글을 지울 수 없습니다." }, 403);
      const r = await env.DB.prepare("DELETE FROM reviews WHERE id = ? AND token_hash = ?").bind(m[1], await hex(t)).run();
      if (!r.meta.changes) return json({ error: "이 글을 지울 수 없습니다." }, 403);
      await env.DB.prepare("DELETE FROM reports WHERE review_id = ?").bind(m[1]).run();
      return json({ ok: true });
    }
    if (!(await env.DB.prepare("SELECT 1 AS x FROM reviews WHERE id = ?").bind(m[1]).first())) return json({ error: "이미 지워진 글입니다." }, 404);
    if (await tooMany(req, env, "report", now)) return json({ error: "오늘은 더 신고할 수 없습니다." }, 429);
    const who = await whoIs(req, env, reportKey(now));
    await env.DB.prepare("INSERT OR IGNORE INTO reports (review_id, who, ts) VALUES (?, ?, ?)").bind(m[1], who, now).run();
    await env.DB.prepare("UPDATE reviews SET hidden = 1 WHERE id = ? AND hidden = 0 AND (SELECT COUNT(*) FROM reports WHERE review_id = ?) >= ?").bind(m[1], m[1], HIDE_AT).run();
    return json({ ok: true });
  }

  if (p.startsWith("/api/admin/")) {
    if (!(await isAdmin(req, env))) return json({ error: "not found" }, 404);
    if (p === "/api/admin/reviews" && req.method === "GET") {
      const { results } = await env.DB.prepare("SELECT r.*, (SELECT COUNT(*) FROM reports WHERE review_id = r.id) AS reports FROM reviews r WHERE instr(r.body || ' ' || r.name || ' ' || r.city, ?) > 0 ORDER BY (r.hidden = 1) DESC, reports DESC, r.ts DESC LIMIT 500").bind((url.searchParams.get("q") || "").slice(0, 100)).all();
      return json({ reviews: results.map((r) => ({ ...view(r), hidden: r.hidden, reports: r.reports })) });
    }
    if (p === "/api/admin/review" && post) {
      const b = await body(req);
      if (!b || !ID.test(b.id || "")) return json({ error: "bad" }, 400);
      if (b.action === "delete") { await env.DB.batch([env.DB.prepare("DELETE FROM reviews WHERE id = ?").bind(b.id), env.DB.prepare("DELETE FROM reports WHERE review_id = ?").bind(b.id)]); return json({ ok: true }); }
      const h = { hide: 2, show: 3 }[b.action];
      if (!h) return json({ error: "bad" }, 400);
      await env.DB.prepare("UPDATE reviews SET hidden = ? WHERE id = ?").bind(h, b.id).run();
      return json({ ok: true });
    }
  }
  return json({ error: "not found" }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname, site = (env.SITE_URL || url.origin).replace(/\/$/, "");
    if (p.startsWith("/api/")) { try { return await api(req, env, url); } catch (e) { console.error(e); return json({ error: "잠시 뒤 다시 시도해 주세요." }, 500); } }
    const html = (t, status = 200) => new Response(req.method === "HEAD" ? null : t, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", ...SEC } });
    if (p === "/sitemap.xml") return new Response(sitemap(site, data), { headers: { "content-type": "application/xml; charset=utf-8" } });
    if (p === "/robots.txt") return new Response(`User-agent: *\nDisallow: /api/\nDisallow: /admin\nDisallow: /shell\nSitemap: ${site}/sitemap.xml\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (p === "/about" || p === "/about.html") return html(about(env));
    const slug = p.match(/^\/c\/([a-z]+)\/?$/)?.[1];
    if (p === "/" || p === "/index.html" || p.startsWith("/c/")) {
      const plan = slug && data.plans.find((x) => x.s === slug);
      if (p.startsWith("/c/") && !plan) return Response.redirect(url.origin + "/", 302);
      const shell = await (await env.ASSETS.fetch(new Request(url.origin + "/shell"))).text();
      return html(page(shell, site, data, plan || null));
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(_e, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM hits WHERE ts < ?").bind(now - 864e5),
      env.DB.prepare("DELETE FROM reports WHERE ts < ?").bind(now - 30 * 864e5),
      env.DB.prepare("DELETE FROM salts WHERE day NOT IN (?, ?, ?, ?)").bind(dayKey(now), dayKey(now - DAY), reportKey(now), reportKey(now - 30 * DAY)),
    ]);
  },
};
export const SEC = {
  "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "x-frame-options": "DENY",
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};
