// 매물 내놓기: 건물주(소유자 직접)와 중개사, 두 길을 한 화면에서 안내
import { Link } from "react-router-dom";
import { PROMO, promoPhase, won } from "../../shared/constants";
import { useAuth } from "../auth";
import { PromoBanner, md } from "../components/PromoBanner";

const FAQ: [string, string][] = [
  ["정말 무료인가요?", `지금은 무료예요. 오픈 이벤트(${md(PROMO.start)}~${md(PROMO.end)})가 끝나면 매물 1건 단위 월 요금으로 바뀔 예정이에요(중개사 매물 ${won(PROMO.brokerPrice)}, 건물주 직접 매물 ${won(PROMO.ownerPrice)}). 거래 수수료는 받지 않아요. 이벤트 기간에 매물을 올리면 유료 전환 뒤 ${PROMO.earlyBirdFreeMonths}개월은 100% 할인돼요. 유료 전환일은 최소 14일 전(건물주 매물은 30일 전)에 알려 드리고, 결제 수단을 직접 등록하지 않으면 요금이 나가지 않아요.`],
  ["부동판이 거래를 중개하나요?", "아니요. 부동판은 매물 정보와 공공데이터를 보여 주는 곳이고, 거래를 중개하거나 보증하지 않아요. 문의는 매물을 올린 분에게 바로 전달돼요."],
  ["건물주가 직접 올려도 되나요?", "본인 소유 부동산을 직접 내놓는 건 중개가 아니라서 할 수 있어요. 다만 다른 사람의 부동산을 대신 올리거나 소개비를 받고 올리면 안 돼요. 그래서 등기부등본으로 소유자를 확인하고, 올린 매물도 인증한 부동산과 같은지 운영자가 확인한 뒤 공개해요."],
  ["건물주 연락처가 공개되나요?", "아니요. 이름·연락처는 공개하지 않아요. 매수 희망자가 남긴 문의는 내 정보의 문의함으로 들어오고, 연락은 직접 하시면 돼요."],
  ["중개사 매물은 왜 바로 공개되나요?", "중개사 인증 때 중개사무소 등록번호·사업자등록번호와 등록증을 확인했고, 공인중개사법에 따라 사무소 정보가 매물에 함께 표시되기 때문이에요. 허위 매물로 신고되면 운영자가 확인한 뒤 가려요."],
  ["어떤 매물이 잘 맞나요?", "빌딩·상가·상가주택·근린생활시설·토지, 호스텔·게스트하우스 같은 숙박 매물이요. 매수를 알아보는 분들이 지도에서 용도지역·공시지가·건축물대장·주변 실거래가를 함께 보고 문의해요."],
];

export default function Sell() {
  const { me } = useAuth();
  const ownerHref = me?.owner ? "/listings/new" : me ? "/verify?type=owner" : "/signup?next=%2Fverify%3Ftype%3Downer";
  const brokerHref = me?.broker ? "/listings/new" : me ? "/verify?type=broker" : "/signup?next=%2Fverify%3Ftype%3Dbroker";
  return (
    <main className="page mid">
      <section className="sell-hero">
        <span className="eyebrow">{promoPhase() === "after" ? "매물 등록·문의" : "지금은 등록·문의 모두 무료"}</span>
        <h1 style={{ marginTop: 16 }}>건물·토지,<br />부동판에 내놓으세요</h1>
        <p>사려는 분들이 필지 정보와 실거래가를 보면서 매물을 찾아요.</p>
      </section>

      <div style={{ marginBottom: 16 }}><PromoBanner /></div>
      <div className="paths">
        <section className="path">
          <span className="who" style={{ color: "#04794e" }}>건물주 · 소유자</span>
          <h2>중개사 없이 직접 내놓기</h2>
          <ol className="steps">
            <li><span>가입하기<small>1분이면 끝나요</small></span></li>
            <li><span>건물주 인증<small>등기사항전부증명서(등기부등본, 발급 1개월 이내)를 올려요. 확인이 끝나면 서류는 바로 지워요</small></span></li>
            <li><span>매물 올리기<small>운영자가 인증한 부동산과 같은지 확인한 뒤 공개해요 (보통 하루 안)</small></span></li>
          </ol>
          <div className="perks">{promoPhase() !== "after" && <Link className="badge brand" to="/event">얼리버드 {PROMO.earlyBirdFreeMonths}개월 100% 할인</Link>}<span className="badge green">거래 수수료 없음</span><span className="badge">연락처 비공개</span><span className="badge">문의함으로 받기</span></div>
          <Link className="btn primary lg block" to={ownerHref}>{me?.owner ? "매물 올리기" : "건물주로 시작하기"}</Link>
        </section>

        <section className="path">
          <span className="who" style={{ color: "var(--brand-ink)" }}>개업공인중개사</span>
          <h2>{promoPhase() === "after" ? "중개 매물 올리기" : "중개 매물 무료로 올리기"}</h2>
          <ol className="steps">
            <li><span>가입하기<small>1분이면 끝나요</small></span></li>
            <li><span>중개사 인증<small>중개사무소 등록번호·사업자등록번호와 등록증 사진을 올리면 운영자가 확인해요</small></span></li>
            <li><span>매물 올리기<small>인증한 뒤에는 바로 지도에 공개돼요. 조회·전화·문의 성과 리포트도 볼 수 있어요</small></span></li>
          </ol>
          <div className="perks">{promoPhase() !== "after" && <Link className="badge brand" to="/event">얼리버드 {PROMO.earlyBirdFreeMonths}개월 100% 할인</Link>}<span className="badge">바로 공개</span><span className="badge">전화·문의 연결</span><span className="badge">30일 성과 리포트</span></div>
          <Link className="btn brand lg block" to={brokerHref}>{me?.broker ? "매물 올리기" : "중개사로 시작하기"}</Link>
        </section>
      </div>

      <section className="faq">
        <div className="sec-head"><h2>자주 묻는 질문</h2></div>
        {FAQ.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
    </main>
  );
}
