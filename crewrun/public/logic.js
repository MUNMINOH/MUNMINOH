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
  function recordOk(r) {
    if (!(r.km >= 0.1 && r.km <= 50)) return false;
    if (r.sec) { const p = r.sec / r.km; if (p < 120 || p > 900) return false; }
    return true;
  }

  const estFinish = (km, paceSec) => paceSec ? Math.round(km * paceSec / 60 + 10) : Math.round(km * 12 + 10);

  // 한 사람의 달 통계. runs 는 정기+번개 전체, att 는 런별 운영진 표시.
  function stats(uid, m, runs, attMap, members, now, rules, mon, okRecs = []) {
    let km = 0, reg = 0, flash = 0, noshow = 0, late = 0, total = 0, lateCancel = 0;
    for (const r of m.recs || []) if (r.d.slice(0, 7) === mon && (recordOk(r) || okRecs.includes(r.id))) km += r.km;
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

  function badges(allKm, totalAtt, maxKm, regTotal) {
    const b = [];
    if (maxKm >= 10) b.push('첫 10K');
    if (allKm >= 100) b.push('100km');
    if (allKm >= 500) b.push('500km');
    if (regTotal >= 10) b.push('정기 10회');
    if (regTotal >= 30) b.push('정기 30회');
    if (maxKm >= 21.0975) b.push('하프');
    if (maxKm >= 42.195) b.push('풀');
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

  const CR = { MIN, HOUR, at, ymd, month, pad, paceTxt, times, phase, roster, groupCounts, attend, present, code, codeOk, split, recordOk, estFinish, stats, streak, badges, csv, dayDiff, regState, raceAlerts };
  if (typeof module !== 'undefined') module.exports = CR; else G.CR = CR;
})(typeof globalThis !== 'undefined' ? globalThis : this);
