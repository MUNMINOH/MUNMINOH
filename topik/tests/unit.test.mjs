// 실행: node tests/unit.test.mjs — 채점·주 수 계산과 API 입력 검사 (가짜 DB)
import assert from "node:assert/strict";
import worker, { estimate, planWeeks } from "../worker/index.js";
import { payout } from "../worker/creators.js";
import quiz from "../content/quiz.json" with { type: "json" };
import practice from "../content/practice.json" with { type: "json" };

assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(estimate), [0, 0, 1, 2, 2, 3, 4, 4]);
assert.equal(planWeeks(3, 2, 60), 0); // 이미 도달
assert.equal(planWeeks(0, 1, 60), 10);
assert.equal(planWeeks(1, 3, 60), 20);
assert.equal(planWeeks(1, 2, 120), 7);
assert.equal(planWeeks(2, 3, 15), 20);

// 크리에이터 정산: 2,000뷰 미만 0, 5달러 + 1,000뷰당 0.4달러, 상한 500달러
assert.deepEqual([0, 1999, 2000, 10000, 500000, 2e6, 1e8].map(payout), [0, 0, 5.8, 9, 205, 500, 500]);
assert.equal(payout(null), 0);

// 콘텐츠 형식: 퀴즈 13문항(배치 7), 연습문제 60개, 정답 번호가 보기 안에 있음
assert.equal(quiz.questions.length, 13);
assert.equal(quiz.questions.filter((q) => q.type === "placement").length, 7);
for (const it of [...quiz.questions.filter((q) => q.type === "placement"), ...practice.items]) {
  assert.ok(it.answer >= 0 && it.answer < it.options.length, it.id);
}
assert.equal(new Set(practice.items.map((i) => i.id)).size, 60);

const rows = [];
const DB = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => rows.push([sql, a]) }) }) };
const env = { DB, CHECKOUT_URL: "", ASSETS: { fetch: () => new Response("asset") } };
const call = (path, body) =>
  worker.fetch(new Request("http://x" + path, body ? { method: "POST", body: JSON.stringify(body) } : {}), env);
const sid = "abcdef12-3456";

// 화면용 퀴즈에는 정답이 없어야 함
const content = await (await call("/api/content")).json();
assert.ok(content.quiz.questions.every((q) => !("answer" in q)));

assert.equal((await call("/api/event", { sid, type: "landing", ref: "linh01" })).status, 200);
assert.equal((await call("/api/event", { sid, type: "hack", ref: "" })).status, 400);
assert.equal((await call("/api/event", { sid: "x", type: "landing" })).status, 400);
assert.equal((await call("/api/event", { sid, type: "landing", ref: "a b" })).status, 400);

// 전부 맞힌 답 → 4급
const answers = { target: "5", exam: "3", why: "study", hours: "60", level: "1", weak: "grammar" };
assert.equal((await call("/api/quiz", { sid, ref: "", answers: { ...answers, weak: "listening" } })).status, 400);
for (const q of quiz.questions) if (q.type === "placement") answers[q.id] = q.answer;
const res = await (await call("/api/quiz", { sid, ref: "", answers })).json();
assert.deepEqual(res, { correct: 7, total: 7, est: 4, target: 5, weeks: 10 });
assert.equal((await call("/api/quiz", { sid, ref: "", answers: { ...answers, target: "9" } })).status, 400);
assert.equal((await call("/api/quiz", { sid, ref: "", answers: { ...answers, p1: 7 } })).status, 400);

assert.equal((await call("/api/waitlist", { sid, ref: "", email: "a@b.vn", consent: true })).status, 400); // 연락처 없으면 닫힘
env.CONTACT_EMAIL = "x@y.z";
assert.equal((await call("/api/waitlist", { sid, ref: "", email: "a@b.vn", consent: true })).status, 200);
assert.equal((await call("/api/waitlist", { sid, ref: "", email: "a@b.vn" })).status, 400); // 동의 없음
assert.equal((await call("/api/waitlist", { sid, ref: "", email: "nope", consent: true })).status, 400);

const pr = await (await call("/api/practice?level=2")).json();
assert.equal(pr.items.length, 6);
assert.equal(pr.locked, 14);
assert.ok(pr.items.every((i) => i.level === 2));
assert.equal((await call("/api/nope")).status, 404);
assert.equal(await (await call("/")).text(), "asset");
console.log("ok");
