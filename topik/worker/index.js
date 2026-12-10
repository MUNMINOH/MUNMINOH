// 레벨업 코리안(가칭) API. 화면은 public/ 정적 파일.
import quiz from "../content/quiz.json" with { type: "json" };
import copy from "../content/copy.json" with { type: "json" };
import practice from "../content/practice.json" with { type: "json" };
import { creatorApi } from "./creators.js";

const EVENTS = new Set(["landing", "quiz_start", "quiz_done", "paywall", "checkout", "waitlist", "practice"]);
const SID = /^[a-z0-9-]{8,40}$/i;
const REF = /^[a-z0-9_-]{0,32}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const FREE_PER_SECTION = 2; // shortcut: 유료 문제는 아직 잠금만 보여 줌, 결제 연동(웹훅) 때 열기

const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

async function body(req) {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? b : null;
  } catch {
    return null;
  }
}
// 퀴즈 답에서 문제 정답(answer)은 화면으로 안 보냄
const publicQuiz = { questions: quiz.questions.map(({ answer, ...q }) => q) };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    const now = Date.now();

    if (p === "/api/content" && req.method === "GET") {
      return json({ quiz: publicQuiz, copy, checkout: env.CHECKOUT_URL || "", operator: env.OPERATOR || "", contact: env.CONTACT_EMAIL || "" });
    }

    if (p === "/api/event" && req.method === "POST") {
      const b = await body(req);
      if (!b || !SID.test(b.sid || "") || !EVENTS.has(b.type) || !REF.test(b.ref || "")) return json({ error: "bad" }, 400);
      await env.DB.prepare("INSERT OR IGNORE INTO events (sid, type, ref, country, ts) VALUES (?, ?, ?, ?, ?)")
        .bind(b.sid, b.type, b.ref || "", req.cf?.country || "", now)
        .run();
      return json({ ok: true });
    }

    // 퀴즈 채점은 서버에서 (정답을 화면에 두지 않으려고)
    if (p === "/api/quiz" && req.method === "POST") {
      const b = await body(req);
      const a = b?.answers;
      if (!b || !SID.test(b.sid || "") || !REF.test(b.ref || "") || !a || typeof a !== "object") return json({ error: "bad" }, 400);
      const answers = {};
      for (const q of quiz.questions) {
        const v = a[q.id];
        if (q.type === "placement" ? !Number.isInteger(v) || v < 0 || v >= q.options.length : !q.options.some((o) => o.v === v)) {
          return json({ error: "bad" }, 400);
        }
        answers[q.id] = v;
      }
      const correct = quiz.questions.filter((q) => q.type === "placement" && answers[q.id] === q.answer).length;
      const est = estimate(correct);
      const target = Number(answers.target);
      const weeks = planWeeks(est, target, Number(answers.hours));
      await env.DB.prepare("INSERT OR REPLACE INTO results (sid, ref, answers, est, ts) VALUES (?, ?, ?, ?, ?)")
        .bind(b.sid, b.ref || "", JSON.stringify(answers), est, now)
        .run();
      return json({ correct, total: 7, est, target, weeks });
    }

    if (p === "/api/waitlist" && req.method === "POST") {
      const b = await body(req);
      const email = String(b?.email || "").trim().toLowerCase();
      // 운영자 연락처가 없으면 개인정보 고지를 못 하므로 받지 않음
      if (!env.CONTACT_EMAIL || b?.consent !== true) return json({ error: "closed" }, 400);
      if (!SID.test(b.sid || "") || !REF.test(b.ref || "") || email.length > 254 || !EMAIL.test(email)) return json({ error: "bad" }, 400);
      await env.DB.prepare("INSERT OR IGNORE INTO waitlist (email, sid, ref, ts) VALUES (?, ?, ?, ?)").bind(email, b.sid, b.ref || "", now).run();
      return json({ ok: true });
    }

    if (p === "/api/practice" && req.method === "GET") {
      const level = Math.min(3, Math.max(1, Number(url.searchParams.get("level")) || 1));
      const all = practice.items.filter((i) => i.level === level);
      const seen = {};
      const free = all.filter((i) => (seen[i.section] = (seen[i.section] || 0) + 1) <= FREE_PER_SECTION);
      return json({ level, items: free, locked: all.length - free.length });
    }

    if (p.startsWith("/api/creator/") || p.startsWith("/api/admin/")) {
      const r = await creatorApi(req, env, p, body, json);
      if (r) return r;
    }
    if (p.startsWith("/api/")) return json({ error: "not found" }, 404);
    return env.ASSETS.fetch(req);
  },
};

// 맞힌 개수(0~7, 문항 등급 1,1,2,2,3,3,4) → 예상 등급(0 = 1급 미만). 퀴즈가 4급 문제까지라 4급이 상한. 참고용 추정.
export function estimate(correct) {
  return correct <= 1 ? 0 : correct === 2 ? 1 : correct <= 4 ? 2 : correct === 5 ? 3 : 4;
}

// 목표까지 주 수(대략 추정): 한 등급 올리는 데 하루 1시간 기준 10주로 잡고, 공부 시간에 따라 늘이고 줄임. 이미 도달했으면 0.
export function planWeeks(est, target, minutes) {
  const gap = target - est;
  if (gap <= 0) return 0;
  const factor = { 15: 2, 30: 1.5, 60: 1, 120: 0.7 }[minutes] ?? 1;
  return Math.max(4, Math.round(gap * 10 * factor));
}
