// 실행: .dev.vars 에 OPERATOR·CONTACT_EMAIL·ADMIN_KEY=test-admin 을 넣고 npm run dev 를 띄운 뒤 node tests/api.test.mjs
// 접속 주소별 제한을 시험하므로 매번 새 DB(.wrangler 삭제)에서 돌린다.
import assert from "node:assert/strict";
const B = process.argv[2] || "http://localhost:8790";
const go = (p, body, h = {}) => fetch(B + p, body === undefined ? { headers: h } : { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(body) });
let n = 0;
const post = (o = {}) => go("/api/reviews", { city: "gunsan", kind: "다녀왔어요", name: "", text: "군산 다녀왔어요 " + (n += 1) + "번째", ...o });
const list = async () => (await (await go("/api/reviews")).json()).reviews;

assert.equal((await (await go("/api/reviews")).json()).open, true);
const of = async (c, q = "") => (await go(`/api/reviews?city=${c}${q}`)).json(), mine = async (...k) => (await (await go("/api/reviews/mine", { keys: k })).json()).reviews;
assert.equal((await post({ city: "nowhere" })).status, 400); assert.equal((await post({ kind: "x" })).status, 400);
assert.equal((await post({ text: "짧음" })).status, 400); assert.equal((await post({ text: "링크 https://spam.kr 입니다" })).status, 400);
assert.equal((await post({ name: "가".repeat(17) })).status, 400);
assert.equal((await (await post({ website: "x" })).json()).id, "ok"); assert.equal((await list()).length, 0); // 자동 등록기는 조용히 버림
const text = "<b>굵게</b> 71번 타고 갔어요", a = await (await post({ text })).json();
assert.match(a.token, /^[a-f0-9]{48}$/);
let l = await list(); assert.equal(l[0].text, text); assert.equal(l[0].name, "뚜벅이"); assert.ok(!("token_hash" in l[0]));
assert.equal((await post({ text })).status, 409);
const second = await (await post()).json();
assert.equal((await post()).status, 429); // 10분에 3번(중복 시도 포함)
assert.equal((await go(`/api/reviews/${second.id}/delete`, { token: second.token })).status, 200);
assert.equal((await go(`/api/reviews/${a.id}/delete`, { token: "0".repeat(48) })).status, 403); assert.equal((await list()).length, 1);
// 같은 사람이 여러 번 신고해도 한 번으로 셈
for (let i = 0; i < 4; i++) assert.equal((await go(`/api/reviews/${a.id}/report`, {})).status, 200);
assert.equal((await list()).length, 1);
const K = { "x-admin-key": "test-admin" };
assert.equal((await go("/api/admin/reviews", undefined, { "x-admin-key": "no" })).status, 404);
let ad = await (await go("/api/admin/reviews", undefined, K)).json(); assert.equal(ad.reviews[0].reports, 1);
assert.equal((await go("/api/admin/review", { id: a.id, action: "hide" }, K)).status, 200); assert.equal((await list()).length, 0);
let my = await mine([a.id, a.token]); assert.equal(my.length, 1); assert.equal(my[0].hidden, true); // 가려진 글도 글쓴이는 본다
assert.equal((await mine([a.id, "0".repeat(48)])).length, 0); assert.equal((await of("gunsan")).reviews.length, 0);
await go("/api/admin/review", { id: a.id, action: "show" }, K); assert.equal((await list()).length, 1);
assert.equal((await of("gunsan")).reviews.length, 1); assert.equal((await of("busan")).reviews.length, 0); assert.equal((await go("/api/reviews?city=x")).status, 400);
assert.equal((await of("gunsan", "&before=1000")).reviews.length, 0); assert.deepEqual((await (await go("/api/reviews")).json()).counts, { gunsan: 1 });
for (const [q, k] of [["71번", 1], ["%", 0]]) assert.equal((await (await go("/api/admin/reviews?q=" + encodeURIComponent(q), undefined, K)).json()).reviews.length, k, q);
assert.equal((await go(`/api/reviews/${a.id}/delete`, { token: a.token })).status, 200); assert.equal((await list()).length, 0);
for (const [p, t] of [["/", /지도 \| ?|당일치기 지도/], ["/c/gunsan", /서울에서 군산 당일치기/], ["/sitemap.xml", /c\/busan/], ["/robots.txt", /Sitemap/], ["/about", /운영과 개인정보/]]) { const r = await go(p); assert.equal(r.status, 200, p); assert.match(await r.text(), t, p); }
// 한꺼번에 보내도 제한을 넘지 못함, 서로 다른 세 곳의 신고에만 자동으로 가림 (접속 주소를 바꿔 보낼 수 있는 로컬에서만)
const from = (ip) => ({ "cf-connecting-ip": ip }), many = await Promise.all([...Array(12)].map((_, i) => go("/api/reviews", { city: "busan", kind: "다녀왔어요", text: "동시에 보낸 글 " + i }, from("7.7.7.7"))));
assert.equal(many.filter((r) => r.status === 200).length, 3);
const v = (await of("busan")).reviews[0].id, rep = (ip) => go(`/api/reviews/${v}/report`, {}, from(ip)), shown = async () => (await of("busan")).reviews.some((r) => r.id === v);
for (const ip of ["2001:db8:1:2::1", "2001:db8:1:2::2", "2001:db8:1:2::3", "8.8.8.1"]) await rep(ip); assert.ok(await shown());
await rep("8.8.8.2"); assert.ok(!(await shown()));
console.log("ok");
