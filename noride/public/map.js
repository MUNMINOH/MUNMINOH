// 3D 한국 지도. MapView.land(고리들) 한 번, MapView.show(도시들)를 바뀔 때마다 부른다.
window.MapView = (() => {
  const box = document.getElementById('map'), cv = document.getElementById('cv'), lb = document.getElementById('lb'), none = { land() {}, show() {}, pick: null };
  let R; try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { box.style.height = '0'; return none; }
  const T = THREE, still = matchMedia('(prefers-reduced-motion:reduce)').matches, sc = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 60);
  const K = Math.cos(36.3 * Math.PI / 180), P = (lat, lng) => [(lng - 127.75) * K, lat - 36.35], TOP = .16;
  sc.add(new T.HemisphereLight('#fff', '#8fb0c4', .75)); const sun = new T.DirectionalLight('#fff', .42); sun.position.set(-3, 4, 6); sc.add(sun);
  const css = n => { const e = document.createElement('i'); e.style.color = `var(${n})`; box.append(e); const c = getComputedStyle(e).color; e.remove(); const m = c.match(/[\d.]+/g).map(Number); return new T.Color(m[0] / 255, m[1] / 255, m[2] / 255); };
  const landM = new T.MeshLambertMaterial(), sideM = new T.MeshLambertMaterial(), hotM = new T.MeshLambertMaterial(), offM = new T.MeshBasicMaterial(), shM = new T.MeshBasicMaterial({ transparent: true, opacity: .22, color: '#021623' }), carM = new T.MeshLambertMaterial({ color: '#10202b' });
  const paint = () => { landM.color = css('--land'); sideM.color = css('--side'); hotM.color = css('--hot'); offM.color = css('--off'); };
  const pins = {}, arcs = {}, labels = {}; let list = [], t0 = 0, until = 0, W = 0, H = 0, busy = false;
  const S = P(37.553, 126.972), api = { pick: null };
  const mk = (n, cls) => { const b = document.createElement('button'); b.className = cls || ''; b.textContent = n; b.hidden = true; lb.append(b); return b; };
  const seoul = mk('서울', 'seoul');
  api.land = rings => {
    const sh = rings.map(r => new T.Shape(r.map(([x, y]) => new T.Vector2(...P(y, x)))));
    const g = new T.ExtrudeGeometry(sh, { depth: TOP, bevelEnabled: false, curveSegments: 1 }); sc.add(new T.Mesh(g, [landM, sideM]));
    const s = new T.Mesh(new T.ShapeGeometry(sh), shM); s.position.set(.09, -.12, -.02); sc.add(s);
    const p = new T.Mesh(new T.CylinderGeometry(.07, .07, .1, 24), carM); p.rotation.x = Math.PI / 2; p.position.set(S[0], S[1], TOP + .05); sc.add(p); go();
  };
  api.show = (cities, all) => {
    for (const c of all) if (!pins[c.s]) { const [x, y] = P(...c.p), off = new T.Mesh(new T.CircleGeometry(.032, 16), offM), on = new T.Mesh(new T.SphereGeometry(.052, 16, 12), hotM); off.position.set(x, y, TOP + .004); on.position.set(x, y, TOP + .04); on.visible = false; sc.add(off, on); pins[c.s] = { off, on, x, y }; const b = labels[c.s] = mk(''); b.onclick = () => api.pick?.(c); }
    const has = new Set(cities.map(c => c.c.s)), now = performance.now();
    for (const k in pins) { pins[k].on.visible = has.has(k); pins[k].off.visible = !has.has(k); }
    for (const k in arcs) if (!has.has(k)) { sc.remove(arcs[k].m, arcs[k].car); arcs[k].m.geometry.dispose(); delete arcs[k]; }
    cities.forEach((c, i) => {
      const p = pins[c.c.s]; if (!arcs[c.c.s]) { const d = Math.hypot(p.x - S[0], p.y - S[1]), h = TOP + .22 + d * .5, q = new T.QuadraticBezierCurve3(new T.Vector3(S[0], S[1], TOP + .05), new T.Vector3((p.x + S[0]) / 2, (p.y + S[1]) / 2, h), new T.Vector3(p.x, p.y, TOP + .04)); const m = new T.Mesh(new T.TubeGeometry(q, 40, .0135, 6), hotM), car = new T.Mesh(new T.BoxGeometry(.13, .055, .055), carM); m.geometry.setDrawRange(0, 0); car.visible = false; sc.add(m, car); arcs[c.c.s] = { m, car, q, at: now + i * 18, d }; }
      labels[c.c.s].textContent = `${c.c.n} ${(c.won / 1e4).toFixed(1)}만`;
    });
    list = cities.map(c => c.c.s); until = now + 2600; go();
  };
  function place() {
    const v = new T.Vector3(), used = [], put = (b, x, y, z) => { v.set(x, y, z).project(cam); b.hidden = false; const w = b.offsetWidth, h = b.offsetHeight, X = (v.x + 1) / 2 * W, Y = (1 - v.y) / 2 * H; for (const [dx, dy] of [[9, -h / 2], [-w - 9, -h / 2], [-w / 2, -h - 9], [-w / 2, 9]]) { const r = [X + dx, Y + dy, X + dx + w, Y + dy + h]; if (r[0] < 4 || r[2] > W - 4 || r[1] < 2 || r[3] > H - 2) continue; if (used.some(u => r[0] < u[2] + 3 && r[2] > u[0] - 3 && r[1] < u[3] + 3 && r[3] > u[1] - 3)) continue; used.push(r); b.style.transform = `translate(${r[0]}px,${r[1]}px)`; return; } b.hidden = true; };
    put(seoul, S[0], S[1], TOP + .1); for (const k in labels) labels[k].hidden = true; for (const k of list) put(labels[k], pins[k].x, pins[k].y, TOP + .04);
  }
  api.draw = now => {
    const w = box.clientWidth, h = box.clientHeight, moved = w !== W || h !== H;
    if (moved) { W = w; H = h; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(w, h, false); cam.aspect = w / h; const d = Math.max(9.6, 7.9 / Math.min(1, w / h * 1.06)); cam.position.set(0, -d * .5, d * .86); cam.up.set(0, 1, 0); cam.lookAt(0, -.12, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
    for (const k in arcs) { const a = arcs[k], u = still ? 1 : Math.max(0, Math.min(1, (now - a.at) / 650)), e = 1 - (1 - u) ** 3, n = a.m.geometry.index.count; a.m.geometry.setDrawRange(0, Math.floor(n * e / 36) * 36); const r = (now - a.at - 500) / (900 + a.d * 260); a.car.visible = !still && r > 0 && r < 1; if (a.car.visible) { const p = a.q.getPoint(r), z = a.q.getTangent(r); a.car.position.copy(p); a.car.position.z += .03; a.car.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), z); } }
    R.render(sc, cam); if (moved || api.dirty) { api.dirty = false; place(); }
  };
  function go() { api.dirty = true; if (busy || window.NOLOOP) return; busy = true; requestAnimationFrame(function f(n) { api.draw(n); if (n < until) requestAnimationFrame(f); else busy = false; }); }
  paint(); const re = () => { paint(); go(); }; new MutationObserver(re).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', re); const ro = new ResizeObserver(go); ro.observe(box); document.fonts?.ready.then(go);
  return api;
})();
