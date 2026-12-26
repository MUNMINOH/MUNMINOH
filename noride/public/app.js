import { best, cheapest, hm, won, dur } from "./plan.js";
import { openStore } from "./store.js";
const $ = i => document.getElementById(i), esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const man = n => n % 1e4 ? `${Math.floor(n / 1e4)}만 ${n % 1e4 / 1e3}천 원` : `${n / 1e4}만 원`;
let D = null, tag = '전체', plans = [], reviews = [], counts = {}, mine = [], here = { s: '', a: [], more: false }, store = null, cur = null, ready = false;
const kept = (() => { try { return JSON.parse(localStorage.getItem('noride') || '{}'); } catch { return {}; } })();
for (const k of ['won', 'day', 'from', 'min', 'sort', 'who']) if (kept[k] && $(k)) { const o = $(k).value; $(k).value = kept[k]; if (!$(k).value) $(k).value = o; }
const keep = () => { try { localStorage.setItem('noride', JSON.stringify(Object.fromEntries(['won', 'day', 'from', 'min', 'sort', 'who'].map(k => [k, $(k).value])))); } catch {} };
const opt = () => ({ cap: +$('won').value, day: +$('day').value, from: +$('from').value, min: +$('min').value });

const count = s => counts[s] || 0;
function calc() { if (!D) return; const o = opt(); plans = D.city.map(c => best(c, o)).filter(Boolean).sort((a, b) => b.stay - a.stay); $('amt').textContent = man(o.cap); $('say').textContent = plans.length ? `서울에서 갈 수 있는 도시가 ${plans.length}곳입니다. 모두 자정 전에 돌아옵니다.` : '이 조건으로 다녀올 곳이 없습니다. 예산을 올리거나 머무는 시간을 줄여 보세요.'; window.MapView?.show(plans, D.city); list(); }
const bar = p => { const A = 300, Z = 1440, x = t => (Math.min(Z, t) - A) / (Z - A) * 100, i = (a, b, c = '', t = '') => `<i class="${c}" style="left:${x(a)}%;width:${x(b) - x(a)}%">${t}</i>`; return `<div class="tl">${i(p.g[0], p.g[1])}${i(p.g[1], p.b[0], 's', p.stay > 200 ? dur(p.stay) + ' 머묾' : '')}${i(p.b[0], p.b[1])}</div>`; };
function list() {
  const s = $('sort').value, a = plans.filter(p => tag === '전체' || p.c.t === tag); if (s === 'won') a.sort((x, y) => x.won - y.won); if (s === 'rv') a.sort((x, y) => count(y.c.s) - count(x.c.s) || y.stay - x.stay);
  $('cnt').textContent = `${tag === '전체' ? '' : tag + ' '}코스 ${a.length}개`; $('note').textContent = `${$('day').selectedOptions[0].text}, 왕복 ${man(+$('won').value)} 이하`;
  $('cards').innerHTML = a.map(p => { const n = count(p.c.s); return `<button data-s="${p.c.s}"><span class="hd"><b>${esc(p.c.n)}</b><strong>${won(p.won)}</strong></span><span class="sub">${esc(p.c.v)}${n ? ` · 이야기 ${n}개` : ''}</span>${bar(p)}<span class="tm"><span>${hm(p.g[0])} ${esc(D.st[p.g[2]])} 출발</span><span>돌아오는 차 ${hm(p.b[0])} ${esc(D.st[p.b[2]])}</span></span></button>`; }).join('') || '<p class="none">조건에 맞는 코스가 없습니다. 예산을 5천 원만 올려 보세요.</p>';
}
$('tags').innerHTML = ['전체', '바다', '산', '강·호수', '옛 동네', '시장·음식'].map(t => `<button aria-pressed="${t === '전체'}">${t}</button>`).join('');
$('tags').onclick = e => { const b = e.target.closest('button'); if (!b) return; tag = b.textContent; for (const x of $('tags').children) x.setAttribute('aria-pressed', x === b); if (D) list(); };
let tick = 0; $('won').oninput = () => { cancelAnimationFrame(tick); tick = requestAnimationFrame(() => { calc(); keep(); }); };
for (const k of ['day', 'from', 'min']) $(k).onchange = () => { calc(); keep(); }; $('sort').onchange = () => { if (D) list(); keep(); }; $('who').onchange = keep;

