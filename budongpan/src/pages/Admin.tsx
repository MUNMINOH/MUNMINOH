import { useState } from "react";
import { Link } from "react-router-dom";
import { INDUSTRIES, LOUNGES, SANCTION_LEVELS, TEAM_LABEL, YEARS_BANDS, labelOf } from "../../shared/constants";
import { FIRST_POSTS } from "./firstPosts";
import { api, qs } from "../api";
import { Empty, ErrorBox, Gate, Loading, timeAgo, useAsync, useToast } from "../components/ui";

type Stats = Record<string, number>;
type VItem = { id: number; kind: string; payload: Record<string, string>; doc_type: string; has_doc: number; created_at: string; email: string };
type RItem = { target_type: string; target_id: number; n: number; reasons: string; details: string | null; contacts: string | null; first_at: string; target: { summary: string; status: string; post_id?: number; room?: string; gcode?: string } | null; strikes: number; suggest: string };
type OItem = { id: number; target_type: string; target_id: number; body: string; created_at: string; title: string | null; post_body: string | null };

const KIND: Record<string, string> = { lounge: "업계 인증", broker: "중개사 인증", recruiter: "구인 회사 인증", owner: "건물주 인증" };
const TARGET: Record<string, string> = { listing: "매물", post: "글", comment: "댓글", job: "공고", chat: "채팅", group: "모임" };

function targetLink(r: RItem) {
  if (r.target_type === "listing") return `/listings/${r.target_id}`;
  if (r.target_type === "job") return `/jobs/${r.target_id}`;
  if (r.target_type === "post") return `/lounge/post/${r.target_id}`;
  if (r.target_type === "chat") return r.target?.gcode ? `/lounge/chat/g/${r.target.gcode}` : `/lounge/chat/${r.target?.room ?? ""}`;
  if (r.target_type === "group") return `/lounge/chat/g/${r.target?.gcode ?? ""}`;
  return `/lounge/post/${r.target?.post_id}`;
}

