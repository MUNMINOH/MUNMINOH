// 화면과 API가 함께 쓰는 목록. 여기만 고치면 양쪽이 같이 바뀝니다.

export const APP_NAME = "부동판";

// 업종 (인증 때 고르고, 라운지 글에 "업종 · 연차"로만 보입니다. 회사명은 보이지 않아요.)
export const INDUSTRIES = [
  { id: "building", label: "빌딩중개" },
  { id: "residential", label: "주거중개" },
  { id: "retail", label: "상가중개" },
  { id: "development", label: "시행" },
  { id: "am", label: "자산운용" },
  { id: "trust", label: "신탁" },
  { id: "pmfm", label: "PM·FM" },
  { id: "presale", label: "분양대행" },
  { id: "appraisal", label: "감정평가" },
  { id: "finance", label: "부동산금융" },
  { id: "construction", label: "건설" },
  { id: "stay", label: "호스텔·숙박" },
  { id: "etc", label: "기타 부동산" },
] as const;

export const YEARS_BANDS = [
  { id: "y0", label: "1년 미만" },
  { id: "y1", label: "1~3년" },
  { id: "y4", label: "4~6년" },
  { id: "y7", label: "7~10년" },
  { id: "y10", label: "10년 이상" },
] as const;

// 커뮤니티 게시판. 세 갈래로 나뉘어요
//  - topic: 토픽(블라인드식 공통 주제). 누구나 읽고, 가입하면 써요. 업계 인증한 사람은 업종·연차로, 아니면 고른 역할로 보여요
//  - industry: 업계 라운지 (부동산 업계의 블라인드). 업계 인증한 사람만 들어가서 읽고 쓰고, 업종·연차만 보여요
//      업종 라운지 / 중개 실무(이실장식 공동중개·실무 질문)
//  - open: 건물주·임차인 모임. 누구나 읽고, 가입하면 쓰고, 고른 역할(건물주·임차인 등)만 보여요
//      묻고 답해요(BiggerPockets 포럼식 주제) / 동네·모임(호갱노노식 장소별 이야기, 오프라인 모임)
// featured = 처음 3개월 글을 집중해서 채우는 게시판 [제안]
// tags = 말머리. 없으면 갈래 기본 말머리를 써요
export type LoungeGroup = "topic" | "industry" | "open";
export type LoungeSection = "topic" | "biz" | "work" | "talk" | "place";
export type Lounge = {
  id: string; label: string; group: LoungeGroup; section: LoungeSection; featured: boolean; desc: string; tags?: readonly string[];
};
export const LOUNGES: readonly Lounge[] = [
  // 토픽 (누구나)
  { id: "free", label: "자유", group: "topic", section: "topic", featured: true, desc: "업계 사람·건물주·임차인 누구나, 부동산 이야기라면 무엇이든", tags: ["잡담", "질문", "정보", "사례", "후기"] },
  { id: "market", label: "시장·뉴스", group: "topic", section: "topic", featured: true, desc: "금리·정책·시세, 오늘의 부동산 뉴스를 같이 읽고 이야기해요", tags: ["뉴스", "시세·거래", "정책·금리", "질문"] },
  { id: "pay", label: "연봉·수수료", group: "topic", section: "topic", featured: true, desc: "연봉·인센티브·중개수수료, 솔직하게 비교해요", tags: ["연봉", "수수료·인센티브", "처우·복지", "질문"] },
  { id: "career", label: "이직·커리어", group: "topic", section: "topic", featured: false, desc: "부동산 업계 취업·이직·개업·자격증 고민", tags: ["이직", "취업", "개업", "자격증", "질문"] },
  // 업계 라운지 · 업종 라운지
  { id: "building", label: "빌딩중개", group: "industry", section: "biz", featured: true, desc: "빌딩·상업용 중개 실무, 매수자·매도자 이야기" },
  { id: "stay", label: "호스텔·숙박", group: "industry", section: "biz", featured: true, desc: "호스텔·게스트하우스·숙박 매물과 운영 이야기" },
  { id: "residential", label: "주거중개", group: "industry", section: "biz", featured: false, desc: "아파트·빌라·원룸 중개" },
  { id: "retail", label: "상가중개", group: "industry", section: "biz", featured: false, desc: "상가·점포·권리금" },
  { id: "development", label: "시행", group: "industry", section: "biz", featured: false, desc: "토지 매입, 인허가, PF" },
  { id: "am", label: "자산운용", group: "industry", section: "biz", featured: false, desc: "리츠·펀드·운용사" },
  { id: "trust", label: "신탁", group: "industry", section: "biz", featured: false, desc: "담보·관리·차입형 신탁" },
  { id: "pmfm", label: "PM·FM", group: "industry", section: "biz", featured: false, desc: "임대관리·시설관리" },
  { id: "presale", label: "분양", group: "industry", section: "biz", featured: false, desc: "분양대행·상담" },
  { id: "appraisal", label: "감정평가", group: "industry", section: "biz", featured: false, desc: "감정평가·담보평가·시가 산정 실무" },
  // 업계 라운지 · 중개 실무
  { id: "coop", label: "공동중개", group: "industry", section: "work", featured: true, desc: "물건 있어요·손님 찾아요. 인증된 업계 사람끼리 공동중개 상대를 찾아요", tags: ["물건 있어요", "손님 찾아요", "공동중개 완료"] },
  { id: "qna", label: "실무 Q&A", group: "industry", section: "work", featured: true, desc: "계약서·특약·세금·분쟁, 선배들에게 물어보고 답을 채택해요", tags: ["질문", "계약·특약", "세금", "분쟁·민원", "정보"] },
  { id: "office", label: "사무소 운영", group: "industry", section: "work", featured: false, desc: "개업·광고·직원 채용·사무소 살림" },
  // 건물주·임차인 모임 · 묻고 답해요
  { id: "owners", label: "건물주·임대인", group: "open", section: "talk", featured: true, desc: "공실·임대료·관리·세입자, 건물주끼리 묻고 답해요", tags: ["질문", "공실·임대", "관리·수리", "세입자", "정보"] },
  { id: "tenants", label: "임차인·사장님", group: "open", section: "talk", featured: true, desc: "상가·사무실 임대차, 권리금, 창업 이야기", tags: ["질문", "계약·갱신", "권리금", "창업", "후기"] },
  { id: "invest", label: "첫 건물 준비", group: "open", section: "talk", featured: true, desc: "꼬마빌딩·토지 처음 사려는 사람들의 공부방", tags: ["질문", "공부", "정보", "후기"] },
  { id: "deals", label: "이 건물 어때요?", group: "open", section: "talk", featured: true, desc: "사려는·팔려는·빌리려는 건물을 올리고 의견을 받아요 (주소는 동까지만)", tags: ["매수 검토", "매도 검토", "임차 검토", "후기"] },
  { id: "money", label: "대출·세금·법", group: "open", section: "talk", featured: false, desc: "대출·양도세·임대차법, 경험담과 정보", tags: ["질문", "대출", "세금", "법·분쟁", "정보"] },
  { id: "stayops", label: "숙박 운영", group: "open", section: "talk", featured: false, desc: "호스텔·게스트하우스·스테이를 하거나 준비하는 사람들", tags: ["질문", "인허가", "운영 팁", "후기"] },
  { id: "stories", label: "거래 후기", group: "open", section: "talk", featured: false, desc: "사고·팔고·빌린 이야기, 잘된 것도 아쉬운 것도", tags: ["매수 후기", "매도 후기", "임대차 후기", "리모델링"] },
  // 건물주·임차인 모임 · 동네·모임
  { id: "town", label: "동네 상권", group: "open", section: "place", featured: true, desc: "우리 동네 상권·공실·새 가게 소식, 동네별로 모여요", tags: ["상권 소식", "공실", "새 가게", "질문"] },
  { id: "meetup", label: "오프라인 모임", group: "open", section: "place", featured: false, desc: "동네 건물주 모임, 임장 같이 가기, 스터디", tags: ["모집 중", "모집 마감", "모임 후기"] },
];
export const loungeGroup = (id: string): LoungeGroup | null => LOUNGES.find((l) => l.id === id)?.group ?? null;
// 업계 라운지만 업계 인증이 있어야 들어가요. 토픽·건물주·임차인 모임은 누구나 읽고, 가입하면 써요
export const isIndustryBoard = (id: string) => loungeGroup(id) === "industry";
export const LOUNGE_GROUPS = {
  topic: { label: "토픽", tagline: "누구나 같은 주제로", desc: "누구나 읽고, 가입하면 써요. 업계 인증한 사람은 업종·연차, 아니면 고른 역할만 보여요." },
  industry: { label: "업계 라운지", tagline: "인증한 업계 사람만", desc: "업계 인증한 사람만 들어가 읽고 써요. 회사명·이름 없이 업종·연차만 보여요." },
  open: { label: "건물주·임차인 모임", tagline: "건물주·임대인·임차인 누구나", desc: "누구나 읽고, 가입하면 써요. 이름 없이 고른 역할만 보여요." },
} as const;
export const LOUNGE_SECTIONS: readonly { id: LoungeSection; group: LoungeGroup; label: string; desc: string }[] = [
  { id: "topic", group: "topic", label: "토픽", desc: "업계 사람·건물주·임차인 누구나" },
  { id: "biz", group: "industry", label: "업종별 방", desc: "같은 업종끼리 더 깊은 이야기" },
  { id: "work", group: "industry", label: "중개 실무", desc: "공동중개 상대 찾기, 실무 질문과 답 채택" },
  { id: "talk", group: "open", label: "묻고 답해요", desc: "공실·임대료·첫 건물·세금, 겪어 본 사람에게 물어요" },
  { id: "place", group: "open", label: "동네·모임", desc: "동네별 이야기와 오프라인 모임" },
];