// 도시 자세히
const leg = (r, w) => `<div class="leg"><b>${hm(r[0])}</b><span>${esc(D.st[r[2]])} 출발</span><span>${won(r[5])}</span><b>${hm(r[1])}</b><span>${esc(D.st[r[3]])} 도착</span><span class="sub">${esc(D.gr[r[4]])}${r[7] ? ' 버스' : ''}</span></div>`;
function open(c) {
  cur = c; const o = opt(), p = best(c, o); $('dn').textContent = c.n; $('dv').textContent = c.v;
  const rows = (a, hi) => a.filter(r => r[6] & o.day).map(r => `<div class="${r === hi ? 'hi' : ''}">${hm(r[0])} ${esc(D.st[r[2]])}<br><span class="sub">${esc(D.gr[r[4]])}${r[7] ? ' 버스' : ''} ${won(r[5])}</span></div>`).join('');
  const lo = p ? 0 : cheapest(c, o);
  $('plan').innerHTML = (p ? `<p style="font-size:19px;font-weight:700">왕복 ${won(p.won)}, ${dur(p.stay)} 머뭅니다</p>${bar(p)}<h3>가는 차</h3>${leg(p.g)}<h3>돌아오는 차</h3>${leg(p.b)}` : `<p style="font-size:19px;font-weight:700">${isFinite(lo) ? `지금 예산으로는 모자랍니다. 이 조건이면 ${won(lo)}부터 갈 수 있습니다.` : '이 조건으로는 당일에 다녀올 수 없습니다.'}</p>`) + `<details><summary>자료에 있는 가는 차</summary><div class="all">${rows(c.go, p?.g)}</div></details><details><summary>자료에 있는 돌아오는 차</summary><div class="all">${rows(c.back, p?.b)}</div></details>`;
  $('fmsg').textContent = ''; talk(); city(c.s); if (!$('dg').open) { $('dg').showModal(); $('dg').scrollTop = 0; } store?.go?.(c.s);
  $('how').innerHTML = c.how ? `<p>${esc(c.how.text)}</p><p class="sub" style="margin-top:6px">${esc(c.how.checked.replace(/-/g, '.'))} 확인, <a style="color:inherit" href="${esc(c.how.url)}" target="_blank" rel="noopener">${esc(c.how.src)}</a>. 노선은 바뀔 수 있습니다.</p>` : `<p class="sub">아직 확인하지 못했습니다. 아시면 아래에 '역에서 가는 법'으로 남겨 주세요.</p>`;
}
const shut = () => $('dg').close(); $('x').onclick = shut; $('dg').onclick = e => { if (e.target === $('dg')) shut(); }; $('dg').onclose = () => { cur = null; store?.go?.(''); };
$('cards').onclick = e => { const b = e.target.closest('[data-s]'); if (b) open(D.city.find(c => c.s === b.dataset.s)); }; if (window.MapView) MapView.pick = open;
$('recent').onclick = e => { const b = e.target.closest('[data-s]'); if (b && D) open(D.city.find(c => c.s === b.dataset.s)); };
const route = () => { const c = D?.city.find(c => c.s === store?.at?.()); if (c && c !== cur) open(c); };
for (const e of ['hashchange', 'popstate']) addEventListener(e, () => { route(); if (!store?.at?.() && $('dg').open) shut(); });
$('golist').onclick = e => { e.preventDefault(); $('list').scrollIntoView({ behavior: 'smooth' }); };

