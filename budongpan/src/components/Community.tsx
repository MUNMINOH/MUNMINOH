import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CHAT_ROOMS, INDUSTRIES, LOUNGES, LOUNGE_SECTIONS, TEAM_LABEL, TEAM_TAG, YEARS_BANDS, isAskTag, labelOf } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, Empty, ErrorBox, Icon, Loading, timeAgo, useAsync } from "./ui";

// 아직 작은 숫자는 '비어 보이는' 신호만 돼서 이만큼 모이기 전에는 보여 주지 않아요
export const COUNT_MIN = 5; // 게시판·동네 글 수
const VIEWS_MIN = 10;
export const ONLINE_MIN = 2; // 1명은 보고 있는 본인이에요

// 블라인드처럼 커뮤니티 첫 화면은 게시판 목록이 아니라 '글 피드'예요.
// 위쪽 채널 바로 전체·인기·토픽·업계 라운지·건물주·임차인·각 게시판을 오가고, 새 글은 15초마다 확인해 위에 알려 줘요.

export const areaUrl = (a: string) => `/lounge/area/${encodeURIComponent(a)}`;
// 동네 글이 쌓이기 전에도 들어갈 길이 있게 기본 동네를 붙여요 (2026-12-22 기준 매매가 많고 상권 공실률 자료가 있는, 이름이 '동'인 서울 동네)
export const START_AREAS = ["성수동", "논현동", "신사동", "역삼동", "서교동", "신당동", "영등포동", "서초동"];
export type BoardInfo = { id: string; label: string; group: string; section: string; featured: boolean; desc: string; posts: number; lastAt: string | null };

// 업계 라운지 글을 읽을 수 있는지 (설정으로 공개했거나, 업계 인증했거나, 운영자)
export function useIndustryReadable() {
  const { me, config } = useAuth();
  return !!(config?.loungePublicRead || me?.lounge || me?.isAdmin);
}

// ── 글 카드 ──
// 공감·댓글이 0이면 숫자를 숨기고, 답 없는 질문에는 '첫 답 남기기'를 보여 줘요
function Stats({ p, ask }: { p: PostSummary; ask?: boolean }) {
  return (
    <>
      {p.like_count > 0 && <span className="hot" aria-label={`공감 ${p.like_count}`}><Icon name="heart" size={14} />{p.like_count}</span>}
      {p.comment_count > 0 && <span aria-label={`댓글 ${p.comment_count}`}><Icon name="chat" size={14} />{p.comment_count}</span>}
      {p.views >= VIEWS_MIN && <span aria-label={`조회 ${p.views}`}><Icon name="eye" size={14} />{p.views}</span>}
      {ask && !p.comment_count && isAskTag(p.tag) && <span className="fc-ask">첫 답 남기기</span>}
    </>
  );
}
// 운영팀 글은 작성자 칸에 이미 '부동판 운영팀'이 보여서 미리보기에서는 첫 인사말을 빼요 (글 내용은 그대로)
const TEAM_HELLO = `${TEAM_LABEL}이에요.`;
function excerptOf(p: PostSummary) {
  const e = p.excerpt ?? "";
  return p.author_industry === TEAM_TAG && e.startsWith(TEAM_HELLO) ? e.slice(TEAM_HELLO.length).trimStart() : e;
}
export function FeedCard({ p, showBoard = true, fresh }: { p: PostSummary; showBoard?: boolean; fresh?: boolean }) {
  const board = LOUNGES.find((l) => l.id === p.lounge);
  const excerpt = excerptOf(p);
  return (
    <Link to={`/lounge/post/${p.id}`} className={`feed-card${fresh ? " fresh" : ""}`}>
      <div className="fc-top">
        {showBoard && board && <span className={`fc-board ${board.group}`}>{board.label}</span>}
        {p.tag && <span className="post-tag">{p.tag}</span>}
        {!!p.solved && <span className="solved-tag"><Icon name="check" size={12} /> 해결</span>}
        {p.area && <span className="area-tag"><Icon name="pin" size={12} />{p.area}</span>}
      </div>
      <h3 className="fc-title">{p.title}</h3>
      {excerpt && <p className="fc-excerpt">{excerpt}</p>}
      <div className="fc-foot">
        <span className="fc-who"><AuthorTag industry={p.author_industry} years={p.author_years} /><span className="fc-time">{timeAgo(p.created_at)}</span></span>
        <span className="fc-stats"><Stats p={p} ask /></span>
      </div>
    </Link>
  );
}

