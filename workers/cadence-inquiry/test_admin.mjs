// 관리자 화면 점검: node workers/cadence-inquiry/test_admin.mjs  (카카오·노션은 가짜, 횟수 표는 진짜 SQLite)
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
const { default: worker, Counter } = await import("data:text/javascript;base64," + Buffer.from(readFileSync(new URL("worker.js", import.meta.url))).toString("base64"));

const make = () => {
  const db = new DatabaseSync(":memory:"), kv = new Map();
  return { db, obj: new Counter({ storage: { get: async k => kv.get(k), put: async (k, v) => kv.set(k, v),
    sql: { exec: (q, ...a) => { const s = db.prepare(q); if (/^\s*select/i.test(q)) { const r = s.all(...a); return { toArray: () => r, rowsWritten: 0 }; } return { toArray: () => [], rowsWritten: Number(s.run(...a).changes) }; } } } }) };
};
const D = { cadence: make(), member: make() };
const env = { KAKAO_REST_KEY: "r", KAKAO_CLIENT_SECRET: "s", ADMIN_KAKAO_ID: "111, 777", NOTION_TOKEN: "t", NOTION_DB: "aaaa-bbbb", COUNTER: { idFromName: n => n, get: n => ({ fetch: (u, i) => D[n].obj.fetch(new Request(u, i)) }) } };
let uid = 777, notion = 200, liveAt = new Date().toISOString();
const q = t => [{ plain_text: t }];
const page = (name, tel, state, ask) => ({ created_time: "2026-12-26T01:00:00.000Z", url: "https://www.notion.so/x", properties: { "이름": { title: q(name) }, "연락처": { phone_number: tel }, "의뢰 종류": { select: { name: "매도" } }, "상태": { status: { name: state } }, "위치·지역": { rich_text: q("역삼동") }, "금액": { rich_text: [] }, "문의 내용": { rich_text: q(ask) }, "메모": { rich_text: [] } } });
globalThis.fetch = async u => {
  u = String(u);
  if (u.includes("/oauth/token")) return Response.json({ access_token: "tok" });
  if (u.includes("/v2/user/me")) return Response.json({ id: uid });
  if (u.includes("api.notion.com")) return notion === 200 ? Response.json({ results: [page("홍길동", "010-1234-5678", "신규", "<script>alert(1)</script>"), page("김철", "01099998888", "상담 중", "문의")] }) : new Response("{}", { status: notion });
  if (u.endsWith("/data/live.json")) return Response.json({ updatedAt: liveAt, deals: { lastOk: liveAt }, news: [{ date: liveAt }] });
  throw new Error("예상 밖 요청 " + u);
};
const A = "https://api.bldgrunner.com", call = (p, cookie = "", o = {}) => worker.fetch(new Request(A + p, { ...o, headers: { ...(cookie && { Cookie: cookie }), ...o.headers } }), env, { waitUntil() {} });
const jar = r => Object.fromEntries(r.headers.getSetCookie().map(c => c.split(";")[0].split(/=(.*)/s).slice(0, 2)));
const login = async path => { const r = await call(path), s = jar(r)["__Host-cd_s"]; return call(`/auth/kakao/callback?code=c&state=${new URL(r.headers.get("Location")).searchParams.get("state")}`, `__Host-cd_s=${s}`); };

