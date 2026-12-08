import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DEAL_TYPES, INDUSTRIES, JOB_ROLES, LOUNGES, PROMO, SANCTION_LEVELS, YEARS_BANDS, labelOf } from "../../shared/constants";
import { api, type JobSummary, type ListingSummary } from "../api";
import { useAuth } from "../auth";
import { GoogleMark } from "../components/GoogleButton";
import { KakaoMark } from "../components/KakaoButton";
import { BrokerReport } from "../components/Report";
import { Empty, ErrorBox, Gate, Icon, Loading, timeAgo, useAsync, useToast } from "../components/ui";
import { Kicker, priceText } from "./Home";
import { FavHeart } from "../components/FavHeart";
import { AppSettings } from "../components/AppSettings";

type MyListing = ListingSummary & { views: number; call_clicks: number; inquiry_count: number; unread_count: number };
type Inquiry = { id: number; listing_id: number; listing_title: string; name: string; phone: string; message: string; read_at: string | null; created_at: string };
type MyPost = { id: number; lounge: string; title: string; status: string; comment_count: number; like_count: number; views: number; created_at: string };

// 관심 매물 (매물 화면의 하트)
function Favorites({ data, loading }: { data: { items: ListingSummary[] } | null; loading: boolean }) {
  if (loading) return <Loading />;
  if (!data?.items.length) return <Empty>담은 매물이 없어요. 지도·매물 카드의 ♡를 누르면 여기 모여요. <Link className="link" to="/map">지도에서 찾기</Link></Empty>;
  return (
    <div className="list">
      {data.items.map((l) => (
        <div key={l.id} className="fav-wrap">
          <Link to={`/listings/${l.id}`} className="list-item fav-pad">
            <Kicker l={l} />
            <div className="li-title" style={{ marginTop: 4 }}>{priceText(l)} · {l.title}{l.status === "closed" && <span className="badge" style={{ marginLeft: 6 }}>거래 완료</span>}</div>
            <div className="li-meta"><span>{l.address}</span></div>
          </Link>
          <FavHeart id={l.id} className="in-row" />
        </div>
      ))}
    </div>
  );
}

// 운영 조치: 경고·이용 제한을 받았으면 사유와 기간을 보여 줘요 (운영정책 → 제재)
type SItem = { level: string; reason: string; until: string | null; created_at: string };
function Sanctions({ restrictedUntil }: { restrictedUntil?: string | null }) {
  const { data } = useAsync(() => api.get<{ items: SItem[] }>("/auth/sanctions"), []);
  const items = data?.items ?? [];
  if (!items.length && !restrictedUntil) return null;
  const end = (u: string) => (u.startsWith("9999") ? "영구" : `${u.slice(0, 10)}까지`);
  return (
    <section className={`card me-sec me-notice${restrictedUntil ? " on" : ""}`}>
      <h2>운영 조치</h2>
      {restrictedUntil && <p className="small"><b>{end(restrictedUntil)}</b> 글·댓글·채팅을 올릴 수 없어요. 글은 그대로 읽을 수 있어요.</p>}
      <div className="me-rows">
        {items.map((x, i) => (
          <div key={i} className="me-row">
            <div className="me-row-main">
              <b>{x.level === "lift" ? "제한 해제" : labelOf(SANCTION_LEVELS, x.level)}</b>
              <span className="small muted">{x.reason} · {x.created_at.slice(0, 10)}{x.until ? ` · ${end(x.until)}` : ""}</span>
            </div>
          </div>
        ))}
      </div>
      <p className="tiny muted">조치에 이의가 있으면 14일 안에 <a className="link" href="mailto:admin@budongpan.com">admin@budongpan.com</a>으로 소명해 주세요. 확인해서 조치할 이유가 없으면 바로 풀어 드려요. 조치 횟수는 1년이 지나면 셈에서 빠져요. <Link className="link" to="/legal/policy">운영정책</Link></p>
    </section>
  );
}

