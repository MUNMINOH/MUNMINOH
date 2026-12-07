import { Link } from "react-router-dom";
import { LOUNGES, LOUNGE_GROUPS, type LoungeGroup, labelOf } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, Empty, Icon, Loading, timeAgo, useAsync } from "../components/ui";

type LoungeInfo = { id: string; label: string; group: LoungeGroup; featured: boolean; desc: string; posts: number; lastAt: string | null };

export function PostList({ items, showLounge }: { items: PostSummary[]; showLounge?: boolean }) {
  if (!items.length) return <Empty>아직 글이 없어요. 첫 글을 남겨 주세요.</Empty>;
  return (
    <div className="list">
      {items.map((p) => (
        <Link key={p.id} to={`/lounge/post/${p.id}`} className="list-item">
          {(showLounge || p.area) && (
            <div className="li-board">
              {showLounge && labelOf(LOUNGES, p.lounge)}
              {p.area && <span className="area-tag"><Icon name="pin" size={12} />{p.area}</span>}
            </div>
          )}
          <div className="li-title">{p.title}</div>
          {p.excerpt && <div className="li-excerpt">{p.excerpt}</div>}
          <div className="li-meta">
            <AuthorTag industry={p.author_industry} years={p.author_years} />
            <span>{timeAgo(p.created_at)}</span>
            <span>공감 {p.like_count}</span>
            <span>댓글 {p.comment_count}</span>
            <span>조회 {p.views}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function LoungeIntro({ group = "industry" }: { group?: LoungeGroup }) {
  const { me } = useAuth();
  if (group === "open") {
    if (me) return null;
    return (
      <div className="lounge-intro open">
        <span>가입하면 누구나 써요. 이름 없이 <b>건물주·임차인 같은 역할</b>만 보여요.</span>
        <Link className="btn sm primary" to="/signup?next=/lounge">가입하기</Link>
      </div>
    );
  }
  if (me?.lounge) return null;
  return (
    <div className="lounge-intro">
      <span>업계 인증을 한 사람만 글을 써요. 글에는 회사명 없이 <b>업종 · 연차</b>만 보여요.</span>
      <Link className="btn sm primary" to="/verify?type=lounge"><Icon name="shield" size={15} /> 업계 인증</Link>
    </div>
  );
}

function Tiles({ items }: { items: LoungeInfo[] }) {
  return (
    <div className="lounge-grid">
      {items.map((l) => (
        <Link key={l.id} to={`/lounge/${l.id}`} className={`lounge-tile ${l.group}`}>
          <div className="row between">
            <h3>{l.label}</h3>
            {l.featured && <span className="pick">추천</span>}
          </div>
          <p className="d">{l.desc}</p>
          <p className="n">글 {l.posts}개{l.lastAt ? ` · 최근 ${timeAgo(l.lastAt)}` : ""}</p>
        </Link>
      ))}
    </div>
  );
}

export default function Lounge() {
  const { me } = useAuth();
  const lounges = useAsync(() => api.get<{ items: LoungeInfo[]; areas: { area: string; n: number }[] }>("/lounge"), []);
  const hot = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ sort: "hot" })}`), []);
  const latest = useAsync(() => api.get<{ items: PostSummary[] }>("/lounge/posts"), []);
  const of = (g: LoungeGroup) => lounges.data?.items.filter((l) => l.group === g) ?? [];
  const areas = lounges.data?.areas ?? [];
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>커뮤니티</h1>
          <p className="muted">업계 사람들의 익명 라운지, 건물주·임차인들의 모임</p>
        </div>
        <Link className="btn primary" to={me?.lounge ? "/lounge/write" : "/lounge/write?lounge=owners"}><Icon name="plus" size={16} /> 글쓰기</Link>
      </div>
      {lounges.loading ? <Loading /> : (
        <div className="stack lg">
          <section className="community-sec industry">
            <div className="cs-head">
              <span className="cs-eyebrow"><Icon name="shield" size={14} /> {LOUNGE_GROUPS.industry.tagline}</span>
              <h2>{LOUNGE_GROUPS.industry.label}</h2>
              <p className="muted">중개·시행·자산운용·신탁·PM 업계 사람끼리 하는 진짜 이야기.</p>
            </div>
            <LoungeIntro />
            <Tiles items={of("industry")} />
          </section>
          <section className="community-sec open">
            <div className="cs-head">
              <span className="cs-eyebrow"><Icon name="users" size={14} /> {LOUNGE_GROUPS.open.tagline}</span>
              <h2>{LOUNGE_GROUPS.open.label}</h2>
              <p className="muted">공실·임대료·권리금 고민을 나누고, 동네별로 모여요.</p>
            </div>
            <LoungeIntro group="open" />
            <Tiles items={of("open")} />
            {areas.length > 0 && (
              <div className="chips wrap">
                {areas.map((a) => (
                  <Link key={a.area} className="chip" to={`/lounge/town?area=${encodeURIComponent(a.area)}`}><Icon name="pin" size={13} /> {a.area} <span className="muted">{a.n}</span></Link>
                ))}
              </div>
            )}
          </section>
          <div className="grid c2" style={{ alignItems: "start" }}>
            <section className="card">
              <div className="section-title"><h2>이번 주 인기</h2></div>
              {hot.loading ? <Loading /> : <PostList items={hot.data?.items.slice(0, 10) ?? []} showLounge />}
            </section>
            <section className="card">
              <div className="section-title"><h2>새 글</h2></div>
              {latest.loading ? <Loading /> : <PostList items={latest.data?.items.slice(0, 10) ?? []} showLounge />}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
