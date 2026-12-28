// 서버 계산 확인: update 합치기와 매일 아침 푸시 문구. 실행: node worker.test.mjs
import assert from 'node:assert';
import { merge, dailyMessages, canRead, canWrite, checkMemberDoc, approvedUid, eventPushes, reminders, stampRecs } from './worker/index.ts';

assert.deepStrictEqual(merge({ a: { b: 1, c: 2 }, x: [1] }, { a: { b: null, d: 3 }, x: [2], ['__proto__']: { p: 1 } }), { a: { c: 2, d: 3 }, x: [2] });
assert.strictEqual({}.p, undefined);

const docs = new Map([
  ['crew/main', { rules: {}, teamRaces: { t1: 1 } }],
  ['members/a', { fav: { r1: 'fav', r2: 'reg' }, votes: {} }],
  ['members/b', { fav: {}, votes: { run1: { s: 'going' } } }],
  ['members/c', { left: 1, fav: { r1: 'fav' } }],
  ['members/d', { fav: { r1: 'fav' }, notif: { race: false } }],
  ['runs/run1', { date: '2027-03-10', start: '19:30', status: 'open' }],
]);
const races = [
  { id: 'r1', name: '관심대회', date: '2027-05-01', regOpen: '2027-03-11', regClose: '2027-04-01' },
  { id: 'r2', name: '접수대회', date: '2027-03-15' },
  { id: 't1', name: '단체대회', date: '2027-03-12' },
];
// 2027-03-09 08:07 한국 시간(서버는 UTC 시계를 한국 벽시계로 씀). 3/10 런 투표 기본 마감은 3/9 21:00
const msgs = await dailyMessages(docs, races, Date.UTC(2027, 2, 9, 8, 7));
const a = msgs.get('a'), b = msgs.get('b');
assert.ok(a.title === '오늘 알림 3개', a.title);         // 관심 접수 시작 D-2 + 접수 대회 D-6 + 단체 D-3 (투표는 매시간 알림으로)
assert.ok(!a.body.includes('투표'), a.body);
assert.ok(b.title.includes('단체대회'), b.title);         // 단체 대회는 모두에게
assert.ok(!msgs.has('d'));                                 // 대회 알림 끔
assert.ok(!msgs.has('c'));                                 // 탈퇴

// 권한: 크루원은 자기 members·priv·flash 만 쓰고, 승인 전엔 남의 문서를 못 읽는다
const mem = { uid: 'k1', role: 'member' }, adm = { uid: 'k9', role: 'admin' };
for (const p of ['crew/main', 'roster/main', 'members/k2', 'priv/k2', 'flash/k2', 'runs/x', 'att/x', 'audit/2026-12']) assert.ok(!canWrite(mem, p), p);
for (const p of ['members/k1', 'priv/k1', 'flash/k1']) assert.ok(canWrite(mem, p), p);
assert.ok(canWrite(adm, 'roster/main'));
for (const p of ['members/k2', 'priv/k2', 'roster/main', 'att/x', 'dues/x', 'audit/x']) assert.ok(!canRead(mem, p, false), p);
for (const p of ['crew/main', 'runs/x', 'members/k1', 'priv/k1']) assert.ok(canRead(mem, p, false), p);
assert.ok(!canRead(mem, 'priv/k2', true) && !canRead(mem, 'audit/x', true) && canRead(mem, 'members/k2', true));
// 승인: 자동 승인 꺼짐이면 roster 에 active 가 있어야
const d2 = new Map([['crew/main', { rules: { autoApprove: false } }], ['members/k1', {}], ['roster/main', { k3: { st: 'out' } }], ['members/k3', {}]]);
assert.ok(!approvedUid('k1', d2) && approvedUid('k1', d2, new Set(['k1'])) && !approvedUid('k3', d2));
// 크루원이 쓰는 문서 모양: 저장형 XSS·화면 멈춤 막기
const run = { id: 'f1', type: 'flash', host: 'k1', date: '2027-01-02', start: '07:00', km: 5, cap: 10, durMin: 60, status: 'open' };
assert.strictEqual(checkMemberDoc('flash', { runs: [run] }, null, true, false, 'k1'), null);
assert.ok(checkMemberDoc('flash', { runs: [run] }, null, false, false, 'k1'));                                  // 준회원은 못 염
assert.ok(checkMemberDoc('flash', { runs: [{ ...run, km: '<img src=x onerror=alert(1)>' }] }, null, true, false, 'k1'));
assert.ok(checkMemberDoc('flash', { runs: [{ ...run, date: 5 }] }, null, true, false, 'k1'));
// 번개 문서로 정기런·모임·남의 이름·기존 id·조 확정·긴 글을 흉내 내지 못함
for (const x of [{ type: 'regular' }, { type: 'meet' }, { host: 'k2' }, { id: 'r1' }, { confirmedAt: 1 }, { title: 'x'.repeat(81) }]) assert.ok(checkMemberDoc('flash', { runs: [{ ...run, ...x }] }, null, true, false, 'k1'), JSON.stringify(x));
assert.ok(checkMemberDoc('flash', { runs: [run] }, null, true, true, 'k1'));                                     // 승인제면 바로 open 불가
assert.strictEqual(checkMemberDoc('flash', { runs: [run] }, { runs: [run] }, true, true, 'k1'), null);           // 이미 승인된 건 그대로
assert.ok(checkMemberDoc('members', { name: '<b>x</b>' }, null, false, false));
assert.ok(checkMemberDoc('members', { votes: { '"><x': 1 } }, null, false, false));
assert.ok(checkMemberDoc('members', { recs: [{ d: '2027-01-01', km: '10' }] }, null, false, false));
assert.strictEqual(checkMemberDoc('members', { name: '김러너', recs: [{ id: 'a', d: '2020-01-01', km: 10, sec: 3000, at: Date.now() }], votes: { r1: { s: 'going' } } }, null, false, false), null);


