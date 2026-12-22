import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { LoungeGroup } from "../../shared/constants";
import { api, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { type BoardInfo, CHANNELS, ChannelBar, ChatStrip, Composer, FeedCard, HotRank, LiveFeed, Rail, WriteFab, areaUrl, channelParams, useIndustryReadable } from "../components/Community";
import { Empty, Icon, useAsync } from "../components/ui";

export { areaUrl };

// 다른 화면(동네 이야기 등)에서도 쓰는 글 목록: 커뮤니티 피드와 같은 카드
export function PostList({ items, showLounge, empty }: { items: PostSummary[]; showLounge?: boolean; empty?: string }) {
  if (!items.length) return <Empty>{empty ?? "아직 글이 없어요. 첫 글을 남겨 주세요."}</Empty>;
  return <div className="feed">{items.map((p) => <FeedCard key={p.id} p={p} showBoard={!!showLounge} />)}</div>;
}

export function LoungeIntro({ group = "industry" }: { group?: LoungeGroup }) {
  const { me } = useAuth();
  if (group === "topic") {
    if (me) return null;
    return (
      <div className="lounge-intro open">
        <span>토픽은 누구나 읽고, 가입하면 쓸 수 있어요. 업계 인증한 분은 <b>업종·연차</b>, 아니면 고른 <b>역할</b>만 보여요.</span>
        <Link className="btn sm primary" to="/signup?next=/lounge?ch=topic">가입하기</Link>
      </div>
    );
  }
  if (group === "open") {
    if (me) return null;
    return (
      <div className="lounge-intro open">
        <span>누구나 읽고, 가입하면 쓸 수 있어요. 이름 없이 <b>건물주·임차인 같은 역할</b>만 보여요.</span>
        <Link className="btn sm primary" to="/signup?next=/lounge">가입하기</Link>
      </div>
    );
  }
  if (me?.lounge) return null;
  return (
    <div className="lounge-intro">
      <span>업계 인증한 사람만 들어와 읽고 써요. 글에는 회사명·이름 없이 <b>업종·연차</b>만 보여요.</span>
      <Link className="btn sm primary" to="/verify?type=lounge"><Icon name="shield" size={15} /> 업계 인증</Link>
    </div>
  );
}

// 업계 라운지를 읽을 수 없는 사람에게: 잠금 안내
export function IndustryLocked() {
  const { me, config } = useAuth();
  const how = config?.mailEnabled === false ? "명함·재직증명서" : "회사 메일·명함·재직증명서";
  return (
    <div className="locked-card">
      <span className="lk-ico"><Icon name="shield" size={22} /></span>
      <h3>업계 사람만 보는 라운지예요</h3>
      <p>{how}로 재직을 확인받으면 업종 라운지와 중개 실무(공동중개·실무 Q&A·사무소 운영)에 들어와 읽고 쓸 수 있어요. 제출한 서류는 확인 후 바로 지우고, 글에는 업종·연차만 보여요.</p>
      <Link className="btn primary" to={me ? "/verify?type=lounge" : "/signup?next=%2Fverify%3Ftype%3Dlounge"}>업계 인증하고 보기</Link>
    </div>
  );
}

// 동네 찾기: 동네 이름을 넣으면 그 동네 이야기를 게시판 상관없이 모아 봐요
// 동네 글이 쌓이기 전에도 들어갈 길이 있게 기본 동네를 붙여요 (2026-12-22 기준 매매가 많고 상권 공실률 자료가 있는, 이름이 '동'인 서울 동네)
const START_AREAS = ["성수동", "논현동", "신사동", "역삼동", "서교동", "신당동", "영등포동", "서초동"];
export function AreaFinder({ areas, limit }: { areas: { area: string; n: number }[]; limit?: number }) {
  const nav = useNavigate();
  const chips = [...areas, ...START_AREAS.filter((s) => !areas.some((a) => a.area === s)).map((area) => ({ area, n: 0 }))].slice(0, limit);
  const [v, setV] = useState("");
  return (
    <section className="area-finder" aria-labelledby="area-finder-t">
      <h3 id="area-finder-t">동네 이야기와 서울 건물 실거래·공실률</h3>
      <form className="row" onSubmit={(e) => { e.preventDefault(); const a = v.trim(); if (a) nav(areaUrl(a)); }}>
        <Icon name="pin" size={16} />
        <input className="input pill-input" aria-label="동네 이름" placeholder="우리 동네 찾기 (예: 성수동)" maxLength={12} value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn sm">보기</button>
      </form>
      <div className="chips wrap">
        {chips.map((a) => (
          <Link key={a.area} className="chip" to={areaUrl(a.area)}>{a.area}{a.n > 0 && <span className="muted"> {a.n}</span>}</Link>
        ))}
      </div>
    </section>
  );
}

const EMPTY: Record<string, string> = {
  "": "아직 글이 없어요. 첫 이야기를 남겨 주세요.",
  hot: "이번 주 인기글이 아직 없어요. 공감과 댓글이 많은 글이 여기 올라와요.",
  ask: "지금은 답을 기다리는 질문이 없어요.",
  local: "동네를 붙인 글이 아직 없어요. 글을 쓸 때 동네를 적으면 여기 모여요.",
  topic: "토픽에 아직 글이 없어요. 가입하면 누구나 첫 글을 쓸 수 있어요.",
  industry: "업계 라운지에 아직 글이 없어요.",
  open: "건물주·임차인 모임에 아직 글이 없어요.",
};

export default function Lounge() {
  const [sp, setSp] = useSearchParams();
  const query = (sp.get("q") || "").trim();
  const [qIn, setQIn] = useState(query);
  // 뒤로 가기·채널 이동으로 주소가 바뀌면 입력칸도 맞춰요
  useEffect(() => setQIn(query), [query]);
  const raw = sp.get("ch") || "";
  const ch = CHANNELS.some((c) => c.id === raw) ? raw : "";
  const readable = useIndustryReadable();
  const info = useAsync(() => api.get<{ items: BoardInfo[]; areas: { area: string; n: number }[] }>("/lounge"), []);
  return (
    <main className="page community">
      <div className="cm-head">
        <h1>커뮤니티 <span className="live-dot" title="새 글이 올라오면 위에 알려 드려요">실시간</span></h1>
        <p className="muted">누구나 읽는 토픽과 건물주·임차인 모임, 업계 인증한 사람만 들어가는 업계 라운지. 글에는 이름 없이 업종·연차나 역할만 보여요.</p>
        <form
          className="bf-search grow cm-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const next = new URLSearchParams(sp);
            if (qIn.trim()) next.set("q", qIn.trim()); else next.delete("q");
            next.delete("ch"); // 검색은 언제나 전체 글에서
            setSp(next);
          }}
        >
          <Icon name="search" size={15} />
          <input type="search" enterKeyHint="search" placeholder="커뮤니티 글 검색" value={qIn} maxLength={40} onChange={(e) => setQIn(e.target.value)} aria-label="커뮤니티 글 검색" />
          {query && <button type="button" aria-label="검색 지우기" onClick={() => { setQIn(""); const next = new URLSearchParams(sp); next.delete("q"); setSp(next); }}>×</button>}
        </form>
      </div>
      <ChannelBar active={ch} />
      <div className="cm-layout">
        <div className="cm-main">
          <Composer />
          {query && !(ch === "industry" && !readable) && <p className="search-note"><b>‘{query}’</b> {ch ? `${CHANNELS.find((c) => c.id === ch)?.label ?? ""} 안에서 ` : ""}검색 결과</p>}
          {ch === "" && !query && <ChatStrip />}
          {ch === "" && !query && (
            <section className="hot-strip">
              <div className="rail-head"><h3><Icon name="flame" size={15} /> 실시간 인기글</h3><Link className="tiny link" to="/lounge?ch=hot">더 보기</Link></div>
              <HotRank limit={5} compact />
            </section>
          )}
          {(ch === "local" || (ch === "" && !query)) && <AreaFinder areas={info.data?.areas ?? []} limit={ch ? undefined : 8} />}
          {ch === "industry" && !readable ? (
            <IndustryLocked />
          ) : (
            <>
              {!readable && ch !== "open" && ch !== "topic" && (
                <Link className="feed-note" to="/lounge?ch=industry"><Icon name="shield" size={14} /> 업계 라운지 글은 업계 인증 후 함께 보여요</Link>
              )}
              <LiveFeed key={query} params={query ? { ...channelParams(ch), q: query } : channelParams(ch)} live={!query} empty={<Empty>{query ? "찾는 글이 아직 없어요. 직접 물어보세요 — 이름 없이 업종·연차나 역할만 보여요." : EMPTY[ch]}</Empty>} />
            </>
          )}
        </div>
        <Rail boards={info.data?.items ?? []} active={ch} />
      </div>
      <WriteFab />
    </main>
  );
}
