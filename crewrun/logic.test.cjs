// 실행: node crewrun/logic.test.cjs
const assert = require('assert');
const C = require('./public/logic.js');
const H = C.HOUR;

const run = { id: 'r1', type: 'regular', date: '2026-12-17', meet: '19:10', start: '19:30', durMin: 60, cap: 2, status: 'open', groups: [{ id: 'a', cap: 10 }, { id: 'b', cap: 10 }] };
const t = C.times(run, {});
assert.strictEqual(C.ymd(t.vote), '2026-12-16'); // 기본 마감: 전날 21:00
assert.strictEqual(new Date(t.vote).getHours(), 21);
assert.strictEqual(t.cancel, t.start - 3 * H);
// 마감이 지난 뒤 만든 런: 3시간 전 → 그것도 지났으면 30분 전
assert.strictEqual(C.times({ ...run, createdAt: t.vote + 1 }, {}).vote, t.start - 3 * H);
assert.strictEqual(C.times({ ...run, createdAt: t.start - H }, {}).vote, t.start - 30 * 60000);

// 정원 2명: 먼저 투표한 2명이 참석, 3번째는 대기 1번. 한 명이 취소하면 대기가 자동 승격.
const m = { u1: { votes: { r1: { s: 'going', g: 'a', at: 1 } } }, u2: { votes: { r1: { s: 'going', g: 'b', at: 2 } } }, u3: { votes: { r1: { s: 'going', g: 'a', at: 3, w: true } } }, u4: { votes: { r1: { s: 'maybe', at: 4 } } } };
const before = t.vote - H;
let ros = C.roster(run, m, before, {});
assert.deepStrictEqual([ros.by.u1.st, ros.by.u2.st, ros.by.u3.st, ros.by.u3.n], ['going', 'going', 'wait', 1]);
assert.strictEqual(ros.by.u4.st, 'maybe');
assert.strictEqual(C.roster(run, m, t.vote + 1, {}).by.u4.st, 'no'); // 미정은 마감 뒤 불참
m.u2.votes.r1 = { s: 'cancel', at: 2, cAt: t.cancel + 1 };
ros = C.roster(run, m, t.cancel + 2, {});
assert.strictEqual(ros.by.u3.st, 'going');
assert.strictEqual(ros.by.u3.promoted, true);
assert.strictEqual(ros.by.u2.st, 'late'); // 취소 마감 뒤 취소 = 지각 취소
assert.deepStrictEqual(C.groupCounts(run, ros), { a: 2, b: 0 });

// 출석: 셀프 체크가 출발 뒤면 지각, 마감 뒤 미출석은 노쇼, 운영진 표시가 우선.
m.u1.chk = { r1: { at: t.start + 60000 } };
assert.strictEqual(C.attend(run, 'u1', m.u1, null, 'live', {}), 'late');
assert.strictEqual(C.attend(run, 'u3', m.u3, null, 'done', {}), 'noshow');
assert.strictEqual(C.attend(run, 'u3', m.u3, { st: 'excused' }, 'done', {}), 'excused');
assert.strictEqual(C.attend(run, 'u3', m.u3, null, 'canceled', {}), 'void');
const after = t.close + 1;
const s3 = C.stats('u3', m.u3, [run], {}, m, after, {}, '2026-12');
assert.deepStrictEqual([s3.reg, s3.noshow], [0, 1]);
assert.strictEqual(C.stats('u2', m.u2, [run], {}, m, after, {}, '2026-12').lateCancel, 1);
assert.strictEqual(C.stats('u1', m.u1, [run], {}, m, after, {}, '2026-12').late, 1);
// 취소된 런은 노쇼가 아니다.
assert.strictEqual(C.stats('u3', m.u3, [{ ...run, status: 'canceled' }], {}, m, after, {}, '2026-12').noshow, 0);
assert.strictEqual(C.streak('u1', m.u1, [run], {}, m, after, {}), 1);
assert.strictEqual(C.streak('u3', m.u3, [run], {}, m, after, {}), 0);

// 코드: 4자리, 직전 10분 코드도 인정.
const c = C.code('s', 1e12);
assert.match(c, /^\d{4}$/);
assert.ok(C.codeOk('s', c, 1e12 + 10 * 60000));
assert.ok(!C.codeOk('s', c, 1e12 + 30 * 60000) || C.code('s', 1e12 + 30 * 60000) === c);

// 정산: 412,000원 / 28명 → 14,700원, 남는 400원은 결제자 부담.
assert.deepStrictEqual(C.split(412000, 28), { each: 14700, payerDiff: 400 });
assert.deepStrictEqual(C.split(412000, 28, 100, 'up'), { each: 14800, payerDiff: -2400 });
assert.strictEqual(C.split(0, 3), null);
assert.strictEqual(C.split(1000, 0), null);

