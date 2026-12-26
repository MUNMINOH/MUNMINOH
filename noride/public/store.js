// 이야기 저장소: 이 사이트의 /api 를 쓴다. 내 글을 지우는 열쇠는 이 브라우저에만 둔다.
const keys = (() => { try { return JSON.parse(localStorage.getItem('noride.keys') || '{}'); } catch { return {}; } })();
const keep = () => { try { localStorage.setItem('noride.keys', JSON.stringify(keys)); } catch { } };
async function call(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(path), { say: d.error }); return d;
}
export async function openStore() {
  let first = await call('reviews');
  return {
    open: first.open, closed: '이야기 받기를 준비하고 있습니다. 곧 열립니다.',
    async list() {
      const d = first || await call('reviews'), ks = Object.entries(keys).slice(-50); first = null;
      return { ...d, mine: ks.length ? (await call('reviews/mine', { keys: ks }).catch(() => ({ reviews: [] }))).reviews : [] };
    },
    city: (s, before) => call(`reviews?city=${s}${before ? '&before=' + before : ''}`),
    async add(r) { const d = await call('reviews', r); if (d.token) { keys[d.id] = d.token; keep(); } },
    async remove(id) { await call(`reviews/${id}/delete`, { token: keys[id] }); delete keys[id]; keep(); },
    report: id => call(`reviews/${id}/report`, {}),
    mine: r => !!keys[r.id],
    at: () => location.pathname.match(/^\/c\/([a-z]+)/)?.[1] || '',
    go(s) { const to = s ? '/c/' + s : '/'; if (location.pathname !== to) history.pushState(null, '', to); },
  };
}