// 말머리
const DEFAULT_TAGS: Record<LoungeGroup, readonly string[]> = {
  topic: ["질문", "정보", "잡담", "후기"],
  industry: ["질문", "정보", "잡담", "사례"],
  open: ["질문", "정보", "후기", "잡담"],
};
export function boardTags(id: string): readonly string[] {
  const l = LOUNGES.find((x) => x.id === id);
  return l ? l.tags ?? DEFAULT_TAGS[l.group] : [];
}
// 이 말머리로 쓴 글은 글쓴이가 가장 도움 된 댓글을 '채택'할 수 있어요
export const ASK_TAGS = ["질문", "매수 검토", "매도 검토", "임차 검토", "손님 찾아요"];
export const isAskTag = (t: string | null | undefined) => !!t && ASK_TAGS.includes(t);

// 주소에서 동네 이름을 뽑아요: "서울 성동구 성수동2가 289" → "성수동", "상도1동" → "상도동", "을지로3가" → "을지로"
export function areaFromAddress(addr: string | null | undefined): string | null {
  if (!addr) return null;
  for (const t of addr.trim().split(/\s+/)) {
    if (!/^[가-힣]+\d*(동|가|리)$/.test(t) || /(시|군|구)$/.test(t)) continue;
    const a = t.replace(/\d+가$/, "").replace(/\d+동$/, "동");
    if (a.length >= 2) return a.slice(0, 12);
  }
  return null;
}