// 기록 검증
assert.ok(C.recordOk({ km: 10, sec: 3000 }));
assert.ok(!C.recordOk({ km: 60 }));
assert.ok(!C.recordOk({ km: 10, sec: 600 })); // 1'00"/km
assert.strictEqual(C.estFinish(8.4, 330), 56);
assert.strictEqual(C.csv([['a', 'b,c']]), '﻿a,"b,c"');
// 대회 접수 상태·알림
const race = { date: '2027-03-21', regOpen: '2027-01-10', regClose: '2027-01-31' };
assert.deepStrictEqual(C.regState(race, '2027-01-08'), { st: 'before', d: 2 });
assert.strictEqual(C.regState(race, '2027-01-31').st, 'open'); // 마감일 당일은 접수 중
assert.strictEqual(C.regState(race, '2027-02-01').st, 'closed');
assert.strictEqual(C.regState(race, '2027-03-22').st, 'past');
assert.strictEqual(C.regState({ date: '2027-05-01' }, '2027-01-01').st, 'unknown');
assert.deepStrictEqual(C.raceAlerts(race, null, false, '2027-01-08'), []); // 관심 없으면 알림 없음
assert.deepStrictEqual(C.raceAlerts(race, 'fav', false, '2027-01-08'), [{ k: 'open', d: 2 }]);
assert.deepStrictEqual(C.raceAlerts(race, 'fav', false, '2027-01-10'), [{ k: 'open', d: 0 }]);
assert.deepStrictEqual(C.raceAlerts(race, 'fav', false, '2027-01-29'), [{ k: 'close', d: 2 }]);
assert.deepStrictEqual(C.raceAlerts(race, 'reg', false, '2027-01-29'), []); // 이미 접수했으면 접수 알림 없음
assert.deepStrictEqual(C.raceAlerts(race, 'reg', false, '2027-03-15'), [{ k: 'race', d: 6 }]);
assert.deepStrictEqual(C.raceAlerts(race, null, true, '2027-03-21'), [{ k: 'race', d: 0 }]); // 크루 단체 대회
assert.deepStrictEqual(C.raceAlerts(race, 'fav', false, '2027-03-15'), []); // 관심만 하고 접수 안 했으면 대회 알림 없음

// ---------- 재미 요소 ----------
assert.strictEqual(C.weekStart(new Date(2027, 2, 7, 9).getTime()), '2027-03-01');   // 일요일 → 그 주 월요일
assert.strictEqual(C.weekStart(new Date(2027, 2, 1, 0, 5).getTime()), '2027-03-01'); // 월요일 그대로
const rr = [{ id: 'a', d: '2027-03-02', km: 10, sec: 3000 }, { id: 'b', d: '2027-03-05', km: 60 }, { id: 'c', d: '2027-02-28', km: 5 }];
assert.strictEqual(C.kmIn(rr, '2027-03-01', '2027-03-07'), 10);          // 60km 이상 기록 제외
assert.strictEqual(C.kmIn(rr, '2027-03-01', '2027-03-07', ['b']), 70);   // 운영진 인정하면 포함
assert.strictEqual(C.teamHint('봉천동'), 'gwanak'); assert.strictEqual(C.teamHint('마포'), null);
const th = { teamHist: { '2027-01': 'gwanak', '2027-04': 'songpa' } };
assert.deepStrictEqual([C.teamAt(th, '2026-12'), C.teamAt(th, '2027-03'), C.teamAt(th, '2027-04')], [null, 'gwanak', 'songpa']); // 바꾼 팀은 그 달부터
assert.strictEqual(C.teamStart({}, '2027-03-05'), '2027-03');   // 처음 고르고 1~7일이면 이번 달
assert.strictEqual(C.teamStart({}, '2027-03-20'), '2027-04');   // 8일 뒤면 다음 달
assert.strictEqual(C.teamStart(th, '2027-03-02'), '2027-04');   // 이미 팀이 있으면 늘 다음 달
assert.strictEqual(C.nextMonth('2027-12'), '2028-01');
// 7일 넘게 지나서 남긴 기록은 세지 않음
assert.strictEqual(C.kmIn([{ id: 'l', d: '2027-03-02', km: 10, at: new Date(2027, 2, 20).getTime() }, { id: 'o', d: '2027-03-02', km: 3, at: new Date(2027, 2, 8).getTime() }], '2027-03-01', '2027-03-31'), 3);
const T = t => ({ teamHist: { '2027-01': t } });
const tb = C.teamBattle({ x: { ...T('gwanak'), recs: rr }, y: { ...T('songpa'), recs: [{ id: 'z', d: '2027-03-03', km: 4 }] }, z: { ...T('songpa'), recs: [{ id: 'q', d: '2027-03-03', km: 8 }] }, w: { ...T('songpa'), left: 1, recs: [{ id: 'q', d: '2027-03-03', km: 99 }] }, v: { region: '신림', recs: rr } }, '2027-03-01', '2027-03-31');
assert.deepStrictEqual(tb, { gwanak: { km: 10, n: 1, avg: 10 }, songpa: { km: 12, n: 2, avg: 6 } });
assert.deepStrictEqual(C.badges(1000, 0, 5, 0, { early: 5, hosted: 3, perfect: true, cheers: 30 }), ['100km', '500km', '1000km', '얼리버드', '번개 호스트', '개근', '응원 부자']);

