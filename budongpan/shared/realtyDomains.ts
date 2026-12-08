// 업계 인증: 회사 메일로 바로 인증되는 부동산 회사 메일 도메인 (2026-12-08 대표 결정)
// 회사 공식 자료에서 실제 메일 주소 형태를 확인한 도메인만 넣어요. 그룹 공통 도메인(은행·증권·건설 계열 전체)은 넣지 않아요.
// 이 목록은 화면에 보이지 않아요. 목록에 없는 회사는 명함·재직증명서로 인증해요.
export const REALTY_EMAIL_DOMAINS: readonly string[] = [
  // 조사 결과를 받아 채웁니다
];

export function isRealtyEmailDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase().replace(/\.$/, "");
  return REALTY_EMAIL_DOMAINS.some((x) => d === x || d.endsWith("." + x));
}
