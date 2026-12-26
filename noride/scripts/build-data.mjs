// 시간표를 받아 public/data.json(화면용)과 content/plans.json(검색용 문장)을 만듭니다.
// 원본: 국토교통부 TAGO(공공누리 제1유형)를 모은 공개 저장소 iseohyun/transit
// 하는 일: 받기 → 도시별로 합치기 → 지금 운영 중인 자료와 비교 → 이상하면 쓰지 않고 종료 코드 1
//   그때 운영 중인 자료가 저장소 것보다 새것이면 그것을 대신 써서, 배포해도 시간표가 뒤로 가지 않게 함
// 편수가 정말로 크게 바뀐 것이면 ACCEPT=1 로 실행하면 편수 비교를 건너뜀(Actions 의 Run workflow 에서 고를 수 있음)
// 실행: node scripts/build-data.mjs [내려받은 countries/kr 폴더]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { best, cheapest } from "../public/plan.js";

const SRC = "https://raw.githubusercontent.com/iseohyun/transit/HEAD/countries/kr/";
const at = (p) => new URL("../" + p, import.meta.url);
const SEOUL = new Set(["서울", "용산", "청량리", "수서", "영등포", "동서울", "서울경부", "센트럴시티(서울)"]);
const DAY = { B: 3, W: 1, E: 2 };
const min = (t) => { if (!/^\d\d:\d\d$/.test(t)) throw new Error("시각 형식이 이상함: " + t); if (+t.slice(0, 2) > 25 || +t.slice(3) > 59) throw new Error("없는 시각: " + t); return +t.slice(0, 2) * 60 + +t.slice(3); };
const fare = (f) => Number.isInteger(f) && f >= 1000 && f < 200000;