function Verifications({ onChange }: { onChange: () => void }) {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get<{ items: VItem[] }>("/admin/verifications"), []);
  const act = async (v: VItem, approve: boolean) => {
    const reason = approve ? null : prompt("반려 사유 (신청자에게 보여요)", "서류에서 정보를 확인할 수 없어요");
    if (!approve && !reason) return;
    await api.post(`/admin/verifications/${v.id}/${approve ? "approve" : "reject"}`, approve ? {} : { reason });
    toast(approve ? "승인했어요. 서류는 지웠어요" : "반려했어요. 서류는 지웠어요");
    reload();
    onChange();
  };
  if (loading) return <Loading />;
  return (
    <div className="stack">
      <ErrorBox error={error} />
      <p className="small muted">서류를 보고 승인·반려하면 서류 파일은 바로 지워져요. 14일 넘게 처리하지 않은 서류도 자동으로 지워져요.</p>
      {!data?.items.length ? <Empty>확인할 서류가 없어요.</Empty> : (
        <table className="table">
          <thead><tr><th>종류</th><th>신청 내용</th><th>서류</th><th></th></tr></thead>
          <tbody>
            {data.items.map((v) => (
              <tr key={v.id}>
                <td><b>{KIND[v.kind]}</b><div className="tiny muted">{v.email}<br />{timeAgo(v.created_at)}</div></td>
                <td className="small">
                  {v.kind === "lounge" && <>{labelOf(INDUSTRIES, v.payload.industry)} · {labelOf(YEARS_BANDS, v.payload.years)}</>}
                  {v.kind === "broker" && <>{v.payload.office} / 대표 {v.payload.name}<br />등록번호 {v.payload.regNo} · 사업자 {v.payload.bizNo}<br />{v.payload.address} · {v.payload.phone}</>}
                  {v.kind === "recruiter" && <>{v.payload.company}<br />사업자 {v.payload.bizNo}</>}
                  {v.kind === "owner" && <>소유자 {v.payload.name} · {v.payload.phone}<br />소재지 {v.payload.property}<br /><span className="tiny muted">등기부의 소유자 이름·소재지가 같은지, 발급일이 1개월 이내인지 확인하세요. 인터넷등기소 발급확인번호로 진위를 볼 수 있어요.</span></>}
                </td>
                <td>{v.has_doc ? <a className="link" href={`/api/admin/verifications/${v.id}/doc`} target="_blank" rel="noreferrer">서류 보기</a> : "-"}</td>
                <td className="nowrap"><button className="btn sm primary" onClick={() => act(v, true)}>승인</button> <button className="btn sm" onClick={() => act(v, false)}>반려</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="info small">중개사 인증은 <a className="link" href="https://www.vworld.kr/dtld/broker/dtld_list_s001.do" target="_blank" rel="noreferrer">브이월드 부동산중개업 조회</a>에서 등록번호·대표자를 대조하세요. 사업자번호는 국세청 휴·폐업 조회로 확인할 수 있어요.</div>
    </div>
  );
}

// 신고 처리: 삭제·비공개하면서 작성자에게 경고·이용 제한을 함께 줄 수 있어요 (운영정책의 제재 단계)
function ReportRow({ r, onDone }: { r: RItem; onDone: () => void }) {
  const toast = useToast();
  const [level, setLevel] = useState<string>("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (action: "hide" | "restore" | "dismiss") => {
    if (action === "hide" && level && !reason.trim()) return toast("작성자에게 보일 제재 사유를 적어 주세요 (조치 없음을 고르면 생략)");
    setBusy(true);
    try {
      await api.post("/admin/reports/resolve", { target_type: r.target_type, target_id: r.target_id, action, ...(action === "hide" && level ? { sanction: level, reason } : {}) });
      toast("처리했어요");
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : "문제가 생겼어요");
    } finally {
      setBusy(false);
    }
  };
  return (
    <tr>
      <td><b>{TARGET[r.target_type]}</b> <Link className="link" to={targetLink(r)} target="_blank">{r.target?.summary || `#${r.target_id}`}</Link><div className="tiny muted">신고 {r.n}건 · {timeAgo(r.first_at)}</div></td>
      <td className="small">{r.reasons}{r.details ? <div className="tiny muted">{r.details}</div> : null}{r.contacts ? <div className="tiny">연락처: {r.contacts}</div> : null}</td>
      <td><span className="badge">{r.target?.status}</span><div className="tiny muted" style={{ marginTop: 4 }}>작성자 최근 1년 조치 {r.strikes}회</div></td>
      <td>
        <div className="stack" style={{ gap: 6, minWidth: 220 }}>
          <select className="select" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="작성자 조치">
            <option value="">작성자 조치 없음</option>
            {SANCTION_LEVELS.map((x) => <option key={x.id} value={x.id}>{x.label}{x.id === r.suggest ? " (권장)" : ""}</option>)}
          </select>
          {level && <input className="input" placeholder="작성자에게 보일 사유 (예: 특정인 비방)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="제재 사유" />}
          <div className="nowrap">
            <button className="btn sm danger" disabled={busy} onClick={() => act("hide")}>{r.target_type === "post" || r.target_type === "comment" || r.target_type === "chat" || r.target_type === "group" ? "삭제" : "비공개"}{level ? "·조치" : ""}</button>{" "}
            <button className="btn sm" disabled={busy} onClick={() => act("restore")}>공개</button>{" "}
            <button className="btn sm ghost" disabled={busy} onClick={() => act("dismiss")}>기각</button>
          </div>
        </div>
      </td>
    </tr>
  );
}

type XItem = { id: number; email: string; restricted_until: string; reason: string | null };
function Restricted() {
  const toast = useToast();
  const { data, reload } = useAsync(() => api.get<{ items: XItem[] }>("/admin/restricted"), []);
  if (!data?.items.length) return null;
  return (
    <div className="stack" style={{ marginTop: 20 }}>
      <h3>이용 제한 중인 회원</h3>
      <table className="table">
        <thead><tr><th>회원</th><th>사유</th><th>제한 끝</th><th /></tr></thead>
        <tbody>
          {data.items.map((x) => (
            <tr key={x.id}>
              <td className="small">{x.email}</td>
              <td className="small">{x.reason}</td>
              <td className="small nowrap">{x.restricted_until.startsWith("9999") ? "영구" : x.restricted_until.slice(0, 10)}</td>
              <td>
                <button className="btn sm" onClick={async () => {
                  const reason = window.prompt("해제 사유 (예: 소명 확인)") ?? "";
                  if (!reason) return;
                  await api.post(`/admin/users/${x.id}/lift`, { reason });
                  toast("제한을 풀었어요");
                  reload();
                }}>해제</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Reports({ onChange }: { onChange: () => void }) {
  const { data, loading, reload } = useAsync(() => api.get<{ items: RItem[] }>("/admin/reports"), []);
  if (loading) return <Loading />;
  return (
    <>
      {!data?.items.length ? (
        <Empty>열린 신고가 없어요.</Empty>
      ) : (
        <>
          <p className="small muted">제재 단계: 경고 → 7일 → 30일 → 180일 → 영구 (최근 1년 조치 횟수로 권장 단계를 골라 둬요. 서류 위조·무등록 중개 같은 중대한 위반은 바로 높은 단계를 고르세요)</p>
          <table className="table">
            <thead><tr><th>대상</th><th>사유</th><th>상태</th><th>처리</th></tr></thead>
            <tbody>
              {data.items.map((r) => <ReportRow key={`${r.target_type}${r.target_id}`} r={r} onDone={() => { reload(); onChange(); }} />)}
            </tbody>
          </table>
        </>
      )}
      <Restricted />
    </>
  );
}

function Objections({ onChange }: { onChange: () => void }) {
  const { data, loading, reload } = useAsync(() => api.get<{ items: OItem[] }>("/admin/objections"), []);
  if (loading) return <Loading />;
  if (!data?.items.length) return <Empty>열린 이의 제기가 없어요.</Empty>;
  return (
    <div className="stack">
      {data.items.map((o) => (
        <div key={o.id} className="card pad-sm stack">
          <div><Link className="link" to={`/lounge/post/${o.target_id}`} target="_blank">{o.title}</Link> <span className="tiny muted">{timeAgo(o.created_at)}</span></div>
          <div className="small muted pre">{o.post_body}</div>
          <div className="info small pre">이의 내용: {o.body}</div>
          <div className="row">
            <button className="btn sm primary" onClick={async () => { await api.post(`/admin/objections/${o.id}`, { decision: "restore" }); reload(); onChange(); }}>다시 공개</button>
            <button className="btn sm" onClick={async () => { await api.post(`/admin/objections/${o.id}`, { decision: "keep_hidden" }); reload(); onChange(); }}>비공개 유지</button>
          </div>
        </div>
      ))}
    </div>
  );
}

type LRItem = { id: number; title: string; address: string; deal_type: string; price: number; monthly_rent: number | null; created_at: string; email: string; owner_name: string; owner_property: string };
function ListingReview({ onChange }: { onChange: () => void }) {
  const { data, loading, reload } = useAsync(() => api.get<{ items: LRItem[] }>("/admin/listings/review"), []);
  const decide = async (id: number, approve: boolean) => {
    const reason = approve ? "" : window.prompt("반려 사유 (건물주에게 보여요)") || "";
    if (!approve && !reason) return;
    await api.post(`/admin/listings/${id}/review`, approve ? { decision: "approve" } : { decision: "reject", reason });
    reload();
    onChange();
  };
  if (loading) return <Loading />;
  if (!data?.items.length) return <div className="empty">검수할 건물주 매물이 없어요.</div>;
  return (
    <div className="list">
      {data.items.map((l) => (
        <div key={l.id} className="list-item stack" style={{ gap: 6 }}>
          <div><Link className="link" to={`/listings/${l.id}`} target="_blank">{l.title}</Link> <span className="tiny muted">{timeAgo(l.created_at)} · {l.email}</span></div>
          <div className="small">매물 소재지: <b>{l.address}</b></div>
          <div className="small">인증한 부동산: <b>{l.owner_property}</b> <span className="muted">(소유자 {l.owner_name})</span></div>
          <div className="tiny muted">두 주소가 같은 부동산인지, 가격·면적이 상식적인지 보고 공개해 주세요.</div>
          <div className="row">
            <button className="btn sm primary" onClick={() => decide(l.id, true)}>공개 승인</button>
            <button className="btn sm" onClick={() => decide(l.id, false)}>반려</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// 운영팀 첫 글: 게시판마다 초안 하나. 읽어 보고 바로 올리거나, 글쓰기 화면에서 고쳐서 올려요
function FirstPosts() {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get<{ items: { lounge: string; id: number; n: number }[] }>("/admin/team-posts"), []);
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState("");
  if (loading) return <Loading />;
  const done = Object.fromEntries((data?.items ?? []).map((x) => [x.lounge, x.id]));
  const left = FIRST_POSTS.filter((p) => !done[p.lounge]).length;
  const post = async (p: (typeof FIRST_POSTS)[number]) => {
    setBusy(p.lounge);
    try {
      await api.post("/lounge/posts", { lounge: p.lounge, tag: p.tag, title: p.title, body: p.body });
      toast(`${labelOf(LOUNGES, p.lounge)}에 올렸어요`);
      reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="stack">
      <p className="small muted">
        게시판마다 첫 글 초안이에요. 올리면 <b>{TEAM_LABEL}</b>으로 보여요(회원인 척하지 않아요). 남은 초안 {left}개 / 전체 {FIRST_POSTS.length}개.
      </p>
      <div className="list">
        {FIRST_POSTS.map((p) => (
          <div key={p.lounge} className="list-item first-post">
            <div className="li-board">{labelOf(LOUNGES, p.lounge)} {done[p.lounge] && <span className="badge green">올림</span>}</div>
            <button type="button" className="li-title as-link" onClick={() => setOpen(open === p.lounge ? "" : p.lounge)}>
              <span className="post-tag">{p.tag}</span>{p.title}
            </button>
            {open === p.lounge && <div className="pre small" style={{ marginTop: 6 }}>{p.body}</div>}
            <div className="row" style={{ marginTop: 8 }}>
              {done[p.lounge] ? (
                <Link className="btn sm" to={`/lounge/post/${done[p.lounge]}`}>올린 글 보기</Link>
              ) : (
                <>
                  <button className="btn sm primary" disabled={!!busy} onClick={() => post(p)}>{busy === p.lounge ? "올리는 중…" : "이대로 올리기"}</button>
                  <Link className="btn sm" to={`/lounge/write${qs({ lounge: p.lounge, tag: p.tag, title: p.title, body: p.body })}`}>고쳐서 올리기</Link>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Body() {
  const stats = useAsync(() => api.get<Stats>("/admin/stats"), []);
  const [tab, setTab] = useState<"v" | "l" | "r" | "o" | "f">("v");
  const s = stats.data;
  return (
    <div className="stack lg">
      <h1>운영</h1>
      {s && (
        <div className="stats">
          {[["이번 주 글·댓글 쓴 사람", s.weekWriters], ["이번 주 새 글", s.weekPosts], ["이번 주 가입", s.weekUsers], ["매물 올린 중개사무소", s.listingOffices]].map(([k, v]) => (
            <div key={k} className="stat"><span className="small muted">{k}</span><b>{v}</b></div>
          ))}
        </div>
      )}
      {s && (
        <div className="stats">
          {[["가입", s.users], ["업계 인증", s.lounge], ["중개사", s.brokers], ["구인 회사", s.recruiters], ["건물주", s.owners], ["얼리버드", s.earlyBirds], ["공개 매물", s.listings], ["커뮤니티 글", s.posts], ["열린 공고", s.jobs]].map(([k, v]) => (
            <div key={k} className="stat"><span className="small muted">{k}</span><b>{v}</b></div>
          ))}
        </div>
      )}
      <section className="card">
        <div className="tabs">
          <button className={tab === "v" ? "on" : ""} onClick={() => setTab("v")}>인증 서류 {s?.pendingV ? `(${s.pendingV})` : ""}</button>
          <button className={tab === "l" ? "on" : ""} onClick={() => setTab("l")}>매물 검수 {s?.reviewListings ? `(${s.reviewListings})` : ""}</button>
          <button className={tab === "r" ? "on" : ""} onClick={() => setTab("r")}>신고 {s?.openReports ? `(${s.openReports})` : ""}</button>
          <button className={tab === "o" ? "on" : ""} onClick={() => setTab("o")}>이의 제기 {s?.openObj ? `(${s.openObj})` : ""}</button>
          <button className={tab === "f" ? "on" : ""} onClick={() => setTab("f")}>첫 글</button>
        </div>
        {tab === "v" && <Verifications onChange={stats.reload} />}
        {tab === "l" && <ListingReview onChange={stats.reload} />}
        {tab === "r" && <Reports onChange={stats.reload} />}
        {tab === "o" && <Objections onChange={stats.reload} />}
        {tab === "f" && <FirstPosts />}
      </section>
      <p className="tiny muted">운영자는 중개를 하지 않고 매물도 올리지 않아요. 운영자 계정에는 매물 등록 기능이 없어요.</p>
    </div>
  );
}

export default function Admin() {
  return <main className="page"><Gate need="admin"><Body /></Gate></main>;
}
