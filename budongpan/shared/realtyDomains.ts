// 업계 인증: 회사 메일로 바로 인증되는 부동산 회사 메일 도메인 (2026-12-08 대표 결정)
// 회사 공식 자료에서 실제 메일 주소 형태를 확인한 도메인만 넣어요. 그룹 공통 도메인(은행·증권·건설 계열 전체)은 넣지 않아요.
// 이 목록은 화면에 보이지 않아요. 목록에 없는 회사는 명함·재직증명서로 인증해요.
// 근거(회사 자료·한국리츠협회 회원사 채용공고·한국감정평가사협회 모집 글에서 본 실제 메일 주소)는 2026-12-08 조사.
// 넣지 않은 것: 그룹 공통 도메인(은행·증권·보험·대기업 계열 전체), 대형 건설사,
// 등록이 끝났거나 메일 서버가 없는 도메인(koreitim.com, inmarkreits.com, modetourreit.com).
// 도메인이 만료되면 남이 등록할 수 있으니, 근거가 오래된 도메인은 가끔 메일 서버(MX)가 살아 있는지 확인해요.
export const REALTY_EMAIL_DOMAINS: readonly string[] = [
  // 부동산 자산운용사·리츠 AMC·리츠·디벨로퍼
  "igisam.com", "mastern.co.kr", "koramco.com", "koramco.co.kr", "jramc.com", "ktinm.com", "aravest.com", "esr.com",
  "esr-ks.com", "ks-reit.com", "dndinv.com", "nhreits.com", "togetheramc.co.kr", "vestasinvest.com", "adfinv.com",
  "adfamc.com", "kreitsnp.com", "dlamc.co.kr", "hkamc.co.kr", "koreitasset.com", "seoulreits.co.kr", "areit.co.kr",
  "ktopreits.co.kr", "skdnd.com",
  // 부동산신탁
  "kait.com", "koreit.co.kr", "reitpia.com", "ktrust.co.kr", "wooriat.com", "mghat.com",
  // 상업용 부동산 중개·컨설팅·PM
  "cbre.com", "jll.com", "cushwake.com", "genstarmate.com", "globalpmc.com",
  // 감정평가법인
  "kapaland.co.kr", "kyungil.co.kr", "facc.co.kr", "packor.com", "isamchang.com", "kaaram.com", "kosal.com", "haac.co.kr", "haemin.net",
  "jungilapp.com", "igaon.co.kr", "dhapp.co.kr", "tongilap.com", "idab.co.kr", "idab.kr", "gaachi.co.kr",
  "sejongs.net", "jaa.co.kr", "nara.ne.kr", "hightechmember.com",
  // 업계 협회
  "kapanet.or.kr", "kareit.or.kr", "koda.or.kr",
  // 프롭테크 (부동산이 주업)
  "zigbang.com", "hogangnono.com", "station3.co.kr", "disco.re", "ytp.co.kr", "landbook.net", "nemoapp.kr",
  // 공공 (부동산이 주업인 기관)
  "lh.or.kr", "i-sh.co.kr", "gh.or.kr", "reb.or.kr", "khug.or.kr", "bmc.busan.kr", "dudc.or.kr", "dcco.kr",
  "umca.co.kr", "gndc.co.kr", "cbdc.co.kr", "jndc.co.kr",
];

// 인증번호를 보낼 주소는 평범한 ASCII 주소만 받아요 (쉼표·꺾쇠·따옴표로 받는 사람을 끼워 넣지 못하게)
export function isPlainEmail(email: string): boolean {
  return /^[a-z0-9._%+-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email);
}

export function isRealtyEmailDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase().replace(/\.$/, "");
  return REALTY_EMAIL_DOMAINS.some((x) => d === x || d.endsWith("." + x));
}
