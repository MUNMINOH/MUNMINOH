// 실행: npm test. 왕복 고르기, 시간표 검사, 검색용 화면, 자료 형식 (서버를 띄우지 않음)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { best, cheapest, hm, dur } from "../public/plan.js";
import { build, check, newer, plansOf } from "../scripts/build-data.mjs";
import worker, { refuse, ipKey } from "../worker/index.js";
import { page, sitemap, about } from "../worker/pages.js";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8"), data = JSON.parse(read("public/data.json")), plans = JSON.parse(read("content/plans.json"));

// 왕복 고르기: 예산 안에서 가장 오래, 같으면 싼 쪽, 자정 넘어 도착하면 제외, 요일 구분
const c = { go: [[420, 540, 0, 1, 0, 10000, 3, 0], [420, 540, 0, 1, 0, 9000, 3, 0], [400, 480, 0, 1, 0, 30000, 1, 0]], back: [[1200, 1320, 1, 0, 0, 10000, 3, 0], [1380, 1500, 1, 0, 0, 5000, 3, 0], [1100, 1200, 1, 0, 0, 8000, 2, 0]] };
let r = best(c, { cap: 20000, day: 2, from: 360, min: 240 });
assert.deepEqual([r.won, r.stay, r.b[0]], [19000, 660, 1200]);
assert.equal(best(c, { cap: 16000, day: 2, from: 360, min: 240 }), null);
assert.equal(cheapest(c, { day: 2, from: 360, min: 240 }), 17000);
assert.equal(best(c, { cap: 99999, day: 1, from: 360, min: 240 }).g[0], 400);
assert.equal(best(c, { cap: 99999, day: 1, from: 410, min: 240 }).g[0], 420);
assert.equal(hm(1505), "다음 날 01:05"); assert.equal(dur(605), "10시간 5분");

// 자료 형식: 44곳 모두 오갈 수 있고, 값이 정상 범위
assert.equal(data.city.length, 44); assert.equal(new Set(data.city.map((x) => x.s)).size, 44);
for (const x of data.city) {
  assert.match(x.s, /^[a-z]+$/); assert.ok(x.go.length && x.back.length, x.n);
  for (const t of [...x.go, ...x.back]) assert.ok(t[1] > t[0] && t[0] >= 0 && t[0] < 1560 && data.st[t[2]] && data.st[t[3]] && data.gr[t[4]] && t[5] >= 1000 && [1, 2, 3].includes(t[6]), x.n + t);
  if (x.how) assert.ok(x.how.url.startsWith("https://") && x.how.src && /^\d{4}-\d\d-\d\d$/.test(x.how.checked), x.n);
}
assert.deepEqual(plansOf(data), plans.plans); assert.deepEqual(check(data, data), []);
assert.ok(check({ ...data, asof: "2020-01-01" }, data).length);
assert.ok(check({ ...data, city: data.city.map((x, i) => i ? x : { ...x, back: [] }) }, data).length);
assert.ok(check({ ...data, city: data.city.map((x) => ({ ...x, go: x.go.slice(0, 5) })) }, data).length);

// 원자료에 이상한 값이 섞이면 빼거나 멈춤
const cor = [{ fromId: "s", from: "서울", toId: "x", to: "가" }], pos = { stations: [{ id: "x", lat: 36, lng: 127 }] }, none = { builtAt: "2026-01-01", routes: [] }, one = [{ n: "가", s: "ga", v: "", t: "", st: ["가"] }];
const rail = (t) => ({ builtAt: "2026-01-02", corridors: cor, trains: t });
const b = build(rail([["s", "x", "1", "KTX-산천(A-type)", "07:00", "08:00", 60, 9000, "B"], ["s", "x", "2", "KTX", "07:00", "08:00", 60, "<b>", "B"], ["x", "s", "3", "KTX", "18:00", "19:00", 60, 9000, "E"]]), none, pos, { terminals: [] }, one);
assert.deepEqual([b.city[0].go.length, b.city[0].back[0][6], b.gr[0], b.asof], [1, 2, "KTX-산천", "2026-01-01"]);
for (const bad of ["99:99", "07:75"]) assert.throws(() => build(rail([["s", "x", "1", "KTX", bad, "08:00", 60, 9000, "B"]]), none, pos, { terminals: [] }, one));
assert.equal(build(rail([["s", "x", "1", "KTX", "07:00", "08:00", null, 9000, "B"], ["s", "x", "1", "KTX", "07:00", "08:00", undefined, 9000, "B"]]), none, pos, { terminals: [] }, one).city[0].go.length, 0);
assert.throws(() => build(rail([["s", "x", "1", "KTX", "7시", "08:00", 60, 9000, "B"]]), none, pos, { terminals: [] }, one));

