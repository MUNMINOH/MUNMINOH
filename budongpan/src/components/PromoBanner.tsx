// 오픈 기념 이벤트 띠 배너. 이벤트 기간에만 보여요.
import { Link } from "react-router-dom";
import { PROMO, promoDaysLeft, promoPhase } from "../../shared/constants";

export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function PromoBanner() {
  if (promoPhase() !== "on") return null;
  const left = promoDaysLeft();
  return (
    <Link to="/event" className="promo-band">
      <span className="promo-tag">오픈 이벤트</span>
      <span className="promo-text">
        <b>{md(PROMO.end)}까지 중개사 매물 등록 무료</b>
        <span>기간 안에 올리면 유료 전환 뒤에도 {PROMO.earlyBirdFreeMonths}개월 무료</span>
      </span>
      <span className="promo-d">{left === 0 ? "오늘 마감" : `D-${left}`} ›</span>
    </Link>
  );
}