// 토픽·건물주·임차인 모임 글과 채팅에 보이는 역할 (업계 인증한 사람은 업종·연차로도 쓸 수 있어요)
export const MEMBER_ROLES = [
  { id: "owner", label: "건물주·임대인" },
  { id: "tenant", label: "임차인·사장님" },
  { id: "investor", label: "투자·매수 준비" },
  { id: "local", label: "동네 이웃" },
] as const;
export const OWNER_VERIFIED_TAG = "owner_v"; // 등기부로 확인한 건물주
// 운영자가 쓴 글·댓글은 숨기지 않고 '부동판 운영팀'으로 보여요 (가짜 회원 글로 채우지 않아요)
export const TEAM_TAG = "team";
export const TEAM_LABEL = "부동판 운영팀";
// 운영팀만 쓰는 말머리 (게시판 쓰는 법·안내)
export const NOTICE_TAG = "공지";
export function memberRoleLabel(tag: string): string | null {
  if (!tag.startsWith("m:")) return null;
  const id = tag.slice(2);
  if (id === OWNER_VERIFIED_TAG) return "건물주 · 등기 확인";
  return MEMBER_ROLES.find((r) => r.id === id)?.label ?? "회원";
}

// 매물 유형: 밸류맵·네이버페이 부동산의 토지·건물·상업용 구성을 따름. 세부 항목은 두 서비스 화면을 보고 확정 [PRD]
export const PROPERTY_TYPES = [
  { id: "land", label: "토지" },
  { id: "house", label: "단독·다가구" },
  { id: "mixed", label: "상가주택" },
  { id: "building", label: "빌딩·근린생활" },
  { id: "retail", label: "상가·점포" },
  { id: "office", label: "사무실" },
  { id: "factory", label: "공장·창고" },
  { id: "stay", label: "숙박시설" },
] as const;