// ── 실시간 피드 ──
type Params = Record<string, string | number | undefined>;
const POLL_MS = 15_000;

// limit을 주면 그만큼만 보여 주고, 끝에 '더 보기' 대신 moreTo 링크를 달아요 (첫 화면용)
export function LiveFeed({ params, showBoard = true, empty, live = true, limit, moreTo, exclude }: { params: Params; showBoard?: boolean; empty?: React.ReactNode; live?: boolean; limit?: number; moreTo?: string; exclude?: number[] }) {
  const key = JSON.stringify(params);
  const [allItems, setItems] = useState<PostSummary[]>([]);
  // 위에 이미 보인 글은 빼요. 다 빠지면 제목만 남지 않게 그대로 보여 줘요
  const kept = exclude?.length ? allItems.filter((p) => !exclude.includes(p.id)) : allItems;
  const items = kept.length ? kept : allItems;
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState<PostSummary[]>([]);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [, tick] = useState(0);
  const topId = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const canPoll = live && params.sort !== "hot" && !params.unanswered;

  // 처음 불러오기 (채널·필터가 바뀌면 새로)
  useEffect(() => {
    let dead = false;
    setLoading(true);
    setError(null);
    setPending([]);
    setFresh(new Set());
    api
      .get<{ items: PostSummary[]; hasMore: boolean }>(`/lounge/posts${qs({ ...params, page: 1 })}`)
      .then((r) => {
        if (dead) return;
        setItems(r.items);
        setHasMore(r.hasMore);
        setPage(1);
        topId.current = r.items.reduce((m, x) => Math.max(m, x.id), 0);
      })
      .catch((e) => !dead && setError(e))
      .finally(() => !dead && setLoading(false));
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // 새 글 확인: 화면이 보일 때만 15초마다, 다시 보이면 바로 한 번
  useEffect(() => {
    if (!canPoll || loading) return;
    let dead = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ ...params, after: topId.current })}`);
        if (dead || !r.items.length) return;
        topId.current = r.items.reduce((m, x) => Math.max(m, x.id), topId.current);
        setPending((cur) => {
          const seen = new Set(cur.map((x) => x.id));
          return [...r.items.filter((x) => !seen.has(x.id)), ...cur];
        });
      } catch {
        /* 다음에 다시 */
      }
    };
    const t = window.setInterval(check, POLL_MS);
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, canPoll, loading]);

  // '방금', '3분 전' 같은 시간이 계속 맞게 1분마다 다시 그려요
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const showPending = () => {
    setItems((cur) => {
      const seen = new Set(pending.map((x) => x.id));
      return [...pending, ...cur.filter((x) => !seen.has(x.id))];
    });
    setFresh(new Set(pending.map((x) => x.id)));
    setPending([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const loadMore = useCallback(async () => {
    if (more || !hasMore) return;
    setMore(true);
    try {
      const r = await api.get<{ items: PostSummary[]; hasMore: boolean }>(`/lounge/posts${qs({ ...params, page: page + 1 })}`);
      setItems((cur) => {
        const seen = new Set(cur.map((x) => x.id));
        return [...cur, ...r.items.filter((x) => !seen.has(x.id))];
      });
      setHasMore(r.hasMore);
      setPage(page + 1);
    } catch (e) {
      setError(e);
    } finally {
      setMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [more, hasMore, page, key]);

  // 끝까지 내리면 자동으로 다음 글
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((es) => es[0].isIntersecting && loadMore(), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore]);

  if (loading) return <Loading />;
  return (
    <>
    {pending.length > 0 && (
      <div className="new-pill-wrap">
        <button className="new-pill" onClick={showPending}>
          <Icon name="chevron" size={14} /> 새 글 {pending.length}개 보기
        </button>
      </div>
    )}
    <div className="feed">
      <ErrorBox error={error} />
      {!allItems.length ? (
        <div className="feed-empty">{empty ?? <Empty>아직 글이 없어요. 첫 글을 남겨 주세요.</Empty>}</div>
      ) : (
        (limit ? items.slice(0, limit) : items).map((p) => <FeedCard key={p.id} p={p} showBoard={showBoard} fresh={fresh.has(p.id)} />)
      )}
      {limit && moreTo && allItems.length > 0 && (
        <div className="feed-more"><Link className="btn sm" to={moreTo}>커뮤니티에서 더 보기</Link></div>
      )}
      {!limit && hasMore && (
        <div ref={sentinel} className="feed-more">
          <button className="btn sm" disabled={more} onClick={loadMore}>{more ? "불러오는 중…" : "더 보기"}</button>
        </div>
      )}
    </div>
    </>
  );
}

// ── 채널 바 (블라인드의 토픽 바) ──
export const CHANNELS = [
  { id: "", label: "전체" },
  { id: "hot", label: "뜨는 이야기" },
  { id: "ask", label: "답을 기다리는 질문" },
  { id: "local", label: "동네" },
  { id: "topic", label: "토픽" },
  { id: "industry", label: "업계 라운지" },
  { id: "open", label: "건물주·임차인" },
] as const;
export type ChannelId = (typeof CHANNELS)[number]["id"];

export function channelParams(ch: string): Params {
  if (ch === "hot") return { sort: "hot" };
  if (ch === "ask") return { unanswered: "1" };
  if (ch === "local") return { local: "1" };
  if (ch === "industry" || ch === "open" || ch === "topic") return { group: ch };
  return {};
}

const BOARD_ORDER = [...LOUNGES].sort((a, b) => Number(b.featured) - Number(a.featured));

// 처음에는 큰 묶음만, 묶음이나 게시판을 고르면 그 묶음의 게시판을 뒤에 펼쳐요
export function ChannelBar({ active }: { active: string }) {
  const group = LOUNGES.find((l) => l.id === active)?.group ?? (active === "topic" || active === "industry" || active === "open" ? active : null);
  const boards = group ? BOARD_ORDER.filter((l) => l.group === group) : [];
  const bar = useRef<HTMLDivElement>(null);
  // 고른 채널이 화면 밖이면 보이게 옆으로 밀어 줘요
  useEffect(() => {
    const el = bar.current;
    const on = el?.querySelector<HTMLElement>(".on");
    if (!el || !on) return;
    const b = el.getBoundingClientRect();
    const r = on.getBoundingClientRect();
    if (r.left < b.left || r.right > b.right) el.scrollTo({ left: el.scrollLeft + r.left - b.left - 16, behavior: "smooth" });
  }, [active]);
  return (
    <div className="channel-bar-wrap">
      <div className="channel-bar" ref={bar} role="tablist" aria-label="커뮤니티 채널">
        {CHANNELS.map((c) => (
          <Link key={c.id || "all"} role="tab" aria-selected={active === c.id} className={`ch${active === c.id ? " on" : ""}${group === c.id && active !== c.id ? " in" : ""}${c.id === "hot" ? " hot" : ""}`} to={c.id ? `/lounge?ch=${c.id}` : "/lounge"}>
            {c.id === "hot" && <Icon name="flame" size={14} />}
            {c.label}
          </Link>
        ))}
        {boards.length > 0 && <span className="ch-sep" aria-hidden />}
        {boards.map((l) => (
          <Link key={l.id} role="tab" aria-selected={active === l.id} className={`ch board ${l.group}${active === l.id ? " on" : ""}`} to={`/lounge/${l.id}`}>
            {l.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

// ── 글쓰기 입구 (블라인드의 "무슨 이야기를 하고 있나요?") ──
export function Composer({ lounge }: { lounge?: string }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const board = LOUNGES.find((l) => l.id === lounge);
  const industryBoard = board?.group === "industry";
  const writeUrl = `/lounge/write${qs({ lounge: lounge || (me?.lounge ? undefined : "owners") })}`;
  let as: React.ReactNode;
  if (!me) as = "로그인하면 이름 없이 글을 쓸 수 있어요";
  else if (me.isAdmin) as = "부동판 운영팀으로 보여요";
  else if (me.lounge && (industryBoard || !board)) as = <>{labelOf(INDUSTRIES, me.lounge.industry)} · {labelOf(YEARS_BANDS, me.lounge.years)}으로 보여요</>;
  else if (industryBoard) as = "업계 인증한 사람만 이 라운지에 쓸 수 있어요";
  else if (board?.group === "topic") as = me.lounge ? "업종·연차나 고른 역할로 보여요" : "이름 없이 고른 역할만 보여요";
  else as = "이름 없이 건물주·임차인 같은 역할만 보여요";
  const go = () => {
    if (!me) return nav(`/login?next=${encodeURIComponent(writeUrl)}`);
    if (industryBoard && !me.lounge && !me.isAdmin) return nav("/verify?type=lounge");
    nav(writeUrl);
  };
  return (
    <button className="composer" onClick={go}>
      <span className="cp-avatar" aria-hidden><Icon name="users" size={18} /></span>
      <span className="cp-text">
        <b>{board ? `${board.label}에 이야기 남기기` : "익명으로 이야기를 시작해 보세요"}</b>
        <span>{as}</span>
      </span>
      <span className="cp-btn"><Icon name="plus" size={16} /> 글쓰기</span>
    </button>
  );
}

// 휴대폰: 떠 있는 글쓰기 버튼
export function WriteFab({ lounge }: { lounge?: string }) {
  const { me } = useAuth();
  const to = `/lounge/write${qs({ lounge: lounge || (me?.lounge ? undefined : "owners") })}`;
  return (
    <Link className="write-fab" to={me ? to : `/login?next=${encodeURIComponent(to)}`} aria-label="글쓰기">
      <Icon name="plus" size={24} />
    </Link>
  );
}

// ── 지금 뜨는 이야기 · 답을 기다리는 질문 ──
// 공감이나 댓글이 하나라도 붙은 이번 주 글만 '뜨는 이야기'로 봐요 (반응 없는 새 글을 인기글이라고 부르지 않게)
export function useHot() {
  const { data, loading } = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ sort: "hot" })}`), []);
  return { items: (data?.items ?? []).filter((p) => p.like_count > 0 || p.comment_count > 0), loading };
}
export function useWaiting() {
  const { data, loading } = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ unanswered: "1" })}`), []);
  return { items: data?.items ?? [], loading };
}

// lead: 1위 글을 크게(제목 두 줄 + 공감·댓글·조회) 보여 줘요
export function HotRank({ items, compact, lead }: { items: PostSummary[]; compact?: boolean; lead?: boolean }) {
  const first = lead ? items[0] : null;
  const rest = first ? items.slice(1) : items;
  return (
    <>
      {first && (
        <Link to={`/lounge/post/${first.id}`} className="hot-lead">
          <span className="hl-top"><b>1위</b>{labelOf(LOUNGES, first.lounge)}</span>
          <span className="hl-t">{first.title}</span>
          <span className="hl-m"><Stats p={first} /></span>
        </Link>
      )}
      {rest.length > 0 && (
        <ol className={`hot-rank${compact ? " compact" : ""}`} start={first ? 2 : 1}>
          {rest.map((p, j) => {
            const i = first ? j + 1 : j;
            return (
              <li key={p.id}>
                <Link to={`/lounge/post/${p.id}`}>
                  <b className={i < 3 ? "top" : ""}>{i + 1}</b>
                  <span className="hr-t">{p.title}</span>
                  {p.comment_count > 0 && <span className="hr-c">{p.comment_count}</span>}
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

// 뜨는 글이 없으면 칸을 통째로 숨겨요 (빈 칸을 보여 주지 않게)
export function HotCard({ items, className, lead }: { items: PostSummary[]; className: string; lead?: boolean }) {
  if (!items.length) return null;
  return (
    <section className={className}>
      <div className="rail-head"><h3><Icon name="flame" size={16} /> 지금 뜨는 이야기</h3><Link className="tiny link" to="/lounge?ch=hot">더 보기</Link></div>
      <HotRank items={items} compact lead={lead} />
    </section>
  );
}

export const WAITING_SHOWN = 4;
export function Waiting({ items, className = "waiting-home" }: { items: PostSummary[]; className?: string }) {
  if (!items.length) return null;
  return (
    <section className={className}>
      <div className="rail-head"><h3><Icon name="chat" size={16} /> 답을 기다리는 질문</h3><Link className="tiny link" to="/lounge?ch=ask">더 보기</Link></div>
      <ul className="wh-list">
        {items.slice(0, WAITING_SHOWN).map((p) => (
          <li key={p.id}>
            <Link to={`/lounge/post/${p.id}`}>
              <span className="wh-t">{p.title}</span>
              <span className="wh-m">{labelOf(LOUNGES, p.lounge)} · {timeAgo(p.created_at)}</span>
              <span className="wh-cta">답하기</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BoardDirectory({ boards, active }: { boards: BoardInfo[]; active?: string }) {
  const openSec = boards.find((b) => b.id === active)?.section ?? LOUNGE_SECTIONS.find((s) => s.group === active)?.id ?? "topic";
  return (
    <div className="board-dir">
      {LOUNGE_SECTIONS.map((s) => {
        const list = boards.filter((b) => b.section === s.id);
        if (!list.length) return null;
        return (
          // 게시판이 많아서 묶음별로 접어 두고, 보고 있는 묶음(없으면 토픽)만 펼쳐요
          <details key={`${s.id}-${openSec === s.id}`} className="bd-sec" open={openSec === s.id}>
            <summary className="bd-head">{s.group === "industry" ? <Icon name="shield" size={12} /> : s.group === "topic" ? <Icon name="chat" size={12} /> : <Icon name="users" size={12} />}{s.group === "industry" ? `업계 라운지 · ${s.label}` : s.label}<Icon name="chevron" size={14} /></summary>
            {list.map((b) => (
              <Link key={b.id} to={`/lounge/${b.id}`} className={`bd-row${active === b.id ? " on" : ""}`}>
                <span>{b.label}</span>
                {b.posts >= COUNT_MIN && <span className="bd-n">{b.posts}</span>}
              </Link>
            ))}
          </details>
        );
      })}
    </div>
  );
}

export function Rail({ boards, active, hot }: { boards: BoardInfo[]; active?: string; hot: PostSummary[] }) {
  return (
    <aside className="cm-rail">
      <HotCard className="rail-card" items={active === "hot" ? [] : hot.slice(0, 10)} />
      <section className="rail-card">
        <div className="rail-head"><h3>게시판</h3></div>
        <BoardDirectory boards={boards} active={active} />
      </section>
      <p className="tiny muted rail-foot">
        <Link to="/legal/policy">운영정책</Link> · 글에는 회사명·실명 없이 업종·연차나 역할만 보여요.
      </p>
    </aside>
  );
}

// ── 지금 채팅방 (커뮤니티 첫 화면) ──
type ChatRoomSummary = (typeof CHAT_ROOMS)[number] & { online: number; readable: boolean; lastBody: string | null };
export function ChatStrip() {
  const [rooms, setRooms] = useState<ChatRoomSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.get<{ items: ChatRoomSummary[] }>("/chat/rooms").then((r) => alive && setRooms(r.items)).catch(() => {});
    load();
    // 휴대폰 첫 화면 띠: 1분마다, 화면이 보일 때만 새로 받는다(돌아오면 바로 한 번)
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  const total = rooms?.reduce((n, r) => n + r.online, 0) ?? 0;
  const list = (rooms ?? CHAT_ROOMS.map((r) => ({ ...r, online: 0, readable: true, lastBody: null }))) as ChatRoomSummary[];
  return (
    <section className="chat-strip">
      <div className="cs-head">
        <h3>{total >= ONLINE_MIN && <span className="ch-live" aria-hidden />} 실시간 채팅</h3>
        <span className="tiny muted">{total >= ONLINE_MIN ? `${total}명 접속 중` : "들어가면 바로 대화해요"}</span>
        <Link className="tiny link" to="/lounge/chat">더 보기</Link>
      </div>
      <div className="cs-rooms">
        {list.map((r) => (
          <Link key={r.id} className="cs-room" to={`/lounge/chat/${r.id}`}>
            <span className="cs-ico" aria-hidden><Icon name={CHAT_ROOMS.find((x) => x.id === r.id)?.icon ?? "chat"} size={20} /></span>
            <span className="cs-name">{r.label}</span>
            <span className={`cs-n${r.online >= ONLINE_MIN ? " on" : ""}`}>{r.online >= ONLINE_MIN ? `${r.online}명` : r.access === "industry" ? "인증" : "입장"}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
