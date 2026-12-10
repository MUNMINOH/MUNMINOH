// 실행: npm run dev 를 띄운 뒤 node tests/creators.test.mjs  (.dev.vars 에 CONTACT_EMAIL·ADMIN_KEY=test-admin 필요)
import assert from "node:assert/strict";
const B = process.argv[2] || "http://localhost:8789";
const go = (path, { method = "GET", body, token, admin } = {}) =>
  fetch(B + path, {
    method,
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }), ...(admin && { "x-admin-key": admin }) },
    body: body && JSON.stringify(body),
  });
const handle = "linh_" + Date.now().toString(36);

assert.equal((await go("/api/creator/join", { method: "POST", body: { name: "Linh", tiktok: handle, contact: "zalo 0900", adult: false, consent: true } })).status, 400);
const j = await (await go("/api/creator/join", { method: "POST", body: { name: "Linh", tiktok: "@" + handle, contact: "zalo 0900", adult: true, consent: true } })).json();
assert.match(j.code, /^linh[a-z0-9]*-[a-f0-9]{4}$/);
assert.equal((await go("/api/creator/me")).status, 401);
assert.equal((await go("/api/creator/me", { token: "0".repeat(48) })).status, 401);

// 내 링크로 들어온 방문이 실적에 잡힘
await go("/api/event", { method: "POST", body: { sid: "sid-" + Date.now().toString(36), type: "landing", ref: j.code } });
const vid = String(Date.now()) + "1";
const url = `https://www.tiktok.com/@${handle}/video/${vid}`;
assert.equal((await go("/api/creator/video", { method: "POST", token: j.token, body: { url: "https://evil.com/x" } })).status, 400);
assert.equal((await go("/api/creator/video", { method: "POST", token: j.token, body: { url: `https://www.tiktok.com/@someoneelse/video/${vid}` } })).status, 400); // 남의 계정 영상
assert.equal((await go("/api/creator/video", { method: "POST", token: j.token, body: { url: "https://vm.tiktok.com/ZSabc123/" } })).status, 400); // 단축링크
assert.equal((await go("/api/creator/video", { method: "POST", token: j.token, body: { url } })).status, 200);
assert.equal((await go("/api/creator/video", { method: "POST", token: j.token, body: { url: url + "?lang=vi", views: 12000 } })).status, 200); // 같은 영상 → 조회수만 고침
let m = await (await go("/api/creator/me", { token: j.token })).json();
assert.equal(m.funnel.landing, 1);
assert.equal(m.videos[0].views, 12000);
assert.equal(m.videos.length, 1);
assert.equal(m.videos[0].estimate, 9.8);
assert.equal(m.earned, 0);

// 다른 크리에이터는 남의 영상을 가져갈 수 없음
const k = await (await go("/api/creator/join", { method: "POST", body: { name: "B", tiktok: handle + "b", contact: "x", adult: true, consent: true } })).json();
assert.equal((await go("/api/creator/video", { method: "POST", token: k.token, body: { url, views: 1 } })).status, 400); // 남의 계정 링크
assert.equal((await go("/api/creator/video", { method: "POST", token: k.token, body: { url: `https://www.tiktok.com/@${handle}b/video/${vid}`, views: 1 } })).status, 409); // 같은 영상 번호

// 운영자 확인
assert.equal((await go("/api/admin/videos", { admin: "wrong" })).status, 404);
const list = await (await go("/api/admin/videos", { admin: "test-admin" })).json();
const v = list.videos.find((x) => x.url === url);
assert.equal((await go("/api/admin/video", { method: "POST", admin: "test-admin", body: { id: v.id, status: "approved", verified_views: 10000 } })).status, 200);
m = await (await go("/api/creator/me", { token: j.token })).json();
assert.equal(m.earned, 9);
// 승인된 뒤에는 조회수를 고칠 수 없음
assert.equal((await go("/api/creator/video", { method: "POST", token: j.token, body: { url, views: 999999 } })).status, 409);
let pay = await (await go("/api/admin/payouts", { admin: "test-admin" })).json();
assert.equal(pay.payouts.find((x) => x.code === j.code).usd, 9);
assert.equal((await go("/api/admin/paid", { method: "POST", admin: "test-admin", body: { code: j.code } })).status, 200);
pay = await (await go("/api/admin/payouts", { admin: "test-admin" })).json();
assert.equal(pay.payouts.find((x) => x.code === j.code), undefined); // 보낸 뒤에는 정산표에서 빠짐
console.log("ok");