export const DEAL_TYPES = [
  { id: "sale", label: "매매" },
  { id: "jeonse", label: "전세" },
  { id: "monthly", label: "월세" },
] as const;

export const ZONINGS = [
  "제1종전용주거지역", "제2종전용주거지역", "제1종일반주거지역", "제2종일반주거지역", "제3종일반주거지역", "준주거지역",
  "중심상업지역", "일반상업지역", "근린상업지역", "유통상업지역",
  "전용공업지역", "일반공업지역", "준공업지역",
  "보전녹지지역", "생산녹지지역", "자연녹지지역",
  "계획관리지역", "생산관리지역", "보전관리지역", "농림지역", "자연환경보전지역",
] as const;

export const JOB_ROLES = [
  { id: "broker", label: "중개 컨설턴트" },
  { id: "assistant", label: "중개보조원" },
  { id: "dev_pm", label: "시행 PM·사업관리" },
  { id: "am", label: "자산운용역(AM)" },
  { id: "fund", label: "펀드·투자" },
  { id: "pm", label: "PM·임대관리" },
  { id: "fm", label: "FM·시설관리" },
  { id: "leasing", label: "리싱" },
  { id: "presale", label: "분양 상담" },
  { id: "appraisal", label: "감정평가" },
  { id: "research", label: "리서치" },
  { id: "stay_ops", label: "숙박 운영" },
  { id: "office", label: "사무·경영지원" },
  { id: "etc", label: "기타" },
] as const;

export const EMPLOYMENT_TYPES = [
  { id: "full", label: "정규직" },
  { id: "contract", label: "계약직" },
  { id: "commission", label: "위촉·프리랜서" },
  { id: "intern", label: "인턴" },
] as const;

export const REPORT_REASONS = {
  listing: [
    { id: "fake", label: "허위매물 (없는 매물·가격 다름·이미 거래됨)" },
    { id: "not_broker", label: "중개사가 아닌 사람이 올린 매물" },
    { id: "etc", label: "기타" },
  ],
  post: [
    { id: "rights", label: "명예훼손·사생활 침해 (권리침해)" },
    { id: "abuse", label: "욕설·혐오" },
    { id: "spam", label: "광고·도배" },
    { id: "etc", label: "기타" },
  ],
  job: [
    { id: "fake_job", label: "거짓 구인 광고" },
    { id: "discrimination", label: "차별적인 조건" },
    { id: "etc", label: "기타" },
  ],
} as const;

