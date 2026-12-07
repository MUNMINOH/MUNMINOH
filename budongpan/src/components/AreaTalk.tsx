// 매물 상세의 '이 동네 이야기': 매물 주소의 동네 이름을 단 커뮤니티 글을 붙여 보여 줘요 (지도와 커뮤니티를 잇는 자리)
import { Link } from "react-router-dom";
import { LOUNGES, areaFromAddress, labelOf } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { Icon, timeAgo, useAsync } from "./ui";

export function AreaTalk({ address }: { address: string | null | undefined }) {
  const area = areaFromAddress(address);
  const { data, loading } = useAsync(
    () => (area ? api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ area })}`) : Promise.resolve({ items: [] as PostSummary[] })),
    [area],
  );
  if (!area || loading) return null;
  const enc = encodeURIComponent(area);
  const items = data?.items.slice(0, 3) ?? [];
  return (
    <section className="card stack area-talk">
      <div className="row between wrap">
        <h2><Icon name="pin" size={18} /> {area} 이야기</h2>
        <Link className="small link" to={`/lounge/area/${enc}`}>더 보기 ›</Link>
      </div>
      {items.length ? (
        <div className="list">
          {items.map((p) => (
            <Link key={p.id} to={`/lounge/post/${p.id}`} className="list-item">
              <div className="li-title">{p.tag && <span className="post-tag">{p.tag}</span>}{p.title}</div>
              <div className="li-meta"><span>{labelOf(LOUNGES, p.lounge)}</span><span>댓글 {p.comment_count}</span><span>{timeAgo(p.created_at)}</span></div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="small muted">아직 {area} 이야기가 없어요. 상권·공실·임대료가 궁금하면 이웃에게 물어보세요.</p>
      )}
      <Link className="btn sm" to={`/lounge/write?lounge=town&area=${enc}&tag=${encodeURIComponent("질문")}`}>{area} 이웃에게 물어보기</Link>
    </section>
  );
}
