// 로컬 개발용 예시 데이터(seed/dev-seed.sql)를 만듭니다. 운영 DB에는 절대 넣지 않습니다.
// (운영자는 매물을 직접 올리지 않는다는 원칙 때문에, 예시 매물은 로컬에서만 씁니다.)
// 실행: node seed/make-seed.mjs && npm run db:seed
import { pbkdf2Sync } from "node:crypto";
import { writeFileSync } from "node:fs";

const PASSWORD = "test1234!";
const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const hash = (salt) => pbkdf2Sync(PASSWORD, salt, 100_000, 32, "sha256").toString("hex");

const users = [
  { id: 1, email: "admin@budongpan.test", role: "admin" },
  { id: 2, email: "broker@budongpan.test", lounge: ["building", "y7"], broker: ["강남빌딩중개(예시)", "11680-2019-00123", "김예시", "02-555-0100", "서울 강남구 테헤란로 000"] },
  { id: 3, email: "member@budongpan.test", lounge: ["development", "y4"] },
  { id: 4, email: "hr@budongpan.test", recruiter: ["예시중개법인 주식회사", "220-81-62517"] },
  { id: 5, email: "stay@budongpan.test", lounge: ["stay", "y1"], broker: ["홍대숙박전문공인중개사(예시)", "11440-2021-00456", "이예시", "02-333-0200", "서울 마포구 양화로 000"] },
  { id: 6, email: "am@budongpan.test", lounge: ["am", "y10"] },
];

const out = ["-- 자동 생성: node seed/make-seed.mjs (로컬 개발용 예시 데이터, 모두 가상)", "PRAGMA foreign_keys = OFF;"];
for (const t of ["notifications", "push_subs", "signup_sources", "chat_group_members", "chat_groups", "chat_messages", "sanctions", "favorites", "oauth_pending", "listing_daily", "deal_cache", "rate_limits", "comments", "post_likes", "posts", "inquiries", "exclusive_claims", "listings", "jobs", "reports", "objections", "verifications", "sessions", "users"]) out.push(`DELETE FROM ${t};`);
out.push("DELETE FROM sqlite_sequence;");

for (const u of users) {
  const salt = `seedsalt${u.id}`.padEnd(32, "0");
  const cols = { id: u.id, email: u.email, pw_hash: hash(salt), pw_salt: salt, role: u.role || "user", agreed_at: "2026-12-01 00:00:00", created_at: "2026-12-01 00:00:00" }; // 가입 3일 지난 계정(권리침해 신고 바로 가리기 조건)
  if (u.lounge) Object.assign(cols, { lounge_industry: u.lounge[0], lounge_years: u.lounge[1], lounge_verified_at: "2026-12-01 00:00:00" });
  if (u.broker) Object.assign(cols, { broker_verified_at: "2026-12-01 00:00:00", broker_office: u.broker[0], broker_reg_no: u.broker[1], broker_name: u.broker[2], broker_phone: u.broker[3], broker_address: u.broker[4] });
  if (u.recruiter) Object.assign(cols, { recruiter_verified_at: "2026-12-01 00:00:00", recruiter_company: u.recruiter[0], recruiter_biz_no: u.recruiter[1] });
  out.push(`INSERT INTO users (${Object.keys(cols).join(", ")}) VALUES (${Object.values(cols).map(q).join(", ")});`);
}