// ---------- 매시간 알림 ----------
const K = (y, mo, d, h, mi = 7) => Date.UTC(y, mo - 1, d, h, mi);
let rs = reminders(docs, K(2027, 3, 9, 18), new Set());
const v = rs.find(x => x.key.startsWith('vote:run1'));
assert.ok(v && v.uids.includes('a') && !v.uids.includes('b') && !v.uids.includes('c'), JSON.stringify(rs.map(x => [x.key, x.uids])));
assert.ok(v.msg('a').title.includes('투표 21:00 마감'), v.msg('a').title);
assert.strictEqual(reminders(docs, K(2027, 3, 9, 18), new Set(['vote:run1:2027-03-1019:30'])).length, 0);  // 한 번만
assert.strictEqual(reminders(docs, K(2027, 3, 10, 3), new Set()).length, 0);               // 밤 23~7시는 안 보냄
assert.ok(!reminders(docs, K(2027, 3, 10, 17), new Set(['vote:run1:2027-03-1019:30'])).length);            // 2시간 전(17:30) 전
rs = reminders(docs, K(2027, 3, 10, 18), new Set(['vote:run1:2027-03-1019:30']));
assert.deepStrictEqual(rs.map(x => [x.key, x.uids]), [['rem:run1:2027-03-1019:30', ['b']]]);
assert.ok(rs[0].msg('b').title === '오늘 19:30 정기런', rs[0].msg('b').title);
const morning = new Map([...docs, ['runs/run2', { date: '2027-03-13', start: '07:00', status: 'open' }], ['members/b', { votes: { run2: { s: 'going', at: 1 } } }]]);
rs = reminders(morning, K(2027, 3, 12, 21), new Set(['vote:run1:2027-03-1019:30', 'vote:run2:2027-03-1307:00', 'rem:run1:2027-03-1019:30']));     // 07:00 런 2시간 전은 새벽이라 전날 21시
assert.ok(rs.some(x => x.key.startsWith('rem:run2') && x.msg('b').title === '내일 07:00 정기런'), JSON.stringify(rs.map(x => x.key)));

