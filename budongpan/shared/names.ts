// 실명 거론 경고: 글에 특정 회사·개인 이름이 들어 있으면 올리기 전에 경고합니다.
// 막지는 않고, 글쓴이가 확인하고 올리게 합니다. 서버도 같은 검사를 해서 확인 없이 올리면 되돌려 보냅니다.

// 업계에서 자주 거론되는 회사 이름. 늘려 가면 됩니다.
export const WATCH_COMPANIES = [
  "젠스타메이트", "메이트플러스", "교보리얼코", "신영에셋", "신영", "쿠시먼", "CBRE", "JLL", "세빌스", "컬리어스", "나이트프랭크",
  "알스퍼트", "빌사남", "빌딩로드", "원빌딩", "리맥스", "에이트빌딩", "부동산플래닛", "밸류맵", "디스코",
  "이지스", "마스턴", "코람코", "KB자산운용", "미래에셋", "한화자산운용", "삼성SRA", "신한리츠", "제이알",
  "한국토지신탁", "한국자산신탁", "KB부동산신탁", "하나자산신탁", "대신자산신탁", "코리아신탁", "무궁화신탁", "교보자산신탁",
  "HDC", "디벨로퍼", "엠디엠", "MDM", "DS네트웍스", "신세계프라퍼티", "롯데자산개발",
];

const TITLES = "대표|이사|상무|전무|부사장|사장|회장|본부장|센터장|팀장|실장|부장|차장|과장|대리|주임|사원|소장|원장|님|씨|중개사|컨설턴트|매니저";
const SURNAMES = "김|이|박|최|정|강|조|윤|장|임|한|오|서|신|권|황|안|송|류|유|전|홍|고|문|양|손|배|백|허|남|심|노|하|곽|성|차|주|우|구|민|진|나|지|엄|채|원|천|방|공|현|함|변|염|여|추|도|소|석|선|설|마|길|연|위|표|명|기|반|라|왕|금|옥|육|인|맹|제|모|탁|국|어|은|편|용";

// "김철수 대표", "박OO 팀장", "이모 실장" 같은 형태
const PERSON_RE = new RegExp(`(?:^|[^가-힣])((?:${SURNAMES})(?:[가-힣]{1,2}|[OoＯ○◯*xX]{1,2}|모)\\s?(?:${TITLES}))`, "g");

// 성씨+이름+직함 꼴이지만 사람 이름이 아닌 흔한 말
const NOT_NAMES = new Set(["공인중개사"]);

export type NameHit = { kind: "company" | "person"; text: string };

export function findNameMentions(text: string): NameHit[] {
  const hits: NameHit[] = [];
  const seen = new Set<string>();
  const lower = text.toLowerCase();
  for (const c of WATCH_COMPANIES) {
    if (lower.includes(c.toLowerCase()) && !seen.has(c)) {
      seen.add(c);
      hits.push({ kind: "company", text: c });
    }
  }
  for (const m of text.matchAll(PERSON_RE)) {
    const t = m[1].trim();
    if (NOT_NAMES.has(t.replace(/\s/g, ""))) continue;
    if (!seen.has(t)) {
      seen.add(t);
      hits.push({ kind: "person", text: t });
    }
  }
  return hits;
}
