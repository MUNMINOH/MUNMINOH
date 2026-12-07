import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LOUNGES, LOUNGE_GROUPS, LOUNGE_SECTIONS, type LoungeGroup, type LoungeSection, labelOf } from "../../shared/constants";
import { api, qs, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, Empty, Icon, Loading, timeAgo, useAsync } from "../components/ui";

type LoungeInfo = { id: string; label: string; group: LoungeGroup; section: LoungeSection; featured: boolean; desc: string; posts: number; lastAt: string | null };

export const areaUrl = (a: string) => `/lounge/area/${encodeURIComponent(a)}`;

export function PostList({ items, showLounge, empty }: { items: PostSummary[]; showLounge?: boolean; empty?: string }) {
  if (!items.length) return <Empty>{empty ?? "아직 글이 없어요. 첫 글을 남겨 주세요."}</Empty>;
  return (
    <div className="list">
      {items.map((p) => (
        <Link key={p.id} to={`/lounge/post/${p.id}`} className="list-item">
          {(showLounge || p.area) && (
            <div className="li-board">
              {showLounge && labelOf(LOUNGES, p.lounge)}
              {p.area && <span className="area-tag"><Icon name="pin" size={12} />{p.area}</span>}
            </div>
          )}
          <div className="li-title">
            {p.tag && <span className="post-tag">{p.tag}</span>}
            {!!p.solved && <span className="solved-tag"><Icon name="check" size={12} /> 해결</span>}
            {p.title}
          </div>
          {p.excerpt && <div className="li-excerpt">{p.excerpt}</div>}
          <div className="li-meta">
            <AuthorTag industry={p.author_industry} years={p.author_years} />
            <span>{timeAgo(p.created_at)}</span>
            <span>공감 {p.like_count}</span>
            <span>댓글 {p.comment_count}</span>
            <span>조회 {p.views}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function LoungeIntro({ group = "industry" }: { group?: LoungeGroup }) {
  const { me } = useAuth();
  if (group === "open") {
    if (me) return null;
    return (
      <div className="lounge-intro open">
        <span>가입하면 누구나 써요. 이름 없이 <b>건물주·임차인 같은 역할</b>만 보여요.</span>
        <Link className="btn sm primary" to="/signup?next=/lounge">가입하기</Link>
      </div>
    );
  }
  if (me?.lounge) return null;
  return (
    <div className="lounge-intro">
      <span>업계 인증을 한 사람만 글을 써요. 글에는 회사명 없이 <b>업종 · 연차</b>만 보여요.</span>
      <Link className="btn sm primary" to="/verify?type=lounge"><Icon name="shield" size={15} /> 업계 인증</Link>
    </div>
  );
}

function Tiles({ items }: { items: LoungeInfo[] }) {
  return (
    <div className="lounge-grid">
      {items.map((l) => (
        <Link key={l.id} to={`/lounge/${l.id}`} className={`lounge-tile ${l.group}`}>
          <div className="row between">
            <h3>{l.label}</h3>
            {l.featured && <span className="pick">추천</span>}
          </div>
          <p className="d">{l.desc}</p>
          <p className="n">글 {l.posts}개{l.lastAt ? ` · 최근 ${timeAgo(l.lastAt)}` : ""}</p>
        </Link>
      ))}
    </div>
  );
}

// 글이 쌓이기 전에는 추천 게시판만 보이고, 나머지는 '더 보기'로 접어 둬요. 글이 3개 이상 모이면 자동으로 펼쳐져요
const SHOW_AT = 3;
const visible = (l: LoungeInfo) => l.featured || l.posts >= SHOW_AT;

function Sections({ group, items }: { group: LoungeGroup; items: LoungeInfo[] }) {
  const [all, setAll] = useState(false);
  const hidden = items.filter((l) => !visible(l)).length;
  return (
    <>
      {LOUNGE_SECTIONS.filter((s) => s.group === group).map((s) => {
        const list = items.filter((l) => l.section === s.id && (all || visible(l)));
        if (!list.length) return null;
        return (
          <div key={s.id} className="cs-sub">
            <div className="cs-sub-head"><h3>{s.label}</h3><span className="muted small">{s.desc}</span></div>
            <Tiles items={list} />
          </div>
        );
      })}
      {hidden > 0 && (
        <button className="btn more-boards" onClick={() => setAll(!all)}>
          {all ? "접기" : <>게시판 {hidden}개 더 보기 <span className="muted small">· {items.filter((l) => !visible(l)).map((l) => l.label).join(", ")}</span></>}
        </button>
      )}
    </>
  );
}

// 동네 찾기: 동네 이름을 넣으면 그 동네 이야기를 게시판 상관없이 모아 봐요 (호갱노노식 장소별 이야기)
export function AreaFinder({ areas }: { areas: { area: string; n: number }[] }) {
  const nav = useNavigate();
  const [v, setV] = useState("");
  return (
    <div className="area-finder">
      <form className="row" onSubmit={(e) => { e.preventDefault(); const a = v.trim(); if (a) nav(areaUrl(a)); }}>
        <Icon name="pin" size={16} />
        <input className="input pill-input" placeholder="우리 동네 찾기 (예: 성수동)" maxLength={12} value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn sm">보기</button>
      </form>
      {areas.length > 0 && (
        <div className="chips wrap">
          {areas.map((a) => (
            <Link key={a.area} className="chip" to={areaUrl(a.area)}>{a.area} <span className="muted">{a.n}</span></Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Lounge() {
  const { me } = useAuth();
  const lounges = useAsync(() => api.get<{ items: LoungeInfo[]; areas: { area: string; n: number }[] }>("/lounge"), []);
  const hot = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ sort: "hot" })}`), []);
  const latest = useAsync(() => api.get<{ items: PostSummary[] }>("/lounge/posts"), []);
  const waiting = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ unanswered: "1" })}`), []);
  const of = (g: LoungeGroup) => lounges.data?.items.filter((l) => l.group === g) ?? [];
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>커뮤니티</h1>
          <p className="muted">업계 사람들의 익명 라운지, 건물주·임차인들의 모임</p>
        </div>
        <Link className="btn primary" to={me?.lounge ? "/lounge/write" : "/lounge/write?lounge=owners"}><Icon name="plus" size={16} /> 글쓰기</Link>
      </div>
      {lounges.loading ? <Loading /> : (
        <div className="stack lg">
          {(waiting.data?.items.length ?? 0) > 0 && (
            <section className="card waiting">
              <div className="section-title"><h2><Icon name="chat" size={18} /> 답을 기다리는 질문</h2><span className="small muted">겪어 본 이야기로 답해 주세요</span></div>
              <PostList items={waiting.data!.items.slice(0, 5)} showLounge />
            </section>
          )}
          <section className="community-sec industry">
            <div className="cs-head">
              <span className="cs-eyebrow"><Icon name="shield" size={14} /> {LOUNGE_GROUPS.industry.tagline}</span>
              <h2>{LOUNGE_GROUPS.industry.label}</h2>
              <p className="muted">중개·시행·자산운용·신탁·PM 업계 사람끼리. 연봉·수수료 이야기부터 공동중개 상대 찾기까지.</p>
            </div>
            <LoungeIntro />
            <Sections group="industry" items={of("industry")} />
          </section>
          <section className="community-sec open">
            <div className="cs-head">
              <span className="cs-eyebrow"><Icon name="users" size={14} /> {LOUNGE_GROUPS.open.tagline}</span>
              <h2>{LOUNGE_GROUPS.open.label}</h2>
              <p className="muted">공실·임대료·권리금·첫 건물 고민을 겪어 본 사람에게 묻고, 동네별로 모여요.</p>
            </div>
            <LoungeIntro group="open" />
            <AreaFinder areas={lounges.data?.areas ?? []} />
            <Sections group="open" items={of("open")} />
          </section>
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
      )}
    </main>
  );
}
