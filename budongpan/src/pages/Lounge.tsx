import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LOUNGES, type LoungeGroup } from "../../shared/constants";
import { api, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { type BoardInfo, CHANNELS, COUNT_MIN, ChannelBar, Composer, FeedCard, HotCard, LiveFeed, Rail, START_AREAS, WriteFab, areaUrl, channelParams, useHot, useIndustryReadable } from "../components/Community";
import { Empty, Icon, useAsync } from "../components/ui";

export { areaUrl };

// 다른 화면(동네 이야기 등)에서도 쓰는 글 목록: 커뮤니티 피드와 같은 카드
export function PostList({ items, showLounge, empty }: { items: PostSummary[]; showLounge?: boolean; empty?: string }) {
  if (!items.length) return <Empty>{empty ?? "아직 글이 없어요. 첫 글을 남겨 주세요."}</Empty>;
  return <div className="feed">{items.map((p) => <FeedCard key={p.id} p={p} showBoard={!!showLounge} />)}</div>;
}

// quiet: 같은 화면에 다른 검정 버튼이 있을 때 (검정 실행 버튼은 한 화면에 하나)
export function LoungeIntro({ group = "industry", quiet }: { group?: LoungeGroup; quiet?: boolean }) {
  const btn = `btn sm${quiet ? "" : " primary"}`;
  const { me } = useAuth();
  if (group === "topic") {
    if (me) return null;
    return (
      <div className="lounge-intro open">
        <span>토픽은 누구나 읽고, 가입하면 쓸 수 있어요. 업계 인증한 분은 <b>업종·연차</b>, 아니면 고른 <b>역할</b>만 보여요.</span>
        <Link className={btn} to="/signup?next=/lounge?ch=topic">가입하기</Link>
      </div>
    );
  }
  if (group === "open") {
    if (me) return null;
    return (
      <div className="lounge-intro open">
        <span>누구나 읽고, 가입하면 쓸 수 있어요. 이름 없이 <b>건물주·임차인 같은 역할</b>만 보여요.</span>
        <Link className={btn} to="/signup?next=/lounge">가입하기</Link>
      </div>
    );
  }
  if (me?.lounge) return null;
  return (
    <div className="lounge-intro">
      <span>업계 인증한 사람만 들어와 읽고 써요. 글에는 회사명·이름 없이 <b>업종·연차</b>만 보여요.</span>
      <Link className={btn} to="/verify?type=lounge"><Icon name="shield" size={15} /> 업계 인증</Link>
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
      <p>{how}로 재직을 확인받으면 중개·시행·운용·신탁·감정평가 등 {LOUNGES.filter((l) => l.group === "industry").length}개 방에서 읽고 쓸 수 있어요. 서류는 확인 후 바로 지우고, 글에는 업종·연차만 보여요.</p>
      <Link className="btn primary" to={me ? "/verify?type=lounge" : "/signup?next=%2Fverify%3Ftype%3Dlounge"}>업계 인증하고 보기</Link>
    </div>
  );
}

// 동네 찾기: 동네 이름을 넣으면 그 동네 이야기를 게시판 상관없이 모아 봐요
export function AreaFinder({ areas }: { areas: { area: string; n: number }[] }) {
  const nav = useNavigate();
  const chips = [...areas, ...START_AREAS.filter((s) => !areas.some((a) => a.area === s)).map((area) => ({ area, n: 0 }))];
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
          <Link key={a.area} className="chip" to={areaUrl(a.area)}>{a.area}{a.n >= COUNT_MIN && <span className="muted"> {a.n}</span>}</Link>
        ))}
      </div>
    </section>
  );
}

const EMPTY: Record<string, string> = {
  "": "아직 글이 없어요. 첫 이야기를 남겨 주세요.",
  hot: "이번 주에 올라온 글이 아직 없어요. 첫 이야기를 남겨 주세요.",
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
  const locked = ch === "industry" && !readable;
  const hot = useHot();
  const info = useAsync(() => api.get<{ items: BoardInfo[]; areas: { area: string; n: number }[] }>("/lounge"), []);
  return (
    <main className="page community">
      <div className="cm-head">
        <h1>커뮤니티</h1>
        <p className="muted">글에는 이름 없이 업종·연차나 역할만 보여요.</p>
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
          {!locked && <Composer />}
          {query && !locked && <p className="search-note"><b>‘{query}’</b> {ch ? `${CHANNELS.find((c) => c.id === ch)?.label ?? ""} 안에서 ` : ""}검색 결과</p>}
          {ch === "" && !query && <HotCard className="hot-strip" items={hot.items.slice(0, 3)} />}
          {ch === "local" && <AreaFinder areas={info.data?.areas ?? []} />}
          {locked ? (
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
        <Rail boards={info.data?.items ?? []} active={ch} hot={hot.items} />
      </div>
      {!locked && <WriteFab />}
    </main>
  );
}
