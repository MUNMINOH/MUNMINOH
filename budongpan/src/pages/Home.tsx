import { Suspense, useEffect, useState } from "react";
import { lazy } from "../lazy";
import { Link, useNavigate } from "react-router-dom";
import { DEAL_TYPES, EMPLOYMENT_TYPES, LOUNGES, LOUNGE_GROUPS, PROPERTY_TYPES, formatManwon, labelOf, isExclusive } from "../../shared/constants";
import { ExclusiveTag } from "../components/Exclusive";
import { api, type JobSummary, type ListingSummary, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, Empty, Icon, timeAgo, useAsync } from "../components/ui";
import { ChatStrip, Composer, HotRank, LiveFeed, START_AREAS, Waiting, areaUrl, useIndustryReadable } from "../components/Community";
import { AppBanner } from "../components/AppBanner";
// 채팅 코드는 넓은 화면에서만 따로 불러와요 (첫 화면 번들을 가볍게)
const HomeChat = lazy(() => import("./Chat").then((m) => ({ default: m.HomeChat })));

type HomeData = { hot: PostSummary[]; open: PostSummary[]; jobs: JobSummary[] };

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

// 업계 라운지 입구: 아직 인증 안 한 사람에게 어떤 방이 있는지만 짧게 보여 줘요 (글 제목은 인증한 사람만)
const INDUSTRY_ROOMS = LOUNGES.filter((l) => l.group === "industry");
function IndustryInvite({ loggedIn }: { loggedIn: boolean }) {
  return (
    <section className="ind-invite">
      <div className="ii-text">
        <span className="ii-badge"><Icon name="shield" size={13} /> 업계 라운지 · 인증한 사람만</span>
        <p><b>중개·시행·운용·신탁·감정평가</b> 등 {INDUSTRY_ROOMS.length}개 방. 재직만 확인하고 서류는 바로 지워요. 글에는 업종·연차만 보여요.</p>
      </div>
      <Link className="btn sm ii-cta" to={loggedIn ? "/verify?type=lounge" : `/signup?next=${encodeURIComponent("/verify?type=lounge")}`}>{loggedIn ? "업계 인증하기" : "가입하고 인증하기"}</Link>
    </section>
  );
}

// 넓은 화면에서만 오른쪽 채팅창을 붙여요 (휴대폰은 채팅방 목록으로 들어가요)
const WIDE = "(min-width: 981px)";
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

export default function Home() {
  const { me, config, ready } = useAuth();
  const jobsOpen = !!config?.jobsOpen;
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const { data, loading } = useAsync(() => api.get<HomeData>("/home"), []);
  const readable = useIndustryReadable();
  const wide = useWide();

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
              nav(q.trim() ? `/lounge?q=${encodeURIComponent(q.trim())}` : "/lounge");
            }}
          >
            <Icon name="search" size={20} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="궁금한 이야기 검색 (예: 수수료, 공실)" aria-label="커뮤니티 글 검색" maxLength={40} />
            <button className="btn primary">찾기</button>
          </form>
          <nav className="hero-roles" aria-label="나에게 맞는 게시판">
            <span>나는</span>
            <Link className="hr-main" to={me?.lounge || me?.isAdmin ? "/lounge?ch=industry" : "/verify?type=lounge"}><Icon name="shield" size={14} /> 업계 사람이에요</Link>
            <Link to="/lounge/owners">건물주예요</Link>
            <Link to="/lounge/tenants">임차인·사장님이에요</Link>
            <Link to="/lounge/invest">건물 살 준비 중이에요</Link>
          </nav>
          <nav className="hero-roles hero-areas" aria-labelledby="hero-areas-t">
            <span id="hero-areas-t">동네 이야기와 서울 건물 실거래·공실률</span>
            {START_AREAS.map((a) => <Link key={a} to={areaUrl(a)}>{a}</Link>)}
          </nav>
          <div className="hero-links">
            <Link to="/lounge?ch=hot" className="hide-sm"><Icon name="flame" size={16} /> 인기글</Link>
            <Link to="/lounge/chat"><span className="ch-live" aria-hidden /> 실시간 채팅</Link>
            <Link to="/lounge?ch=ask"><Icon name="chat" size={16} /> 답을 기다리는 질문</Link>
          </div>
          </div>
          <section className="top-hot">
            <div className="rail-head"><h3><Icon name="flame" size={16} /> 지금 뜨는 이야기</h3><Link className="tiny link" to="/lounge?ch=hot">더 보기</Link></div>
            <HotRank limit={5} compact lead empty="이번 주 인기글이 아직 없어요. 공감과 댓글이 많은 글이 여기 올라와요." />
            <Link className="btn block top-hot-cta" to="/lounge">커뮤니티 둘러보기</Link>
          </section>
        </div>
      </section>

      <div className="home-body">

        <section className="home-sec home-cm">
          <div className="cm-main">
            {ready && !me?.lounge && !me?.isAdmin && <IndustryInvite loggedIn={!!me} />}
            {(me?.lounge || me?.isAdmin) && (
              <section className="side-group industry ind-mine">
                <span className="cd-eyebrow"><Icon name="shield" size={13} /> {LOUNGE_GROUPS.industry.tagline}</span>
                <h3>{LOUNGE_GROUPS.industry.label} 인기글</h3>
                {!loading && me?.lounge ? (
                  <div className="cd-list"><PostRows items={(data?.hot ?? []).filter((p) => LOUNGES.find((l) => l.id === p.lounge)?.group === "industry").slice(0, 3)} empty="이번 주 라운지 인기글이 아직 없어요." /></div>
                ) : null}
                <div className="row wrap">
                  {me?.lounge ? <Link className="btn ghost-light sm" to="/lounge?ch=industry">라운지 가기</Link> : <Link className="btn brand sm" to="/verify?type=lounge">업계 인증하고 입장</Link>}
                  {jobsOpen && <Link className="btn ghost-light sm" to="/jobs">업계 채용</Link>}
                </div>
              </section>
            )}
            <Composer />
            {!wide && <ChatStrip />}
            <section className="hot-strip">
              <div className="rail-head"><h3><Icon name="flame" size={15} /> 지금 뜨는 이야기</h3><Link className="tiny link" to="/lounge?ch=hot">더 보기</Link></div>
              <HotRank limit={5} compact lead empty="이번 주 인기글이 아직 없어요. 공감과 댓글이 많은 글이 여기 올라와요." />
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
          {wide && (
            <aside className="hc-side">
              <Suspense fallback={<div className="chat-page chat-panel" />}>
                <HomeChat />
              </Suspense>
            </aside>
          )}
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