// 매물 (가상)
const L = [
  [2, "역삼역 도보 5분 코너 근생 빌딩", "building", "sale", 820000, null, 330.6, 1650.2, 7, 1, "1998-06-12", "일반상업지역", "중로각지", "서울 강남구 역삼동 (예시)", 37.5008, 127.0365, 0],
  [2, "선릉 이면 사옥용 신축 빌딩", "building", "sale", 1150000, null, 412.0, 2480.5, 9, 2, "2021-09-30", "제3종일반주거지역", "소로한면", "서울 강남구 대치동 (예시)", 37.5032, 127.0492, 0],
  [2, "논현동 리모델링 꼬마빌딩", "building", "sale", 485000, null, 198.3, 612.4, 5, 1, "1991-03-02", "제2종일반주거지역", "세로각지", "서울 강남구 논현동 (예시)", 37.5112, 127.0281, 0],
  [2, "강남대로변 1층 상가", "retail", "monthly", 30000, 1800, null, 132.2, 1, 0, "2005-11-20", "일반상업지역", "광대로한면", "서울 서초구 서초동 (예시)", 37.4979, 127.0276, 0],
  [2, "테헤란로 사무실 한 층 통임대", "office", "monthly", 50000, 2600, null, 495.8, 1, 0, "2009-04-15", "일반상업지역", "광대로한면", "서울 강남구 삼성동 (예시)", 37.5074, 127.0551, 0],
  [2, "신사동 가로수길 이면 토지", "land", "sale", 380000, null, 264.5, null, null, null, null, "제2종일반주거지역", "소로한면", "서울 강남구 신사동 (예시)", 37.5205, 127.0228, 0],
  [2, "성수동 공장 리모델링 부지", "factory", "sale", 620000, null, 495.9, 760.1, 3, 0, "1988-07-01", "준공업지역", "중로한면", "서울 성동구 성수동2가 (예시)", 37.5446, 127.0557, 0],
  [5, "홍대입구역 게스트하우스 통건물", "stay", "sale", 420000, null, 165.3, 528.9, 5, 1, "2012-02-10", "제2종일반주거지역", "세로한면", "서울 마포구 서교동 (예시)", 37.5563, 126.9236, 1],
  [5, "연남동 호스텔 운영 중 다가구", "house", "sale", 295000, null, 142.1, 310.4, 4, 1, "2003-08-25", "제1종일반주거지역", "세로각지", "서울 마포구 연남동 (예시)", 37.5622, 126.9254, 1],
  [5, "명동 비즈니스호텔 매각", "stay", "sale", 1680000, null, 380.2, 3120.7, 15, 2, "2015-05-30", "일반상업지역", "중로각지", "서울 중구 명동2가 (예시)", 37.5622, 126.9850, 1],
  [5, "종로 한옥 게스트하우스", "stay", "sale", 185000, null, 120.5, 98.3, 1, 0, "1962-01-01", "제1종일반주거지역", "세로한면", "서울 종로구 계동 (예시)", 37.5815, 126.9868, 1],
  [5, "을지로 호스텔 임대 (시설 포함)", "stay", "monthly", 20000, 900, null, 396.7, 2, 0, "1995-10-11", "일반상업지역", "소로한면", "서울 중구 을지로3가 (예시)", 37.5660, 126.9917, 1],
  [5, "합정 상가주택 (숙박 전환 검토용)", "mixed", "sale", 330000, null, 181.8, 402.5, 4, 1, "1999-12-03", "제2종일반주거지역", "세로각지", "서울 마포구 합정동 (예시)", 37.5497, 126.9137, 0],
  [2, "판교 사옥 전세", "office", "jeonse", 600000, null, null, 1322.3, 1, 0, "2016-06-20", "일반상업지역", "중로한면", "경기 성남시 분당구 삼평동 (예시)", 37.4012, 127.1085, 0],
];
L.forEach((l, i) => {
  out.push(`INSERT INTO listings (broker_id, title, property_type, deal_type, price, monthly_rent, land_area, floor_area, floors_above, floors_below, approval_date, zoning, road, address, lat, lng, is_stay, description, views) VALUES (${l.map(q).join(", ")}, ${q("로컬 개발용 가상 매물이에요. 실제 매물이 아니에요.\n임대 현황, 수익률 같은 설명이 여기에 들어가요.")}, ${(i * 37) % 200});`);
});

