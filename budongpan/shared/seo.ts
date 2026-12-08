// 페이지별 검색·공유 제목과 설명. 서버(처음 여는 HTML)와 화면(페이지 이동 때 탭 제목)이 같이 씁니다.
import { PROMO } from "./constants";

export const SITE_NAME = "부동판";
export const DEFAULT_TITLE = "부동판 · 부동산 업계 이야기, 익명으로 솔직하게";
export const DEFAULT_DESC =
  "중개·시행·자산운용·신탁·PM 등 부동산 업계 사람이 재직을 확인하고 이름 없이 이야기하는 커뮤니티예요. 건물주·임차인은 공실·임대료·권리금 고민을 익명으로 물어볼 수 있어요.";

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export type Meta = { title: string; desc: string };

// 1단계(업계 익명 커뮤니티)에서 닫아 둔 지도·매물 화면 (MARKET_OPEN)
export const MARKET_PATH = /^\/(map|sell|event|listings)(\/|$)/;
export const MARKET_CLOSED_META: Meta = { title: "지도·매물 준비 중 | 부동판", desc: DEFAULT_DESC };

// 주소만으로 정할 수 있는 페이지. 매물·라운지 글처럼 DB를 봐야 하는 페이지는 서버가 따로 채워요.
export function staticMeta(path: string, opts: { market?: boolean } = {}): Meta | null {
  const p = path.replace(/\/+$/, "") || "/";
  if (!opts.market && MARKET_PATH.test(p)) return MARKET_CLOSED_META;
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
        desc: "중개사는 중개사무소 등록 인증을 마치면 매물이 바로 지도에 올라가요. 건물주는 등기부등본으로 소유를 확인하고 운영자 검수를 거쳐 공개돼요. 지금은 등록 무료예요.",
      };
    case "/event":
      return {
        title: `얼리버드 · 유료 전환 후 ${PROMO.earlyBirdFreeMonths}개월 100% 할인 | 부동판`,
        desc: `${PROMO.start.replace(/-/g, ".")} ~ ${PROMO.end.replace(/-/g, ".")} 동안 매물을 올린 중개사·건물주는 유료로 바뀐 뒤 ${PROMO.earlyBirdFreeMonths}개월 100% 할인돼요. 지금은 등록 무료예요.`,
      };
    case "/lounge":
      return {
        title: "커뮤니티 · 토픽, 건물주·임차인 모임, 업계 라운지 | 부동판",
        desc: "누구나 읽는 토픽(자유·시장·연봉·이직)과 건물주·임차인 모임, 업계 인증한 사람만 들어가는 업계 라운지(업종·연차만 표시), 실시간 채팅방이 있어요. 가입하면 이름 없이 글을 써요.",
      };
    case "/login":
      return { title: "로그인 | 부동판", desc: DEFAULT_DESC };
    case "/signup":
      return { title: "가입하기 | 부동판", desc: "카카오·구글이나 이메일로 1분이면 가입해요. 가입하면 이름 없이 글과 댓글을 쓰고, 재직을 확인받으면 업계 라운지에 들어가요." };
    case "/legal/terms":
      return { title: "이용약관 | 부동판", desc: "부동판 이용약관" };
    case "/legal/privacy":
      return { title: "개인정보 처리방침 | 부동판", desc: "부동판 개인정보 처리방침" };
    case "/legal/policy":
      return { title: "운영정책 | 부동판", desc: "부동판 운영정책: 게시물 신고와 임시조치 절차" };
  }
  return null;
}

// 설명 한 줄로 자르기 (검색 결과에 보이는 길이)
export function clip(s: string, n = 150) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}