// 이야기
const when = t => { const d = new Date(+t); return isNaN(d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const item = r => `<div class="rv"><span class="kind">${esc(r.kind)}</span><b>${esc(r.name)}</b> <span class="sub">${when(r.at)}</span>${store?.mine(r) ? `<button class="del" data-del="${esc(r.id)}">지우기</button>` : store?.report ? `<button class="del" data-rep="${esc(r.id)}">신고</button>` : ''}<p>${esc(r.text)}</p></div>`;
function talk() {
  if (cur) { const ok = here.s === cur.s, a = ok ? here.a : []; $('rv').innerHTML = a.map(item).join('') + (ok && here.more ? '<button class="del" data-more>지난 이야기 더 보기</button>' : '') || (!ok && count(cur.s) ? '<p class="sub">이야기를 불러오는 중입니다.</p>' : '') || `<p class="sub">아직 이야기가 없습니다. ${esc(cur.n)}에 다녀오셨다면 첫 번째로 남겨 주세요.</p>`; }
  $('send').disabled = !store?.open; if (ready && !store?.open) $('fmsg').textContent = store?.closed || '지금은 이야기를 저장할 수 없습니다. 잠시 뒤 다시 열어 주세요.';
  $('mine').innerHTML = mine.length ? `<h3>내가 남긴 이야기</h3>${mine.map(r => (r.hidden ? '<p class="sub">지금 가려져 있습니다.</p>' : '') + item(r)).join('')}` : '';
  $('recent').innerHTML = reviews.slice(0, 6).map(r => { const c = D?.city.find(c => c.s === r.city); return c ? `<li>${item(r)}<button class="del" data-s="${c.s}">${esc(c.n)} 코스 보기</button></li>` : ''; }).join('') || '<li>아직 비어 있습니다. 위에서 도시를 골라 첫 이야기를 남겨 주세요.</li>';
}
const load = async () => { ({ reviews, counts, mine } = await store.list()); talk(); if (D) list(); if (cur) await city(cur.s); };
async function city(s, more) {
  if (!store) return; try { const d = await store.city(s, more ? here.a.at(-1)?.at : 0); here = { s, a: more && here.s === s ? [...here.a, ...d.reviews] : d.reviews, more: d.more }; if (cur?.s === s) talk(); } catch { if (cur?.s === s) $('fmsg').textContent = '이야기를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'; }
}
$('fm').onsubmit = async e => {
  e.preventDefault(); const text = $('txt').value.trim(); if (!store?.open || !cur || !text) return; $('send').disabled = true; $('fmsg').textContent = '저장하는 중입니다.';
  let msg; try { await store.add({ city: cur.s, kind: $('kind').value, name: $('who').value.trim(), text, website: $('website').value }); $('txt').value = ''; msg = '남겼습니다. 고맙습니다.'; await load(); } catch (x) { msg = x.say || '저장하지 못했습니다. 글은 그대로 두었으니 잠시 뒤 다시 눌러 주세요.'; }
  $('send').disabled = false; $('fmsg').textContent = msg;
};
const act = async e => {
  if (e.target.closest('[data-more]') && cur) return city(cur.s, true);
  const b = e.target.closest('[data-del],[data-rep]'); if (!b) return; const del = b.dataset.del, ask = del ? '정말 지울까요?' : '정말 신고할까요?'; if (b.textContent !== ask) { b.textContent = ask; return; }
  try { if (del) { await store.remove(del); await load(); } else { await store.report(b.dataset.rep); b.textContent = '신고했습니다'; b.disabled = true; } } catch (x) { b.textContent = x.say || '다시 시도해 주세요'; }
};
$('rv').addEventListener('click', act); $('recent').addEventListener('click', act); $('mine').addEventListener('click', act);
const json = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r.json(); };
(async () => { try { store = await openStore(); if (store.open || store.list) await load(); } catch { $('nsub').textContent = '이야기를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'; } ready = true; talk(); route(); })();
(async () => {
  try { D = await json('data.json'); } catch { $('cnt').textContent = '시간표를 불러오지 못했습니다. 화면을 새로 고쳐 주세요.'; return; }
  const [y, m, d] = D.asof.split('-').map(Number); $('asof').textContent = `${y}년 ${m}월 ${d}일`; $('old').hidden = Date.now() - new Date(y, m - 1, d) < 60 * 864e5;
  calc(); talk(); route(); try { window.MapView?.land(await json('land.json')); } catch { }
})();