// 라운지 글 (가상)
const P = [
  [2, "building", "building", "y7", "요즘 매수자들 대출 문의가 확 줄었네요", "금리 얘기 나오면서 지난달부터 50억 이하 꼬마빌딩 매수 문의가 체감상 반은 줄었어요. 다들 어떠세요? 매도자 호가는 그대로라 갭이 더 벌어지는 느낌입니다.", 14, 9],
  [3, "building", "development", "y4", "시행 쪽에서 보는 이면 꼬마빌딩 매입 기준", "저희는 요즘 대지 60평 이상, 4m 이상 도로 두 면 접한 코너만 봐요. 용적률 이득 없으면 바로 패스합니다. 중개사분들 이런 물건 있으면 연락 많이 주세요 ㅎㅎ", 8, 5],
  [6, "building", "am", "y10", "운용사가 중소형 빌딩 안 사는 진짜 이유", "결국 규모의 경제예요. 300억 이하는 실사·관리 비용 대비 운용보수가 안 나와서 내부 심의에서 잘 안 넘어갑니다. 그래서 그 구간은 개인·법인 실수요자 시장이에요.", 21, 12],
  [2, "building", "building", "y7", "공동중개 수수료 배분 다들 어떻게 하세요?", "매도 측 5 : 매수 측 5가 원칙이긴 한데, 물건 작업 오래 한 쪽이 6 가져가는 경우도 많더라고요. 분쟁 안 나는 깔끔한 방법 있으면 공유 부탁드려요.", 6, 7],
  [5, "stay", "stay", "y1", "외국인관광 도시민박업 지정 받으려면 실거주 필수인가요?", "연남동 다가구로 호스텔 하려는 손님이 계신데, 도시민박업은 실거주 요건이 있다고 들었어요. 법인 명의로는 아예 안 되는 건지 경험 있으신 분 계실까요?", 11, 6],
  [5, "stay", "stay", "y1", "명동·을지로 호스텔 매물 가격 다시 오르는 중", "관광객이 회복되면서 매도자들이 작년보다 호가를 10~15% 올렸어요. 객실당 가격으로 보면 아직 2019년보다는 낮은 편입니다.", 17, 4],
  [3, "development", "development", "y4", "PF 브릿지 금리 요즘 어느 정도 받으세요?", "지방은 거의 막혔고 서울도 9% 아래는 보기 힘들다는 얘기가 많네요. 신탁사 책준 조건도 까다로워졌고요.", 5, 3],
  [6, "am", "am", "y10", "리츠 공모 시장 내년 전망", "금리 인하 사이클이면 배당 리츠 수요가 다시 붙을 거라 보지만, 오피스 공실률이 관건이에요. 강남권은 여전히 3%대라 괜찮은 편입니다.", 9, 2],
  [2, "free", "building", "y7", "중개 10년차인데 요즘 신입 교육이 제일 힘드네요", "실무는 결국 현장에서 배워야 하는데 요즘 친구들은 매뉴얼부터 원하더라고요. 다들 신입 교육 자료 어떻게 만드세요?", 3, 8],
];
P.forEach((p, i) => {
  out.push(`INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, created_at) VALUES (${[p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[6] * 13].map(q).join(", ")}, datetime('now', '-${i * 7 + 2} hours'));`);
});
// 건물주·임차인 모임 (가입만 하면 누구나, 고른 역할만 표시)
const OPEN = [
  [3, "owners", "m:owner", "2층 공실 6개월째인데 임대료 내려야 할까요", "역 도보 7분 근생 2층 40평이에요. 렌트프리 2개월 주는 게 나을지, 임대료를 10% 내리는 게 나을지 고민입니다. 비슷한 경험 있으신 분?", 9, "성수동"],
  [4, "tenants", "m:tenant", "권리금 계약서 쓸 때 꼭 넣어야 하는 조항", "다음 달에 가게를 넘기는데 권리금 계약서에 원상복구 범위랑 시설 목록을 어디까지 적어야 할지 모르겠어요. 먼저 해 보신 사장님들 조언 부탁드려요.", 12, "연남동"],
  [5, "town", "m:local", "연무장길 요즘 1층 공실 많이 보이네요", "팝업 끝난 자리들이 꽤 비어 있어요. 다들 체감하시나요? 임대료가 너무 올라서 그런 건지 궁금합니다.", 5, "성수동"],
  [2, "owners", "building", "[중개사] 공실 길어질 때 건물주님들이 먼저 볼 것", "임대료보다 먼저 보는 게 간판 자리·화장실·전기 용량이에요. 들어올 수 있는 업종 조건인지부터 확인해 보세요.", 17, null],
];
OPEN.forEach((p, i) => {
  const years = p[2] === "building" ? "y7" : "";
  out.push(`INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, area, created_at) VALUES (${[p[0], p[1], p[2], years, p[3], p[4], p[5], p[5] * 13, p[6]].map(q).join(", ")}, datetime('now', '-${i * 5 + 3} hours'));`);
});
// 말머리·새 게시판 글 (가상). [user, lounge, industry, years, title, body, likes, area, tag]
const EXTRA = [
  [2, "coop", "building", "y7", "[성수동] 근생 꼬마빌딩 매도 의뢰, 공동중개 구해요", "대지 50평대, 연면적 150평, 4층 근생이에요. 매도 희망가 80억대, 임대 만실. 매수 손님 있으신 분 댓글 주세요.", 4, "성수동", "물건 있어요"],
  [3, "coop", "development", "y4", "강남권 사옥용 50억대 매수 손님 있어요", "법인 사옥용, 대지 40평 이상·엘리베이터 필수, 명도 가능하면 좋아요. 물건 있으신 중개사님 연락 주세요.", 3, "강남구", "손님 찾아요"],
  [5, "qna", "stay", "y1", "임대차 특약에 원상복구 범위 어떻게 쓰세요?", "인테리어를 크게 하는 임차인이라 원상복구 범위로 나중에 다툼이 날 것 같아요. 다들 특약을 어떻게 쓰시는지 궁금합니다.", 2, null, "질문"],
  [6, "pay", "am", "y10", "운용사 AM 연차별 연봉, 대략 이 정도예요", "회사마다 다르지만 체감상 3년차 6천, 5년차 8천, 10년차 1억 2천 언저리에 성과급 별도예요. 다른 운용사 분들은 어떠세요?", 15, null, "연봉"],
  [4, "deals", "m:investor", "", "성수동 대지 40평 근생 35억, 괜찮을까요?", "역 도보 10분, 2종일반, 1990년 준공 3층이에요. 보증금 2억·월세 900만 원 받고 있어요. 이 가격이면 사도 될지 의견 부탁드려요.", 6, "성수동", "매수 검토"],
  [3, "invest", "m:investor", "", "첫 꼬마빌딩, 대출은 어디까지 보세요?", "자기자본 15억으로 40억대를 보고 있어요. 임대료로 이자 감당이 되는지 계산하는 방법을 배우고 싶어요.", 8, null, "공부"],
  [5, "meetup", "m:owner", "", "[성수동] 건물주 모임, 12월 셋째 주 저녁", "성수동에 건물 가진 분들끼리 공실·관리업체 정보 나눠요. 6명 정도 모이려고 해요. 댓글로 신청해 주세요.", 5, "성수동", "모집 중"],
];
EXTRA.forEach((p, i) => {
  out.push(`INSERT INTO posts (user_id, lounge, author_industry, author_years, title, body, like_count, views, area, tag, created_at) VALUES (${[p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[6] * 11, p[7], p[8]].map(q).join(", ")}, datetime('now', '-${i * 4 + 1} hours'));`);
});
// 앞의 글에 말머리 붙이기 (id 순서: 라운지 1~9, 모임 10~13)
out.push(`UPDATE posts SET tag = '질문' WHERE id IN (4, 5, 7, 10, 11);`);
out.push(`UPDATE posts SET tag = '정보' WHERE id IN (1, 6, 8, 13);`);
out.push(`UPDATE posts SET tag = '잡담' WHERE id IN (9);`);
out.push(`UPDATE posts SET tag = '사례' WHERE id IN (2, 3);`);
out.push(`UPDATE posts SET tag = '공실' WHERE id IN (12);`);
const C = [
  [1, 3, "development", "y4", "저희도 체감상 비슷해요. 매수 대기자는 많은데 다들 가격 조정 기다리는 중."],
  [1, 6, "am", "y10", "법인 매수자는 오히려 지금이 기회라고 보는 쪽도 있어요."],
  [1, 2, "building", "y7", "맞아요, 법인 쪽은 꾸준하더라고요."],
  [5, 2, "building", "y7", "도시민박업은 실거주 요건 있어서 법인은 어렵고, 숙박업(일반)으로 가려면 용도변경 검토해야 해요."],
  [3, 3, "development", "y4", "300억 이하 구간이 개인 시장인 건 정말 체감됩니다."],
];
for (const c of C) out.push(`INSERT INTO comments (post_id, user_id, author_industry, author_years, body) VALUES (${c.map(q).join(", ")});`);
out.push("UPDATE posts SET comment_count = (SELECT COUNT(*) FROM comments WHERE comments.post_id = posts.id);");