// 새 시간표를 못 쓸 때 고르는 자료: 운영 중인 것이 새것이면 그것, 볼거리는 저장소 것
const cities = JSON.parse(read("content/cities.json")), live = { ...data, asof: "2027-03-01", city: data.city.map((x) => ({ ...x, v: "옛 볼거리" })) };
assert.equal(newer(data, null, cities), data); assert.equal(newer(data, { ...live, asof: data.asof }, cities), data); assert.equal(newer(data, { ...live, city: live.city.slice(1) }, cities), data);
const got = newer(data, live, cities); assert.equal(got.asof, "2027-03-01"); assert.equal(got.city[0].v, data.city[0].v); assert.deepEqual(check(got, data), []);
assert.ok(check({ ...data, city: data.city.map((x) => ({ ...x, p: [null, null] })) }, data).length);
const half = { ...data, city: data.city.map((x) => ({ ...x, go: x.go.slice(0, 5) })) }; assert.ok(check(half, data).length); assert.equal(check(half, data, true).length, 0);

// 접속 주소: IPv6 는 앞 64비트만
assert.equal(ipKey("1.2.3.4"), "1.2.3.4"); assert.equal(ipKey("::ffff:1.2.3.4"), "1.2.3.4"); assert.equal(ipKey("2001:db8:1:2::1"), ipKey("2001:0db8:1:2:aaaa:bbbb:cccc:dddd")); assert.notEqual(ipKey("2001:db8:1:2::1"), ipKey("2001:db8:1:3::1")); assert.equal(ipKey("2001:db8::1"), "2001:db8:0:0");

// 검색용 화면
const shell = read("public/shell.html"), gunsan = plans.plans.find((x) => x.s === "gunsan"), h = page(shell, "https://a.kr", plans, gunsan);
assert.match(h, /<title>서울에서 군산 당일치기, 왕복 [\d,]+원 코스 \| 차 없이<\/title>/); assert.match(h, /<link rel="canonical" href="https:&#47;&#47;a\.kr|<link rel="canonical" href="https:\/\/a\.kr\/c\/gunsan">/);
for (const m of ["<!--head-->", "<!--city-->", "<!--all-->", "<!--asof-->"]) assert.ok(shell.includes(m) && !h.includes(m) && !page(shell, "https://a.kr", plans, null).includes(m), m);
assert.equal(sitemap("https://a.kr", plans).match(/<loc>/g).length, 45);
assert.ok(!/<script>(?!<)/.test(shell), "화면 안에 바로 쓴 스크립트가 있으면 보안 설정에 막힘");
assert.match(about({}), /받지 않습니다/); assert.match(about({ OPERATOR: "가", CONTACT_EMAIL: "a@b.c" }), /a@b\.c/);

// 못 쓰는 글
for (const t of ["여기 https://a.b", "www.a", "good.com 오세요", "010-1234-5678", "01012345678", "a@b.kr", "900101-1234567", "02-1234-5678", "0507-1234-5678", "+82 10-1234-5678", "070 1234 5678", "discord.gg/abc", "casino.info", "band.us/x"]) assert.ok(refuse(t), t);
for (const t of ["대천역에서 100번 타세요. 12.5점짜리 하루", "18:29 차가 막차, 29,000원 썼어요", "2026.12.26 토요일 07:24 용산 11,700원", "번호 0.123456789012345 같은 숫자"]) assert.equal(refuse(t), "", t);

// 다른 주소와 없는 도시
const env = { ASSETS: { fetch: async () => new Response(shell) } };
assert.equal((await worker.fetch(new Request("https://a.kr/c/nowhere"), env)).status, 302);
const home = await worker.fetch(new Request("https://a.kr/"), env); assert.equal(home.status, 200); assert.ok(home.headers.get("content-security-policy"));
assert.equal((await worker.fetch(new Request("https://a.kr/api/reviews", { method: "POST", headers: { origin: "https://evil.kr" }, body: "{}" }), env)).status, 403);
assert.equal((await worker.fetch(new Request("https://a.kr/api/admin/reviews", { headers: { "x-admin-key": "" } }), env)).status, 404);
console.log("ok");