// ---------- 바뀔 때 알림 ----------
const N = K(2027, 3, 9, 12), admins = new Set(['z']);
const fl = { id: 'f1', type: 'flash', host: 'a', date: '2027-03-11', start: '20:00', place: '잠실', km: 10, pace: 330, status: 'open' };
let ev = eventPushes('flash/a', null, { runs: [fl] }, docs, admins, 'a', N);
assert.ok(ev.length === 1 && ev[0].uids.includes('b') && !ev[0].uids.includes('a') && !ev[0].uids.includes('c'));
assert.ok(ev[0].msg('b').title.startsWith('⚡ 번개 3/11(목) 20:00') && ev[0].msg('b').url === '/?run=f1', JSON.stringify(ev[0].msg('b')));
const off = new Map([...docs, ['members/b', { notif: { flash: false } }]]);
assert.strictEqual(eventPushes('flash/a', null, { runs: [fl] }, off, admins, 'a', N)[0].msg('b'), null);   // 번개 알림 끔
ev = eventPushes('flash/a', null, { runs: [{ ...fl, status: 'pending' }] }, docs, admins, 'a', N);
assert.deepStrictEqual(ev[0].uids, ['z']); assert.ok(ev[0].msg('z').title === '번개 승인 요청');
const run1 = docs.get('runs/run1');
ev = eventPushes('runs/run1', run1, { ...run1, status: 'canceled', cancelReason: '우천' }, docs, admins, 'z', N);
assert.deepStrictEqual(ev[0].uids, ['b']); assert.ok(ev[0].msg('b').title.startsWith('정기런 취소') && ev[0].msg('b').body === '우천');
ev = eventPushes('runs/run1', run1, { ...run1, start: '20:00' }, docs, admins, 'z', N);
assert.ok(ev[0].msg('b').title === '정기런 변경: 3/10(수) 20:00', ev[0].msg('b').title);
assert.strictEqual(eventPushes('runs/run1', run1, { ...run1, km: 7 }, docs, admins, 'z', N).length, 0);  // 거리만 바뀌면 조용히
ev = eventPushes('runs/m1', null, { type: 'meet', title: '송년회', date: '2027-03-12', start: '19:00', place: '신림', status: 'open' }, docs, admins, 'z', N);
assert.ok(ev[0].msg('a').title === '모임 3/12(금) 19:00' && ev[0].msg('a').body.startsWith('송년회'), JSON.stringify(ev[0].msg('a')));
// 대기 승격: 정원 1명, x 가 취소하면 대기 1번 y 가 참석으로
const capRun = { date: '2027-03-12', start: '07:00', status: 'open', cap: 1 };
const xOld = { votes: { cr: { s: 'going', at: 1 } } }, xNew = { votes: { cr: { s: 'cancel', at: 1, cAt: N } } };
const wd = new Map([['crew/main', { rules: {} }], ['runs/cr', capRun], ['members/x', xNew], ['members/y', { votes: { cr: { s: 'going', at: 2 } } }]]);
ev = eventPushes('members/x', xOld, xNew, wd, new Set(), 'x', N);
assert.ok(ev.length === 1 && ev[0].uids[0] === 'y' && ev[0].msg('y').title === '자리가 났어요!', JSON.stringify(ev.map(e => e.uids)));
// 가입: 승인제면 운영진에게 요청, 승인되면 본인에게
const jd = new Map([['crew/main', { name: 'GSC', rules: { autoApprove: false } }], ['members/n', { name: '새봄' }]]);
ev = eventPushes('members/n', null, { name: '새봄' }, jd, admins, 'n', N);
assert.ok(ev[0].uids[0] === 'z' && ev[0].msg('z').body.startsWith('새봄'));
ev = eventPushes('roster/main', { n: { st: 'pending' } }, { n: { st: 'active', tier: 'assoc' } }, jd, admins, 'z', N);
assert.ok(ev[0].uids[0] === 'n' && ev[0].msg('n').title === 'GSC 가입이 승인됐어요');
assert.strictEqual(checkMemberDoc('members', { notif: { flash: false } }, null, false, false), null);
// 응원: 새로 누른 것만 주인에게, 꺼 두면 안 감, 밤엔 안 감, 팀 값 검사
const cd = new Map([['crew/main', {}], ['members/o', { name: '하늘', recs: [{ id: 'r9', d: '2027-03-08', km: 5 }] }], ['members/p', { name: '준호', cheer: { 'o:r9': 1 } }]]);
ev = eventPushes('members/p', { name: '준호' }, { name: '준호', cheer: { 'o:r9': 1 } }, cd, admins, 'p', N);
assert.ok(ev.length === 1 && ev[0].uids[0] === 'o' && ev[0].key === 'cheer:p:o:' + new Date(N).toISOString().slice(0, 10) && ev[0].msg('o').title === '👏 준호님이 응원했어요' && ev[0].msg('o').body === '3/8(월) 5km 기록', JSON.stringify(ev.map(e => e.key)));
assert.strictEqual(eventPushes('members/p', { cheer: { 'o:r9': 1 } }, { cheer: { 'o:r9': 1 } }, cd, admins, 'p', N).length, 0);
assert.strictEqual(eventPushes('members/p', {}, { cheer: { 'o:r9': 1 } }, cd, admins, 'p', K(2027, 3, 9, 2)).length, 0);
assert.ok(checkMemberDoc('members', { team: 'busan' }, null, false, false) && !checkMemberDoc('members', { team: 'songpa', cheer: { 'o:r9': 1 } }, null, false, false));
// 꼼수 막기: 팀은 이번 달 값을 못 바꿈(처음 고르고 1~7일만 예외), 기록은 남긴 뒤 못 고치고 저장 시각은 서버 ±1일
const D = (d, h = 3) => Date.UTC(2027, 2, d, h);  // 한국 시각 3월 d일 12시
const tm = (h, o, now) => checkMemberDoc('members', { teamHist: h }, o === null ? null : { teamHist: o }, false, false, 'k1', now);
assert.strictEqual(tm({ '2027-03': 'gwanak' }, {}, D(5)), null);                                        // 처음, 5일 → 이번 달 OK
assert.ok(tm({ '2027-03': 'gwanak' }, {}, D(20)));                                                    // 처음, 20일 → 이번 달 안 됨
assert.strictEqual(tm({ '2027-04': 'gwanak' }, {}, D(20)), null);                                       // 다음 달은 OK
assert.ok(tm({ '2027-03': 'songpa' }, { '2027-03': 'gwanak' }, D(3)));                                // 이번 달 팀 바꾸기 안 됨
assert.ok(tm({ '2027-03': 'songpa', '2027-01': 'gwanak' }, { '2027-01': 'gwanak' }, D(3)));            // 이미 팀이 있으면 1~7일이어도 안 됨
assert.ok(tm({}, { '2027-02': 'gwanak' }, D(3)));                                                     // 지난달 지우기 안 됨
assert.strictEqual(tm({ '2027-02': 'gwanak', '2027-04': 'songpa' }, { '2027-02': 'gwanak' }, D(25)), null); // 다음 달 변경 예약 OK
assert.ok(tm({ '2027-03': 'busan' }, {}, D(3)));
const rec0 = { id: 'a1', d: '2027-03-01', km: 5, sec: 1500, at: D(1) };
const rc = (n, o, now) => checkMemberDoc('members', { recs: n }, o && { recs: o }, false, false, 'k1', now);
assert.strictEqual(rc([rec0], null, D(1, 5)), null);
const st = { recs: [rec0, { id: 'n', d: '2027-03-01', km: 3, at: 1 }] }; stampRecs(st, { recs: [rec0] }, 777);
assert.deepStrictEqual(st.recs.map(r => r.at), [D(1), 777]);            // 새 기록 저장 시각은 서버가 찍음(휴대폰 값 무시)
assert.ok(rc([rec0, rec0], [rec0], D(2)));                               // 같은 기록 복사
assert.ok(rc([{ ...rec0, d: '2027-03-09' }], null, D(1)));               // 앞으로의 날짜
assert.ok(rc([{ ...rec0, km: 60 }, { ...rec0, id: 'a3', km: 45 }], null, D(1))); // 하루 100km 넘음
assert.ok(tm(undefined, { '2027-02': 'gwanak' }, D(20)));                // 팀 이력 통째로 지우기
assert.ok(rc([{ ...rec0, km: 9 }], [rec0], D(2)));                        // 남긴 기록 거리 고치기
assert.strictEqual(rc([rec0, { ...rec0, id: 'a2', at: D(2) }], [rec0], D(2)), null); // 옛 기록 그대로 + 새 기록
assert.strictEqual(rc([], [rec0], D(2)), null);                          // 지우기는 OK
// 한 번 저장에 번개 여러 개를 열어도 알림은 1건, 일정마다 키가 붙어 다시 열어도 안 감(push_log)
ev = eventPushes('flash/a', null, { runs: [fl, { ...fl, id: 'f2' }, { ...fl, id: 'f3' }] }, docs, admins, 'a', N);
assert.deepStrictEqual(ev.map(e => e.key), ['open:f1']);
// 운영진이 정원을 늘리면 대기자에게 승격 알림
const yWait = new Map([['crew/main', { rules: {} }], ['runs/cr', { ...capRun, cap: 2 }], ['members/x', xOld], ['members/y', { votes: { cr: { s: 'going', at: 2 } } }]]);
ev = eventPushes('runs/cr', capRun, { ...capRun, cap: 2 }, yWait, admins, 'z', N);
assert.ok(ev.some(e => e.uids[0] === 'y' && e.msg('y').title === '자리가 났어요!'), JSON.stringify(ev.map(e => e.uids)));
console.log('ok');
