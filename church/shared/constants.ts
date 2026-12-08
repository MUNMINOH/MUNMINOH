// 서비스 이름은 가칭입니다. 이름이 정해지면 여기 한 곳만 바꿉니다 (index.html 제목·wrangler.toml APP_NAME 도 함께).
export const APP_NAME = "교적노트";

// 성도 300명 이하 교회는 무료 (2026-12-08 대표 결정). 유료 요금은 아직 미정이라 화면에 금액을 쓰지 않습니다.
export const FREE_MEMBER_LIMIT = 300;

export const ROLES = [
  { id: "admin", label: "관리자" }, // 교적 전체·사용자·내보내기·접속 기록
  { id: "pastor", label: "교역자" }, // 맡은 교구(아래 구역 포함)만 보기
  { id: "leader", label: "구역장·교사" }, // 맡은 구역만 보기
  { id: "finance", label: "재정" }, // 헌금·기부금영수증. 교적은 이름·연락처만
] as const;
export type Role = (typeof ROLES)[number]["id"];

export const STATUSES = ["재적", "새가족", "장기결석", "이명", "별세", "제적"] as const;
// 기본 목록에서 숨기는 상태 (따로 골라서 봄)
export const HIDDEN_STATUSES = ["이명", "별세", "제적"];

// 성도 항목. 가져오기 열 맞추기와 내보내기 순서도 이 목록을 따릅니다.
export const MEMBER_FIELDS = [
  { id: "name", label: "이름" },
  { id: "gender", label: "성별" },
  { id: "birth", label: "생년월일" },
  { id: "phone", label: "휴대폰" },
  { id: "address", label: "주소" },
  { id: "email", label: "이메일" },
  { id: "office", label: "직분" },
  { id: "status", label: "상태" },
  { id: "registered_on", label: "등록일" },
  { id: "baptized_on", label: "세례일" },
  { id: "prev_church", label: "이전 교회" },
  { id: "relation", label: "가족 관계" },
  { id: "memo", label: "메모" },
] as const;
export type MemberField = (typeof MEMBER_FIELDS)[number]["id"];

// 가져오기에서만 쓰는 열 (성도 항목이 아니라 연결용)
export const IMPORT_EXTRA = [
  { id: "ext_id", label: "교적번호 (기존 프로그램)" },
  { id: "household", label: "가족 묶음 (가족번호·세대주)" },
  { id: "group1", label: "교구" },
  { id: "group2", label: "구역" },
] as const;
export type ImportField = MemberField | (typeof IMPORT_EXTRA)[number]["id"];

// 기부금영수증 (소득세법 시행규칙 별지 제45호의2서식, 2026. 1. 2. 개정 서식 기준)
export const RECEIPT = {
  code: "41", // 일반기부금 중 종교단체 기부금
  // 기부금단체 근거법령 기본값: 작성방법 표의 종교단체(소속단체 포함). 교단에 속하지 않은 교회는 세무사 확인 → 교회 설정에서 바꿈
  basis: "「법인세법 시행령」 제39조제1항제1호마목",
} as const;
export const RRN_VIA = ["서면 신청서", "본인 전화", "본인 방문", "본인 문자·메신저"] as const;
