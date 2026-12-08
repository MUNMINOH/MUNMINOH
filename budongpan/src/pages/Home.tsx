import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEAL_TYPES, EMPLOYMENT_TYPES, LOUNGES, LOUNGE_GROUPS, PROPERTY_TYPES, formatManwon, labelOf, pyeong, isExclusive } from "../../shared/constants";
import { ExclusiveTag } from "../components/Exclusive";
import { api, type JobSummary, type ListingSummary, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { MapThumb } from "../components/MapThumb";
import { AuthorTag, Empty, Icon, Skeleton, timeAgo, useAsync } from "../components/ui";
import { ChatStrip, Composer, HotRank, LiveFeed, Waiting, useIndustryReadable } from "../components/Community";
import { StaySection } from "../components/StaySection";
import { FavHeart } from "../components/FavHeart";
import { AppBanner } from "../components/AppBanner";

const HomeMap = lazy(() => import("../components/HomeMap"));

type HomeData = { hot: PostSummary[]; open: PostSummary[]; listings: ListingSummary[]; stays: ListingSummary[]; stayCount: number; jobs: JobSummary[] };

export function priceText(l: Pick<ListingSummary, "deal_type" | "price" | "monthly_rent">) {
  if (l.deal_type === "monthly") return `${formatManwon(l.price)} / ${formatManwon(l.monthly_rent)}`;
  return formatManwon(l.price);
}

// "상가건물 · 매매 · 호스텔·숙박" 한 줄 (배지 여러 개 대신)
export function Kicker({ l }: { l: Pick<ListingSummary, "property_type" | "deal_type" | "is_stay" | "seller_kind" | "exclusive_until"> }) {
  return (
    <div className="kicker">
      <span>{labelOf(PROPERTY_TYPES, l.property_type)}</span>
      <i className="sep" />
      <span>{labelOf(DEAL_TYPES, l.deal_type)}</span>
      {l.seller_kind === "owner" && <><i className="sep" /><span className="owner-tag">소유자 직접</span></>}
      {isExclusive(l.exclusive_until) && <><i className="sep" /><ExclusiveTag until={l.exclusive_until} /></>}
      {!!l.is_stay && <><i className="sep" /><span className="stay-tag"><Icon name="flame" size={12} />숙박</span></>}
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

// 필지를 누르면 나오는 정보 미리보기 (예시 값)
const DATA_ITEMS: { label: string; value: string; sub: string; icon: string }[] = [
  { label: "용도지역·지목", value: "일반상업지역", sub: "대 · 광대로한면", icon: "map" },
  { label: "공시지가", value: "6,125만 원/㎡", sub: "2026년 기준 · 평당 2억 248만", icon: "won" },
  { label: "건축물대장", value: "지상 12층 · 지하 3층", sub: "연면적 1,576평 · 2003년 사용승인", icon: "building" },
  { label: "주변 실거래가", value: "82억 · 3개월 전", sub: "같은 동 상업용 건물 · 최근 24개월", icon: "chart" },
];

export function ListingCard({ l }: { l: ListingSummary }) {
  return (
    <div className="fav-wrap lcard-wrap">
    <Link to={`/listings/${l.id}`} className="lcard">
      <MapThumb lat={l.lat} lng={l.lng} halfW={170} halfH={70} />
      <div className="lcard-body">
        <Kicker l={l} />
        <div className="price">{priceText(l)}</div>
        <div className="t">{l.title}</div>
        <div className="addr">{l.address}</div>
        <div className="specs">
          {l.land_area ? <span>대지 {pyeong(l.land_area)}</span> : null}
          {l.floor_area ? <span>연면적 {pyeong(l.floor_area)}</span> : null}
        </div>
      </div>
    </Link>
    <FavHeart id={l.id} />
    </div>
  );
}

function PostRows({ items, empty }: { items: PostSummary[]; empty: string }) {
  if (!items.length) return <div className="empty">{empty}</div>;
  return (
    <>
      {items.map((p) => (
        <Link key={p.id} to={`/lounge/post/${p.id}`} className="row-link">
          <div className="rl-t">{p.title}</div>
          <div className="rl-m">
            <AuthorTag industry={p.author_industry} years={p.author_years} />
            <span>{labelOf(LOUNGES, p.lounge)}{p.area ? ` · ${p.area}` : ""} · 댓글 {p.comment_count} · {timeAgo(p.created_at)}</span>
          </div>
        </Link>
      ))}
    </>
  );
}

// 업계 라운지 입구: 아직 인증 안 한 사람에게 어떤 방이 있는지만 보여 줘요 (글 제목은 인증한 사람만)
const INDUSTRY_ROOMS = LOUNGES.filter((l) => l.group === "industry").map((l) => l.label);
function IndustryInvite({ loggedIn }: { loggedIn: boolean }) {
  return (
    <section className="ind-invite">
      <div className="ii-head">
        <span className="ii-badge"><Icon name="shield" size={14} /> 인증한 업계 사람만</span>
        <h3>업계 라운지</h3>
        <p>중개 실무·공동중개·현장 이야기를 같은 업계끼리 이름 없이 나누는 곳이에요. 연봉·이직 토픽은 누구나 읽는 공개 게시판이에요.</p>
      </div>
      <ul className="ii-rooms" aria-label="업계 라운지 게시판">
        {INDUSTRY_ROOMS.map((r) => <li key={r}>{r}</li>)}
      </ul>
      <ul className="ii-how">
        <li>회사 메일·명함·재직증명서로 재직을 확인해요</li>
        <li>서류는 확인하고 바로 지워요</li>
        <li>글에는 업종·연차만 보여요</li>
      </ul>
      <Link className="btn primary block" to={loggedIn ? "/verify?type=lounge" : `/signup?next=${encodeURIComponent("/verify?type=lounge")}`}>{loggedIn ? "업계 인증하고 들어가기" : "가입하고 업계 인증하기"}</Link>
    </section>
  );
}

export default function Home() {
  const { me, config, ready } = useAuth();
  const jobsOpen = !!config?.jobsOpen;
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const { data, loading } = useAsync(() => api.get<HomeData>("/home"), []);
  const readable = useIndustryReadable();

  return (
    <main className="home">
      <AppBanner />
      <section className="home-top">
        <div className="home-top-inner">
          <div>
          <span className="eyebrow">부동산 업계 익명 커뮤니티</span>
          <h1>부동산 업계 이야기,<br /><em>익명으로 솔직하게</em></h1>
          <p className="lede">중개·시행·자산운용·신탁·PM 등 부동산 업계 사람이 재직을 확인하고 이름 없이 이야기하는 곳이에요. 건물주·임차인은 업계 사람에게 익명으로 물어보세요.</p>
          <form
            className="hero-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              nav(q.trim().length >= 2 ? `/lounge?q=${encodeURIComponent(q.trim())}` : "/lounge");
            }}
          >
            <Icon name="search" size={20} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="궁금한 이야기 검색 (예: 수수료 배분, 공실, 권리금)" aria-label="커뮤니티 글 검색" maxLength={40} />
            <button className="btn primary">찾기</button>
          </form>
          <nav className="hero-roles" aria-label="나에게 맞는 게시판">
            <span>나는</span>
            <Link className="hr-main" to={me?.lounge || me?.isAdmin ? "/lounge?ch=industry" : "/verify?type=lounge"}><Icon name="shield" size={14} /> 업계 사람이에요</Link>
            <Link to="/lounge/owners">건물주예요</Link>
            <Link to="/lounge/tenants">임차인·사장님이에요</Link>
            <Link to="/lounge/invest">건물 살 준비 중이에요</Link>
          </nav>
          <div className="hero-links">
            <Link to="/lounge?ch=hot" className="hide-sm"><Icon name="flame" size={16} /> 인기글</Link>
            <Link to="/lounge/chat"><span className="ch-live" aria-hidden /> 실시간 채팅</Link>
            <Link to="/map"><Icon name="map" size={16} /> 매물 지도</Link>
            <Link to="/map?stay=1" className="hot-link"><Icon name="flame" size={16} /> 숙박 매물 HOT</Link>
          </div>
          </div>
          <section className="top-hot">
            <div className="rail-head"><h3><Icon name="flame" size={15} /> 지금 뜨는 이야기</h3><Link className="tiny link" to="/lounge?ch=hot">더 보기</Link></div>
            <HotRank limit={6} compact empty="이번 주 인기글이 아직 없어요. 공감과 댓글이 많은 글이 여기 올라와요." />
            <Link className="btn block top-hot-cta" to="/lounge">커뮤니티 둘러보기</Link>
          </section>
        </div>
      </section>

      <div className="home-body">

        <section className="home-sec home-cm">
          <div className="cm-main">
            {ready && !me?.lounge && !me?.isAdmin && <IndustryInvite loggedIn={!!me} />}
            <Composer />
            <ChatStrip />
            <section className="hot-strip">
              <div className="rail-head"><h3><Icon name="flame" size={15} /> 실시간 인기글</h3><Link className="tiny link" to="/lounge?ch=hot">더 보기</Link></div>
              <HotRank limit={5} compact empty="이번 주 인기글이 아직 없어요. 공감과 댓글이 많은 글이 여기 올라와요." />
            </section>
            <Waiting home />
            <div className="sec-head feed-head">
              <div><h2>지금 올라온 이야기</h2></div>
              <Link to="/lounge">커뮤니티 전체 ›</Link>
            </div>
            {!readable && (
              <Link className="feed-note" to="/lounge?ch=industry"><Icon name="shield" size={14} /> 업계 라운지 글은 업계 인증 후 함께 보여요</Link>
            )}
            <LiveFeed params={{}} limit={8} moreTo="/lounge" empty={<Empty>아직 글이 없어요. 첫 이야기를 남겨 주세요.</Empty>} />
          </div>
          <aside className="hc-side">
            <Link to="/map" className="hero-visual side-map" aria-label="매물 지도 열기">
              <Suspense fallback={null}>{data && <HomeMap listings={data.listings} />}</Suspense>
              <div className="hv-cta">
                <div>
                  <b>{data?.listings.length ? `새로 올라온 매물 ${data.listings.length}개` : "빌딩·토지 매물 지도"}</b>
                  <span>필지를 누르면 건물 정보와 실거래가가 나와요</span>
                </div>
                <span className="btn brand sm">지도</span>
              </div>
            </Link>
            <section className="side-group industry">
              <span className="cd-eyebrow"><Icon name="shield" size={13} /> {LOUNGE_GROUPS.industry.tagline}</span>
              <h3>{LOUNGE_GROUPS.industry.label}</h3>
              <p>중개·시행·자산운용·신탁·PM 업계 사람만 인증하고 들어가요. 회사명 없이 업종·연차만 보이고, 공동중개 상대도 여기서 찾아요.</p>
              {!loading && me?.lounge ? (
                <div className="cd-list"><PostRows items={(data?.hot ?? []).filter((p) => LOUNGES.find((l) => l.id === p.lounge)?.group === "industry").slice(0, 3)} empty="이번 주 라운지 인기글이 아직 없어요." /></div>
              ) : null}
              <div className="row wrap">
                {me?.lounge ? <Link className="btn ghost-light sm" to="/lounge?ch=industry">라운지 가기</Link> : <Link className="btn brand sm" to="/verify?type=lounge">업계 인증하고 입장</Link>}
                {jobsOpen && <Link className="btn ghost-light sm" to="/jobs">업계 채용</Link>}
              </div>
            </section>
            <section className="side-group open">
              <span className="cd-eyebrow"><Icon name="users" size={13} /> {LOUNGE_GROUPS.open.tagline}</span>
              <h3>{LOUNGE_GROUPS.open.label}</h3>
              <p>공실·임대료·권리금·첫 건물 고민을 겪어 본 사람에게 묻고, 가장 도움 된 답을 채택해요. 누구나 읽고, 가입하면 써요.</p>
              <div className="chips wrap">
                {LOUNGES.filter((l) => l.group === "open" && l.featured).map((l) => <Link key={l.id} to={`/lounge/${l.id}`} className="chip">{l.label}</Link>)}
              </div>
            </section>
          </aside>
        </section>

        <section className="home-sec" style={{ marginTop: 56 }}>
          <div className="sec-head">
            <div>
              <h2>새 매물</h2>
              <p>인증한 중개사와 건물주가 직접 올린 매물이에요</p>
            </div>
            <Link to="/map">지도에서 보기 ›</Link>
          </div>
          {loading ? (
            <div className="listing-rail">{[0, 1, 2, 3].map((i) => <div key={i} className="lcard"><div className="map-thumb" /><div className="lcard-body"><Skeleton lines={3} /></div></div>)}</div>
          ) : data?.listings.length ? (
            <div className="listing-rail">{data.listings.slice(0, 8).map((l) => <ListingCard key={l.id} l={l} />)}</div>
          ) : (
            <div className="area-grid">
              {AREAS.map((a) => (
                <Link key={a.name} to="/map" className="area" onClick={() => openArea(a.c)}>
                  <b>{a.name}</b>
                  <span>{a.sub}</span>
                </Link>
              ))}
            </div>
          )}
          <div className="sell-duo">
            <Link to="/sell" className="sell-card broker">
              <span className="sc-k">중개사님</span>
              <b>매물 올리고 문의 받기</b>
              <span>중개사무소 등록 인증을 마치면 매물이 바로 지도에 올라가요. 매물별 조회·문의 리포트도 볼 수 있어요.</span>
            </Link>
            <Link to="/sell" className="sell-card owner">
              <span className="sc-k">건물주님</span>
              <b>내 건물 직접 내놓기</b>
              <span>등기부등본으로 소유를 확인하고 운영자 검수를 거쳐 '소유자 직접' 매물로 공개돼요. 지금은 등록 무료예요.</span>
            </Link>
          </div>
        </section>

        <StaySection stays={data?.stays ?? []} count={data?.stayCount ?? 0} loading={loading} />

        <section className="home-sec" style={{ marginTop: 56 }}>
          <div className="sec-head">
            <div>
              <h2>필지 하나 누르면 이만큼 나와요</h2>
              <p>국토교통부·건축HUB 공공데이터를 그대로 보여 줘요</p>
            </div>
          </div>
          <div className="data-cards">
            {DATA_ITEMS.map((d) => (
              <Link key={d.label} to="/map" className="data-card">
                <span className="dc-ico"><Icon name={d.icon} size={18} /></span>
                <span className="dc-label">{d.label}</span>
                <b>{d.value}</b>
                <span className="dc-sub">{d.sub}</span>
              </Link>
            ))}
          </div>
          <p className="tiny muted" style={{ marginTop: 10 }}>위 숫자는 예시예요. 지도에서 필지를 누르면 그 땅의 실제 공공데이터가 나와요.</p>
        </section>

        {jobsOpen && data?.jobs.length ? (
          <section className="home-sec" style={{ marginTop: 40 }}>
            <div className="sec-head"><div><h2>업계 채용 공고</h2></div><Link to="/jobs">전체 ›</Link></div>
            <div className="card">
              {data.jobs.slice(0, 4).map((j) => (
                <Link key={j.id} to={`/jobs/${j.id}`} className="row-link">
                  <div className="rl-t">{j.title}</div>
                  <div className="rl-m">{j.company_name} · {labelOf(EMPLOYMENT_TYPES, j.employment_type)}{j.location ? ` · ${j.location}` : ""}</div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