// 채용 공고 (가상)
const J = [
  ["building", "broker", "commission", "빌딩 매매 중개 컨설턴트 (경력 무관)", "서울 강남구", "기본급 + 성과급", "신입·경력", "빌딩 매매 중개 컨설턴트를 뽑아요.\n\n하는 일: 매도·매수 고객 상담, 물건 작업, 현장 답사\n자격: 공인중개사 자격 우대\n\n(로컬 개발용 가상 공고예요)"],
  ["building", "assistant", "full", "중개보조원 (자료 작성·고객 응대)", "서울 강남구", "연 3,200만~", "신입", "매물 자료 작성, 고객 응대 업무를 해요. (가상 공고)"],
  ["am", "am", "full", "오피스 자산운용역 (AM) 경력", "서울 중구", "회사 내규", "5년 이상", "오피스 자산의 임대·운영 전략을 맡아요. (가상 공고)"],
  ["development", "dev_pm", "full", "시행 사업관리 PM", "서울 서초구", "협의", "3년 이상", "토지 매입부터 인허가, PF까지 사업관리를 해요. (가상 공고)"],
  ["stay", "stay_ops", "contract", "호스텔 운영 매니저", "서울 마포구", "월 300만", "1년 이상", "홍대 호스텔 운영 전반을 맡아요. (가상 공고)"],
];
for (const j of J) {
  out.push(`INSERT INTO jobs (company_id, company_name, industry, role, employment_type, title, location, salary, experience, description, apply_email) VALUES (4, '예시중개법인 주식회사', ${j.map(q).join(", ")}, 'recruit@example.com');`);
}
// 성과 리포트용 하루 기록 (중개사 2번의 매물 1~7, 최근 30일, 가상)
for (let id = 1; id <= 7; id++) {
  for (let n = 0; n < 30; n++) {
    const v = ((id * 7 + n * 13) % 17) + (n < 7 ? 6 : 0);
    const calls = (id + n) % 9 === 0 ? 1 : 0;
    const inq = (id * 3 + n) % 11 === 0 ? 1 : 0;
    out.push(`INSERT INTO listing_daily (listing_id, d, views, calls, inquiries) VALUES (${id}, date('now', '+9 hours', '-${n} days'), ${v}, ${calls}, ${inq});`);
  }
}
out.push("PRAGMA foreign_keys = ON;");
writeFileSync(new URL("./dev-seed.sql", import.meta.url), out.join("\n") + "\n");
console.log(`seed/dev-seed.sql 만듦 (예시 계정 비밀번호: ${PASSWORD})`);
