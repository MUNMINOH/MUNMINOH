// 크리에이터 포털: 가입 → 내 링크·코드 → 영상 링크 제출 → 내 실적·정산액
const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

// 다른 기기에서 열 때 쓰는 내 페이지 링크: /creator.html#t=열쇠 (주소창 기록에서 바로 지움)
const fromHash = location.hash.match(/t=([a-f0-9]{48})/)?.[1];
if (fromHash) {
  localStorage.setItem("ctoken", fromHash);
  history.replaceState(null, "", location.pathname);
}
let token = localStorage.getItem("ctoken");
let C, cfg;

const api = (path, body) =>
  fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });

function rules() {
  return `<div class="card"><h2>${esc(C.payout_title)}</h2><p>${esc(C.payout_summary)}</p><p class="mute">${esc(C.budget_notice)} ${esc(C.income_notice)}</p>
    <h2>${esc(C.view_rule_title)}</h2><p>${esc(C.view_rule_text)}</p>
    <h2>${esc(C.rules_title)}</h2><p>${esc(C.rules_text)}</p></div>`;
}

function signup() {
  if (!cfg.open) return (app.innerHTML = `<h1>${esc(C.signup_title)}</h1><p>${esc(C.closed_message)}</p>`);
  app.innerHTML = `<h1>${esc(C.signup_title)}</h1><p>${esc(C.signup_intro)}</p>${rules()}
    <form id="f" class="card">
      <label for="n">${esc(C.name_label)}</label><input type="text" id="n" required maxlength="60" autocomplete="name">
      <label for="t">${esc(C.tiktok_label)}</label><input type="text" id="t" required maxlength="25" pattern="@?[A-Za-z0-9._]{2,24}">
      <label for="c">${esc(C.contact_label)}</label><input type="text" id="c" required maxlength="120">
      <h2>${esc(C.privacy_title)}</h2><p class="mute">${esc(fill(C.privacy_text, cfg))}</p>
      <label><input type="checkbox" id="adult" required> ${esc(C.age_check_label)}</label><br>
      <label><input type="checkbox" id="ok" required> ${esc(C.privacy_check_label)}</label>
      <button class="btn">${esc(C.submit_button)}</button>
    </form>`;
  app.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => app.querySelector(id);
    const r = await api("/api/creator/join", { name: v("#n").value, tiktok: v("#t").value, contact: v("#c").value, adult: v("#adult").checked, consent: v("#ok").checked });
    if (!r.ok) return alert(C.error_bad);
    token = (await r.json()).token;
    localStorage.setItem("ctoken", token);
    dashboard(true);
  };
}

async function dashboard(fresh) {
  const r = await api("/api/creator/me");
  if (r.status === 401) {
    localStorage.removeItem("ctoken");
    token = null;
    return signup();
  }
  const m = await r.json();
  const link = `${location.origin}/?ref=${m.code}`;
  const mine = `${location.origin}/creator.html#t=${token}`;
  const status = { pending: C.status_pending, approved: C.status_approved, rejected: C.status_rejected };
  app.innerHTML = `${fresh ? `<p class="big">${esc(C.success_message)}</p>` : ""}
    <div class="card"><h2>${esc(C.link_code_title)}</h2><p><code>${esc(link)}</code></p><p class="mute">${esc(C.link_code_help)}</p>
      <button class="btn" id="cp">${esc(C.link_code_copy_button)}</button></div>
    <div class="card"><h2>${esc(C.dashboard_link_title)}</h2><p><code>${esc(mine)}</code></p><p class="mute">${esc(C.dashboard_link_help)}</p></div>
    <div class="card"><h2>${esc(C.stats_title)}</h2><div class="stats">
      ${["landing", "quiz_done", "paywall", "checkout"].map((k) => `<div><b>${m.funnel[k]}</b>${esc(C["stat_" + k])}</div>`).join("")}</div>
      <p class="mute">${esc(C.stats_note)}</p></div>
    <form id="vf" class="card"><h2>${esc(C.video_submit_title)}</h2><p class="mute">${esc(C.video_submit_help)}</p>
      <input type="url" id="u" required placeholder="${esc(C.video_submit_placeholder)}" aria-label="${esc(C.video_submit_placeholder)}">
      <button class="btn">${esc(C.video_submit_button)}</button></form>
    <div class="card"><h2>${esc(C.videos_title)}</h2><p><b>${esc(C.earned_label)}: $${m.earned}</b></p>
      ${m.videos
        .map(
          (v) => `<div class="explain"><a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${esc(v.url)}</a><br>
          ${esc(status[v.status])} · ${v.status === "approved" ? `${v.verified_views} · $${v.payout}` : v.status === "pending" ? `${esc(C.estimate_label)} $${v.estimate}` : ""}
          ${v.status === "pending" ? `<form data-url="${esc(v.url)}"><label>${esc(C.views_label)}<input type="number" min="0" value="${v.views}"></label><button class="btn ghost">${esc(C.views_button)}</button></form>` : ""}</div>`,
        )
        .join("<br>")}</div>
    ${rules()}`;
  app.querySelector("#cp").onclick = () => navigator.clipboard?.writeText(link);
  const send = async (body) => {
    const r = await api("/api/creator/video", body);
    if (!r.ok) return alert(r.status === 409 ? C.error_taken : C.error_bad);
    dashboard();
  };
  app.querySelector("#vf").onsubmit = (e) => {
    e.preventDefault();
    send({ url: app.querySelector("#u").value.trim() });
  };
  app.querySelectorAll("form[data-url]").forEach((f) => {
    f.onsubmit = (e) => {
      e.preventDefault();
      send({ url: f.dataset.url, views: Number(f.querySelector("input").value) });
    };
  });
}

(async () => {
  ({ copy: C, ...cfg } = await fetch("/api/creator/content").then((r) => r.json()));
  token ? dashboard() : signup();
})().catch(() => (app.innerHTML = "<p>Có lỗi, bạn thử lại nhé.</p>"));
