import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DEAL_TYPES, INDUSTRIES, JOB_ROLES, LOUNGES, YEARS_BANDS, labelOf } from "../../shared/constants";
import { api, type JobSummary, type ListingSummary } from "../api";
import { useAuth } from "../auth";
import { BrokerReport } from "../components/Report";
import { Empty, ErrorBox, Gate, Loading, timeAgo, useAsync, useToast } from "../components/ui";
import { Kicker, priceText } from "./Home";

type MyListing = ListingSummary & { views: number; call_clicks: number; inquiry_count: number; unread_count: number };
type Inquiry = { id: number; listing_id: number; listing_title: string; name: string; phone: string; message: string; read_at: string | null; created_at: string };
type MyPost = { id: number; lounge: string; title: string; status: string; comment_count: number; like_count: number; views: number; created_at: string };

// 관심 매물 (매물 화면의 하트)
function Favorites() {
  const { data, loading } = useAsync(() => api.get<{ items: ListingSummary[] }>("/listings/favorites"), []);
  if (loading) return <Loading />;
  if (!data?.items.length) return <Empty>담은 매물이 없어요. 매물 화면에서 ♡를 누르면 여기 모여요. <Link className="link" to="/map">지도에서 찾기</Link></Empty>;
  return (
    <div className="list">
      {data.items.map((l) => (
        <Link key={l.id} to={`/listings/${l.id}`} className="list-item">
          <Kicker l={l} />
          <div className="li-title" style={{ marginTop: 4 }}>{priceText(l)} · {l.title}{l.status === "closed" && <span className="badge" style={{ marginLeft: 6 }}>거래 완료</span>}</div>
          <div className="li-meta"><span>{l.address}</span></div>
        </Link>
      ))}
    </div>
  );
}

// 카카오·구글 연결·해제 (끊어도 로그인할 방법이 남을 때만 끊기 버튼)
const SOCIAL = [{ id: "kakao", name: "카카오" }, { id: "google", name: "구글" }] as const;
function SocialLink({ id, name }: (typeof SOCIAL)[number]) {
  const { me, config, refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!me || !(id === "kakao" ? config?.kakaoLogin : config?.googleLogin)) return null;
  if (!me[id]) return <a className="badge" href={`/api/auth/${id}/start?link=1&next=%2Fme`}>{name} 연결 →</a>;
  const canUnlink = me.hasPassword || SOCIAL.some((s) => s.id !== id && me[s.id]);
  return (
    <span className={`badge ${id}-badge`}>
      {name} 연결됨
      {canUnlink && (
        <button className="link tiny" disabled={busy} style={{ marginLeft: 6 }} onClick={async () => {
          if (!confirm(`${name} 연결을 끊을까요? 다른 로그인 방법으로는 계속 로그인할 수 있어요.`)) return;
          setBusy(true);
          try { await api.post(`/auth/${id}/unlink`); await refresh(); toast(`${name} 연결을 끊었어요`); } finally { setBusy(false); }
        }}>끊기</button>
      )}
    </span>
  );
}

function Posts() {
  const { data, loading } = useAsync(() => api.get<{ items: MyPost[] }>("/lounge/mine"), []);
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
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const toast = useToast();
  useEffect(() => {
    const name = (id: string | null) => SOCIAL.find((s) => s.id === id)?.name;
    const linked = name(sp.get("linked"));
    if (linked) toast(`${linked}를 연결했어요. 이제 ${linked}로도 로그인할 수 있어요`);
    const taken = name((sp.get("error") || "").replace(/_taken$/, ""));
    if (taken && sp.get("error")?.endsWith("_taken")) toast(`그 ${taken} 계정은 이미 다른 회원에 연결돼 있어요`);
    if (sp.has("linked") || sp.has("error")) setSp({}, { replace: true });
  }, [sp, setSp, toast]);
  const tabs = [
    { id: "favorites", label: "관심 매물", show: true },
    { id: "posts", label: "내 라운지 글", show: true },
    { id: "listings", label: "매물·문의", show: !!(me?.broker || me?.owner) },
    { id: "report", label: "성과 리포트", show: !!(me?.broker || me?.owner) },
    { id: "jobs", label: "채용 공고", show: !!me?.recruiter },
  ].filter((t) => t.show);
  const [tab, setTab] = useState(me?.broker || me?.owner ? "listings" : "favorites");
  if (!me) return null;
  return (
    <div className="stack lg">
      <section className="card stack">
        <div className="row between wrap">
          <div>
            <h1>내 정보</h1>
            <p className="muted small">{me.email || (me.google ? "구글 계정으로 로그인" : "카카오 계정으로 로그인")}</p>
          </div>
          <button className="btn sm" onClick={async () => { await logout(); nav("/"); }}>로그아웃</button>
        </div>
        <div className="row wrap">
          {me.lounge ? <span className="badge green">업계 인증 · {labelOf(INDUSTRIES, me.lounge.industry)} · {labelOf(YEARS_BANDS, me.lounge.years)}</span> : <Link className="badge" to="/verify?type=lounge">업계 인증 안 함 →</Link>}
          {me.broker ? <span className="badge brand">중개사 · {me.broker.office}</span> : <Link className="badge" to="/verify?type=broker">중개사 인증 →</Link>}
          {me.owner ? <span className="badge green">건물주 · {me.owner.property}</span> : !me.broker && <Link className="badge" to="/verify?type=owner">건물주 인증 →</Link>}
          {me.recruiter ? <span className="badge blue">구인 회사 · {me.recruiter.company}</span> : config?.jobsOpen && <Link className="badge" to="/verify?type=recruiter">구인 회사 인증 →</Link>}
          {me.earlyBird && <Link className="badge brand" to="/event">얼리버드 · 유료 전환 뒤 3개월 무료</Link>}
          {SOCIAL.map((s) => <SocialLink key={s.id} {...s} />)}
          {me.isAdmin && <Link className="badge red" to="/admin">운영자</Link>}
        </div>
      </section>
      <section className="card">
        <div className="tabs">{tabs.map((t) => <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
        {tab === "favorites" && <Favorites />}
        {tab === "posts" && <Posts />}
        {tab === "listings" && (me.broker || me.owner) && <Listings />}
        {tab === "report" && (me.broker || me.owner) && <BrokerReport />}
        {tab === "jobs" && me.recruiter && <MyJobs />}
      </section>
      <section className="card"><Withdraw /></section>
    </div>
  );
}

function Withdraw() {
  const { setMe, me } = useAuth();
  const noPw = me?.hasPassword === false; // 카카오로 가입해 비밀번호가 없는 계정
  const nav = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <div className="row between wrap small muted">
        <span>더 이상 쓰지 않으시나요?</span>
        <button className="btn ghost sm" onClick={() => setOpen(true)}>회원 탈퇴</button>
      </div>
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
    <form className="stack" onSubmit={submit}>
      <h2>회원 탈퇴</h2>
      <ul className="small muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        <li>이메일·카카오 연결·인증 정보·인증 서류·관심 매물은 바로 지워져요. 같은 이메일(카카오)로 다시 가입할 수 있어요.</li>
        <li>올린 매물은 비공개로, 채용 공고는 마감으로 바뀌고, 매물로 받은 문의도 지워져요.</li>
        <li>라운지 글·댓글은 업종·연차만 보이는 익명 글이라 남아요. 지우고 싶으면 탈퇴 전에 지워 주세요.</li>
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
