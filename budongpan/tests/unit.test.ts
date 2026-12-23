// 서버 로직 단위 점검: npm run test:unit
import { jibunMatches, parseDealsXml } from "../worker/routes/deals";
import { numberAreas, pickArea } from "../worker/routes/lounge";
import { areaMeta } from "../worker/seo";
import { validBizNo } from "../worker/routes/verify";
import { findNameMentions } from "../shared/names";
import { normalizeSource, sourceLabel } from "../shared/source";
import { b64u, encryptPayload, unb64u, validEndpoint } from "../worker/lib/push";
import { adminEmails, roleFor } from "../worker/lib/auth";
import { AREA_POSTS, FIRST_POSTS, HOT_POSTS } from "../src/pages/firstPosts";
import { detectInApp } from "../src/inapp";
import { DEFAULT_DESC, staticMeta } from "../shared/seo";
import { REALTY_EMAIL_DOMAINS, isPlainEmail, isRealtyEmailDomain } from "../shared/realtyDomains";
import { Hono } from "hono";
import { MARKET_API, marketGate } from "../worker/lib/market";
import { FREE_EMAIL_DOMAINS, LOUNGES, NOTICE_TAG, areaFromAddress, boardTags, isAskTag, isExclusive, isIndustryBoard, kstToday, mentionsExclusive, priceList, promoDaysLeft, promoPhase } from "../shared/constants";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(ok ? "✓" : "✗", name, ok ? "" : `\n    got ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);
};

// 주소 → 동네 이름 (매물 상세의 '이 동네 이야기')
eq("성수동2가 → 성수동", areaFromAddress("서울특별시 성동구 성수동2가 289-10"), "성수동");
eq("상도1동 → 상도동", areaFromAddress("서울 동작구 상도1동 123"), "상도동");
eq("을지로3가 → 을지로", areaFromAddress("서울 중구 을지로3가 5"), "을지로");
eq("역삼동 그대로", areaFromAddress("서울 강남구 역삼동 7**"), "역삼동");
eq("동 없는 도로명 주소", areaFromAddress("서울 강남구 테헤란로 152"), null);
eq("빈 주소", areaFromAddress(""), null);
// 동네 숫자
{
  const d = { asOf: "2026-12-22", months: ["202601"], shareOut: true, rentLabel: "", areas: { 성수동: [{ gu: "성동구", n: 3, land: 1, recent: [], rent: [] }] } };
  eq("성수·성수동2가로 찾아도 성수동 숫자", ["성수", "성수동2가"].map((a) => pickArea(d, a)?.items[0].gu), ["성동구", "성동구"]);
  eq("없는 동네·상속 속성은 숫자 없음", [pickArea(d, "없는동"), pickArea(d, "constructor")], [null, null]);
  const rent = [{ name: "뚝섬", mid: { vac: 4.4, rent: 72 } }];
  const full = { ...d, rentLabel: "2026년 3분기", months: ["202601", "202612"], areas: { ...d.areas, 신사동: [{ gu: "강남구", n: 47, land: 18382, recent: [], rent }], 필동: [{ gu: "중구", n: 2, land: null, recent: [], rent }] } };
  eq("검색에 올릴 동네: 매매 3건 이상 + 공실률", numberAreas(full), ["신사동"]);
  eq("다른 도시의 같은 동 이름에는 서울 숫자를 붙이지 않음", ["부산 신사동", "강남구 신사동", "서울 신사동", "신사동 가로수길"].map((a) => pickArea(full, a)?.area ?? null), [null, "신사동", "신사동", "신사동"]);
  const m = areaMeta("신사동", pickArea(full, "신사동"));
  eq("동네 검색 제목·설명에 숫자", [m.title.split(" | ")[0], m.desc], ["신사동 이야기 · 건물 실거래·상권 공실률", "서울 강남구 신사동 건물주·임차인·이웃 이야기와 숫자를 모았어요. 상업·업무용 건물 매매 47건(국토교통부 신고, 2026년 1월~2026년 12월 계약분), 대지 3.3㎡당 매매가 중간값 1억 8,382만. 뚝섬 상권 중대형 상가 공실률 4.4%(한국부동산원 2026년 3분기)."]);
  full.areas.신사동[0].rent = [...rent, { name: "압구정", mid: { vac: 17.6, rent: 80 } }];
  eq("상권이 여럿이면 공실률은 범위로", areaMeta("신사동", pickArea(full, "신사동")).desc.includes("주변 상권 중대형 상가 공실률 4.4~17.6%("), true);
  eq("매매 3건 미만은 숫자 없는 제목", areaMeta("필동", pickArea(full, "필동")).title.includes("실거래"), false);
  eq("숫자 없는 동네 제목", areaMeta("해운대동", null).title.startsWith("해운대동 이야기"), true);
}
// 게시판 말머리
eq("게시판 id 중복 없음", new Set(LOUNGES.map((l) => l.id)).size, LOUNGES.length);
eq("공동중개 말머리", boardTags("coop").includes("손님 찾아요"), true);
eq("토픽 말머리", boardTags("free"), ["잡담", "질문", "정보", "사례", "후기"]);
eq("질문은 채택 가능", [isAskTag("질문"), isAskTag("매수 검토"), isAskTag("잡담"), isAskTag(null)], [true, true, false, false]);
// 운영팀 첫 글 초안: 게시판마다 하나, 말머리 맞고, 실명 경고에 걸리지 않음
eq("첫 글이 모든 게시판에 하나씩", FIRST_POSTS.map((p) => p.lounge).sort(), LOUNGES.map((l) => l.id).sort());
eq("첫 글 말머리", FIRST_POSTS.filter((p) => p.tag !== NOTICE_TAG && !boardTags(p.lounge).includes(p.tag)).map((p) => p.lounge), []);
eq("첫 글 제목 80자 이내", FIRST_POSTS.filter((p) => p.title.length > 80).map((p) => p.lounge), []);
eq("뜨는 이야기 후보 10개, 게시판·말머리 맞음", [HOT_POSTS.length, HOT_POSTS.filter((p) => !LOUNGES.some((l) => l.id === p.lounge) || isIndustryBoard(p.lounge) || !boardTags(p.lounge).includes(p.tag)).map((p) => p.title)], [10, []]);
eq("뜨는 이야기 후보: 운영팀 표기·제목 길이·실명 경고 없음·제목 겹침 없음", HOT_POSTS.filter((p) => !p.body.startsWith("부동판 운영팀이에요.") || p.title.length > 80 || findNameMentions(p.title + "\n" + p.body).length || FIRST_POSTS.some((f) => f.title === p.title)).map((p) => p.title), []);
eq("동네별 첫 질문 8개: 게시판·말머리·동네 이름·운영팀 표기·실명 경고·제목 겹침", [AREA_POSTS.length, new Set(AREA_POSTS.map((p) => p.area)).size, AREA_POSTS.filter((p) => isIndustryBoard(p.lounge) || !boardTags(p.lounge).includes(p.tag) || !p.area || !p.title.includes(p.area) || p.title.length > 80 || !p.body.startsWith("부동판 운영팀이에요.") || findNameMentions(p.title + "\n" + p.body).length || [...FIRST_POSTS, ...HOT_POSTS].some((f) => f.title === p.title)).map((p) => p.title)], [8, 8, []]);
eq("첫 글 실명 경고 없음", FIRST_POSTS.filter((p) => findNameMentions(p.title + "\n" + p.body).length).map((p) => [p.lounge, findNameMentions(p.title + "\n" + p.body)]), []);

// 국토부 상업업무용 매매 응답 형태 (영문 필드)
const xml = `<?xml version="1.0" encoding="UTF-8"?><response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header><body><items>
<item><buildYear>1997</buildYear><buildingAr>1820.5</buildingAr><buildingType>일반</buildingType><buildingUse>업무</buildingUse><cdealType> </cdealType><dealAmount>   98,000</dealAmount><dealDay>4</dealDay><dealMonth>10</dealMonth><dealYear>2026</dealYear><floor> </floor><jibun>7**</jibun><landUse>일반상업</landUse><plottageAr>412.1</plottageAr><sggCd>11680</sggCd><umdNm>역삼동</umdNm></item>
<item><buildYear>2001</buildYear><buildingAr>310</buildingAr><buildingType>일반</buildingType><buildingUse>제1종근린생활</buildingUse><cdealType>O</cdealType><dealAmount>25,500</dealAmount><dealDay>9</dealDay><dealMonth>9</dealMonth><dealYear>2026</dealYear><jibun>1**</jibun><landUse>제2종일반주거</landUse><plottageAr>132.2</plottageAr><umdNm>역삼동</umdNm></item>
</items><numOfRows>1000</numOfRows><pageNo>1</pageNo><totalCount>2</totalCount></body></response>`;
const d = parseDealsXml(xml);
eq("해제 거래는 빼고 1건", d.length, 1);
eq("금액·날짜·면적", [d[0].amount, d[0].date, d[0].landArea, d[0].dong, d[0].jibun], [98000, "2026-10-04", 412.1, "역삼동", "7**"]);
// 한글 필드(구버전)
const old = `<response><header><resultCode>00</resultCode></header><body><items><item><거래금액>12,000</거래금액><년>2025</년><월>1</월><일>2</일><법정동>명동2가</법정동><지번>3*</지번></item></items></body></response>`;
eq("구버전 한글 필드", parseDealsXml(old).map((x) => [x.amount, x.dong, x.date]), [[12000, "명동2가", "2025-01-02"]]);
let err = "";
try { parseDealsXml("<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>"); } catch (e) { err = (e as Error).message; }
eq("게이트웨이 오류는 0건이 아니라 오류", err.startsWith("실거래 API 오류"), true);

eq("7** ↔ 737", jibunMatches("7**", 737, 0), true);
eq("7** ↔ 1737 아님", jibunMatches("7**", 1737, 0), false);
eq("7** ↔ 81 아님", jibunMatches("7**", 81, 0), false);
eq("73*-1 ↔ 735-1", jibunMatches("73*-1", 735, 1), true);
eq("73*-1 ↔ 735-2 아님", jibunMatches("73*-1", 735, 2), false);
eq("빈 지번", jibunMatches("", 737, 0), false);

eq("사업자번호 체크섬 통과", validBizNo("220-81-62517"), "220-81-62517");
eq("사업자번호 틀림", validBizNo("123-45-67890"), null);

eq("회사·사람 이름 경고", findNameMentions("젠스타메이트 김철수 팀장 말로는").map((h) => h.kind), ["company", "person"]);
eq("앱 안 브라우저 알아보기", [
  detectInApp("Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 KAKAOTALK 10.4.5")?.app,
  detectInApp("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 330.0.0")?.app,
  detectInApp("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Barcelona 330.0")?.app,
  detectInApp("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/120 Mobile Safari/537.36")?.app,
  detectInApp("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"),
  detectInApp("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1"),
], ["kakao", "instagram", "threads", "webview", null, null]);
eq("'공인중개사'는 사람 이름이 아님", findNameMentions("공인중개사 합격 후 첫 1년, 공인 중개사 시험").length, 0);
eq("평범한 문장은 경고 없음", findNameMentions("요즘 매수 문의가 많이 줄었어요").length, 0);

// 운영자 이메일 시크릿에 군더더기가 있어도 알아봄
eq("운영자 이메일: 따옴표·빈칸·대문자", adminEmails(' "Boss@Example.com" \n'), ["boss@example.com"]);
eq("운영자 이메일: 이름=값, 이름 <메일>", adminEmails("ADMIN_EMAILS=a@b.com; 운영 <c@d.co.kr>"), ["a@b.com", "c@d.co.kr"]);
eq("운영자 이메일: 전각 @", adminEmails("boss＠example.com"), ["boss@example.com"]);
eq("운영자 판단", [roleFor({ ADMIN_EMAILS: "a@b.com" }, "A@B.com"), roleFor({ ADMIN_EMAILS: "a@b.com" }, "x@b.com"), roleFor({}, "a@b.com")], ["admin", "user", "user"]);

// 오픈 이벤트 기간 (한국 날짜, 끝 날짜 포함)
eq("이벤트 전·중·후", [promoPhase("2026-12-06"), promoPhase("2026-12-07"), promoPhase("2027-02-28"), promoPhase("2027-03-01")], ["before", "on", "on", "after"]);
eq("남은 날", [promoDaysLeft("2027-02-28"), promoDaysLeft("2027-02-27"), promoDaysLeft("2026-12-07")], [0, 1, 83]);
eq("한국 날짜: UTC 15시는 다음 날", kstToday(Date.parse("2026-12-14T15:00:00Z")), "2026-12-15");

// 가입 경로: 링크 값 > 들어온 사이트 > 직접, 이상한 글자는 걸러요
eq("링크 값", normalizeSource({ s: "Shorts", c: "1208", r: "www.google.com" }), { source: "shorts", campaign: "1208" });
eq("들어온 사이트", normalizeSource({ r: "m.search.naver.com" }), { source: "ref:search.naver.com", campaign: "" });
eq("없으면 직접", [normalizeSource(undefined), normalizeSource("x"), normalizeSource({ s: "<>" })].map((x) => x.source), ["direct", "direct", "direct"]);
eq("길이 제한", normalizeSource({ s: "a".repeat(99) }).source.length, 30);
eq("경로 이름", [sourceLabel("shorts"), sourceLabel("ref:google.co.kr"), sourceLabel("ref:search.naver.com"), sourceLabel("ref:example.org"), sourceLabel("direct"), sourceLabel("newthing")],
  ["유튜브 쇼츠", "구글 검색 (링크 없이)", "네이버 (링크 없이)", "example.org", "직접 방문·알 수 없음", "newthing"]);

// 웹 푸시 암호화: RFC 8291 5장 예시와 바이트까지 같아야 해요
{
  const out = await encryptPayload(new TextEncoder().encode("When I grow up, I want to be a watermelon"),
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
    { asPublic: unb64u("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"), asPrivate: unb64u("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), salt: unb64u("DGv6ra1nlYgDCS1FRnbzlw") });
  eq("푸시 암호화 RFC 8291 예시", b64u(out), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
}
eq("푸시 주소: 알려진 서비스만", [validEndpoint("https://fcm.googleapis.com/fcm/send/abc"), validEndpoint("https://web.push.apple.com/QK"), validEndpoint("https://evil.example.com/x"), validEndpoint("http://fcm.googleapis.com/x"), validEndpoint(5)].map((x) => !!x), [true, true, false, false, false]);
eq("앱 경로 이름", [sourceLabel("pwa"), sourceLabel("android")], ["홈 화면 앱", "안드로이드 앱"]);

// '전속' 문구: 확인받지 않은 전속 표시는 막고, 전속력·충전 속도 같은 말은 통과
{
  const hit = ["전속 역삼 빌딩", "전 속 매물", "전.속", "전-속", "전\u200B속", "전\u3164속", "專屬 매물", "전속중개"];
  const pass = ["전속력으로 달려요", "충전 속도 빠른 충전소 부지", "상권 발전 속도", "전 속초 인근", "일반 매물"];
  eq("'전속' 잡기", hit.map((t) => mentionsExclusive(t)), hit.map(() => true));
  eq("'전속' 아닌 말", pass.map((t) => mentionsExclusive(t)), pass.map(() => false));
  eq("제목·설명 중 하나라도", [mentionsExclusive("역삼 빌딩", "전속 매물입니다"), mentionsExclusive(null, undefined)], [true, false]);
  eq("전속 기간", [isExclusive("2026-12-31", "2026-12-08"), isExclusive("2026-12-08", "2026-12-08"), isExclusive("2026-12-07", "2026-12-08"), isExclusive(null, "2026-12-08")], [true, true, false, false]);
  eq("요금 문구 (같은 가격)", priceList(), "중개사·건물주 모두 2,900원");
}

// 1단계(업계 익명 커뮤니티): 지도·매물을 닫아 두면 그 화면 제목도 '준비 중' (MARKET_OPEN)
{
  const closed = ["/map", "/sell", "/event", "/listings/3", "/listings/new"].map((p) => staticMeta(p)?.title);
  eq("닫힌 지도·매물 화면 제목", closed, closed.map(() => "지도·매물 준비 중 | 부동판"));
  eq("연 뒤에는 원래 제목", staticMeta("/map", { market: true })?.title.startsWith("토지·건물 지도"), true);
  eq("커뮤니티 화면은 그대로", staticMeta("/lounge")?.title.startsWith("커뮤니티"), true);
  eq("기본 설명에 지도·매물 없음", /지도|매물/.test(DEFAULT_DESC), false);
}

// 업계 인증: 부동산 회사 메일만 바로 인증 (shared/realtyDomains.ts)
{
  const d = REALTY_EMAIL_DOMAINS[0];
  eq("부동산 회사 도메인 목록이 있음", REALTY_EMAIL_DOMAINS.length >= 30, true);
  eq("목록 중복 없음", new Set(REALTY_EMAIL_DOMAINS).size, REALTY_EMAIL_DOMAINS.length);
  eq("목록은 소문자 도메인만", REALTY_EMAIL_DOMAINS.every((x) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x)), true);
  eq("개인 메일은 목록에 없음", REALTY_EMAIL_DOMAINS.some((x) => FREE_EMAIL_DOMAINS.includes(x)), false);
  eq("부동산 회사 도메인·하위 도메인은 통과", [isRealtyEmailDomain(d), isRealtyEmailDomain("kr." + d), isRealtyEmailDomain(d.toUpperCase())], [true, true, true]);
  const tricks = ["me@attacker.com,x.cbre.com", "me@attacker.com;x.cbre.com", "<me@attacker.com>.cbre.com", '"me@attacker.com"x.cbre.com', "me@attacker.com%x.cbre.com", "me @cbre.com", "me@ｃｂｒｅ.com"];
  eq("받는 사람을 끼워 넣는 주소는 형식에서 막힘", tricks.map(isPlainEmail), tricks.map(() => false));
  eq("평범한 주소는 통과", [isPlainEmail("kim.ap@haemin.net"), isPlainEmail("a_b+1@kr.cbre.com")], [true, true]);
  eq("비슷한 다른 도메인은 막힘", [isRealtyEmailDomain("x" + d), isRealtyEmailDomain(d + ".evil.com"), isRealtyEmailDomain("samplecompany.co.kr")], [false, false, false]);
}

// 지도·매물 API 문: 닫혀 있으면 404, 운영자는 읽기만 통과, 열면 모두 통과 (worker/lib/market.ts)
{
  const mk = (role: string | null) => {
    const app = new Hono<any>().basePath("/api");
    app.use("*", async (c, next) => { if (role) c.set("user", { role }); await next(); });
    for (const p of MARKET_API) { app.use(p, marketGate); app.use(`${p}/*`, marketGate); }
    for (const p of MARKET_API) app.all(`${p}/*`, (c) => c.text("ok"));
    app.get("/lounge", (c) => c.text("ok"));
    return app;
  };
  const st = async (app: Hono<any>, url: string, method: string, open: string) => (await app.request(url, { method }, { MARKET_OPEN: open })).status;
  const guest = mk(null), admin = mk("admin");
  const urls = ["/api/listings", "/api/listings/3", "/api/parcel/info", "/api/deals", "/api/geocode"];
  eq("닫힘: 매물 API 404", await Promise.all(urls.map((u) => st(guest, u, "GET", "0"))), urls.map(() => 404));
  eq("닫힘: 커뮤니티는 그대로", await st(guest, "/api/lounge", "GET", "0"), 200);
  eq("닫힘: 운영자 읽기 통과, 쓰기는 막힘", [await st(admin, "/api/listings/3", "GET", "0"), await st(admin, "/api/listings", "POST", "0")], [200, 404]);
  eq("열림: 모두 통과", await Promise.all(urls.map((u) => st(guest, u, "GET", "1"))), urls.map(() => 200));
}

console.log(fail ? `\n실패 ${fail}개` : "\n모두 통과");
process.exit(fail ? 1 : 0);
