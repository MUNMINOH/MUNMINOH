// 회원 로그인·회원 자료 점검: node workers/cadence-inquiry/test_member.mjs  (카카오·네이버·GitHub 은 가짜)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { default: worker, Counter } = await import("data:text/javascript;base64," + Buffer.from(readFileSync(new URL("worker.js", import.meta.url))).toString("base64"));

const kv = new Map();
const ctx = { storage: {
  sql: { exec: () => ({ toArray: () => [], rowsWritten: 0 }) },
  get: async k => Array.isArray(k) ? new Map(k.map(x => [x, kv.get(x)])) : kv.get(k),
  put: async (k, v) => typeof k === "object" ? Object.entries(k).forEach(([a, b]) => kv.set(a, b)) : kv.set(k, v),
} };
const obj = new Counter(ctx);
const env = { KAKAO_REST_KEY: "rest", KAKAO_CLIENT_SECRET: "sec", NAVER_CLIENT_ID: "nid", NAVER_CLIENT_SECRET: "nsec", COUNTER: { idFromName: n => n, get: () => ({ fetch: (u, i) => obj.fetch(new Request(u, i)) }) } };
const enc = o => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const pair = await crypto.subtle.generateKey(alg, true, ["sign", "verify"]), other = await crypto.subtle.generateKey(alg, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1" };
let kakaoOk = true, naverOk = false, sent;
globalThis.fetch = async (u, i) => {
  if (String(u).includes("/oauth/token")) { sent = new URLSearchParams(i.body); return Response.json(kakaoOk ? { access_token: "t" } : { error_code: "KOE320" }, { status: kakaoOk ? 200 : 400 }); }
  if (String(u) === "https://nid.naver.com/oauth2.0/token") { sent = new URLSearchParams(i.body); return Response.json(naverOk ? { access_token: "t" } : { error: "invalid_request" }); }   // 네이버는 실패도 200
  if (String(u).endsWith("/.well-known/jwks")) return Response.json({ keys: [jwk] });
  throw new Error("예상 밖 요청 " + u);
};
const A = "https://api.bldgrunner.com", S = "https://cadence.bldgrunner.com";
const call = (path, o = {}) => worker.fetch(new Request(A + path, o), env, { waitUntil() {} });
const jar = r => Object.fromEntries(r.headers.getSetCookie().map(c => c.split(";")[0].split(/=(.*)/s).slice(0, 2)));

const ref = "refs/heads/claude/pensive-ptolemy-ycux69", repo = "MUNMINOH/MUNMINOH";
const good = { iss: "https://token.actions.githubusercontent.com", aud: A, exp: Date.now() / 1000 + 300, repository: repo, ref, workflow_ref: `${repo}/.github/workflows/magazine-pages.yml@${ref}` };
const jwt = async (claims, key = pair.privateKey, head = { alg: "RS256", kid: "k1" }) => {
  const b = `${enc(head)}.${enc(claims)}`;
  return `Bearer ${b}.${Buffer.from(await crypto.subtle.sign(alg.name, key, new TextEncoder().encode(b))).toString("base64url")}`;
};
const full = JSON.stringify({ live: { deals: { history: { rows: Array.from({ length: 6000 }, (_, i) => ({ i, gu: "강남구", dong: "역삼동", memo: "가".repeat(80) })) } } } });
const put = async (auth, body = full) => (await call("/member/data", { method: "PUT", headers: auth ? { Authorization: auth } : {}, body })).status;

// 올리기: 우리 배포 워크플로만
assert.equal(await put(), 401);
assert.equal(await put(await jwt(good, other.privateKey)), 401);
assert.equal(await put(await jwt(good, pair.privateKey, { alg: "none", kid: "k1" })), 401);
for (const bad of [{ repository: "evil/x" }, { ref: "refs/pull/1/merge" }, { aud: "https://x" }, { exp: 1 }, { iss: "https://x" }, { workflow_ref: `${repo}/.github/workflows/other.yml@${ref}` }])
  assert.equal(await put(await jwt({ ...good, ...bad })), 401, JSON.stringify(bad));
assert.equal(await put(await jwt(good), '{"live":{"deals":{"history":{"rows":[]}}}}'), 400);   // 빈 자료로 덮지 못한다
assert.equal(await put(await jwt(good)), 200);
assert.equal(await (await call("/member/data", { headers: { Authorization: await jwt(good) } })).text(), full);

const less = JSON.parse(full); less.live.deals.history.rows.length = 3000;
assert.equal(await put(await jwt(good), JSON.stringify(less)), 409);   // 갑자기 반으로 준 자료는 거절하고 원본을 지킨다
assert.equal(await (await call("/member/data", { headers: { Authorization: await jwt(good) } })).text(), full);

// 로그인 전·위조 쿠키는 거절
assert.equal((await call("/member/data")).status, 401);
assert.equal((await call("/member/data", { headers: { Cookie: `__Host-cd_m=m${Date.now() + 1e9}.AAAA; cd_in=1` } })).status, 401);

// 로그인
let r = await call("/auth/kakao?next=" + encodeURIComponent("/deal/?a=1"));
const to = new URL(r.headers.get("Location")), s0 = jar(r)["__Host-cd_s"];
assert.equal(to.origin + to.pathname, "https://kauth.kakao.com/oauth/authorize");
assert.equal(to.searchParams.get("redirect_uri"), A + "/auth/kakao/callback");
const cb = (q, cookie = `__Host-cd_s=${s0}`) => call("/auth/kakao/callback?" + new URLSearchParams(q), { headers: { Cookie: cookie } });
const state = to.searchParams.get("state");
r = await cb({ code: "c", state: "x" }); assert.match(r.headers.get("Location"), /login=retry/); assert.equal(jar(r)["__Host-cd_m"], undefined);
r = await cb({ code: "c", state }, ""); assert.match(r.headers.get("Location"), /login=retry/);
r = await cb({ error: "access_denied", state }); assert.match(r.headers.get("Location"), /login=cancel/);
kakaoOk = false; r = await cb({ code: "c", state }); assert.match(r.headers.get("Location"), /login=fail/); assert.equal(r.headers.get("X-Login-Error"), "400 KOE320"); assert.equal(jar(r)["__Host-cd_m"], undefined);
kakaoOk = true; r = await cb({ code: "c", state });
assert.equal(r.headers.get("Location"), S + "/deal/?a=1&login=ok");
assert.equal(sent.get("client_secret"), "sec"); assert.equal(sent.has("state"), false);
const sess = jar(r)["__Host-cd_m"];
r = await call("/member/data", { headers: { Cookie: `__Host-cd_m=${sess}`, Origin: S } });
assert.equal(r.status, 200); assert.equal(await r.text(), full);
assert.equal(r.headers.get("Access-Control-Allow-Origin"), S); assert.match(r.headers.get("Cache-Control"), /no-store/);
assert.equal((await call("/member/data", { headers: { Cookie: `__Host-cd_m=${sess}`, Origin: "https://evil.com" } })).status, 403);
assert.equal((await call("/member/data", { headers: { Cookie: `__Host-cd_m=${sess.replace(/^m\d/, "m9")}` } })).status, 401);
const now = Date.now; Date.now = () => now() + 31 * 864e5;
assert.equal((await call("/member/data", { headers: { Cookie: `__Host-cd_m=${sess}` } })).status, 401);   // 30일 뒤 만료
Date.now = now;

// 네이버도 같은 길
r = await call("/auth/naver?next=%2Fprice%2F");
const nt = new URL(r.headers.get("Location")), ns = jar(r)["__Host-cd_s"], nst = nt.searchParams.get("state");
assert.equal(nt.origin + nt.pathname, "https://nid.naver.com/oauth2.0/authorize");
assert.equal(nt.searchParams.get("client_id"), "nid"); assert.equal(nt.searchParams.get("redirect_uri"), A + "/auth/naver/callback");
const ncb = q => call("/auth/naver/callback?" + new URLSearchParams(q), { headers: { Cookie: `__Host-cd_s=${ns}` } });
r = await ncb({ code: "c", state: "x" }); assert.match(r.headers.get("Location"), /login=retry/);
r = await ncb({ code: "c", state: nst }); assert.match(r.headers.get("Location"), /login=fail/); assert.equal(r.headers.get("X-Login-Error"), "200 invalid_request"); assert.equal(jar(r)["__Host-cd_m"], undefined);
naverOk = true; r = await ncb({ code: "c", state: nst });
assert.equal(r.headers.get("Location"), S + "/price/?login=ok"); assert.equal(sent.get("client_secret"), "nsec"); assert.equal(sent.get("state"), nst);
assert.equal((await call("/member/data", { headers: { Cookie: `__Host-cd_m=${jar(r)["__Host-cd_m"]}`, Origin: S } })).status, 200);
assert.equal((await call("/auth/google")).status, 404); assert.equal((await call("/auth/naver/x")).status, 404);

// 돌아갈 곳은 우리 사이트 안만
for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", ""]) {
  r = await call("/auth/logout?next=" + encodeURIComponent(bad));
  assert.equal(r.headers.get("Location"), S + "/"); assert.equal(jar(r)["__Host-cd_m"], "");
}
r = await worker.fetch(new Request(A + "/auth/kakao"), { ...env, KAKAO_REST_KEY: "" }, {}); assert.match(r.headers.get("Location"), /login=off/);
r = await worker.fetch(new Request(A + "/auth/naver"), { ...env, NAVER_CLIENT_ID: "" }, {}); assert.match(r.headers.get("Location"), /login=off/);
console.log("회원 로그인 점검 통과");