// 들어오는 문
let r = await call("/admin"); assert.equal(r.status, 401); assert.doesNotMatch(await r.text(), /매도·매수 의뢰/);
r = await login("/auth/kakao?role=pro&next=/"); const m = jar(r); assert.match(r.headers.get("Location"), /login=ok/); assert.equal(m["__Host-cd_a"], undefined);
assert.equal((await call("/admin", `__Host-cd_m=${m["__Host-cd_m"]}`)).status, 401);   // 회원 로그인으로는 못 들어온다
assert.equal((await call("/admin", `__Host-cd_a=${m["__Host-cd_m"]}`)).status, 401);   // 회원 쿠키를 관리자 칸에 넣어도
uid = 77; r = await login("/auth/admin"); assert.equal(r.status, 403); assert.match(await r.text(), /등록할 번호: <b>77</); assert.equal(jar(r)["__Host-cd_a"], undefined);
uid = undefined; r = await login("/auth/admin"); assert.match(r.headers.get("Location"), /login=fail/);
uid = 777; env.ADMIN_KAKAO_ID = ""; assert.equal((await login("/auth/admin")).status, 403); env.ADMIN_KAKAO_ID = "111, 777";
r = await login("/auth/admin"); assert.equal(r.headers.get("Location"), A + "/admin"); const c = `__Host-cd_a=${jar(r)["__Host-cd_a"]}`;
await login("/auth/kakao?role=owner&next=/"); await login("/auth/kakao?role=<b>&next=/");
r = await call("/auth/kakao?next=/"); const st = new URL(r.headers.get("Location")).searchParams.get("state");
await call(`/auth/kakao/callback?code=c&state=${st}`, `__Host-cd_s=${st}|%2F|010-1234-5678`);   // 쿠키를 고쳐도 횟수 표에 글이 남지 않는다
assert.deepEqual(D.cadence.db.prepare("SELECT k FROM ev ORDER BY k").all().map(x => x.k), ["admin", "login:kakao", "role:o", "role:p"]);

// 횟수와 화면
const day = i => new Date(Date.now() + 9 * 3600e3 - i * 864e5).toISOString().slice(0, 10), add = D.cadence.db.prepare("INSERT INTO daily VALUES (?, ?)");
for (let i = 0; i < 40; i++) add.run(day(i), i < 8 ? 20 : 10);
await D.cadence.obj.fetch(new Request("https://counter/ev", { method: "POST", body: '{"k":["dong:강남구 역삼동"]}' }));
D.cadence.db.prepare("INSERT INTO ev VALUES (?, 'dong:중구 명동2가', 50)").run(day(35));   // 30일이 지난 것은 빠진다
r = await call("/admin", c); let t = await r.text(); assert.equal(r.status, 200);
assert.match(r.headers.get("Cache-Control"), /no-store/); assert.match(r.headers.get("Content-Security-Policy"), /default-src 'none'/);
assert.match(t, /새 의뢰 <b>1건/); assert.match(t, /홍\*동 010-\*\*\*\*-5678/); assert.match(t, /김\* 010-\*\*\*\*-8888/); assert.doesNotMatch(t, /<script/);
assert.match(t, /30일 로그인<b>4<\/b><span class="sub">건물주용 1 · 업계용 1/); assert.match(t, /지난 7일 방문<b>140<\/b><span class="sub">그 전 7일 70 \(\+100%\)/);
assert.match(t, /강남구 역삼동<\/td><td>1</); assert.doesNotMatch(t, /명동2가/); assert.doesNotMatch(t, /늦음/);
if (process.argv[2]) writeFileSync(process.argv[2], t);
notion = 403; liveAt = "2026-12-01T00:00+09:00"; t = await (await call("/admin", c)).text(); assert.match(t, /읽지 못했습니다\(403\)/); assert.match(t, /! 늦음/);   // 한 곳이 막혀도 나머지는 나온다
liveAt = "이상한 날짜"; r = await call("/admin", c); assert.equal(r.status, 200); assert.match(await r.text(), /읽지 못함<\/td><td class="bad">/);
assert.equal((await call("/admin", c, { method: "POST" })).status, 405);
assert.equal(jar(await call("/auth/logout"))["__Host-cd_a"], "");
const now = Date.now; Date.now = () => now() + 13 * 3600e3; assert.equal((await call("/admin", c)).status, 401); Date.now = now;   // 12시간 뒤 닫힌다
console.log("관리자 화면 점검 통과");
