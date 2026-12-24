// 동네별 이야기: 동네 이름을 단 글을 모든 게시판에서 모아 봐요 (호갱노노의 단지별 이야기처럼 장소에 붙는 커뮤니티)
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, qs, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AreaNumbers } from "../components/AreaNumbers";
import { ErrorBox, Icon, Loading, useAsync } from "../components/ui";
import { LoungeIntro, PostList } from "./Lounge";

export default function LoungeArea() {
  const { config } = useAuth();
  const { area: raw = "" } = useParams();
  const area = raw.trim().slice(0, 12);
  const [page, setPage] = useState(1);
  const { data, loading, error } = useAsync(
    () => api.get<{ items: PostSummary[]; hasMore: boolean }>(`/lounge/posts${qs({ area, page })}`),
    [area, page],
  );
  const enc = encodeURIComponent(area);
  return (
    <main className="page mid">
      <div className="board-group">
        <Link to="/lounge" className="tiny muted">커뮤니티</Link>
        <span className="tiny muted"> › 동네 이야기</span>
      </div>
      <div className="page-head">
        <div>
          <h1><span className="area-title"><Icon name="pin" size={22} /> {area}</span> 이야기</h1>
          <p className="muted">'{area}' 동네를 단 글을 모든 게시판에서 모았어요. 상권·공실·임대료처럼 이 동네 이야기를 나눠요.</p>
        </div>
        <div className="row wrap" style={{ flex: "none", maxWidth: "50%" }}>
          {config?.marketOpen && <Link className="btn" to={`/map?q=${enc}`}>지도에서 보기</Link>}
          <Link className="btn primary" to={`/lounge/write?lounge=town&area=${enc}`}><Icon name="plus" size={16} /> 이 동네 글쓰기</Link>
        </div>
      </div>
      <div className="stack">
        <AreaNumbers key={area} area={area} />
        <div className="chips wrap">
          <Link className="chip on" aria-current="page" to={`/lounge/area/${enc}`}>전체</Link>
          <Link className="chip" to={`/lounge/town?area=${enc}`}>동네 상권</Link>
          <Link className="chip" to={`/lounge/owners?area=${enc}`}>건물주·임대인</Link>
          <Link className="chip" to={`/lounge/tenants?area=${enc}`}>임차인·사장님</Link>
          <Link className="chip" to={`/lounge/meetup?area=${enc}`}>오프라인 모임</Link>
        </div>
        <section className="card">
          <ErrorBox error={error} />
          {loading ? <Loading /> : <PostList items={data?.items ?? []} showLounge empty={`아직 ${area} 이야기가 없어요. ${area} 임대료나 공실, 궁금한 것 하나만 남겨 주세요.`} />}
          {(page > 1 || data?.hasMore) && <div className="pager">
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</button>
            <span className="small muted">{page}쪽</span>
            <button className="btn sm" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>다음</button>
          </div>}
        </section>
        <LoungeIntro group="open" quiet />
      </div>
    </main>
  );
}
