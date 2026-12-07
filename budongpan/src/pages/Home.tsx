import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEAL_TYPES, EMPLOYMENT_TYPES, LOUNGES, PROPERTY_TYPES, formatManwon, labelOf, pyeong } from "../../shared/constants";
import { api, type JobSummary, type ListingSummary, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { PromoBanner } from "../components/PromoBanner";
import { Icon, Skeleton, timeAgo, useAsync } from "../components/ui";

const HomeMap = lazy(() => import("../components/HomeMap"));

type HomeData = { hot: PostSummary[]; latest: PostSummary[]; listings: ListingSummary[]; jobs: JobSummary[] };

export function priceText(l: Pick<ListingSummary, "deal_type" | "price" | "monthly_rent">) {
  if (l.deal_type === "monthly") return `${formatManwon(l.price)} / ${formatManwon(l.monthly_rent)}`;
  return formatManwon(l.price);
}

// "상가건물 · 매매 · 호스텔·숙박" 한 줄 (배지 여러 개 대신)
export function Kicker({ l }: { l: Pick<ListingSummary, "property_type" | "deal_type" | "is_stay" | "seller_kind"> }) {
  return (
    <div className="kicker">
      <span>{labelOf(PROPERTY_TYPES, l.property_type)}</span>
      <i className="sep" />
      <span>{labelOf(DEAL_TYPES, l.deal_type)}</span>
      {l.seller_kind === "owner" && <><i className="sep" /><span className="owner-tag">소유자 직접</span></>}
      {!!l.is_stay && <><i className="sep" /><span className="stay-tag">호스텔·숙박</span></>}
    </div>
  );
}

// 매물이 아직 없을 때 보여 줄 동네 바로가기 (누르면 그 자리에서 지도가 열려요)
export const AREAS: { name: string; sub: string; c: [number, number] }[] = [
  { name: "역삼·테헤란로", sub: "강남 업무지구 빌딩", c: [37.5007, 127.0365] },
  { name: "성수동", sub: "카페·사옥 꼬마빌딩", c: [37.5446, 127.056] },
  { name: "을지로·명동", sub: "도심 상가·호스텔", c: [37.5650, 126.9880] },
  { name: "연남·홍대", sub: "게스트하우스·근생", c: [37.5600, 126.9235] },
  { name: "한남동", sub: "고급 주거·상가", c: [37.5345, 127.001] },
  { name: "판교", sub: "테크 오피스", c: [37.3947, 127.1112] },
];
export const openArea = (c: [number, number]) => sessionStorage.setItem("bp_map_view", JSON.stringify({ c, z: 16 }));

const DATA_ITEMS = [
  ["용도지역·지목", "어떤 건물을 지을 수 있는 땅인지"],
  ["공시지가", "㎡당 가격과 기준 연도"],
  ["건축물대장", "층수·연면적·사용승인일"],
  ["주변 실거래가", "같은 동 최근 건물 거래"],
];

export default function Home() {
  const { me, config } = useAuth();
  const jobsOpen = !!config?.jobsOpen;
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const { data, loading } = useAsync(() => api.get<HomeData>("/home"), []);
  const hotEnough = !!data && data.hot.length >= 3;
  const posts = data ? (hotEnough ? data.hot : data.latest).slice(0, 4) : [];

  return (
    <main className="home">
      <section className="home-hero">
        <div className="home-hero-inner">
          <div>
            <span className="eyebrow">누구나 무료 · 가입하면 제한 없이</span>
            <h1>토지·건물, 사기 전에<br /><em>지도에서 먼저 봐요</em></h1>
            <p className="lede">주소만 넣으면 용도지역·공시지가·건축물대장·주변 실거래가가 한 번에 나와요. 마음에 드는 매물은 올린 분에게 바로 물어보세요.</p>
            <form
              className="hero-search"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                nav(q.trim().length >= 2 ? `/map?q=${encodeURIComponent(q.trim())}` : "/map");
              }}
            >
              <Icon name="search" size={20} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="주소나 지번 (예: 역삼동 737)" aria-label="주소 검색" />
              <button className="btn primary">찾기</button>
            </form>
            <div className="hero-links">
              <Link to="/map"><Icon name="map" size={16} /> 지도 둘러보기</Link>
              <Link to="/map?stay=1"><Icon name="bed" size={16} /> 호스텔·숙박 매물</Link>
              <Link to="/sell"><Icon name="home" size={16} /> 내 건물 내놓기</Link>
            </div>
          </div>
          <Link to="/map" className="hero-visual" aria-label="지도 열기">
            <Suspense fallback={null}>{data && <HomeMap listings={data.listings} />}</Suspense>
            <div className="hv-cta">
              <div>
                <b>{data?.listings.length ? `새로 올라온 매물 ${data.listings.length}개` : "토지·건물 데이터 지도"}</b>
                <span>필지를 누르면 토지·건물 정보가 나와요</span>
              </div>
              <span className="btn brand sm">지도 열기</span>
            </div>
          </Link>
        </div>
      </section>

      <div className="home-body">
        <PromoBanner />
        {!loading && data && !data.listings.length ? (
        <section className="home-sec">
          <div className="sec-head">
            <div>
              <h2>동네별로 둘러보기</h2>
              <p>누르면 그 동네 지도가 열려요. 필지를 누르면 토지·건물 정보와 실거래가가 나와요</p>
            </div>
            <Link to="/map">지도 열기 ›</Link>
          </div>
          <div className="area-grid">
            {AREAS.map((a) => (
              <Link key={a.name} to="/map" className="area" onClick={() => openArea(a.c)}>
                <b>{a.name}</b>
                <span>{a.sub}</span>
              </Link>
            ))}
          </div>
          <div className="sell-band">
            <div>
              <b>매물을 올려 주세요, 지금은 등록이 무료예요</b>
              <span>건물주는 등기부등본으로, 중개사는 등록번호로 인증하면 올릴 수 있어요. 건물주 매물은 앞으로도 무료예요.</span>
            </div>
            <Link className="btn brand" to="/sell">매물 내놓기</Link>
          </div>
        </section>
        ) : (
        <section className="home-sec">
          <div className="sec-head">
            <div>
              <h2>새 매물</h2>
              <p>인증한 중개사와 건물주가 직접 올린 매물이에요</p>
            </div>
            <Link to="/map">지도에서 보기 ›</Link>
          </div>
          {loading ? (
            <div className="listing-rail">{[0, 1, 2, 3].map((i) => <div key={i} className="lcard"><Skeleton lines={3} /></div>)}</div>
          ) : data?.listings.length ? (
            <div className="listing-rail">
              {data.listings.slice(0, 8).map((l) => (
                <Link key={l.id} to={`/listings/${l.id}`} className="lcard">
                  <Kicker l={l} />
                  <div className="price">{priceText(l)}</div>
                  <div className="t">{l.title}</div>
                  <div className="addr">
                    {l.address}
                    {l.land_area ? <span className="area"> · 대지 {pyeong(l.land_area)}</span> : null}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="listing-rail">
              <div className="lcard empty-card">아직 등록된 매물이 없어요.</div>
            </div>
          )}
        </section>
        )}

        <section className="home-sec" style={{ marginTop: 48 }}>
          <div className="sec-head">
            <div>
              <h2>필지 하나 누르면 이만큼 나와요</h2>
              <p>국토교통부·건축HUB 공공데이터를 그대로 보여 줘요</p>
            </div>
          </div>
          <div className="data-strip">
            {DATA_ITEMS.map(([t, d]) => (
              <div key={t}><b>{t}</b><span>{d}</span></div>
            ))}
          </div>
        </section>

        <section className="home-sec" style={{ marginTop: 48 }}>
          <div className="pro">
            <div>
              <h2>부동산 업계에서 일하세요?</h2>
              <p className="lede">업계 인증을 하면 회사명 없이 업종·연차만 보이는 익명 라운지에서 이야기할 수 있어요. {jobsOpen ? "중개사는 매물을, 회사는 채용 공고를 올릴 수 있어요." : "인증한 중개사는 매물을 바로 올릴 수 있어요."}</p>
              <div className="row wrap">
                {!me?.lounge && <Link className="btn brand" to="/verify">업계 인증하기</Link>}
                <Link className="btn" to="/lounge">업계 라운지</Link>
                {!me?.broker && <Link className="btn" to="/sell">매물 내놓기</Link>}
              </div>
            </div>
            <div className="pro-cols">
              <div className="pro-col">
                <div className="section-title">
                  <h3>{hotEnough ? "업계 라운지 인기글" : "업계 라운지 새 글"}</h3>
                  <Link to="/lounge">전체 ›</Link>
                </div>
                {loading ? null : posts.length ? posts.map((p) => (
                  <Link key={p.id} to={`/lounge/post/${p.id}`} className="row-link">
                    <div className="rl-t">{p.title}</div>
                    <div className="rl-m">{labelOf(LOUNGES, p.lounge)} · 댓글 {p.comment_count} · {timeAgo(p.created_at)}</div>
                  </Link>
                )) : <div className="empty">아직 글이 없어요.</div>}
              </div>
              <div className="pro-col">
                <div className="section-title">
                  <h3>업계 채용 공고</h3>
                  {jobsOpen && <Link to="/jobs">전체 ›</Link>}
                </div>
                {loading ? null : data?.jobs.length ? data.jobs.slice(0, 4).map((j) => (
                  <Link key={j.id} to={`/jobs/${j.id}`} className="row-link">
                    <div className="rl-t">{j.title}</div>
                    <div className="rl-m">{j.company_name} · {labelOf(EMPLOYMENT_TYPES, j.employment_type)}{j.location ? ` · ${j.location}` : ""}</div>
                  </Link>
                )) : <div className="empty">{jobsOpen ? "아직 공고가 없어요." : "채용 게시판은 준비 중이에요."}</div>}
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
