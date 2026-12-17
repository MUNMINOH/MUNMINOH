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
console.log('ok');
