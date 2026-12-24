import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LOUNGES, LOUNGE_GROUPS, LOUNGE_SECTIONS, boardTags } from "../../shared/constants";
import { api } from "../api";
import { type BoardInfo, COUNT_MIN, ChannelBar, Composer, LiveFeed, Rail, WriteFab, useHot, useIndustryReadable } from "../components/Community";
import { Empty, Icon, useAsync } from "../components/ui";
import { useAuth } from "../auth";
import { IndustryLocked, LoungeIntro, areaUrl } from "./Lounge";

// 게시판 화면: 커뮤니티 피드와 같은 모양에 말머리·정렬·동네·검색 필터
export default function LoungeBoard() {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const lounge = LOUNGES.find((l) => l.id === slug);
  const readable = useIndustryReadable();
  const { me: user } = useAuth();
  const info = useAsync(() => api.get<{ items: BoardInfo[] }>("/lounge"), []);
  const hot = useHot();
  const [q, setQ] = useState("");
  const area = sp.get("area") || "";
  const tag = sp.get("tag") || "";
  const sort = sp.get("sort") === "hot" ? "hot" : "";
  const query = sp.get("q") || "";
  const [areaIn, setAreaIn] = useState(area);
  if (!lounge) return <main className="page narrow"><div className="empty">없는 게시판이에요.</div></main>;
  const open = lounge.group !== "industry"; // 토픽·모임은 누구나 읽어요
  const group = LOUNGE_GROUPS[lounge.group];
  const section = LOUNGE_SECTIONS.find((s) => s.id === lounge.section);
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v); else next.delete(k);
    setSp(next, { replace: true });
  };
  const tags = boardTags(lounge.id);
  const me = info.data?.items.find((b) => b.id === lounge.id);
  const locked = !open && !readable;
  return (
    <main className="page community">
      <ChannelBar active={lounge.id} />
      <div className="cm-layout">
        <div className="cm-main">
          <header className={`board-hero ${lounge.group}`}>
            <div className="bh-crumb">
              <Link to={`/lounge?ch=${lounge.group}`}>{group.label}</Link>{section && section.label !== group.label ? <> › {section.label}</> : null}
            </div>
            <h1>{lounge.label}{area && <span className="area-title"> · {area}</span>}</h1>
            <p>{lounge.desc}</p>
            {me && me.posts >= COUNT_MIN && <span className="bh-n">글 {me.posts}개</span>}
          </header>
          {locked ? (
            <IndustryLocked />
          ) : (
            <>
              {/* 비회원은 글 아래 안내(가입하기)로 충분해서 글쓰기 입구는 회원에게만 */}
              {(user || lounge.group === "industry") && <Composer lounge={lounge.id} />}
              <div className="board-filters">
                <div className="chips tag-chips">
                  <button className={`chip ${!tag ? "on" : ""}`} onClick={() => setParam("tag", "")}>전체</button>
                  {tags.map((t) => (
                    <button key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setParam("tag", tag === t ? "" : t)}>{t}</button>
                  ))}
                </div>
                <div className="bf-row">
                  <div className="seg">
                    <button className={!sort ? "on" : ""} onClick={() => setParam("sort", "")}>최신</button>
                    <button className={sort ? "on" : ""} onClick={() => setParam("sort", "hot")}>인기</button>
                  </div>
                  <form className="bf-search" onSubmit={(e) => { e.preventDefault(); setParam("area", areaIn.trim()); }}>
                    <Icon name="pin" size={14} />
                    <input placeholder={lounge.group === "open" ? "동네" : "지역"} maxLength={12} value={areaIn} onChange={(e) => setAreaIn(e.target.value)} aria-label="동네로 거르기" />
                    {area && <button type="button" aria-label="동네 지우기" onClick={() => { setAreaIn(""); setParam("area", ""); }}>×</button>}
                  </form>
                  <form className="bf-search grow" onSubmit={(e) => { e.preventDefault(); setParam("q", q.trim()); }}>
                    <Icon name="search" size={14} />
                    <input placeholder="게시판 안 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="게시판 안 검색" />
                    {query && <button type="button" aria-label="검색 지우기" onClick={() => { setQ(""); setParam("q", ""); }}>×</button>}
                  </form>
                </div>
                {area && <Link className="small link" to={areaUrl(area)}><Icon name="pin" size={13} /> 모든 게시판의 {area} 이야기 모아 보기</Link>}
              </div>
              <LiveFeed
                params={{ lounge: lounge.id, sort: sort || undefined, area: area || undefined, tag: tag || undefined, q: query || undefined }}
                showBoard={false}
                live={!query}
                empty={<Empty>{query || area || tag ? "조건에 맞는 글이 없어요." : "아직 글이 없어요. 첫 글을 남겨 주세요."}</Empty>}
              />
              <LoungeIntro group={lounge.group} quiet />
            </>
          )}
        </div>
        <Rail boards={info.data?.items ?? []} active={lounge.id} hot={hot.items} />
      </div>
      {!locked && <WriteFab lounge={lounge.id} />}
    </main>
  );
}
