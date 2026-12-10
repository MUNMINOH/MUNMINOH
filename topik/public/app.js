// 흐름: 첫 화면 → 퀴즈 13문항 → 결과 → 결제(또는 '열리면 알림') → 무료 연습문제
const app = document.getElementById("app");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

// 크리에이터 코드: 링크의 ?ref= (또는 ?c=)를 기억해 두고 이후 단계에 붙임
const qp = new URLSearchParams(location.search);
const newRef = (qp.get("ref") || qp.get("c") || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 32);
if (newRef) localStorage.setItem("ref", newRef);
const ref = localStorage.getItem("ref") || "";
const sid = localStorage.getItem("sid") || crypto.randomUUID();
localStorage.setItem("sid", sid);

const post = (path, data) =>
  fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sid, ref, ...data }) });
const track = (type) => post("/api/event", { type }).catch(() => {});

let C, Q, checkout, operator, contact;
const answers = {};
let result;

async function start() {
  const r = await fetch("/api/content").then((r) => r.json());
  ({ copy: C, quiz: Q, checkout, operator, contact } = r);
  document.getElementById("foot").textContent = C.footer;
  landing();
}

function landing() {
  track("landing");
  app.innerHTML = `<h1>${esc(C.landing_title)}</h1><p>${esc(C.landing_sub)}</p>
    <button class="btn" id="go">${esc(C.landing_cta)}</button>`;
  app.querySelector("#go").onclick = () => {
    track("quiz_start");
    ask(0);
  };
}

function ask(i) {
  const q = Q.questions[i];
  const n = Q.questions.length;
  const opts = q.type === "placement" ? q.options.map((t, v) => ({ v, t })) : q.options;
  app.innerHTML = `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${i}"><i style="width:${(i / n) * 100}%"></i></div>
    <p class="mute">${esc(fill(C.quiz_progress, { n: i + 1 }))}</p>
    <h2>${esc(q.q)}</h2>${q.ko ? `<div class="ko" lang="ko">${esc(q.ko)}</div>` : ""}
    ${opts.map((o, k) => `<button class="opt" data-k="${k}"${q.ko ? ' lang="ko"' : ""}>${esc(o.t)}</button>`).join("")}`;
  app.querySelectorAll(".opt").forEach((b) => {
    b.onclick = () => {
      answers[q.id] = opts[b.dataset.k].v;
      i + 1 < n ? ask(i + 1) : finish();
    };
  });
  app.querySelector(".opt").focus();
}

async function finish() {
  const r = await post("/api/quiz", { answers });
  if (!r.ok) return (app.innerHTML = `<p>${esc(C.error)}</p>`);
  result = await r.json();
  track("quiz_done");
  app.innerHTML = `<h1>${esc(C.result_title)}</h1>
    <div class="card"><div class="big">${esc(result.est ? fill(C.result_level, { level: result.est }) : C.result_level_low)}</div>
    <p>${esc(fill(C.result_score, result))}</p>
    <p>${esc(fill(result.weeks ? C.result_gap : C.result_reached, result))}</p>
    <p class="mute">${esc(C.result_note)}</p></div>
    <button class="btn" id="pay">${esc(C.result_cta)}</button>
    <button class="btn ghost" id="free">${esc(C.free_cta)}</button>`;
  app.querySelector("#pay").onclick = paywall;
  app.querySelector("#free").onclick = practice;
}

function paywall() {
  track("paywall");
  app.innerHTML = `<h1>${esc(C.paywall_title)}</h1>
    <div class="card"><ul class="ben">${C.paywall_benefits.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
    <div class="big">${esc(C.paywall_price)}</div><p class="mute">${esc(C.paywall_terms)}</p></div>
    <button class="btn" id="buy">${esc(C.paywall_cta)}</button>
    <button class="btn ghost" id="free">${esc(C.free_cta)}</button>`;
  app.querySelector("#free").onclick = practice;
  app.querySelector("#buy").onclick = () => {
    track("checkout");
    if (checkout) {
      const u = new URL(checkout);
      u.searchParams.set("reference_id", `${sid}:${ref}`); // shortcut: 결제사 웹훅 연동 때 이 값으로 크리에이터 매출을 맞춤
      location.href = u;
    } else waitlist();
  };
}

function waitlist() {
  // 운영자 연락처를 넣기 전에는 이메일을 받지 않고 '곧 열림'만 보여 줌
  if (!contact) {
    app.innerHTML = `<h1>${esc(C.waitlist_title)}</h1><button class="btn ghost" id="free">${esc(C.free_cta)}</button>`;
    app.querySelector("#free").onclick = practice;
    return;
  }
  app.innerHTML = `<h1>${esc(C.waitlist_title)}</h1><p>${esc(C.waitlist_sub)}</p>
    <form id="f"><label class="mute" for="em">${esc(C.email_placeholder)}</label>
    <input type="email" id="em" required autocomplete="email" placeholder="${esc(C.email_placeholder)}">
    <p class="mute">${esc(fill(C.waitlist_privacy, { operator, contact }))}</p>
    <label class="mute"><input type="checkbox" id="ok" required> ${esc(C.waitlist_consent)}</label>
    <button class="btn">${esc(C.waitlist_cta)}</button></form>`;
  app.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const r = await post("/api/waitlist", { email: app.querySelector("#em").value, consent: app.querySelector("#ok").checked });
    if (!r.ok) return alert(C.error);
    track("waitlist");
    app.innerHTML = `<h2>${esc(C.waitlist_done)}</h2><button class="btn ghost" id="free">${esc(C.free_cta)}</button>`;
    app.querySelector("#free").onclick = practice;
  };
}

async function practice() {
  track("practice");
  const level = Math.min(3, Math.max(1, result?.est || 1));
  const r = await fetch(`/api/practice?level=${level}`).then((r) => r.json());
  app.innerHTML = `<h1>${esc(C.practice_title)} · TOPIK ${level}</h1>
    ${r.items
      .map(
        (it, n) => `<div class="card" data-n="${n}"><p><b>${n + 1}.</b> ${esc(it.q)}</p>
        ${it.passage ? `<div class="ko passage" lang="ko">${esc(it.passage)}</div>` : ""}
        <div class="ko" lang="ko">${esc(it.ko)}</div>
        ${it.options.map((o, k) => `<button class="opt" lang="ko" data-k="${k}">${esc(o)}</button>`).join("")}
        <p class="explain" hidden></p></div>`,
      )
      .join("")}
    <div class="card"><p>🔒 ${esc(C.practice_locked)} (+${r.locked})</p><button class="btn" id="pay">${esc(C.paywall_cta)}</button></div>`;
  app.querySelectorAll(".card[data-n]").forEach((card) => {
    const it = r.items[card.dataset.n];
    card.querySelectorAll(".opt").forEach((b) => {
      b.onclick = () => {
        const ok = Number(b.dataset.k) === it.answer;
        card.querySelectorAll(".opt").forEach((x) => {
          x.disabled = true;
          if (Number(x.dataset.k) === it.answer) x.classList.add("ok");
        });
        if (!ok) b.classList.add("no");
        const ex = card.querySelector(".explain");
        ex.textContent = `${ok ? C.correct : C.wrong} ${it.explain}`;
        ex.hidden = false;
      };
    });
  });
  app.querySelector("#pay").onclick = paywall;
}

start().catch(() => (app.innerHTML = "<p>Có lỗi, bạn thử lại nhé.</p>"));
