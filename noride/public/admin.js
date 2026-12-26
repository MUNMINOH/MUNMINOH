const $ = i => document.getElementById(i), esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';'); let key = '';
const call = async (p, b) => { const r = await fetch('/api/admin/' + p, { method: b ? 'POST' : 'GET', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const STATE = ['보임', '신고로 자동 가림', '운영자가 가림', '확인하고 살림'];
async function load() {
  const { reviews } = await call('reviews?q=' + encodeURIComponent($('q').value.trim())); $('m').textContent = `글 ${reviews.length}개`;
  $('l').innerHTML = reviews.map(r => `<article data-id="${esc(r.id)}"><b>${esc(r.city)}</b> ${esc(r.kind)} · ${esc(r.name)} <small>${new Date(r.at).toLocaleString('ko-KR')}</small> <b class="${r.hidden === 1 ? 'w' : ''}">${STATE[r.hidden]}</b>${r.reports ? ` · 신고 ${r.reports}` : ''}<p>${esc(r.text)}</p>${r.hidden === 1 || r.hidden === 2 ? '<button data-a="show">다시 보이기</button>' : '<button data-a="hide">가리기</button>'} <button data-a="delete">지우기</button></article>`).join('');
}
$('f').onsubmit = async e => { e.preventDefault(); key = $('k').value; try { await load(); $('f').hidden = true; $('s').hidden = false; } catch { $('m').textContent = '열쇠가 맞지 않거나 아직 켜지지 않았습니다.'; } };
$('s').onsubmit = async e => { e.preventDefault(); try { await load(); } catch { $('m').textContent = '불러오지 못했습니다.'; } };
$('l').onclick = async e => { const a = e.target.dataset?.a; if (!a) return; if (a === 'delete' && e.target.textContent !== '정말 지울까요?') { e.target.textContent = '정말 지울까요?'; return; } try { await call('review', { id: e.target.closest('article').dataset.id, action: a }); await load(); } catch { $('m').textContent = '처리하지 못했습니다.'; } };
