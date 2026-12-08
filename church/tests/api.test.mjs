// 권한·교회 분리·가져오기를 실제 서버로 점검합니다.
//   npm run dev  (다른 창)  →  npm run test:api
const BASE = process.env.BASE_URL || "http://127.0.0.1:8788";
const stamp = Date.now().toString(36);
const IP = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
let failures = 0;
const ok = (name, cond, extra = "") => {
  if (!cond) failures++;
  console.log(cond ? "✓" : "✗", name, cond ? "" : extra);
};

function client(ip = IP) {
  let cookie = "";
  const call = async (method, path, data, { csrf = true, headers: extraHeaders = {} } = {}) => {
    const res = await fetch(BASE + "/api" + path, {
      method,
      headers: { ...(csrf ? { "X-Requested-With": "gyojeok" } : {}), "Content-Type": "application/json", Cookie: cookie, "CF-Connecting-IP": ip, ...extraHeaders },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  };
  return { get: (p) => call("GET", p), post: (p, d, o) => call("POST", p, d ?? {}, o), patch: (p, d) => call("PATCH", p, d), put: (p, d) => call("PUT", p, d), del: (p) => call("DELETE", p) };
}

const PW = "test1234!";
const signup = async (cl, name) =>
  cl.post("/auth/signup", { churchName: name, name: "관리자", email: `${name}-${stamp}@example.com`, password: PW, agreeTerms: true, agreePrivacy: true });

const A = client();
const B = client();
ok("교회 A 가입", (await signup(A, "a")).status === 200);
ok("교회 B 가입", (await signup(B, "b")).status === 200);
ok("CSRF 헤더 없으면 막힘", (await A.post("/groups", { name: "x" }, { csrf: false })).status === 403);
ok("Origin: null 도 403", (await A.post("/groups", { name: "x" }, { headers: { Origin: "null" } })).status === 403);
ok("가져오기 null 줄은 오류 줄로", (await A.post("/import", { rows: [null], dryRun: true })).json?.summary?.error === 1);

// 엑셀 가져오기: 미리보기 → 저장 → 같은 파일 다시 (갱신)
const rows = [
  { __row: 2, ext_id: "1001", household: "H1", name: "김민수", gender: "남", birth: "1965.3.2", phone: "01011112222", office: "장로", group1: "1교구", group2: "1구역", relation: "본인", address: "부산 북구" },
  { __row: 3, ext_id: "1002", household: "H1", name: "이영희", gender: "여", birth: "67-05-10", phone: "010-3333-4444", office: "권사", group1: "1교구", group2: "1구역", relation: "배우자" },
  { __row: 4, ext_id: "1003", name: "박서준", birth: "1990-13-01", phone: "01055556666", group1: "2교구", status: "새가족" },
  { __row: 5, ext_id: "1001", name: "김민수" },
  { __row: 6, name: "" },
];
const dry = await A.post("/import", { rows, dryRun: true });
ok("미리보기: 새로 3 · 오류 2", dry.json?.summary?.create === 3 && dry.json?.summary?.error === 2, JSON.stringify(dry.json?.summary));
ok("미리보기: 잘못된 날짜는 경고", dry.json?.results?.find((r) => r.row === 4)?.warnings?.length === 1);
ok("미리보기: 파일 안 중복 찾음", /2번째 줄/.test(dry.json?.results?.find((r) => r.row === 5)?.error || ""));
ok("미리보기는 저장 안 함", (await A.get("/members")).json?.total === 0);
const good = rows.slice(0, 3);
const commit = await A.post("/import", { rows: good, dryRun: false, fileName: "test.csv" });
ok("저장: 3명", commit.json?.summary?.create === 3);
const again = await A.post("/import", { rows: [{ ...good[0], office: "시무장로" }], dryRun: true });
ok("다시 가져오면 갱신", again.json?.summary?.update === 1 && again.json?.summary?.create === 0);
await A.post("/import", { rows: [{ ...good[0], office: "시무장로", group1: "1교구", group2: "2구역" }], dryRun: false });

const list = await A.get("/members");
ok("관리자 목록 3명", list.json?.total === 3, JSON.stringify(list.json));
const kim = list.json.items.find((m) => m.name === "김민수");
ok("다시 가져오기로 직분 갱신", kim?.office === "시무장로");
ok("구역 바뀌면 예전 구역 빠짐", kim?.group_ids?.length === 1);
ok("초성 검색", (await A.get("/members?q=" + encodeURIComponent("ㄱㅁ"))).json?.total === 1);
ok("전화 뒷자리 검색", (await A.get("/members?q=4444")).json?.items?.[0]?.name === "이영희");

const groups = (await A.get("/groups")).json.items;
const g = (name, parent) => groups.find((x) => x.name === name && (parent === undefined || x.parent_id === parent));
const g1 = g("1교구", null), g2 = g("2교구", null), c1 = g("1구역", g1.id);
ok("교구·구역 자동 생성", !!(g1 && g2 && c1));

// 사용자: 교역자(1교구), 구역장(1구역), 재정
const mk = async (role, groupIds) => {
  const email = `${role}-${stamp}@example.com`;
  const r = await A.post("/users", { email, name: role, role, password: PW, groupIds });
  const cl = client();
  await cl.post("/auth/login", { email, password: PW });
  return { id: r.json?.id, cl };
};
const pastor = await mk("pastor", [g1.id]);
const leader = await mk("leader", [c1.id]);
const finance = await mk("finance", []);
const leaderGroups = leader.cl.get("/groups").then((r) => r.json.items);

const pl = (await pastor.cl.get("/members")).json;
ok("교역자는 1교구(아래 구역 포함)만: 2명", pl?.total === 2, JSON.stringify(pl));
const park = list.json.items.find((m) => m.name === "박서준");
ok("교역자: 2교구 성도 상세 404", (await pastor.cl.get(`/members/${park.id}`)).status === 404);
const lee = list.json.items.find((m) => m.name === "이영희");
const ld = await leader.cl.get(`/members/${lee.id}`);
ok("구역장: 맡은 구역 성도 보임", ld.status === 200);
ok("구역장: 생년월일·주소 안 보임", ld.json?.member && !("birth" in ld.json.member) && !("address" in ld.json.member));
ok("구역장: 다른 구역 성도 404", (await leader.cl.get(`/members/${kim.id}`)).status === 404);
const fl = (await finance.cl.get("/members")).json;
ok("재정: 전체 3명, 제한 항목만", fl?.total === 3 && fl.items.every((m) => !("birth" in m)));
ok("교역자는 고칠 수 없음", (await pastor.cl.patch(`/members/${lee.id}`, { office: "x" })).status === 403);
ok("교역자는 내보내기 못 함", (await pastor.cl.get("/members/export.csv")).status === 403);
ok("교역자는 가져오기 못 함", (await pastor.cl.post("/import", { rows: good })).status === 403);

// 교회 분리
ok("교회 B: A 성도 안 보임", (await B.get("/members")).json?.total === 0);
ok("교회 B: A 성도 상세 404", (await B.get(`/members/${kim.id}`)).status === 404);
ok("교회 B: A 성도 수정 404", (await B.patch(`/members/${kim.id}`, { office: "x" })).status === 404);
ok("교회 B: A 그룹 안 보임", (await B.get("/groups")).json?.items?.length === 0);
ok("교회 B: A 그룹에 성도 넣기 막힘", (await B.post("/members", { name: "침입", groupIds: [g1.id] })).status === 400);

// 수정 이력·가족
const up = await A.patch(`/members/${lee.id}`, { status: "장기결석" });
ok("상태 변경", up.status === 200);
const det = (await A.get(`/members/${lee.id}`)).json;
ok("변경 이력 남음", det?.history?.some((h) => h.field === "status" && h.new_value === "장기결석"));
ok("가족 보임", det?.family?.some((f) => f.name === "김민수"));

// 내보내기·접속 기록
const csv = await A.get("/members/export.csv");
ok("내보내기 CSV", csv.status === 200 && csv.text.includes("김민수"));
const log = (await A.get("/audit")).json?.items || [];
ok("접속 기록: 내보내기", log.some((x) => x.action === "member.export"));
ok("접속 기록: 구역장 조회 남음", log.some((x) => x.action === "member.view" && x.actor === "leader"));
ok("교역자는 접속 기록 못 봄", (await pastor.cl.get("/audit")).status === 403);

// 관리자 지키기
const me = (await A.get("/auth/me")).json;
ok("마지막 관리자는 끌 수 없음", (await A.patch(`/users/${me.user.id}`, { disabled: true })).status === 400);
ok("마지막 관리자: disabled 1 로도 못 끔", (await A.patch(`/users/${me.user.id}`, { disabled: 1 })).status !== 200 || (await A.get("/auth/me")).json?.user);

// 남이 비밀번호를 틀려도 진짜 사용자는 로그인됨 (다른 IP)
const attacker = client(`10.251.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`); // 실행마다 다른 IP (15분 횟수 제한에 안 걸리게)
for (let i = 0; i < 11; i++) await attacker.post("/auth/login", { email: `pastor-${stamp}@example.com`, password: "wrong-pass" });
ok("공격자는 막힘", (await attacker.post("/auth/login", { email: `pastor-${stamp}@example.com`, password: "wrong-pass" })).status === 429);
ok("진짜 사용자는 로그인됨", (await client().post("/auth/login", { email: `pastor-${stamp}@example.com`, password: PW })).status === 200);
ok("접속 기록: 로그인 실패", (await A.get("/audit")).json?.items?.some((x) => x.action === "login.fail"));
ok("접속 기록: 목록 조회", (await A.get("/audit")).json?.items?.some((x) => x.action === "member.list"));
ok("구역장: 맡은 구역 이름만", JSON.stringify((await leaderGroups).map((x) => x.name)) === JSON.stringify(["1구역"]));
await A.patch(`/users/${leader.id}`, { disabled: true });
ok("끈 사용자는 바로 로그아웃", (await leader.cl.get("/members")).status === 401);

// 헌금·기부금영수증: 재정 담당만, 취소는 기록으로, 주민번호는 암호화
const F = finance.cl;
const types = (await F.get("/offerings/types")).json?.items || [];
ok("재정: 기본 헌금 종류 5개", types.length === 5, JSON.stringify(types));
ok("관리자는 기본으로 헌금 못 봄", (await A.get("/offerings/types")).status === 403);
ok("교역자는 헌금 못 봄", (await pastor.cl.get("/offerings?date=2026-12-06")).status === 403);
ok("교역자는 영수증 못 봄", (await pastor.cl.get("/receipts?year=2026")).status === 403);
const donors = (await F.get("/offerings/donors?q=" + encodeURIComponent("ㄱㅁ"))).json?.items || [];
ok("헌금자 초성 찾기 (생년월일 보임)", donors[0]?.name === "김민수" && donors[0]?.birth === "1965-03-02", JSON.stringify(donors));
const T0 = types[0].id, T1 = types[1].id;
const add = await F.post("/offerings", { date: "2026-12-06", items: [
  { memberId: kim.id, typeId: T0, amount: 50000 },
  { memberId: lee.id, typeId: T1, amount: 30000 },
  { memberId: null, donorName: "방문자", typeId: T0, amount: 10000 },
] });
ok("헌금 3건 입력", add.json?.ids?.length === 3, add.text);
ok("금액 0 막힘", (await F.post("/offerings", { date: "2026-12-06", items: [{ memberId: kim.id, typeId: T0, amount: 0 }] })).status === 400);
ok("잘못된 날짜 막힘", (await F.post("/offerings", { date: "2026-02-30", items: [{ memberId: kim.id, typeId: T0, amount: 1 }] })).status === 400);
const bMember = (await B.post("/members", { name: "남의교회" })).json?.id;
ok("다른 교회 성도로 입력 막힘", (await F.post("/offerings", { date: "2026-12-06", items: [{ memberId: bMember, typeId: T0, amount: 1000 }] })).status === 400);
ok("없는 종류 막힘", (await F.post("/offerings", { date: "2026-12-06", items: [{ memberId: kim.id, typeId: 999999, amount: 1000 }] })).status === 400);
const day = (await F.get("/offerings?date=2026-12-06")).json?.items || [];
ok("하루 목록 3건", day.length === 3);
const leeOff = day.find((o) => o.member_id === lee.id);
ok("헌금 취소", (await F.post(`/offerings/${leeOff.id}/cancel`, { reason: "금액 잘못" })).status === 200);
ok("두 번 취소 안 됨", (await F.post(`/offerings/${leeOff.id}/cancel`, {})).status === 404);
ok("취소해도 기록 남음", (await F.get("/offerings?date=2026-12-06")).json?.items?.find((o) => o.id === leeOff.id)?.canceled_at);
const sum = (await F.get("/offerings/summary?from=2026-01-01&to=2026-12-31&by=member")).json?.items || [];
ok("성도별 합계 (취소 빼고)", sum.find((x) => x.label === "김민수")?.total === 50000 && !sum.some((x) => x.label === "이영희") && sum.find((x) => x.k === null)?.total === 10000, JSON.stringify(sum));
const byType = (await F.get("/offerings/summary?from=2026-01-01&to=2026-12-31&by=type")).json?.items || [];
ok("종류별 합계", byType.length === 1 && byType[0].total === 60000, JSON.stringify(byType));
ok("이상한 합계 기준 막힘", (await F.get("/offerings/summary?from=2026-01-01&to=2026-12-31&by=constructor")).status === 400);

ok("고유번호 없으면 발급 막힘", (await F.post("/receipts/issue", { year: 2026 })).status === 400);
ok("교역자는 교회 정보 못 바꿈", (await pastor.cl.patch("/offerings/settings", { bizNo: "1238212345" })).status === 403);
ok("관리자는 끈 상태에선 단체 정보 못 바꿈", (await A.patch("/offerings/settings", { bizNo: "1238212345" })).status === 403);
ok("교회 정보 저장", (await F.patch("/offerings/settings", { bizNo: "123-82-12345", address: "부산 북구 덕천동 1", repName: "홍목사" })).status === 200);
ok("주민번호 형식 틀리면 막힘", (await F.put(`/receipts/rrn/${kim.id}`, { rrn: "123", via: "서면 신청서" })).status === 400);
ok("신청 방법 없으면 막힘", (await F.put(`/receipts/rrn/${kim.id}`, { rrn: "650302-1234567" })).status === 400);
const rrn = await F.put(`/receipts/rrn/${kim.id}`, { rrn: "650302-1234567", via: "서면 신청서" });
ok("주민번호 저장 (가린 값만 돌려줌)", rrn.json?.masked === "650302-1******", rrn.text);
ok("다른 교회 성도 주민번호 막힘", (await F.put(`/receipts/rrn/${bMember}`, { rrn: "650302-1234567", via: "서면 신청서" })).status === 404);
const rl = await F.get("/receipts?year=2026");
ok("영수증 목록: 김민수 5만, 무명 따로", rl.json?.items?.length === 1 && rl.json.items[0].total === 50000 && rl.json.anonymous === 10000, rl.text);
ok("영수증 목록에 주민번호 원문 없음", !rl.text.includes("1234567"));
ok("영수증 발급 1건", (await F.post("/receipts/issue", { year: 2026 })).json?.issued === 1);
ok("바뀐 게 없으면 다시 발급 안 함", (await F.post("/receipts/issue", { year: 2026 })).json?.issued === 0);
await F.post("/offerings", { date: "2026-12-13", items: [{ memberId: kim.id, typeId: T1, amount: 20000 }] });
ok("금액 바뀌면 다시 발급", (await F.post("/receipts/issue", { year: 2026 })).json?.issued === 1);
const rl2 = (await F.get("/receipts?year=2026")).json?.items?.[0];
ok("새 일련번호·합계 7만·발급 2번", rl2?.serial === "2026-0002" && rl2?.receipt_amount === 70000 && rl2?.issued_count === 2, JSON.stringify(rl2));
const pr = (await F.get("/receipts/print?year=2026")).json;
ok("인쇄: 현재 영수증 1장, 주민번호 풀림, 교회 정보·근거법령 저장됨", pr?.items?.length === 1 && pr.items[0].rrn === "650302-1234567" && pr.items[0].church_biz_no === "123-82-12345" && /법인세법 시행령/.test(pr.items[0].basis), JSON.stringify(pr));
ok("발급일은 한국 시각", pr.items[0].issued_at.slice(0, 13) === new Date(Date.now() + 9 * 3600e3).toISOString().replace("T", " ").slice(0, 13));
const oldId = pr.items[0].id - 1;
ok("예전 영수증은 다시 발급됨 표시", (await F.get(`/receipts/print?id=${oldId}`)).json?.items?.[0]?.replaced_by === pr.items[0].id);
const rcsv = await F.get("/receipts/export.csv?year=2026");
ok("발급명세 CSV", rcsv.status === 200 && rcsv.text.includes("2026-0001") && rcsv.text.includes("2026-0002로 다시 발급") && rcsv.text.includes("650302-1234567"));
ok("같은 주민번호 다시 넣으면 다시 발급 대상 아님", (await F.put(`/receipts/rrn/${kim.id}`, { rrn: "6503021234567", via: "본인 전화" })).status === 200 && (await F.post("/receipts/issue", { year: 2026 })).json?.issued === 0);
await F.put(`/receipts/rrn/${kim.id}`, { rrn: "650302-1234568", via: "본인 전화" });
ok("주민번호 바뀌면 다시 발급", (await F.get("/receipts?year=2026")).json?.items?.[0]?.needs === 1 && (await F.post("/receipts/issue", { year: 2026 })).json?.issued === 1);
// 헌금을 모두 취소하면 영수증 무효
for (const o of [...(await F.get("/offerings?date=2026-12-06")).json.items, ...(await F.get("/offerings?date=2026-12-13")).json.items]) {
  if (o.member_id === kim.id && !o.canceled_at) await F.post(`/offerings/${o.id}/cancel`, {});
}
const vd = await F.post("/receipts/issue", { year: 2026 });
ok("헌금 모두 취소 → 무효 처리", vd.json?.voided === 1 && vd.json?.issued === 0, vd.text);
ok("무효 영수증은 모두 인쇄에서 빠짐", (await F.get("/receipts/print?year=2026")).json?.items?.length === 0);
ok("발급명세에 무효 표시", (await F.get("/receipts/export.csv?year=2026")).text.includes("무효"));
ok("한 번에 41건은 막힘", (await F.post("/offerings", { date: "2026-12-06", items: Array(41).fill({ memberId: kim.id, typeId: T0, amount: 1 }) })).status === 400);
ok("관리자 보기 켜면 누가·언제 남음", (await A.patch("/offerings/settings", { adminFinance: true })).status === 200 && (await F.get("/offerings/settings")).json?.church?.admin_finance_by === "관리자");
await A.patch("/offerings/settings", { adminFinance: false });
ok("관리자(끈 상태)는 영수증 인쇄 못 함", (await A.get("/receipts/print?year=2026")).status === 403);
ok("교회 B 관리자: 헌금 보기 켜기", (await B.patch("/offerings/settings", { adminFinance: true })).status === 200 && (await B.get("/auth/me")).json?.finance === true);
ok("교회 B: A 영수증 404", (await B.get(`/receipts/print?id=${pr.items[0].id}`)).status === 404);
ok("교회 B: A 헌금 취소 404", (await B.post(`/offerings/${add.json.ids[0]}/cancel`, {})).status === 404);
ok("교회 B: A 헌금 안 보임", (await B.get("/offerings?date=2026-12-06")).json?.items?.length === 0);
ok("교회 B: A 성도 헌금자 검색 안 됨", (await B.get("/offerings/donors?q=" + encodeURIComponent("김"))).json?.items?.length === 0);
const alog = (await A.get("/audit")).json?.items || [];
ok("접속 기록: 주민번호·인쇄·내려받기", ["rrn.set", "receipt.print", "receipt.export", "offering.cancel"].every((a) => alog.some((x) => x.action === a)));
ok("접속 기록에 금액·주민번호 없음", !JSON.stringify(alog).includes("50000") && !JSON.stringify(alog).includes("123456"));
// 성도를 지워도 발급명세의 주민번호·영수증은 남음 (5년 보관)
ok("영수증 받은 성도 삭제", (await A.del(`/members/${kim.id}`)).status === 200);
const afterDel = (await F.get("/receipts/export.csv?year=2026")).text;
ok("삭제 뒤에도 발급명세에 이름·주민번호 남음", afterDel.includes("김민수") && afterDel.includes("650302-1234567") && afterDel.includes("650302-1234568"));
ok("삭제한 성도 헌금은 무명에 안 섞임", (await F.get("/receipts?year=2026")).json?.anonymous === 10000);

// 삭제
ok("성도 완전 삭제", (await A.del(`/members/${park.id}`)).status === 200);
ok("삭제 뒤 1명 (김민수는 위에서 지움)", (await A.get("/members")).json?.total === 1);

if (failures) {
  console.log(`\n${failures}개 실패`);
  process.exit(1);
}
console.log("\n모두 통과");
