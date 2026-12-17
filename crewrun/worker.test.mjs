// 서버 계산 확인: update 합치기와 매일 아침 푸시 문구. 실행: node worker.test.mjs
import assert from 'node:assert';
import { merge, dailyMessages, canRead, canWrite, checkMemberDoc, approvedUid } from './worker/index.ts';

assert.deepStrictEqual(merge({ a: { b: 1, c: 2 }, x: [1] }, { a: { b: null, d: 3 }, x: [2], ['__proto__']: { p: 1 } }), { a: { c: 2, d: 3 }, x: [2] });
assert.strictEqual({}.p, undefined);

const docs = new Map([
  ['crew/main', { rules: {}, teamRaces: { t1: 1 } }],
  ['members/a', { fav: { r1: 'fav', r2: 'reg' }, votes: {} }],
  ['members/b', { fav: {}, votes: { run1: { s: 'going' } } }],
  ['members/c', { left: 1, fav: { r1: 'fav' } }],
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
assert.ok(a.body.startsWith('3/10(수) 런 투표 오늘 21:00 마감'), a.body); // 안 한 투표가 오늘 마감
assert.ok(a.title === '오늘 알림 4개', a.title);         // 투표 + 관심 접수 시작 D-2 + 접수 대회 D-6 + 단체 D-3
assert.ok(!b.body.includes('투표'), b.body);              // 이미 투표함
assert.ok(b.title.includes('단체대회'), b.title);         // 단체 대회는 모두에게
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
const run = { id: 'f1', date: '2027-01-02', start: '07:00', km: 5, cap: 10, durMin: 60, status: 'open' };
assert.strictEqual(checkMemberDoc('flash', { runs: [run] }, null, true, false), null);
assert.ok(checkMemberDoc('flash', { runs: [run] }, null, false, false));                                  // 준회원은 못 염
assert.ok(checkMemberDoc('flash', { runs: [{ ...run, km: '<img src=x onerror=alert(1)>' }] }, null, true, false));
assert.ok(checkMemberDoc('flash', { runs: [{ ...run, date: 5 }] }, null, true, false));
assert.ok(checkMemberDoc('flash', { runs: [run] }, null, true, true));                                     // 승인제면 바로 open 불가
assert.strictEqual(checkMemberDoc('flash', { runs: [run] }, { runs: [run] }, true, true), null);           // 이미 승인된 건 그대로
assert.ok(checkMemberDoc('members', { name: '<b>x</b>' }, null, false, false));
assert.ok(checkMemberDoc('members', { votes: { '"><x': 1 } }, null, false, false));
assert.ok(checkMemberDoc('members', { recs: [{ d: '2027-01-01', km: '10' }] }, null, false, false));
assert.strictEqual(checkMemberDoc('members', { name: '김러너', recs: [{ id: 'a', d: '2027-01-01', km: 10, sec: 3000 }], votes: { r1: { s: 'going' } } }, null, false, false), null);
console.log('ok');