// ---------- 기록 파일 읽기 ----------
(async () => {
  const zlib = require('zlib');
  // FIT: 헤더 14 + 정의(세션 18: start_time 2, timer 8, distance 9) + 데이터
  const u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const start = Date.UTC(2027, 2, 6, 22, 0) / 1000 - 631065600; // 한국 3/7 07:00
  const recs = [0x40, 0, 0, 18, 0, 3, 2, 4, 134, 8, 4, 134, 9, 4, 134, 0x00, ...u32(start), ...u32(1830000), ...u32(1005000)];
  const fit = Uint8Array.from([14, 0x20, 0, 0, ...u32(recs.length), 46, 70, 73, 84, 0, 0, ...recs, 0, 0]);
  let r = await C.parseActivity(fit, 'run.fit');
  assert.deepStrictEqual([r.d, r.km, r.sec], ['2027-03-07', 10.05, 1830], JSON.stringify(r));
  // 가민 '원본 내보내기' zip(압축 + 데이터 설명자)
  const comp = zlib.deflateRawSync(Buffer.from(fit)), nm = Buffer.from('123_ACTIVITY.fit');
  const loc = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 8, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, nm.length, 0, 0, 0]), nm, comp]);
  const cd = Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 8, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(comp.length), ...u32(fit.length), nm.length, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), nm]);
  const eocd = Buffer.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, ...u32(cd.length), ...u32(loc.length), 0, 0]);
  r = await C.parseActivity(new Uint8Array(Buffer.concat([loc, cd, eocd])), 'activity_123.zip');
  assert.strictEqual(r.km, 10.05);
  // GPX: 위도 0.009° ≈ 1km, 5분
  const gpx = `<?xml version="1.0"?><gpx><trk><trkseg><trkpt lat="37.5000" lon="127.0"><time>2027-03-06T22:00:00Z</time></trkpt><trkpt lat="37.5090" lon="127.0"><time>2027-03-06T22:05:00Z</time></trkpt></trkseg></trk></gpx>`;
  r = await C.parseActivity(new TextEncoder().encode(gpx), 'a.gpx');
  assert.ok(Math.abs(r.km - 1.0) < 0.01 && r.sec === 300 && r.d === '2027-03-07', JSON.stringify(r));
  const tcx = `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap StartTime="2027-03-06T22:00:00Z"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>2000.0</DistanceMeters><Track/></Lap><Lap StartTime="2027-03-06T22:10:00Z"><TotalTimeSeconds>610.5</TotalTimeSeconds><DistanceMeters>2000</DistanceMeters></Lap></Activity></Activities></TrainingCenterDatabase>`;
  r = await C.parseActivity(new TextEncoder().encode(tcx), 'a.tcx');
  assert.deepStrictEqual([r.km, r.sec], [4, 1211]);
  await assert.rejects(C.parseActivity(new TextEncoder().encode('hello'), 'x.fit'));
  // 압축 폭탄: 40MB 로 풀리는 zip 은 거절
  const big = Buffer.alloc(40e6, 65), bc = zlib.deflateRawSync(big), bn = Buffer.from('b.gpx');
  const bl = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, bn.length, 0, 0, 0]), bn, bc]);
  const bcd = Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(bc.length), ...u32(100), bn.length, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), bn]);
  await assert.rejects(C.parseActivity(new Uint8Array(Buffer.concat([bl, bcd, Buffer.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, ...u32(bcd.length), ...u32(bl.length), 0, 0])])), 'x.zip'), /30MB/);
  // 닫는 태그 없는 GPX 도 금방 끝남
  const t0 = Date.now(); await C.parseActivity(new TextEncoder().encode('<gpx>' + '<trkpt lat="37.5" lon="127.0">'.repeat(40000)), 'y.gpx').catch(() => {}); assert.ok(Date.now() - t0 < 1500, 'GPX slow');
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
