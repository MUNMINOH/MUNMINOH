import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LOUNGES, LOUNGE_GROUPS } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { ErrorBox, Icon, Loading, useAsync } from "../components/ui";
import { LoungeIntro, PostList } from "./Lounge";

export default function LoungeBoard() {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const lounge = LOUNGES.find((l) => l.id === slug);
  const [sort, setSort] = useState<"new" | "hot">("new");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const area = sp.get("area") || "";
  const [areaIn, setAreaIn] = useState(area);
  const { data, loading, error } = useAsync(
    () => api.get<{ items: PostSummary[]; hasMore: boolean }>(`/lounge/posts${qs({ lounge: slug, sort, page, q: query, area })}`),
    [slug, sort, page, query, area],
  );
  if (!lounge) return <main className="page narrow"><div className="empty">없는 게시판이에요.</div></main>;
  const open = lounge.group === "open";
  const group = LOUNGE_GROUPS[lounge.group];
  return (
    <main className="page mid">
      <div className="board-group">
        <Link to="/lounge" className="tiny muted">커뮤니티</Link>
        <span className="tiny muted"> › {group.label}</span>
      </div>
      <div className="lounge-tabs">
        {LOUNGES.filter((l) => l.group === lounge.group).map((l) => (
          <Link key={l.id} to={`/lounge/${l.id}`} className={`chip ${l.id === slug ? "on" : ""}`} onClick={() => setPage(1)}>{l.label}</Link>
        ))}
      </div>
      <div className="page-head">
        <div>
          <h1>{lounge.label} {open ? "모임" : "라운지"}{area && <span className="area-title"> · {area}</span>}</h1>
          <p className="muted">{lounge.desc}</p>
        </div>
        <Link className="btn primary" to={`/lounge/write?lounge=${lounge.id}${area ? `&area=${encodeURIComponent(area)}` : ""}`}><Icon name="plus" size={16} /> 글쓰기</Link>
      </div>
      <div className="stack">
        <LoungeIntro group={lounge.group} />
        <div className="row between wrap">
          <div className="chips">
            <button className={`chip ${sort === "new" ? "on" : ""}`} onClick={() => { setSort("new"); setPage(1); }}>최신</button>
            <button className={`chip ${sort === "hot" ? "on" : ""}`} onClick={() => { setSort("hot"); setPage(1); }}>이번 주 인기</button>
          </div>
          <div className="row wrap">
            {open && (
              <form className="row" onSubmit={(e) => { e.preventDefault(); setPage(1); setSp(areaIn.trim() ? { area: areaIn.trim() } : {}, { replace: true }); }}>
                <input className="input pill-input" style={{ width: 150 }} placeholder="동네 (예: 성수동)" maxLength={12} value={areaIn} onChange={(e) => setAreaIn(e.target.value)} />
                {area && <button type="button" className="btn sm" onClick={() => { setAreaIn(""); setSp({}, { replace: true }); }}>전체</button>}
              </form>
            )}
            <form className="row" onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }}>
              <input className="input pill-input" style={{ width: 180 }} placeholder="게시판 안 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
          </div>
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