// 로그인 방법: 카카오·구글 연결·해제 (끊어도 로그인할 방법이 남을 때만 끊기)
const SOCIAL = [{ id: "kakao", name: "카카오" }, { id: "google", name: "구글" }] as const;
function LoginMethods() {
  const { me, config, refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState("");
  if (!me) return null;
  const on = (id: "kakao" | "google") => (id === "kakao" ? config?.kakaoLogin : config?.googleLogin);
  const ways = (me.hasPassword ? 1 : 0) + SOCIAL.filter((s) => me[s.id]).length;
  return (
    <section className="card me-sec">
      <h2>로그인 방법</h2>
      <div className="me-rows">
        {SOCIAL.filter((s) => on(s.id) || me[s.id]).map((s) => (
          <div key={s.id} className="me-row">
            <span className={`me-ic ${s.id}`}>{s.id === "kakao" ? <KakaoMark size={17} /> : <GoogleMark size={17} />}</span>
            <div className="me-txt"><b>{s.name}</b><span>{me[s.id] ? "연결됨 · 이 계정으로 바로 로그인해요" : `연결하면 ${s.name}로도 로그인해요`}</span></div>
            {me[s.id] ? (
              ways > 1 ? (
                <button className="btn sm ghost" disabled={!!busy} onClick={async () => {
                  if (!confirm(`${s.name} 연결을 끊을까요? 다른 로그인 방법으로는 계속 로그인할 수 있어요.`)) return;
                  setBusy(s.id);
                  try { await api.post(`/auth/${s.id}/unlink`); await refresh(); toast(`${s.name} 연결을 끊었어요`); } finally { setBusy(""); }
                }}>끊기</button>
              ) : <span className="me-ok"><Icon name="check" size={15} /> 연결됨</span>
            ) : (
              <a className="btn sm" href={`/api/auth/${s.id}/start?link=1&next=%2Fme`}>연결</a>
            )}
          </div>
        ))}
        <div className="me-row">
          <span className="me-ic mail"><Icon name="user" size={17} /></span>
          <div className="me-txt"><b>이메일·비밀번호</b><span>{me.hasPassword ? me.email : "카카오·구글로 가입해 비밀번호가 없어요"}</span></div>
          {me.hasPassword && <span className="me-ok"><Icon name="check" size={15} /> 사용 중</span>}
        </div>
      </div>
    </section>
  );
}

// 인증: 하는 일에 따라 필요한 인증만 (중개사면 건물주 인증은 숨김)
function Verifications() {
  const { me, config } = useAuth();
  if (!me) return null;
  const rows: { key: string; icon: Parameters<typeof Icon>[0]["name"]; title: string; desc: string; done: string | null; to: string; show: boolean }[] = [
    { key: "lounge", icon: "shield", title: "업계 인증", desc: "업계 라운지에서 읽고 쓰고, 글에는 업종·연차만 보여요", done: me.lounge ? `${labelOf(INDUSTRIES, me.lounge.industry)} · ${labelOf(YEARS_BANDS, me.lounge.years)}` : null, to: "/verify?type=lounge", show: true },
    { key: "broker", icon: "building", title: "중개사 인증", desc: "매물을 올리고 문의·성과 리포트를 받아요", done: me.broker ? me.broker.office : null, to: "/verify?type=broker", show: !!me.broker || !!config?.marketOpen },
    { key: "owner", icon: "home", title: "건물주 인증", desc: "등기부로 확인하고 내 건물을 직접 내놓아요", done: me.owner ? me.owner.property : null, to: "/verify?type=owner", show: !!me.owner || (!me.broker && !!config?.marketOpen) },
    { key: "recruiter", icon: "work", title: "구인 회사 인증", desc: "채용 공고를 올려요", done: me.recruiter ? me.recruiter.company : null, to: "/verify?type=recruiter", show: !!me.recruiter || !!config?.jobsOpen },
  ];
  return (
    <section className="card me-sec">
      <h2>인증</h2>
      <div className="me-rows">
        {rows.filter((r) => r.show).map((r) => {
          const inner = (
            <>
              <span className={`me-ic ${r.done ? "done" : ""}`}><Icon name={r.icon} size={17} /></span>
              <div className="me-txt"><b>{r.title}</b><span>{r.done ?? r.desc}</span></div>
              {r.done ? <span className="me-ok"><Icon name="check" size={15} /> 인증됨</span> : <span className="me-go">인증하기 <Icon name="chevron" size={15} /></span>}
            </>
          );
          return r.done ? <div key={r.key} className="me-row">{inner}</div> : <Link key={r.key} to={r.to} className="me-row link-row">{inner}</Link>;
        })}
      </div>
    </section>
  );
}

function Posts({ data, loading }: { data: { items: MyPost[] } | null; loading: boolean }) {
  if (loading) return <Loading />;
  if (!data?.items.length) return <Empty>쓴 글이 없어요.</Empty>;
  return (
    <div className="list">
      {data.items.map((p) => (
        <Link key={p.id} to={`/lounge/post/${p.id}`} className="list-item">
          <div className="row"><span className="badge">{labelOf(LOUNGES, p.lounge)}</span>{p.status === "temp_hidden" && <span className="badge red">임시 비공개</span>}{p.status === "removed" && <span className="badge red">삭제됨</span>}</div>
          <div className="li-title" style={{ marginTop: 4 }}>{p.title}</div>
          <div className="li-meta"><span>{timeAgo(p.created_at)}</span><span>조회 {p.views}</span><span>공감 {p.like_count}</span><span>댓글 {p.comment_count}</span></div>
        </Link>
      ))}
    </div>
  );
}

function Listings() {
  const ls = useAsync(() => api.get<{ items: MyListing[] }>("/listings/mine"), []);
  const iq = useAsync(() => api.get<{ items: Inquiry[] }>("/listings/inquiries"), []);
  return (
    <div className="stack lg">
      <div className="row between"><h3>내 매물</h3><Link className="btn primary sm" to="/listings/new">+ 매물 등록</Link></div>
      {ls.loading ? <Loading /> : ls.data?.items.length ? (
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead><tr><th>매물</th><th>가격</th><th>상태</th><th>조회</th><th>전화</th><th>문의</th></tr></thead>
            <tbody>
              {ls.data.items.map((l) => (
                <tr key={l.id}>
                  <td><Link className="link" to={`/listings/${l.id}`}>{l.title}</Link><div className="tiny muted">{labelOf(DEAL_TYPES, l.deal_type)} · {l.address}</div></td>
                  <td className="nowrap">{priceText(l)}</td>
                  <td>{l.status === "active" ? <span className="badge green">공개</span> : l.status === "closed" ? <span className="badge">거래 완료</span> : l.status === "review" ? <span className="badge blue">검수 중</span> : l.status === "rejected" ? <span className="badge red">반려</span> : <span className="badge red">비공개</span>}</td>
                  <td>{l.views}</td><td>{l.call_clicks}</td>
                  <td>{l.inquiry_count}{l.unread_count ? <span className="badge red" style={{ marginLeft: 4 }}>새 {l.unread_count}</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>올린 매물이 없어요.</Empty>}
      <h3>받은 문의</h3>
      {iq.loading ? <Loading /> : iq.data?.items.length ? (
        <div className="list">
          {iq.data.items.map((q) => (
            <div key={q.id} className="list-item">
              <div className="row between">
                <span className="bold">{q.name} · <a className="link" href={`tel:${q.phone}`}>{q.phone}</a></span>
                {!q.read_at ? <button className="btn sm" onClick={async () => { await api.post(`/listings/inquiries/${q.id}/read`); iq.reload(); }}>확인함</button> : <span className="tiny muted">확인</span>}
              </div>
              <div className="small muted">{q.listing_title} · {timeAgo(q.created_at)}</div>
              <div className="pre small" style={{ marginTop: 4 }}>{q.message}</div>
            </div>
          ))}
        </div>
      ) : <Empty>받은 문의가 없어요.</Empty>}
    </div>
  );
}

function MyJobs() {
  const { data, loading } = useAsync(() => api.get<{ items: (JobSummary & { views: number; apply_clicks: number })[] }>("/jobs/mine"), []);
  return (
    <div className="stack">
      <div className="row between"><h3>우리 회사 공고</h3><Link className="btn primary sm" to="/jobs/new">+ 공고 올리기</Link></div>
      {loading ? <Loading /> : data?.items.length ? (
        <div className="list">
          {data.items.map((j) => (
            <Link key={j.id} to={`/jobs/${j.id}`} className="list-item">
              <div className="li-title">{j.title}</div>
              <div className="li-meta"><span className="badge green">{labelOf(JOB_ROLES, j.role)}</span><span>{j.status === "open" ? "모집 중" : j.status === "closed" ? "마감" : "비공개"}</span><span>조회 {j.views}</span><span>지원 클릭 {j.apply_clicks}</span></div>
            </Link>
          ))}
        </div>
      ) : <Empty>올린 공고가 없어요.</Empty>}
    </div>
  );
}

function Body() {
  const { me, logout, config } = useAuth();
  // 1단계(업계 익명 커뮤니티)에서는 관심 매물·내 매물 칸을 숨겨요 (MARKET_OPEN)
  const market = !!config?.marketOpen;
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const toast = useToast();
  const favs = useAsync(() => (market ? api.get<{ items: ListingSummary[] }>("/listings/favorites") : Promise.resolve({ items: [] as ListingSummary[] })), [market]);
  const posts = useAsync(() => api.get<{ items: MyPost[] }>("/lounge/mine"), []);
  const seller = market && !!(me?.broker || me?.owner);
  const mine = useAsync(() => (seller ? api.get<{ items: MyListing[] }>("/listings/mine") : Promise.resolve({ items: [] as MyListing[] })), [seller]);
  useEffect(() => {
    const name = (id: string | null) => SOCIAL.find((s) => s.id === id)?.name;
    const linked = name(sp.get("linked"));
    if (linked) toast(`${linked} 계정을 연결했어요. 이제 ${linked}로도 로그인할 수 있어요`);
    const taken = name((sp.get("error") || "").replace(/_taken$/, ""));
    if (taken && sp.get("error")?.endsWith("_taken")) toast(`그 ${taken} 계정은 이미 다른 회원에 연결돼 있어요`);
    if (sp.has("linked") || sp.has("error")) setSp({}, { replace: true });
  }, [sp, setSp, toast]);
  const tabs = [
    { id: "favorites", label: "관심 매물", show: market },
    { id: "posts", label: "내 글", show: true },
    { id: "listings", label: "매물·문의", show: seller },
    { id: "report", label: "성과 리포트", show: seller },
    { id: "jobs", label: "채용 공고", show: !!me?.recruiter },
  ].filter((t) => t.show);
  const [pick, setTab] = useState<string | null>(null);
  const tab = pick && tabs.some((t) => t.id === pick) ? pick : seller ? "listings" : market ? "favorites" : "posts";
  if (!me) return null;
  const via = me.google && !me.hasPassword ? "구글" : me.kakao && !me.hasPassword ? "카카오" : null;
  const title = me.email ? me.email.split("@")[0] : `${via ?? ""} 회원`;
  const badges = [me.lounge && "업계 인증", me.broker && "중개사", me.owner && "건물주", me.recruiter && "구인 회사"].filter(Boolean) as string[];
  const unread = mine.data?.items.reduce((n, l) => n + (l.unread_count || 0), 0) ?? 0;
  const go = (t: string) => {
    setTab(t);
    document.getElementById("me-activity")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const stats: [string, number | string, string][] = [
    ...(market ? ([["관심 매물", favs.loading ? "·" : favs.data?.items.length ?? 0, "favorites"]] as [string, number | string, string][]) : []),
    ["내 글", posts.loading ? "·" : posts.data?.items.length ?? 0, "posts"],
    ...(seller ? ([["내 매물", mine.loading ? "·" : mine.data?.items.length ?? 0, "listings"], ["새 문의", unread, "listings"]] as [string, number, string][]) : []),
  ];
  return (
    <div className="stack lg me-page">
      <section className="me-hero">
        <div className="me-avatar" aria-hidden>{(title[0] || "부").toUpperCase()}</div>
        <div className="me-id">
          <h1>{title}</h1>
          <p>{me.email ?? `${via} 계정으로 로그인`}</p>
          <div className="me-tags">
            {me.kakao && <span className="me-tag kakao"><KakaoMark size={12} /> 카카오</span>}
            {me.google && <span className="me-tag google"><GoogleMark size={12} /> 구글</span>}
            {badges.map((b) => <span key={b} className="me-tag ok">{b}</span>)}
            {me.isAdmin && <Link className="me-tag admin" to="/admin">운영자</Link>}
          </div>
        </div>
      </section>

      {stats.length > 1 && (
        <div className={`me-stats c${stats.length}`}>
          {stats.map(([k, v, t]) => (
            <button key={k} className="me-stat" onClick={() => go(t)}>
              <b>{v}</b><span>{k}</span>
            </button>
          ))}
        </div>
      )}

      {me.earlyBird && (market ? (
        <Link className="me-banner" to="/event">
          <Icon name="spark" size={18} />
          <span><b>얼리버드 회원</b> · 유료 전환 뒤 {PROMO.earlyBirdFreeMonths}개월 100% 할인</span>
          <Icon name="chevron" size={16} />
        </Link>
      ) : (
        // 지도·매물을 닫아 둔 동안에도 이미 받은 얼리버드 혜택은 그대로예요
        <div className="me-banner">
          <Icon name="spark" size={18} />
          <span><b>얼리버드 확정</b> · 매물 요금이 생기면 {PROMO.earlyBirdFreeMonths}개월 100% 할인돼요</span>
        </div>
      ))}

      <Sanctions restrictedUntil={me.restrictedUntil} />

      <section className="card" id="me-activity">
        <div className="tabs">{tabs.map((t) => <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
        {tab === "favorites" && <Favorites data={favs.data} loading={favs.loading} />}
        {tab === "posts" && <Posts data={posts.data} loading={posts.loading} />}
        {tab === "listings" && seller && <Listings />}
        {tab === "report" && seller && <BrokerReport />}
        {tab === "jobs" && me.recruiter && <MyJobs />}
      </section>

      <AppSettings />
      <Verifications />
      <LoginMethods />

      <div className="me-foot">
        <button className="btn ghost sm" onClick={async () => { await logout(); nav("/"); }}>로그아웃</button>
        <Withdraw />
      </div>
    </div>
  );
}

function Withdraw() {
  const { setMe, me } = useAuth();
  const noPw = me?.hasPassword === false; // 카카오·구글로 가입해 비밀번호가 없는 계정
  const nav = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <button className="btn ghost sm muted-btn" onClick={() => setOpen(true)}>회원 탈퇴</button>
    );
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.post("/auth/withdraw", noPw ? { confirm: pw } : { password: pw });
      setMe(null);
      toast("탈퇴했어요. 그동안 고마웠어요");
      nav("/");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card stack me-withdraw" onSubmit={submit}>
      <h2>회원 탈퇴</h2>
      <ul className="small muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        <li>이메일, 카카오·구글 연결, 인증 정보와 인증 서류, 관심 매물은 바로 지워져요. 같은 이메일이나 카카오·구글 계정으로 다시 가입할 수 있어요.</li>
        <li>올린 매물은 비공개로, 채용 공고는 마감으로 바뀌고, 매물로 받은 문의는 지워져요. 내가 만든 모임은 닫히고, 참여한 모임에서는 빠져요.</li>
        <li>커뮤니티 글·댓글은 업종·연차나 고른 역할만 보이는 익명 글이라 남아요. 지우고 싶으면 탈퇴 전에 직접 지워 주세요.</li>
      </ul>
      <ErrorBox error={err} />
      {noPw ? (
        <label className="field"><span>확인을 위해 <b>탈퇴</b>라고 적어 주세요</span><input className="input" required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="탈퇴" /></label>
      ) : (
        <label className="field"><span>비밀번호 확인</span><input className="input" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      )}
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>위 내용을 확인했고, 탈퇴할게요.</span></label>
      <div className="row">
        <button className="btn" type="button" onClick={() => setOpen(false)}>취소</button>
        <button className="btn danger" disabled={!ok || !pw || busy}>탈퇴하기</button>
      </div>
    </form>
  );
}

export default function MyPage() {
  return <main className="page mid"><Gate need="login"><Body /></Gate></main>;
}
