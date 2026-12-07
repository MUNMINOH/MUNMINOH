import { Link } from "react-router-dom";
import { LOUNGES, labelOf } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, Empty, Icon, Loading, timeAgo, useAsync } from "../components/ui";

type LoungeInfo = { id: string; label: string; featured: boolean; desc: string; posts: number; lastAt: string | null };

export function PostList({ items, showLounge }: { items: PostSummary[]; showLounge?: boolean }) {
  if (!items.length) return <Empty>아직 글이 없어요. 첫 글을 남겨 주세요.</Empty>;
  return (
    <div className="list">
      {items.map((p) => (
        <Link key={p.id} to={`/lounge/post/${p.id}`} className="list-item">
          {showLounge && <div style={{ marginBottom: 4 }}><span className="badge">{labelOf(LOUNGES, p.lounge)}</span></div>}
          <div className="li-title">{p.title}</div>
          {p.excerpt && <div className="li-excerpt">{p.excerpt}</div>}
          <div className="li-meta">
            <AuthorTag industry={p.author_industry} years={p.author_years} />
            <span>{timeAgo(p.created_at)}</span>
            <span>조회 {p.views}</span>
            <span>공감 {p.like_count}</span>
            <span>댓글 {p.comment_count}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function LoungeIntro() {
  const { me } = useAuth();
  if (me?.lounge) return null;
  return (
    <div className="info row between wrap">
      <span>라운지는 업계 인증을 한 사람만 글을 써요. 글에는 회사명 없이 <b>업종 · 연차</b>만 보여요.</span>
      <Link className="btn sm primary" to="/verify?type=lounge"><Icon name="shield" size={15} /> 업계 인증</Link>
    </div>
  );
}

export default function Lounge() {
  const lounges = useAsync(() => api.get<{ items: LoungeInfo[] }>("/lounge"), []);
  const hot = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ sort: "hot" })}`), []);
  const latest = useAsync(() => api.get<{ items: PostSummary[] }>("/lounge/posts"), []);
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>라운지</h1>
          <p className="muted">부동산 업계 사람들이 익명으로 이야기하는 곳</p>
        </div>
        <Link className="btn primary" to="/lounge/write"><Icon name="plus" size={16} /> 글쓰기</Link>
      </div>
      <div className="stack lg">
        <LoungeIntro />
        {lounges.loading ? <Loading /> : (
          <div className="lounge-grid">
            {lounges.data?.items.map((l) => (
              <Link key={l.id} to={`/lounge/${l.id}`} className={`lounge-tile ${l.featured ? "featured" : ""}`}>
                <div className="row between">
                  <h3>{l.label}</h3>
                  {l.featured && <span className="badge brand">집중</span>}
                </div>
                <p className="muted small" style={{ marginTop: 4 }}>{l.desc}</p>
                <p className="tiny muted" style={{ marginTop: 8 }}>글 {l.posts}개{l.lastAt ? ` · 최근 ${timeAgo(l.lastAt)}` : ""}</p>
              </Link>
            ))}
          </div>
        )}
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
    </main>
  );
}
