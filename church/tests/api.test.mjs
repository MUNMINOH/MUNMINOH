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
  return { get: (p) => call("GET", p), post: (p, d, o) => call("POST", p, d ?? {}, o), patch: (p, d) => call("PATCH", p, d), del: (p) => call("DELETE", p) };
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
const attacker = client("10.250.250.250");
for (let i = 0; i < 11; i++) await attacker.post("/auth/login", { email: `pastor-${stamp}@example.com`, password: "wrong-pass" });
ok("공격자는 막힘", (await attacker.post("/auth/login", { email: `pastor-${stamp}@example.com`, password: "wrong-pass" })).status === 429);
ok("진짜 사용자는 로그인됨", (await client().post("/auth/login", { email: `pastor-${stamp}@example.com`, password: PW })).status === 200);
ok("접속 기록: 로그인 실패", (await A.get("/audit")).json?.items?.some((x) => x.action === "login.fail"));
ok("접속 기록: 목록 조회", (await A.get("/audit")).json?.items?.some((x) => x.action === "member.list"));
ok("구역장: 맡은 구역 이름만", JSON.stringify((await leaderGroups).map((x) => x.name)) === JSON.stringify(["1구역"]));
await A.patch(`/users/${leader.id}`, { disabled: true });
ok("끈 사용자는 바로 로그아웃", (await leader.cl.get("/members")).status === 401);

// 삭제
ok("성도 완전 삭제", (await A.del(`/members/${park.id}`)).status === 200);
ok("삭제 뒤 2명", (await A.get("/members")).json?.total === 2);

if (failures) {
  console.log(`\n${failures}개 실패`);
  process.exit(1);
}
console.log("\n모두 통과");
