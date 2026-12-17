// 프로토타입 전용: 서버 없이 /api/* 를 이 브라우저 메모리에서 흉내 낸다. 데이터는 예시(seed.json)이고 새로고침하면 처음으로 돌아간다.
(() => {
  window.GSC_PROTO = true;
  const SEED = __SEED__, RACES = __RACES__, DAY = 864e5;
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const merge = (base, patch) => { const out = isObj(base) ? { ...base } : {}; for (const [k, v] of Object.entries(patch)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; if (v === null) delete out[k]; else if (isObj(v)) out[k] = merge(out[k], v); else out[k] = v; } return out; };
  // 예시 런 날짜를 오늘 기준으로 옮긴다(요일 유지: 7일 단위).
  const kst = t => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
  const shift = Math.round((Date.parse(kst(Date.now())) - Date.parse(SEED.seededAt)) / DAY / 7) * 7 * DAY;
  const mv = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? kst(Date.parse(d) + shift - 9 * 36e5) : d;
  const docs = new Map(SEED.docs.map(({ path, data }) => {
    if (path.startsWith('runs/')) data = { ...data, date: mv(data.date) };
    if (path.startsWith('flash/')) data = { ...data, runs: (data.runs || []).map(r => ({ ...r, date: mv(r.date) })) };
    return [path, data];
  }));
  let user = false;
  const res = (status, j) => new Response(JSON.stringify(j), { status, headers: { 'content-type': 'application/json' } });
  const real = window.fetch.bind(window);
  window.fetch = async (url, o = {}) => {
    const p = String(url);
    if (p === 'races.json') return res(200, RACES);
    if (!p.startsWith('/api/')) return real(url, o);
    const body = o.body ? JSON.parse(o.body) : {};
    if (p === '/api/me') return user ? res(200, { uid: 'downer', role: 'owner', vapid: '' }) : res(401, { login: true, kakao: true, dev: false });
    if (!user) return res(401, { error: '로그인이 필요해요', login: true });
    if (p === '/api/sync') return res(200, { docs: [...docs].map(([path, data]) => ({ path, data })), roles: SEED.roles });
    if (p === '/api/doc') { docs.set(body.path, body.op === 'set' ? merge({}, body.data) : merge(docs.get(body.path), body.data)); return res(200, { ok: true }); }
    if (p === '/api/logout') { user = false; return res(200, { ok: true }); }
    return res(200, { ok: true }); // 역할 지정·알림 등록은 프로토타입에서 저장하지 않는다
  };
  document.addEventListener('click', e => { if (!e.target.closest('a.kakao')) return; e.preventDefault(); user = true; window.GSC_BOOT(); }, true);
  addEventListener('DOMContentLoaded', () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="proto" role="note">프로토타입 · 예시 데이터 · <a href="#" onclick="location.reload();return false">처음부터</a></div>');
  });
})();