async function get(name) {
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2].replace(/\/?$/, "/") + name, "utf8"));
  const r = await fetch(SRC + name, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${name} 받기 실패: ${r.status}`);
  return r.json();
}

export function build(rail, bus, stations, terminals, cities) {
  const names = {}, stops = {};
  for (const c of rail.corridors) { names[c.fromId] = c.from; names[c.toId] = c.to; }
  const pos = Object.fromEntries([...stations.stations, ...terminals.terminals].map((s) => [s.id, [s.lat, s.lng]]));
  const add = (key, dir, id, row) => { (stops[key] ||= { rows: [[], []], pos: pos[id] }).rows[dir].push(row); };
  for (const [a, z, , g, d, , mins, f, day] of rail.trains) {
    const A = names[a], Z = names[z], w = DAY[day];
    if (!fare(f) || !w || SEOUL.has(A) === SEOUL.has(Z)) continue;
    const row = [min(d), min(d) + mins, A, Z, g.replace(/\([AB]-type\)/, ""), f, w, 0];
    SEOUL.has(A) ? add(Z, 0, z, row) : add(A, 1, a, row);
  }
  for (const r of bus.routes) {
    const A = r.from, Z = r.to;
    if (SEOUL.has(A) === SEOUL.has(Z)) continue;
    for (const [d, a, g, f] of r.departures) {
      if (!fare(f)) continue;
      const row = [min(d), min(a) + (min(a) < min(d) ? 1440 : 0), A, Z, g, f, 3, 1];
      SEOUL.has(A) ? add("버스:" + Z, 0, r.toId, row) : add("버스:" + A, 1, r.fromId, row);
    }
  }
  const st = [], gr = [], ix = (l, x) => { const i = l.indexOf(x); return i < 0 ? l.push(x) - 1 : i; };
  const city = cities.map((c) => {
    const used = c.st.filter((k) => stops[k]);
    const rows = [0, 1].map((d) => {
      const seen = new Map();
      for (const k of used) for (const r of stops[k].rows[d]) {
        const len = r[1] - r[0];
        if (!(len >= 15 && len <= 600)) continue;
        const v = [r[0], r[1], ix(st, r[2]), ix(st, r[3]), ix(gr, r[4]), r[5], r[6], r[7]];
        seen.set(v.join(), v);
      }
      return [...seen.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[5] - b[5]);
    });
    const p = used.map((k) => stops[k].pos).find(Boolean) || null;
    return { n: c.n, s: c.s, v: c.v, t: c.t, ...(c.how && { how: c.how }), p, go: rows[0], back: rows[1] };
  });
  return { asof: rail.builtAt < bus.builtAt ? rail.builtAt : bus.builtAt, st, gr, city };
}

// 새 자료가 이상한지 본다. 문제 목록을 돌려준다(비어 있으면 통과).
export function check(next, prev, accept = false) {
  const bad = [];
  if (!/^20\d\d-\d\d-\d\d$/.test(next.asof)) bad.push("기준일이 없음");
  for (const c of next.city) if (!c.go.length || !c.back.length || !(c.p?.[0] > 33 && c.p[0] < 39 && c.p[1] > 124 && c.p[1] < 132)) bad.push(`${c.n}: 가는 차 ${c.go.length}편, 오는 차 ${c.back.length}편, 좌표 ${c.p}`);
  if (prev) {
    if (next.asof < prev.asof) bad.push(`기준일이 뒤로 감: ${prev.asof} → ${next.asof}`);
    const a = count(prev), b = count(next);
    if (!accept && (b < a * 0.75 || b > a * 1.35)) bad.push(`전체 편수가 크게 바뀜: ${a} → ${b}`);
  }
  return bad;
}

export function plansOf(d) {
  const o = { day: 2, from: 360, min: 240 };
  return d.city.map((c) => {
    const lo = cheapest(c, o), p = isFinite(lo) ? best(c, { ...o, cap: lo }) : null;
    const leg = (r) => ({ d: r[0], a: r[1], from: d.st[r[2]], to: d.st[r[3]], g: d.gr[r[4]] + (r[7] ? " 버스" : "") });
    return { n: c.n, s: c.s, v: c.v, how: c.how?.text || "", ...(p && { won: p.won, stay: p.stay, go: leg(p.g), back: leg(p.b) }) };
  });
}

const count = (d) => d.city.reduce((s, c) => s + c.go.length + c.back.length, 0);
function save(d) {
  const J = JSON.stringify;
  writeFileSync(at("public/data.json"), `{"asof":${J(d.asof)},"st":${J(d.st)},"gr":${J(d.gr)},\n"city":[\n${d.city.map((c) => J(c)).join(",\n")}\n]}\n`);
  writeFileSync(at("content/plans.json"), `{"asof":${J(d.asof)},"plans":[\n${plansOf(d).map((c) => J(c)).join(",\n")}\n]}\n`);
}
// 저장소 자료와 운영 중인 자료 가운데 새것. 볼거리와 가는 법은 늘 저장소 것을 쓴다.
export function newer(repo, live, cities) {
  if (!live || (repo && live.asof <= repo.asof)) return repo;
  const by = Object.fromEntries((live.city || []).map((c) => [c.s, c]));
  if (cities.some((c) => !by[c.s])) return repo;
  const d = { ...live, city: cities.map(({ n, s, v, t, how }) => ({ n, s, v, t, ...(how && { how }), p: by[s].p, go: by[s].go, back: by[s].back })) };
  return check(d).length ? repo : d;
}
// 배포 환경에서만: 이 계정의 workers.dev 주소를 알아내 운영 중인 시간표를 읽는다. 첫 배포 전이면 없다.
async function liveData() {
  const { CLOUDFLARE_API_TOKEN: t, CLOUDFLARE_ACCOUNT_ID: id } = process.env;
  if (!t || !id) return null;
  try {
    const o = { signal: AbortSignal.timeout(20000) };
    const r = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/workers/subdomain`, { ...o, headers: { authorization: "Bearer " + t } })).json();
    const d = r.result?.subdomain && (await fetch(`https://noride.${r.result.subdomain}.workers.dev/data.json`, o));
    return d?.ok ? await d.json() : null;
  } catch (e) { console.warn("운영 중인 시간표를 읽지 못함: " + e.message); return null; }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const cities = JSON.parse(readFileSync(at("content/cities.json"), "utf8"));
  const repo = existsSync(at("public/data.json")) ? JSON.parse(readFileSync(at("public/data.json"), "utf8")) : null;
  const prev = newer(repo, await liveData(), cities);
  let next, bad;
  try {
    const raw = await Promise.all(["rail/timetables.json", "bus/intercity.json", "rail/stations.json", "bus/terminals.json"].map(get));
    next = build(...raw, cities); bad = check(next, prev, process.env.ACCEPT === "1");
  } catch (e) { bad = [e.message]; }
  if (bad.length) {
    console.error("새 시간표를 쓰지 않았습니다.\n- " + bad.join("\n- "));
    if (prev && prev !== repo) { save(prev); console.error(`대신 운영 중인 ${prev.asof} 시간표를 씁니다.`); }
    process.exit(1);
  }
  save(next);
  console.log(`시간표 ${next.asof} 기준, 도시 ${next.city.length}곳, ${count(next)}편`);
}
