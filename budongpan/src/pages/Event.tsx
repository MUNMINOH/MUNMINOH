// 오픈 기념 이벤트 안내
import { Link } from "react-router-dom";
import { PROMO, earlyBirdSaving, promoDaysLeft, promoPhase, won } from "../../shared/constants";
import { useAuth } from "../auth";
import { PriceRow, md } from "../components/PromoBanner";
import { BUSINESS } from "../site";

export default function Event() {
  const { me } = useAuth();
  const phase = promoPhase();
  const period = `${PROMO.start.replace(/-/g, ".")} ~ ${PROMO.end.replace(/-/g, ".")}`;
  const ownerCta = me?.owner ? "/listings/new" : me ? "/verify?type=owner" : "/signup?next=%2Fverify%3Ftype%3Downer";
  const cta = me?.broker ? "/listings/new" : me ? "/verify?type=broker" : "/signup?next=%2Fverify%3Ftype%3Dbroker";
  return (
    <main className="page mid">
      <section className="sell-hero">
        <span className="eyebrow">
          {phase === "before" ? `${md(PROMO.start)} 시작` : phase === "on" ? (promoDaysLeft() === 0 ? "오늘 마감" : `마감까지 D-${promoDaysLeft()}`) : "이벤트가 끝났어요"}
        </span>
        <h1 style={{ marginTop: 16 }}>오픈 기념 얼리버드<br /><span style={{ color: "var(--brand)" }}>유료 전환 후 {PROMO.earlyBirdFreeMonths}개월 100% 할인</span></h1>
        <p>{period} 동안 매물을 1건 이상 올리면, 유료로 바뀐 뒤에도 {PROMO.earlyBirdFreeMonths}개월은 0원이에요. 지금은 등록 자체가 무료예요.</p>
        <div className="eb-hero-prices">
          <PriceRow who="중개사 매물" price={PROMO.brokerPrice} />
          <PriceRow who="건물주 직접 매물" price={PROMO.ownerPrice} />
          <p className="eb-save">매물 1건당 중개사 <b>{won(earlyBirdSaving(PROMO.brokerPrice))}</b>, 건물주 <b>{won(earlyBirdSaving(PROMO.ownerPrice))}</b> 아껴요</p>
        </div>
      </section>

      <div className="paths">
        <section className="path">
          <span className="who" style={{ color: "var(--brand-ink)" }}>개업공인중개사</span>
          <h2>얼리버드 혜택</h2>
          <ol className="steps">
            <li><span>가입하고 중개사 인증<small>중개사무소 등록번호·사업자등록번호와 등록증 사진</small></span></li>
            <li><span>{period} 사이에 매물 1건 이상 올리기<small>인증이 끝난 계정으로 올린 매물만 해당돼요</small></span></li>
            <li><span>얼리버드 확정<small>내 정보에 "얼리버드" 표시가 생겨요. 유료 전환 뒤 {PROMO.earlyBirdFreeMonths}개월 100% 할인 (정상가 매물 1건 월 {won(PROMO.brokerPrice)})</small></span></li>
          </ol>
          {me?.earlyBird && me?.broker
            ? <div className="badge brand" style={{ alignSelf: "flex-start" }}>얼리버드 확정 · 유료 전환 뒤 {PROMO.earlyBirdFreeMonths}개월 100% 할인</div>
            : phase !== "after" && <Link className="btn brand lg block" to={cta}>{me?.broker ? "매물 올리기" : "중개사로 시작하기"}</Link>}
        </section>

        <section className="path">
          <span className="who" style={{ color: "#04794e" }}>건물주 · 소유자</span>
          <h2>얼리버드 혜택</h2>
          <ol className="steps">
            <li><span>가입하고 건물주 인증<small>등기사항전부증명서(발급 1개월 이내)로 소유자를 확인해요</small></span></li>
            <li><span>{period} 사이에 내 매물 1건 이상 올리기<small>운영자가 인증한 부동산과 같은지 확인한 뒤 공개해요</small></span></li>
            <li><span>공개 승인되면 얼리버드 확정<small>유료 전환 뒤 {PROMO.earlyBirdFreeMonths}개월 100% 할인 (정상가 매물 1건 월 {won(PROMO.ownerPrice)})</small></span></li>
          </ol>
          {me?.earlyBird && me?.owner
            ? <div className="badge green" style={{ alignSelf: "flex-start" }}>얼리버드 확정</div>
            : phase !== "after" && <Link className="btn primary lg block" to={ownerCta}>{me?.owner ? "내 매물 올리기" : "건물주로 시작하기"}</Link>}
        </section>
      </div>

      <section className="faq">
        <div className="sec-head"><h2>유의사항</h2></div>
        <ul className="small muted" style={{ lineHeight: 1.8, paddingLeft: 18, margin: 0 }}>
          <li>이벤트 기간: {period} (한국 시간, 마지막 날 23:59까지)</li>
          <li>대상: 기간 안에 인증을 마친 계정으로 매물을 1건 이상 올린 개업공인중개사와 건물주(소유자)</li>
          <li>정상가는 유료 전환 뒤 적용할 매물 1건 월 요금이에요: 중개사 매물 {won(PROMO.brokerPrice)}, 건물주 직접 매물 {won(PROMO.ownerPrice)}. 거래 수수료는 받지 않아요.</li>
          <li>정상가는 아직 받은 적 없는 요금으로, 유료 전환 뒤 얼리버드가 아닌 매물에 그대로 적용해요.</li>
          <li>건물주는 기간 안에 올린 매물이 운영자 검수를 거쳐 공개 승인되면 얼리버드가 확정돼요.</li>
          <li>할인은 유료 전환일부터 {PROMO.earlyBirdFreeMonths}개월 동안, 그 기간에 올려 두는 매물 전부에 적용돼요.</li>
          <li>이벤트가 끝난 뒤 매물 등록은 유료로 바뀔 예정이에요. 유료 전환일은 시작 최소 14일 전(건물주 매물은 30일 전)에 사이트와 메일로 알려 드려요.</li>
          <li>결제 수단을 직접 등록하지 않으면 요금이 자동으로 나가지 않아요.</li>
          <li>허위 매물이나 인증 정보 위반으로 이용이 제한되면 혜택도 없어져요.</li>
          <li>문의: <a className="link" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a></li>
        </ul>
      </section>
    </main>
  );
}
