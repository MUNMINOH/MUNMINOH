import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LOUNGES, LOUNGE_GROUPS, LOUNGE_SECTIONS, boardTags } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { ErrorBox, Icon, Loading, useAsync } from "../components/ui";
import { LoungeIntro, PostList, areaUrl } from "./Lounge";

export default function LoungeBoard() {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const lounge = LOUNGES.find((l) => l.id === slug);
  const [sort, setSort] = useState<"new" | "hot">("new");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const area = sp.get("area") || "";
  const tag = sp.get("tag") || "";
  const [areaIn, setAreaIn] = useState(area);
  const { data, loading, error } = useAsync(
    () => api.get<{ items: PostSummary[]; hasMore: boolean }>(`/lounge/posts${qs({ lounge: slug, sort, page, q: query, area, tag })}`),
    [slug, sort, page, query, area, tag],
  );
  if (!lounge) return <main className="page narrow"><div className="empty">없는 게시판이에요.</div></main>;
  const open = lounge.group === "open";
  const group = LOUNGE_GROUPS[lounge.group];
  const section = LOUNGE_SECTIONS.find((s) => s.id === lounge.section);
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v); else next.delete(k);
    setSp(next, { replace: true });
    setPage(1);
  };
  const tags = boardTags(lounge.id);
  const writeQs = qs({ lounge: lounge.id, area, tag });
  return (
    <main className="page mid">
      <div className="board-group">
        <Link to="/lounge" className="tiny muted">커뮤니티</Link>
        <span className="tiny muted"> › {group.label}{section ? ` › ${section.label}` : ""}</span>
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
        <Link className="btn primary" to={`/lounge/write${writeQs}`}><Icon name="plus" size={16} /> 글쓰기</Link>
      </div>
      <div className="stack">
        <LoungeIntro group={lounge.group} />
        <div className="chips wrap tag-chips">
          <button className={`chip ${!tag ? "on" : ""}`} onClick={() => setParam("tag", "")}>전체</button>
          {tags.map((t) => (
            <button key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setParam("tag", tag === t ? "" : t)}>{t}</button>
          ))}
        </div>
        <div className="row between wrap">
          <div className="chips">
            <button className={`chip ${sort === "new" ? "on" : ""}`} onClick={() => { setSort("new"); setPage(1); }}>최신</button>
            <button className={`chip ${sort === "hot" ? "on" : ""}`} onClick={() => { setSort("hot"); setPage(1); }}>이번 주 인기</button>
          </div>
          <div className="row wrap">
            <form className="row" onSubmit={(e) => { e.preventDefault(); setParam("area", areaIn.trim()); }}>
              <input className="input pill-input" style={{ width: 150 }} placeholder={open ? "동네 (예: 성수동)" : "지역 (예: 강남구)"} maxLength={12} value={areaIn} onChange={(e) => setAreaIn(e.target.value)} />
              {area && <button type="button" className="btn sm" onClick={() => { setAreaIn(""); setParam("area", ""); }}>전체</button>}
            </form>
            <form className="row" onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }}>
              <input className="input pill-input" style={{ width: 180 }} placeholder="게시판 안 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
          </div>
        </div>
        {area && <Link className="small link" to={areaUrl(area)}><Icon name="pin" size={13} /> {area} 이야기를 게시판 상관없이 모아 보기</Link>}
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
