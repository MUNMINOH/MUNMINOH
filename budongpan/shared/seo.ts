// 페이지별 검색·공유 제목과 설명. 서버(처음 여는 HTML)와 화면(페이지 이동 때 탭 제목)이 같이 씁니다.
import { PROMO } from "./constants";

export const SITE_NAME = "부동판";
export const DEFAULT_TITLE = "부동판 · 빌딩·토지 매물 지도와 부동산 업계 커뮤니티";
export const DEFAULT_DESC =
  "인증한 중개사 매물과 건물주 직거래 매물을 지도에서. 필지를 누르면 용도지역·공시지가·건축물대장·실거래가가 나와요. 숙박 매물관, 부동산 업계 익명 라운지, 건물주·임차인 모임까지.";

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export type Meta = { title: string; desc: string };

// 주소만으로 정할 수 있는 페이지. 매물·라운지 글처럼 DB를 봐야 하는 페이지는 서버가 따로 채워요.
export function staticMeta(path: string): Meta | null {
  const p = path.replace(/\/+$/, "") || "/";
  switch (p) {
    case "/":
      return { title: DEFAULT_TITLE, desc: DEFAULT_DESC };
    case "/map":
      return {
        title: "토지·건물 지도 · 필지 정보와 실거래가 | 부동판",
        desc: "지도에서 필지를 누르면 용도지역·지목·공시지가·건축물대장·같은 동네 상업용 건물 실거래가가 나와요. 근처 빌딩·상가 매물도 같이 보여요.",
      };
    case "/sell":
      return {
        title: "내 건물 내놓기 · 매물 등록 | 부동판",
        desc: "건물주는 등기부등본으로, 중개사는 등록번호로 인증하면 토지·건물 매물을 지도에 바로 올릴 수 있어요. 건물주 매물은 무료, 수수료 없음.",
      };
    case "/event":
      return {
        title: `오픈 이벤트 · ${md(PROMO.end)}까지 중개사 매물 등록 무료 | 부동판`,
        desc: `${PROMO.start.replace(/-/g, ".")} ~ ${PROMO.end.replace(/-/g, ".")} 동안 매물을 올린 중개사님은 유료 전환 뒤에도 ${PROMO.earlyBirdFreeMonths}개월 무료. 건물주 매물은 계속 무료예요.`,
      };
    case "/lounge":
      return {
        title: "커뮤니티 · 부동산 업계 블라인드 라운지와 건물주·임차인 모임 | 부동판",
        desc: "업계 인증한 사람만 쓰는 익명 라운지(업종·연차만 표시)와, 건물주·임대인·임차인 누구나 역할만 보이게 이야기하는 동네별 모임이에요.",
      };
    case "/login":
      return { title: "로그인 | 부동판", desc: DEFAULT_DESC };
    case "/signup":
      return { title: "가입하기 | 부동판", desc: "카카오나 이메일로 1분이면 가입해요. 필지 정보·실거래가를 제한 없이 보고 관심 매물을 모아 볼 수 있어요." };
    case "/legal/terms":
      return { title: "이용약관 | 부동판", desc: "부동판 이용약관" };
    case "/legal/privacy":
      return { title: "개인정보 처리방침 | 부동판", desc: "부동판 개인정보 처리방침" };
    case "/legal/policy":
      return { title: "운영정책 | 부동판", desc: "부동판 운영정책: 게시물·매물 신고와 임시조치 절차" };
  }
  return null;
}

// 설명 한 줄로 자르기 (검색 결과에 보이는 길이)
export function clip(s: string, n = 150) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}
