// 오픈 기념 이벤트 안내
import { Link } from "react-router-dom";
import { PROMO, promoDaysLeft, promoPhase } from "../../shared/constants";
import { useAuth } from "../auth";
import { md } from "../components/PromoBanner";
import { BUSINESS } from "../site";

export default function Event() {
  const { me } = useAuth();
  const phase = promoPhase();
  const period = `${PROMO.start.replace(/-/g, ".")} ~ ${PROMO.end.replace(/-/g, ".")}`;
  const cta = me?.broker ? "/listings/new" : me ? "/verify?type=broker" : "/signup?next=%2Fverify%3Ftype%3Dbroker";
  return (
    <main className="page mid">
      <section className="sell-hero">
        <span className="eyebrow">
          {phase === "before" ? `${md(PROMO.start)} 시작` : phase === "on" ? (promoDaysLeft() === 0 ? "오늘 마감" : `마감까지 D-${promoDaysLeft()}`) : "이벤트가 끝났어요"}
        </span>
        <h1 style={{ marginTop: 16 }}>부동판 오픈 이벤트<br />중개사 매물 등록 무료</h1>
        <p>{period} 동안 매물을 올린 중개사님은 유료로 바뀐 뒤에도 {PROMO.earlyBirdFreeMonths}개월 동안 무료로 쓸 수 있어요.</p>
      </section>

      <div className="paths">
        <section className="path">
          <span className="who" style={{ color: "var(--brand-ink)" }}>개업공인중개사</span>
          <h2>얼리버드 혜택</h2>
          <ol className="steps">
            <li><span>가입하고 중개사 인증<small>중개사무소 등록번호·사업자등록번호와 등록증 사진</small></span></li>
            <li><span>{period} 사이에 매물 1건 이상 올리기<small>인증이 끝난 계정으로 올린 매물만 해당돼요</small></span></li>
            <li><span>얼리버드 확정<small>내 정보에 "얼리버드" 표시가 생겨요. 유료 전환 뒤 {PROMO.earlyBirdFreeMonths}개월 무료</small></span></li>
          </ol>
          {me?.earlyBird
            ? <div className="badge brand" style={{ alignSelf: "flex-start" }}>얼리버드 확정 · 유료 전환 뒤 {PROMO.earlyBirdFreeMonths}개월 무료</div>
            : phase !== "after" && <Link className="btn brand lg block" to={cta}>{me?.broker ? "매물 올리기" : "중개사로 시작하기"}</Link>}
        </section>

        <section className="path">
          <span className="who" style={{ color: "#04794e" }}>건물주 · 소유자</span>
          <h2>건물주 매물은 계속 무료</h2>
          <p className="muted">이벤트와 상관없이 소유자가 직접 올리는 매물은 계속 무료예요. 등기부등본으로 소유자를 확인하고, 운영자 검수를 거쳐 공개해요.</p>
          <Link className="btn primary lg block" to="/sell">내 건물 내놓기</Link>
        </section>
      </div>

      <section className="faq">
        <div className="sec-head"><h2>유의사항</h2></div>
        <ul className="small muted" style={{ lineHeight: 1.8, paddingLeft: 18, margin: 0 }}>
          <li>이벤트 기간: {period} (한국 시간, 마지막 날 23:59까지)</li>
          <li>대상: 기간 안에 중개사 인증을 마친 계정으로 매물을 1건 이상 올린 개업공인중개사</li>
          <li>이벤트가 끝난 뒤 중개사 매물 등록은 유료로 바뀔 예정이에요. 요금과 시작일은 시작 최소 14일 전에 사이트와 메일로 알려 드려요.</li>
          <li>결제 수단을 직접 등록하지 않으면 요금이 자동으로 나가지 않아요.</li>
          <li>허위 매물이나 인증 정보 위반으로 이용이 제한되면 혜택도 없어져요.</li>
          <li>문의: <a className="link" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a></li>
        </ul>
      </section>
    </main>
  );
}
