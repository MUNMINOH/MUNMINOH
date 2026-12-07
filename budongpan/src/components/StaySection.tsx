// 숙박 매물관: 호스텔·게스트하우스·스테이 매물만 모아 보여 주는 첫 화면 특화 구역 (움직이는 배경으로 강조)
// 운영 가능 여부(숙박업 신고·용도 등)는 부동판이 판단하지 않아요 [PRD 확정]
import { Link } from "react-router-dom";
import type { ListingSummary } from "../api";
import { pyeong, promoPhase } from "../../shared/constants";
import { priceText } from "../pages/Home";
import { Icon } from "./ui";
import { FavHeart } from "./FavHeart";

const WORDS = ["호스텔", "게스트하우스", "한옥스테이", "부티크 호텔", "레지던스", "외국인관광 도시민박", "스테이 리모델링", "통건물 숙박"];

function Marquee() {
  const row = [...WORDS, ...WORDS];
  return (
    <div className="stay-marquee" aria-hidden>
      <div className="sm-track">
        {row.map((w, i) => (
          <span key={i}>{w}<i>✦</i></span>
        ))}
      </div>
    </div>
  );
}

export function StaySection({ stays, count, loading }: { stays: ListingSummary[]; count: number; loading: boolean }) {
  return (
    <section className="stay-sec" aria-labelledby="stay-title">
      <div className="stay-bg" aria-hidden>
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
        <span className="grain" />
      </div>
      <div className="stay-inner">
        <div className="stay-head">
          <div>
            <span className="stay-live"><i /> {count > 0 ? `숙박 매물 ${count}개 모아 보는 중` : "숙박 매물관 오픈"}</span>
            <h2 id="stay-title">
              <span className="stay-word">STAY</span>
              <span className="stay-ko">지금 뜨는 숙박 매물</span>
            </h2>
            <p>호스텔·게스트하우스·스테이 매물만 따로 모았어요. 올린 사람이 숙박 매물로 표시한 것만 보여요.</p>
          </div>
          <Link to="/map?stay=1" className="stay-cta">
            숙박 매물 지도 <Icon name="chevron" size={16} />
          </Link>
        </div>
        <Marquee />
        {!loading && stays.length > 0 ? (
          <div className="stay-rail">
            {stays.slice(0, 6).map((l, i) => (
              <div key={l.id} className="fav-wrap stay-wrap">
              <Link to={`/listings/${l.id}`} className="stay-card" style={{ animationDelay: `${i * 70}ms` }}>
                <span className="sc-tag"><Icon name="flame" size={13} /> STAY</span>
                <b className="sc-price">{priceText(l)}</b>
                <span className="sc-t">{l.title}</span>
                <span className="sc-a">{l.address}</span>
                <span className="sc-s">
                  {l.land_area ? `대지 ${pyeong(l.land_area)}` : ""}
                  {l.land_area && l.floor_area ? " · " : ""}
                  {l.floor_area ? `연면적 ${pyeong(l.floor_area)}` : ""}
                </span>
              </Link>
              <FavHeart id={l.id} className="dark" />
              </div>
            ))}
          </div>
        ) : !loading ? (
          <div className="stay-empty">
            <div>
              <b>숙박 매물을 가장 먼저 올려 보세요</b>
              <span>매물을 올릴 때 '숙박 매물'에 표시하면 여기에 모여요. 건물주 매물은 계속 무료{promoPhase() === "after" ? "예요." : "이고, 중개사 매물도 오픈 이벤트 기간에는 무료예요."}</span>
            </div>
            <Link to="/sell" className="stay-cta light">숙박 매물 올리기</Link>
          </div>
        ) : null}
        <p className="stay-note">숙박업 신고·용도 변경 등 운영 가능 여부는 부동판이 판단하지 않아요. 계약 전에 꼭 확인하세요.</p>
      </div>
    </section>
  );
}