// 운영정책 위반 제재 단계 (운영정책 문서와 같은 내용). 최근 1년 처분 횟수로 다음 단계를 권해요
export const SANCTION_LEVELS = [
  { id: "warn", label: "경고", days: 0 },
  { id: "d7", label: "7일 제한", days: 7 },
  { id: "d30", label: "30일 제한", days: 30 },
  { id: "d180", label: "180일 제한", days: 180 },
  { id: "perm", label: "영구 제한", days: null },
] as const;
export type SanctionLevel = (typeof SANCTION_LEVELS)[number]["id"];
export const PERMANENT_UNTIL = "9999-12-31 00:00:00";
export function suggestSanction(strikesInYear: number): SanctionLevel {
  return SANCTION_LEVELS[Math.min(strikesInYear, SANCTION_LEVELS.length - 1)].id;
}

// 이 사유로 신고되면 확인 전이라도 바로 임시 비공개 (정보통신망법 임시조치)
export const IMMEDIATE_HIDE_REASONS = ["rights"];
// 그 밖의 사유는 서로 다른 사람의 신고가 이만큼 쌓이면 임시 비공개
export const AUTO_HIDE_REPORT_COUNT = 5;

export const FREE_EMAIL_DOMAINS = [
  "gmail.com", "naver.com", "daum.net", "hanmail.net", "kakao.com", "nate.com", "hotmail.com", "outlook.com",
  "yahoo.com", "yahoo.co.kr", "icloud.com", "me.com", "live.com", "msn.com", "korea.com", "empas.com", "paran.com",
  "dreamwiz.com", "lycos.co.kr", "chol.com", "freechal.com", "hanmir.com", "proton.me", "protonmail.com",
];

export function labelOf(list: readonly { id: string; label: string }[], id: string | null | undefined): string {
  return list.find((x) => x.id === id)?.label ?? "";
}

// 만원 단위 금액 → "12억 3,000만"
export function formatManwon(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "-";
  const eok = Math.floor(v / 10000);
  const man = Math.round(v % 10000);
  if (eok && man) return `${eok.toLocaleString()}억 ${man.toLocaleString()}만`;
  if (eok) return `${eok.toLocaleString()}억`;
  return `${man.toLocaleString()}만`;
}

export function pyeong(m2: number | null | undefined): string {
  if (m2 == null || !Number.isFinite(m2)) return "-";
  return `${(m2 / 3.305785).toFixed(1)}평`;
}

// 오픈 기념 이벤트 (한국 날짜 기준, 끝 날짜 포함)
// 지금은 매물 등록이 모두 무료. 이벤트가 끝난 뒤 매물 1건 단위 월 정액으로 바뀔 예정(거래 수수료 없음).
// 기간 안에 매물을 올린 인증 중개사·건물주는 "얼리버드": 유료로 바뀐 뒤 3개월 100% 할인.
// 정상가는 유료 전환 뒤 실제로 받는 가격이어야 해요(받지 않을 가격으로 할인을 표시하면 안 됨).
export const PROMO = {
  start: "2026-12-07",
  end: "2027-02-28",
  earlyBirdFreeMonths: 3,
  brokerPrice: 2_900, // 중개사 매물 1건 월 정상가 (원). 네이버 정보업체 전송 실부담(건당 약 2,800원/30일) 수준
  ownerPrice: 2_900, // 건물주 매물 1건 월 정상가 (원). 중개사 매물과 같게 (대표 결정 2026-12-08)
};
// 전속 표시: 운영자가 전속중개계약서를 확인했고, 계약 만료일(한국 날짜)이 지나지 않았을 때만
export const isExclusive = (until: string | null | undefined, today = kstToday()) => !!until && until >= today;
// 제목·설명에 '전속'이라고 쓸 수 있는지 (확인받지 않은 전속 표시 막기)
// '전속' 문구 찾기: 사이에 공백·보이지 않는 문자·기호를 넣거나 한자로 써도 잡고, 전속력·충전 속도·발전 속도·전 속초는 빼요
const EXCLUSIVE_RE = /專屬|전[\s\u200B-\u200D\u2060\uFEFF\u3164·.\-_*~]*속(?![력도초])/;
export const mentionsExclusive = (...texts: (string | null | undefined)[]) => texts.some((t) => !!t && EXCLUSIVE_RE.test(t));
export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
// "중개사·건물주 모두 2,900원" 또는 "중개사 매물 2,900원, 건물주 직접 매물 9,900원"
export const priceList = () =>
  PROMO.brokerPrice === PROMO.ownerPrice
    ? `중개사·건물주 모두 ${won(PROMO.brokerPrice)}`
    : `중개사 매물 ${won(PROMO.brokerPrice)}, 건물주 직접 매물 ${won(PROMO.ownerPrice)}`;
