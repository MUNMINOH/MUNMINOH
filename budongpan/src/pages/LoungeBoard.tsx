import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LOUNGES } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { ErrorBox, Icon, Loading, useAsync } from "../components/ui";
import { LoungeIntro, PostList } from "./Lounge";

export default function LoungeBoard() {
  const { slug } = useParams();
  const lounge = LOUNGES.find((l) => l.id === slug);
  const [sort, setSort] = useState<"new" | "hot">("new");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const { data, loading, error } = useAsync(
    () => api.get<{ items: PostSummary[]; hasMore: boolean }>(`/lounge/posts${qs({ lounge: slug, sort, page, q: query })}`),
    [slug, sort, page, query],
  );
  if (!lounge) return <main className="page narrow"><div className="empty">없는 라운지예요.</div></main>;
  return (
    <main className="page mid">
      <div className="lounge-tabs">
        {LOUNGES.map((l) => (
          <Link key={l.id} to={`/lounge/${l.id}`} className={`chip ${l.id === slug ? "on" : ""}`} onClick={() => setPage(1)}>{l.label}</Link>
        ))}
      </div>
      <div className="page-head">
        <div>
          <h1>{lounge.label} 라운지</h1>
          <p className="muted">{lounge.desc}</p>
        </div>
        <Link className="btn primary" to={`/lounge/write?lounge=${lounge.id}`}><Icon name="plus" size={16} /> 글쓰기</Link>
      </div>
      <div className="stack">
        <LoungeIntro />
        <div className="row between wrap">
          <div className="chips">
            <button className={`chip ${sort === "new" ? "on" : ""}`} onClick={() => { setSort("new"); setPage(1); }}>최신</button>
            <button className={`chip ${sort === "hot" ? "on" : ""}`} onClick={() => { setSort("hot"); setPage(1); }}>이번 주 인기</button>
          </div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }}>
            <input className="input" style={{ minHeight: 38, width: 200, padding: "6px 14px", borderRadius: 999 }} placeholder="라운지 안 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </div>
        <section className="card">
          <ErrorBox error={error} />
          {loading ? <Loading /> : <PostList items={data?.items ?? []} />}
          <div className="pager">
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</button>
            <span className="small muted">{page}쪽</span>
            <button className="btn sm" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>다음</button>
          </div>
        </section>
      </div>
    </main>
  );
}
