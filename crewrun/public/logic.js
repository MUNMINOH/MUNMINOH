// 크루런 계산 규칙 (PRD 7.3). 화면(index.html)과 테스트(logic.test.cjs)가 함께 쓴다.
(function (G) {
  const MIN = 60000, HOUR = 60 * MIN;
  const pad = n => String(n).padStart(2, '0');
  // 날짜만 있는 문자열은 UTC 로 읽히므로 직접 나눠 현지 시각으로 만든다.
  const at = (date, hm) => { const [y, m, d] = date.split('-').map(Number); const [h, mi] = (hm || '00:00').split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
  const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const month = t => ymd(t).slice(0, 7);
  const paceTxt = s => s ? `${Math.floor(s / 60)}'${pad(Math.round(s % 60))}"` : '걷기';

  function times(run, rules = {}) {
    const start = at(run.date, run.start);
    const meet = run.meet ? at(run.date, run.meet) : start - 20 * MIN;
    const end = start + (run.durMin || 60) * MIN;
    let vote;
    if (run.voteDL) vote = at(run.voteDL.slice(0, 10), run.voteDL.slice(11, 16));
    else if (run.type === 'flash') vote = start - HOUR;
    else if (run.type === 'meet') vote = start - 3 * HOUR;
    else { const d = new Date(start); d.setDate(d.getDate() - 1); vote = at(ymd(d.getTime()), '21:00'); }
    // 기본 마감(전날 21:00)이 지난 뒤 만든 런은 당일 마감(3시간 전, 그것도 지났으면 30분 전)으로 바꾼다.
    if (!run.voteDL && run.createdAt > vote) vote = run.createdAt > start - 3 * HOUR ? start - 30 * MIN : start - 3 * HOUR;
    const cancel = start - (rules.cancelH ?? 3) * HOUR;
    const close = run.closedAt || end + 2 * HOUR;
    return { meet, start, end, vote, cancel, close };
  }

  // open(투표 중) → closed(투표 마감) → live(현장, 집결 1시간 전부터) → done(출석 마감)
  function phase(run, now, rules) {
    if (run.status === 'canceled') return 'canceled';
    if (run.status === 'draft') return 'draft';
    const t = times(run, rules);
    if (now >= t.close) return 'done';
    if (now >= t.meet - HOUR) return 'live';
    if (now >= t.vote) return 'closed';
    return 'open';
  }

  // 참여 상태는 저장하지 않고 투표 기록에서 매번 계산한다: 정원 초과 배정이 생길 수 없고 대기 승격이 자동이 된다.
  // shortcut: 순서는 각자 기기 시각(at) 기준이라 시계를 바꾸면 앞설 수 있음, 서버 트랜잭션이 생기면 서버 시각으로.
  function roster(run, members, now, rules) {
    const t = times(run, rules), ph = phase(run, now, rules);
    const going = [], no = [], maybe = [], late = [], canceled = [];
    for (const [uid, m] of Object.entries(members)) {
      const v = m.votes && m.votes[run.id];
      if (!v) continue;
      const g = (run.moves && run.moves[uid]) || v.g || null;
      if (v.s === 'going') going.push({ uid, g, at: v.at, w: !!v.w });
      else if (v.s === 'maybe') (ph === 'open' ? maybe : no).push({ uid });
      else if (v.s === 'cancel') ((v.cAt || 0) > t.cancel ? late : canceled).push({ uid, at: v.cAt });
      else no.push({ uid, why: v.why });
    }
    going.sort((a, b) => a.at - b.at || (a.uid < b.uid ? -1 : 1));
    const cap = run.cap || 0;
    const ok = cap ? going.slice(0, cap) : going, wait = cap ? going.slice(cap) : [];
    const by = {};
    ok.forEach(p => by[p.uid] = { st: 'going', g: p.g, promoted: p.w });
    wait.forEach((p, i) => by[p.uid] = { st: 'wait', g: p.g, n: i + 1 });
    no.forEach(p => by[p.uid] = { st: 'no' });
    maybe.forEach(p => by[p.uid] = { st: 'maybe' });
    late.forEach(p => by[p.uid] = { st: 'late' });
    canceled.forEach(p => by[p.uid] = { st: 'canceled' });
    return { going: ok, wait, no, maybe, late, canceled, by };
  }

  function groupCounts(run, ros) {
    const c = {};
    (run.groups || []).forEach(g => c[g.id] = 0);
    ros.going.forEach(p => { if (p.g in c) c[p.g]++; });
    return c;
  }

  // 출석: 운영진 표시가 우선, 없으면 셀프 체크인, 마감 뒤 미출석은 노쇼.
  function attend(run, uid, member, mark, ph, rules) {
    if (ph === 'canceled') return 'void';
    if (mark && mark.st) return mark.st;
    const c = member && member.chk && member.chk[run.id];
    if (c) return c.at > times(run, rules).start ? 'late' : 'att';
    return ph === 'done' ? 'noshow' : 'pending';
  }
  const present = s => s === 'att' || s === 'late';

  // 4자리 출석 코드, 10분마다 바뀐다.
  // shortcut: 비밀값이 런 문서에 있어 크루원이 마음먹으면 읽을 수 있음(신뢰 기반), 서버가 생기면 서버에서 검증.
  function code(secret, t) {
    const slot = Math.floor(t / (10 * MIN));
    let h = 2166136261;
    for (const ch of secret + ':' + slot) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return String((h >>> 0) % 10000).padStart(4, '0');
  }
  const codeOk = (secret, input, t) => input === code(secret, t) || input === code(secret, t - 10 * MIN);

  // 뒤풀이 1/N: 단위(기본 100원) 내림, 남는 돈은 결제자 부담. mode 'up' 이면 올림.
  function split(total, n, unit = 100, mode = 'floor') {
    if (!(total > 0) || !(n > 0)) return null;
    const raw = total / n;
    const each = mode === 'up' ? Math.ceil(raw / unit) * unit : Math.floor(raw / unit) * unit;
    return { each, payerDiff: total - each * n };
  }

  // 기록 조작 방지(F-RK-07): 1회 0.1~50km, 페이스 2'00"~15'00" 밖은 확인 필요.
  // 달린 날로부터 7일 안에 남긴 기록만 랭킹·대항전·크루 합계에 센다(결과를 보고 몰아 넣는 것 방지). 운영진이 인정하면 센다. at 없는 옛 기록은 센다.
  const LATE_DAYS = 7;
  const onTime = r => !r.at || r.at - at(r.d, '23:59') <= LATE_DAYS * 864e5;
  function recordOk(r) {
    if (!(r.km >= 0.1 && r.km <= 50)) return false;
    if (r.sec) { const p = r.sec / r.km; if (p < 120 || p > 900) return false; }
    return true;
  }

  const estFinish = (km, paceSec) => paceSec ? Math.round(km * paceSec / 60 + 10) : Math.round(km * 12 + 10);

  // 한 사람의 달 통계. runs 는 정기+번개 전체, att 는 런별 운영진 표시.
  function stats(uid, m, runs, attMap, members, now, rules, mon, okRecs = []) {
    let km = 0, reg = 0, flash = 0, noshow = 0, late = 0, total = 0, lateCancel = 0;
    for (const r of m.recs || []) if (r.d.slice(0, 7) === mon && (okRecs.includes(r.id) || (onTime(r) && recordOk(r)))) km += r.km;
    for (const run of runs) {
      const ph = phase(run, now, rules);
      const ros = roster(run, members, now, rules).by[uid];
      if (ros && ros.st === 'late' && run.date.slice(0, 7) === mon && ph !== 'canceled') lateCancel++;
      if (!ros || ros.st !== 'going' || run.type === 'meet') continue; // 모임(뒤풀이·송년회 등)은 출석·노쇼에 넣지 않는다
      const s = attend(run, uid, m, (attMap[run.id] || {})[uid], ph, rules);
      if (present(s)) total++;
      if (run.date.slice(0, 7) !== mon) continue;
      if (present(s)) run.type === 'flash' ? flash++ : reg++;
      if (s === 'late') late++;
      if (s === 'noshow') noshow++;
    }
    return { km: Math.round(km * 10) / 10, reg, flash, noshow, late, total, lateCancel };
  }

  // 연속 출석: 마감된 정기런을 최근부터 거슬러 출석(지각 포함)이 이어진 횟수.
  function streak(uid, m, runs, attMap, members, now, rules) {
    const done = runs.filter(r => r.type !== 'flash' && r.type !== 'meet' && phase(r, now, rules) === 'done').sort((a, b) => at(b.date, b.start) - at(a.date, a.start));
    let n = 0;
    for (const run of done) {
      const ros = roster(run, members, now, rules).by[uid];
      const s = ros && ros.st === 'going' ? attend(run, uid, m, (attMap[run.id] || {})[uid], 'done', rules) : 'absent';
      if (s === 'excused') continue;
      if (!present(s)) break;
      n++;
    }
    return n;
  }

  // x: { early 아침(7시 전) 출석, hosted 연 번개, perfect 지난달 정기런 개근, cheers 받은 응원 }
  function badges(allKm, totalAtt, maxKm, regTotal, x = {}) {
    const b = [];
    if (maxKm >= 10) b.push('첫 10K');
    if (allKm >= 100) b.push('100km');
    if (allKm >= 500) b.push('500km');
    if (regTotal >= 10) b.push('정기 10회');
    if (regTotal >= 30) b.push('정기 30회');
    if (maxKm >= 21.0975) b.push('하프');
    if (maxKm >= 42.195) b.push('풀');
    if (allKm >= 1000) b.push('1000km');
    if (x.early >= 5) b.push('얼리버드');
    if (x.hosted >= 3) b.push('번개 호스트');
    if (x.perfect) b.push('개근');
    if (x.cheers >= 30) b.push('응원 부자');
    return b;
  }

  // 대회 접수 상태. 날짜는 'YYYY-MM-DD' 문자열(접수 마감일 당일까지 접수 중).
  const dayDiff = (from, to) => Math.round((at(to, '00:00') - at(from, '00:00')) / 864e5);
  function regState(r, today) {
    if (r.date < today) return { st: 'past' };
    if (!r.regOpen && !r.regClose) return { st: 'unknown' };
    if (r.regOpen && today < r.regOpen) return { st: 'before', d: dayDiff(today, r.regOpen) };
    if (r.regClose && today > r.regClose) return { st: 'closed' };
    return { st: 'open', d: r.regClose ? dayDiff(today, r.regClose) : null, today: r.regOpen === today };
  }
  // 관심(fav)·접수함(reg)·크루 단체(team) 대회만 알린다: 접수 시작 3일 전부터, 마감 3일 전부터, 대회 7일 전부터.
  function raceAlerts(r, mine, team, today) {
    const out = [];
    if (!mine && !team) return out;
    const rs = regState(r, today), dd = dayDiff(today, r.date);
    if (mine !== 'reg') {
      if (rs.st === 'before' && rs.d <= 3) out.push({ k: 'open', d: rs.d });
      if (rs.st === 'open' && rs.today) out.push({ k: 'open', d: 0 });
      else if (rs.st === 'open' && rs.d != null && rs.d <= 3) out.push({ k: 'close', d: rs.d });
    }
    if (dd >= 0 && dd <= 7 && (mine === 'reg' || team)) out.push({ k: 'race', d: dd });
    return out;
  }

  const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\n');

  // ---------- 재미 요소: 주간 거리, 관악 vs 송파 ----------
  // 이번 주 월요일(YYYY-MM-DD)
  const weekStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d.getTime()); };
  // 인정된 기록의 거리 합(from ≤ d ≤ to, 날짜 문자열 비교)
  const kmIn = (recs, from, to, okIds = []) => Math.round((recs || []).filter(r => r.d >= from && r.d <= to && (okIds.includes(r.id) || (onTime(r) && recordOk(r)))).reduce((a, r) => a + r.km, 0) * 10) / 10;
  // 팀은 달마다 정해진다: teamHist = { 'YYYY-MM': 'gwanak'|'songpa' }, 그달 이하 가장 최근 값. 서버가 지난달·이번 달 값을 못 바꾸게 막는다.
  const TEAMS = ['gwanak', 'songpa'];
  const teamAt = (m, mon) => { const h = (m && m.teamHist) || {}, k = Object.keys(h).filter(x => x <= mon && TEAMS.includes(h[x])).sort().pop(); return k ? h[k] : null; };
  const nextMonth = mon => { const [y, mo] = mon.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${pad(mo + 1)}`; };
  // 팀을 고를 때 적용 달: 처음 고르고 1~7일이면 이번 달, 그 밖엔 다음 달
  const teamStart = (m, today) => !teamAt(m, today.slice(0, 7)) && Number(today.slice(8, 10)) <= 7 ? today.slice(0, 7) : nextMonth(today.slice(0, 7));
  // 사는 곳 글자로 팀 추천(화면 안내용, 자동 배정은 하지 않음). shortcut: 동네 목록은 GSC 용
  const teamHint = region => /관악|신림|봉천|서울대|낙성대|사당/.test(region || '') ? 'gwanak' : /송파|잠실|석촌|문정|가락|방이|오금|위례|장지/.test(region || '') ? 'songpa' : null;
  // 대항전: 팀별 합계와 1인 평균(인원 차이를 맞추려고 평균으로 승부, 그 달 기록이 있는 사람만 셈)
  function teamBattle(members, from, to, okMap = {}) {
    const t = { gwanak: { km: 0, n: 0 }, songpa: { km: 0, n: 0 } };
    for (const [u, m] of Object.entries(members)) {
      const k = teamAt(m, from.slice(0, 7)); if (!k || m.left) continue;
      const km = kmIn(m.recs, from, to, okMap[u] || []);
      if (km > 0) { t[k].n++; t[k].km += km; } // 그 달 기록이 있는 사람만: 안 뛴 사람이 상대 팀 평균을 깎지 못하게
    }
    for (const k in t) { t[k].km = Math.round(t[k].km * 10) / 10; t[k].avg = t[k].n ? Math.round(t[k].km / t[k].n * 10) / 10 : 0; }
    return t;
  }

  // ---------- 러닝 앱 기록 파일 읽기 (가민 FIT·zip, 스트라바 등 GPX, TCX) ----------
  // 가민·스트라바 API 는 승인·약관 문제로 못 쓰므로 본인이 받은 파일을 휴대폰 안에서 읽는다. 결과: { d, km, sec, start }
  const u16 = (b, o, be) => be ? (b[o] << 8) | b[o + 1] : b[o] | (b[o + 1] << 8);
  const u32 = (b, o, be) => (be ? ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) : (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24))) >>> 0;
  function parseFit(b) {
    const hs = b[0], end = hs + u32(b, 4);
    if (b.length < end || String.fromCharCode(b[8], b[9], b[10], b[11]) !== '.FIT') throw new Error('FIT 파일이 아니에요');
    const defs = {}, ses = [], laps = [];
    let o = hs;
    while (o < end) {
      const h = b[o++];
      if (!(h & 0x80) && (h & 0x40)) { // 정의 메시지
        const be = b[o + 1] === 1, g = u16(b, o + 2, be), n = b[o + 4]; o += 5;
        const fields = []; for (let i = 0; i < n; i++, o += 3) { if (!b[o + 1]) throw new Error('FIT 형식을 읽지 못했어요'); fields.push([b[o], b[o + 1]]); }
        let dev = 0; if (h & 0x20) { const nd = b[o++]; for (let i = 0; i < nd; i++, o += 3) dev += b[o + 1]; }
        defs[h & 0x0f] = { be, g, fields, dev };
        continue;
      }
      const df = defs[h & 0x80 ? (h >> 5) & 3 : h & 0x0f];
      if (!df) throw new Error('FIT 형식을 읽지 못했어요');
      const v = {};
      for (const [num, size] of df.fields) { if (size === 4) v[num] = u32(b, o, df.be); o += size; }
      o += df.dev;
      if (df.g === 18) ses.push(v); else if (df.g === 19) laps.push(v);
      if (ses.length + laps.length > 5000) throw new Error('랩이 너무 많은 파일이에요');
    }
    const src = ses.length ? ses : laps, ok = x => x !== undefined && x !== 0xffffffff;
    if (!src.length) throw new Error('기록 요약이 없는 파일이에요');
    const m = src.reduce((a, x) => a + (ok(x[9]) ? x[9] : 0), 0) / 100, ms = src.reduce((a, x) => a + (ok(x[8]) ? x[8] : ok(x[7]) ? x[7] : 0), 0); // 8 움직인 시간, 없으면 7 전체 시간
    const st = src.find(x => ok(x[2]));
    return { m, sec: Math.round(ms / 1000), start: st ? (st[2] + 631065600) * 1000 : 0 }; // FIT 시각은 1989-12-31 UTC 부터
  }
  const R = Math.PI / 180;
  const hav = (a, b) => { const x = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
  function parseGpx(t) {
    // 정규식 하나로 찾으면 닫는 태그 없는 파일에서 아주 느려져 조각으로 나눠 읽는다
    const pts = t.split('<trkpt').slice(1).map(x => { const head = x.slice(0, x.indexOf('>')), body = x.slice(0, 600); return [Number((head.match(/lat="([-\d.]+)"/) || [])[1]), Number((head.match(/lon="([-\d.]+)"/) || [])[1]), Date.parse((body.match(/<time>([^<]+)<\/time>/) || [])[1])]; }).filter(p => isFinite(p[0]) && isFinite(p[1]));
    if (pts.length < 2) throw new Error('GPS 경로가 없는 GPX 예요');
    let m = 0; for (let i = 1; i < pts.length; i++) m += hav(pts[i - 1], pts[i]);
    const ts = pts.map(p => p[2]).filter(isFinite);
    // shortcut: GPX 시간은 처음~끝(쉰 시간 포함)이라 실제보다 길 수 있음, 정확히 하려면 멈춘 구간을 빼야 함
    return { m, sec: ts.length > 1 ? Math.round((ts[ts.length - 1] - ts[0]) / 1000) : 0, start: ts[0] || 0 };
  }
  function parseTcx(t) {
    const laps = [...t.matchAll(/<Lap[^>]*StartTime="([^"]+)"[^>]*>\s*<TotalTimeSeconds>([\d.]+)<\/TotalTimeSeconds>\s*<DistanceMeters>([\d.]+)<\/DistanceMeters>/g)];
    if (!laps.length) throw new Error('TCX 에서 기록을 찾지 못했어요');
    return { m: laps.reduce((a, x) => a + Number(x[3]), 0), sec: Math.round(laps.reduce((a, x) => a + Number(x[2]), 0)), start: Date.parse(laps[0][1]) };
  }
  async function unzip(b) {
    let e = b.length - 22; while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip 을 읽지 못했어요');
    for (let o = u32(b, e + 16), i = 0; i < u16(b, e + 10); i++) {
      const method = u16(b, o + 10), size = u32(b, o + 20), full = u32(b, o + 24), nl = u16(b, o + 28), name = new TextDecoder().decode(b.subarray(o + 46, o + 46 + nl)), lo = u32(b, o + 42);
      o += 46 + nl + u16(b, o + 30) + u16(b, o + 32);
      if (!/\.(fit|gpx|tcx)$/i.test(name)) continue;
      const start = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), raw = b.subarray(start, start + size);
      if (method === 0) return { name, bytes: raw };
      if (method !== 8) throw new Error('지원하지 않는 zip 이에요');
      if (typeof DecompressionStream === 'undefined') throw new Error('이 휴대폰은 zip 을 못 풀어요. zip 을 풀어 .fit 파일을 올려 주세요');
      if (full > 30e6) throw new Error('30MB 보다 큰 파일은 못 읽어요');
      // 압축 폭탄 막기: 푼 크기가 30MB 를 넘으면 멈춘다(zip 안의 크기 값은 거짓일 수 있음)
      const rd = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
      let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 30e6) { rd.cancel(); throw new Error('30MB 보다 큰 파일은 못 읽어요'); } parts.push(value); }
      const out = new Uint8Array(n); let k = 0; for (const p of parts) { out.set(p, k); k += p.length; }
      return { name, bytes: out };
    }
    throw new Error('zip 안에 FIT·GPX·TCX 파일이 없어요');
  }
  async function parseActivity(bytes, name) {
    if (bytes.length > 30e6) throw new Error('30MB 보다 큰 파일은 못 읽어요');
    if (/\.zip$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) ({ name, bytes } = await unzip(bytes));
    const head = new TextDecoder().decode(bytes.subarray(0, 2000));
    const isFit = bytes.length > 12 && String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === '.FIT';
    const r = isFit || /\.fit$/i.test(name) ? parseFit(bytes) : /<TrainingCenterDatabase/i.test(head) ? parseTcx(new TextDecoder().decode(bytes)) : parseGpx(new TextDecoder().decode(bytes));
    if (!(r.m > 0)) throw new Error('거리가 없는 기록이에요');
    return { d: r.start ? ymd(r.start) : '', km: Math.round(r.m / 10) / 100, sec: r.sec, start: r.start };
  }

  const CR = { MIN, HOUR, at, ymd, month, pad, paceTxt, times, phase, roster, groupCounts, attend, present, code, codeOk, split, recordOk, estFinish, stats, streak, badges, csv, dayDiff, regState, raceAlerts, parseActivity, weekStart, kmIn, teamAt, teamStart, nextMonth, teamHint, teamBattle, onTime, TEAMS };
  if (typeof module !== 'undefined') module.exports = CR; else G.CR = CR;
})(typeof globalThis !== 'undefined' ? globalThis : this);