export const minPrice = () => Math.min(PROMO.brokerPrice, PROMO.ownerPrice);
export const maxPrice = () => Math.max(PROMO.brokerPrice, PROMO.ownerPrice);
// 얼리버드로 아끼는 금액 (매물 1건 기준)
export const earlyBirdSaving = (monthly: number) => monthly * PROMO.earlyBirdFreeMonths;

export function kstToday(now = Date.now()): string {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
}

export function promoPhase(today = kstToday()): "before" | "on" | "after" {
  return today < PROMO.start ? "before" : today > PROMO.end ? "after" : "on";
}

// 이벤트 마지막 날까지 남은 날 (마지막 날 = 0)
export function promoDaysLeft(today = kstToday()): number {
  return Math.round((Date.parse(PROMO.end) - Date.parse(today)) / 86_400_000);
}

// ── 실시간 채팅방 ──
// access: open = 가입한 누구나 말하고 비회원은 구경만 / industry = 업계 인증한 사람만 보고 말함
export const CHAT_ROOMS = [
  { id: "talk", label: "부동산 수다방", icon: "chat", access: "open", desc: "시장 분위기, 요즘 본 건물, 사는 이야기. 누구나 편하게" },
  { id: "industry", label: "업계 라운지 채팅방", icon: "building", access: "industry", desc: "업계 인증한 사람만. 실무·공동중개·현장 이야기" },
  { id: "owner", label: "건물주·임차인방", icon: "key", access: "open", desc: "임대 관리, 세입자·임대인 고민, 수리·세금" },
  { id: "stay", label: "숙박·호스텔 투자방", icon: "bed", access: "open", desc: "호스텔·게스트하우스 투자와 운영 노하우" },
] as const;
export type ChatRoomId = (typeof CHAT_ROOMS)[number]["id"];
export const CHAT_MAX_LEN = 500;
// 채팅 메시지 보관 기간 (개인정보처리방침·운영정책과 같은 값). 신고 처리 중인 메시지는 처리 후 지움
export const CHAT_KEEP_DAYS = 30;

// ── 회원이 만드는 채팅 모임 (게시판 '건물주·임차인 모임'과는 별개) ──
export const GROUP_TOPICS = [
  { id: "area", label: "동네·지역", icon: "pin" },
  { id: "invest", label: "투자·스터디", icon: "chart" },
  { id: "lease", label: "임대 관리", icon: "key" },
  { id: "stay", label: "숙박·호스텔", icon: "bed" },
  { id: "broker", label: "중개 실무", icon: "work" },
  { id: "build", label: "건축·리모델링", icon: "hammer" },
  { id: "etc", label: "그 밖의 모임", icon: "chat" },
] as const;
export type GroupTopic = (typeof GROUP_TOPICS)[number]["id"];
export const GROUP_MAX_OWNED = 3; // 한 사람이 만들 수 있는 모임 수
export const GROUP_MAX_MEMBERS = 300;
