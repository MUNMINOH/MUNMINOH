// 오픈 이벤트(얼리버드) 홍보: 맨 위 광고 띠, 첫 방문 팝업, 페이지 안 배너. 이벤트 기간에만 보여요.
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { PROMO, earlyBirdSaving, maxPrice, minPrice, promoDaysLeft, promoPhase, won } from "../../shared/constants";
import { useAuth } from "../auth";

export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const dday = () => (promoDaysLeft() === 0 ? "오늘 마감" : `D-${promoDaysLeft()}`);
const forced = () => new URLSearchParams(location.search).has("promo"); // 확인용: ?promo 붙이면 팝업을 다시 보여 줘요

// 정상가 → 얼리버드 가격 (매물 1건 기준)
export function PriceRow({ who, price }: { who: string; price: number }) {
  return (
    <div className="eb-row">
      <span className="eb-who">{who}<small>매물 1건 · 유료 전환 후 월</small></span>
      <span className="eb-price">
        <s>{won(price)}</s>
        <b>0원</b>
        <em>100%</em>
      </span>
    </div>
  );
}

// 가격표: 중개사·건물주 가격이 같으면 한 줄로
export function PriceRows() {
  if (PROMO.brokerPrice === PROMO.ownerPrice) return <PriceRow who="중개사·건물주 모두" price={PROMO.brokerPrice} />;
  return (
    <>
      <PriceRow who="중개사 매물" price={PROMO.brokerPrice} />
      <PriceRow who="건물주 직접 매물" price={PROMO.ownerPrice} />
    </>
  );
}
const range = () => (minPrice() === maxPrice() ? won(minPrice()) : `${won(minPrice())}~${won(maxPrice())}`);

// 사이트 맨 위 광고 띠 (매물 내놓기·매물 상세 화면에서만)
export function PromoBar() {
  const { pathname } = useLocation();
  const { me, config } = useAuth();
  // 1단계(지도·매물을 닫아 둔 동안)에는 띄우지 않아요 (MARKET_OPEN)
  if (!config?.marketOpen) return null;
  // 커뮤니티를 먼저 키우는 동안 광고 띠는 매물 화면(내놓기·매물 상세)에서만 (2026-12-08 대표 결정)
  if (promoPhase() !== "on" || !(pathname === "/sell" || pathname === "/listings/new" || /^\/listings\/\d+$/.test(pathname)) || me?.earlyBird) return null;
  return (
    <Link to="/event" className="promo-bar">
      <span className="pb-tag"><span className="pb-tag-l">얼리버드</span><span className="pb-tag-s">{md(PROMO.end)}까지 등록</span></span>
      <span className="pb-text">
        <b>유료 전환 후 {PROMO.earlyBirdFreeMonths}개월 <em>100% 할인</em></b>
        <span className="pb-sub"><span className="pb-date">{md(PROMO.end)}까지 매물 올리면 · </span>유료 전환 후 매물 1건 월 {range()} → 3개월 0원</span>
      </span>
      <span className="pb-d">{dday()}</span>
    </Link>
  );
}

const POP_KEY = "bp_promo_pop";

// 첫 방문 팝업 (오늘 하루 보지 않기 / 닫기). 이미 얼리버드인 회원과 자동화 브라우저에는 안 띄워요.
// 팝업은 매물 화면(매물 지도·매물 상세·매물 내놓기)에서만. 커뮤니티로 들어온 사람에게는 띄우지 않아요 (2026-12-08 대표 결정)
const onListingScreen = (p: string) => p === "/map" || p === "/sell" || /^\/listings\/\d+$/.test(p);

export function PromoPopup() {
  const { me, ready, config } = useAuth();
  const market = !!config?.marketOpen;
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ready || !market || promoPhase() !== "on" || me?.earlyBird) return;
    if (!forced()) {
      if (navigator.webdriver || !onListingScreen(pathname)) return;
      if (Number(localStorage.getItem(POP_KEY) || 0) > Date.now()) return;
      if (sessionStorage.getItem(POP_KEY)) return;
    }
    const t = setTimeout(() => setOpen(true), forced() ? 0 : 1500); // 화면을 잠깐 보여 준 뒤에 띄워요
    return () => clearTimeout(t);
  }, [ready, market, me?.earlyBird, pathname]);
  const close = (day: boolean) => {
    if (day) localStorage.setItem(POP_KEY, String(Date.now() + 864e5));
    sessionStorage.setItem(POP_KEY, "1");
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
      <div className="eb-pop" role="dialog" aria-modal="true" aria-labelledby="eb-pop-h">
        <div className="eb-head">
          <span className="eb-k">오픈 기념 얼리버드 · {dday()}</span>
          <h2 id="eb-pop-h">유료 전환 후<br /><span>{PROMO.earlyBirdFreeMonths}개월 100% 할인</span></h2>
          <p>{md(PROMO.end)}까지 매물을 1건 이상 올리면, 유료로 바뀐 뒤에도 {PROMO.earlyBirdFreeMonths}개월은 0원이에요.</p>
        </div>
        <div className="eb-body">
          <PriceRows />
          <p className="eb-save">매물 1건당 <b>{won(earlyBirdSaving(maxPrice()))}</b> 아껴요 · 지금은 등록 무료</p>
          <Link className="btn brand lg block" to="/event" onClick={() => close(false)}>얼리버드 혜택 받기</Link>
          <p className="eb-note">정상가는 이벤트가 끝나고 유료로 바뀐 뒤 실제로 받는 매물 1건 월 요금이에요(얼리버드가 아니면 이 요금이 적용돼요). 유료 전환일은 미리 사이트와 메일로 알려 드리고, 결제 수단을 직접 등록하기 전에는 요금이 나가지 않아요.</p>
        </div>
        <div className="eb-foot">
          <button onClick={() => close(true)}>오늘 하루 보지 않기</button>
          <button onClick={() => close(false)}>닫기</button>
        </div>
      </div>
    </div>
  );
}

// 페이지 안 배너 (첫 화면·내놓기 화면)
export function PromoBanner() {
  if (promoPhase() !== "on") return null;
  return (
    <Link to="/event" className="promo-band">
      <span className="promo-tag">얼리버드 {dday()}</span>
      <span className="promo-text">
        <b>유료 전환 후 {PROMO.earlyBirdFreeMonths}개월 <em>100% 할인</em></b>
        <span>{md(PROMO.end)}까지 매물 올리면 · 유료 전환 후 매물 1건 월 {range()} → 3개월 0원</span>
      </span>
      <span className="promo-d">혜택 보기 ›</span>
    </Link>
  );
}
