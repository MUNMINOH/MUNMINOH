import { useState } from "react";
import { Link } from "react-router-dom";
import { sourceLabel } from "../../shared/source";
import { INDUSTRIES, LOUNGES, NOTICE_TAG, SANCTION_LEVELS, TEAM_LABEL, YEARS_BANDS, isIndustryBoard, labelOf } from "../../shared/constants";
import { AREA_POSTS, FIRST_POSTS, HOT_POSTS, type FirstPost } from "./firstPosts";
import { api, qs } from "../api";
import { Empty, ErrorBox, Gate, Loading, timeAgo, useAsync, useToast } from "../components/ui";

type SourceRow = { source: string; campaign: string; n: number; week: number };
type Stats = Record<string, number> & { sources?: SourceRow[] };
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

// 전속 표시 확인: 계약서의 의뢰인·소재지·기간과 등기부의 소유자·소재지를 대조
type EItem = { id: number; listing_id: number; contract_start: string; contract_end: string; created_at: string; title: string; address: string; broker_office: string; broker_name: string; broker_reg_no: string; email: string };
function ExclusiveReview({ onChange }: { onChange: () => void }) {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get<{ items: EItem[] }>("/admin/exclusive"), []);
  const act = async (e: EItem, approve: boolean) => {
    const reason = approve ? null : prompt("반려 사유 (중개사에게 보여요)", "계약서의 의뢰인과 등기부상 소유자가 달라요");
    if (!approve && !reason) return;
    await api.post(`/admin/exclusive/${e.id}/${approve ? "approve" : "reject"}`, approve ? {} : { reason });
    toast(approve ? "승인했어요. 계약 만료일까지 '전속'이 붙어요" : "반려했어요. 서류는 지웠어요");
    reload();
    onChange();
  };
  if (loading) return <Loading />;
  return (
    <div className="stack">
      <ErrorBox error={error} />
      <p className="small muted">전속중개계약서(국토교통부령 별지 제15호서식)에 양쪽 서명·날인이 있는지, 의뢰인이 등기부상 소유자와 같은지, 소재지가 매물과 같은지, 계약일·유효기간이 신청한 날짜와 같은지, 정보 공개에 동의했는지(비공개면 반려), 등기부가 1개월 안에 발급됐는지 확인하세요. 처리하면 서류는 바로 지워져요.</p>
      {!data?.items.length ? <Empty>확인할 신청이 없어요.</Empty> : (
        <table className="table">
          <thead><tr><th>매물</th><th>중개사</th><th>계약 기간</th><th>서류</th><th></th></tr></thead>
          <tbody>
            {data.items.map((e) => (
              <tr key={e.id}>
                <td className="small"><Link className="link" to={`/listings/${e.listing_id}`}>{e.title}</Link><div className="tiny muted">{e.address}</div></td>
                <td className="small">{e.broker_office} / {e.broker_name}<div className="tiny muted">{e.broker_reg_no} · {timeAgo(e.created_at)}</div></td>
                <td className="small nowrap">{e.contract_start}<br />~ {e.contract_end}</td>
                <td className="small nowrap">
                  <a className="link" href={`/api/admin/exclusive/${e.id}/contract`} target="_blank" rel="noreferrer">계약서</a><br />
                  <a className="link" href={`/api/admin/exclusive/${e.id}/registry`} target="_blank" rel="noreferrer">등기부</a>
                </td>
                <td className="nowrap"><button className="btn sm primary" onClick={() => act(e, true)}>승인</button> <button className="btn sm" onClick={() => act(e, false)}>반려</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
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
  const { data, loading, reload } = useAsync(() => api.get<{ items: { lounge: string; id: number; n: number }[]; titles: { id: number; title: string }[] }>("/admin/team-posts"), []);
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState("");
  if (loading) return <Loading />;
  const byTitle = Object.fromEntries((data?.titles ?? []).map((x) => [x.title, x.id]));
  // 동네 글을 먼저 올려도 그 게시판의 첫 글이 '올림'으로 바뀌지 않게, 동네 글은 빼고 봐요
  const areaIds = new Set(AREA_POSTS.map((p) => byTitle[p.title]));
  const done = Object.fromEntries((data?.items ?? []).filter((x) => !areaIds.has(x.id)).map((x) => [x.lounge, x.id]));
  for (const p of FIRST_POSTS) if (byTitle[p.title]) done[p.lounge] = byTitle[p.title];
  // 업계 라운지 초안(공지 제외)은 운영팀이 올리지 않고, 업계 지인에게 전달해 직접 쓰게 해요
  const relay = (p: FirstPost) => isIndustryBoard(p.lounge) && p.tag !== NOTICE_TAG;
  const own = FIRST_POSTS.filter((p) => !relay(p));
  const left = own.filter((p) => !done[p.lounge]).length;
  const copy = async (p: FirstPost) => {
    try {
      await navigator.clipboard.writeText(`[${labelOf(LOUNGES, p.lounge)}] ${p.title}\n\n${p.body.replace(/^부동판 운영팀이에요\.\n\n/, "")}`);
      toast("문안을 복사했어요. 업계 지인에게 보내 직접 올려 달라고 부탁해 주세요");
    } catch {
      toast("복사하지 못했어요. 글을 열어 직접 복사해 주세요");
    }
  };
  const hotLeft = HOT_POSTS.filter((p) => !byTitle[p.title]).length;
  const post = async (p: FirstPost, key = p.lounge) => {
    setBusy(key);
    try {
      await api.post("/lounge/posts", { lounge: p.lounge, tag: p.tag, title: p.title, body: p.body, area: p.area });
      toast(`${labelOf(LOUNGES, p.lounge)}에 올렸어요`);
      reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  // 제목으로 올렸는지 확인하는 질문 글 한 칸 (뜨는 이야기 후보, 동네별 첫 질문)
  const question = (p: FirstPost, key: string) => {
    const id = byTitle[p.title];
    return (
      <div key={key} className="list-item first-post">
        <div className="li-board">{p.area && `${p.area} · `}{labelOf(LOUNGES, p.lounge)} {id && <span className="badge green">올림</span>}</div>
        <button type="button" className="li-title as-link" onClick={() => setOpen(open === key ? "" : key)}>
          <span className="post-tag">{p.tag}</span>{p.title}
        </button>
        {open === key && <div className="pre small" style={{ marginTop: 6 }}>{p.body}</div>}
        <div className="row" style={{ marginTop: 8 }}>
          {id ? (
            <Link className="btn sm" to={`/lounge/post/${id}`}>올린 글 보기</Link>
          ) : (
            <>
              <button className="btn sm primary" disabled={!!busy} onClick={() => post(p, key)}>{busy === key ? "올리는 중…" : "이대로 올리기"}</button>
              <Link className="btn sm" to={`/lounge/write${qs({ lounge: p.lounge, tag: p.tag, title: p.title, body: p.body, area: p.area })}`}>고쳐서 올리기</Link>
            </>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="stack">
      <p className="small muted">
        게시판마다 첫 글 초안이에요. 올리면 <b>{TEAM_LABEL}</b>으로 보여요(회원인 척하지 않아요). 남은 초안 {left}개 / 운영팀이 올릴 초안 {own.length}개.
        업계 라운지 초안은 <b>업계 사람 전달용</b>이에요. 운영팀은 업계 라운지에 공지만 올리고, 글은 인증한 업계 사람이 직접 써요.
      </p>
      <div className="list">
        {FIRST_POSTS.map((p) => (
          <div key={p.lounge} className="list-item first-post">
            <div className="li-board">{labelOf(LOUNGES, p.lounge)} {done[p.lounge] && <span className="badge green">올림</span>}{relay(p) && <span className="badge blue">업계 사람 전달용</span>}</div>
            <button type="button" className="li-title as-link" onClick={() => setOpen(open === p.lounge ? "" : p.lounge)}>
              <span className="post-tag">{p.tag}</span>{p.title}
            </button>
            {open === p.lounge && <div className="pre small" style={{ marginTop: 6 }}>{p.body}</div>}
            <div className="row" style={{ marginTop: 8 }}>
              {done[p.lounge] ? (
                <Link className="btn sm" to={`/lounge/post/${done[p.lounge]}`}>올린 글 보기</Link>
              ) : relay(p) ? (
                <button className="btn sm" onClick={() => copy(p)}>문안 복사</button>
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

      <h3 style={{ marginTop: 24 }}>뜨는 이야기 후보</h3>
      <p className="small muted">
        첫 글 다음에 올리는 질문 글이에요. 공감·댓글이 붙으면 첫 화면 '지금 뜨는 이야기'에 올라가요. 하루 한두 개씩 나눠 올리면 피드가 계속 새로워 보여요. 남은 글 {hotLeft}개 / 전체 {HOT_POSTS.length}개.
      </p>
      <div className="list">
        {HOT_POSTS.map((p, i) => question(p, `hot${i}`))}
      </div>

      <h3 style={{ marginTop: 24 }}>동네별 첫 질문</h3>
      <p className="small muted">
        올리면 동네 이름이 붙어 그 동네 페이지에 모여요. 하루 두세 개씩 나눠 올려 주세요. 글 속 숫자는 2026년 3분기 공실률 조사예요(신당동은 12월 22일까지 모인 실거래 신고). 남은 글 {AREA_POSTS.filter((p) => !byTitle[p.title]).length}개.
      </p>
      <div className="list">
        {AREA_POSTS.map((p) => question(p, `area-${p.area}`))}
      </div>
    </div>
  );
}

// 가입 경로: 링크 끝 ?from= 값으로 나눠 봐요. 회원과 연결하지 않은 날짜별 숫자예요.
const LINK_PRESETS: [string, string][] = [
  ["shorts", "유튜브 쇼츠"], ["insta", "인스타그램"], ["threads", "스레드"], ["blog", "블로그"],
  ["cafe", "카페"], ["openchat", "카카오 오픈채팅"], ["friend", "지인 소개"], ["qr", "QR 코드"],
];

function SignupSources({ rows }: { rows: SourceRow[] }) {
  const toast = useToast();
  const [from, setFrom] = useState("shorts");
  const [camp, setCamp] = useState("");
  const c = camp.trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, "").slice(0, 40);
  const link = `https://budongpan.com/?from=${from}${c ? `&c=${encodeURIComponent(c)}` : ""}`;
  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>가입 경로 <span className="small muted">최근 30일</span></h2>
      {rows.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>경로</th><th>링크 값</th><th>최근 7일</th><th>30일</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.source + "|" + r.campaign}>
                  <td>{sourceLabel(r.source)}</td>
                  <td className="small muted">{r.source.startsWith("ref:") || r.source === "direct" ? "-" : r.source}{r.campaign ? ` · ${r.campaign}` : ""}</td>
                  <td>{r.week}</td>
                  <td><b>{r.n}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="small muted">아직 기록된 가입이 없어요. 아래에서 만든 링크로 공유하면 어디서 가입했는지 여기서 나눠 볼 수 있어요.</p>
      )}
      <div className="stack" style={{ gap: 8 }}>
        <b className="small">공유 링크 만들기</b>
        <div className="chips">
          {LINK_PRESETS.map(([k, label]) => (
            <button key={k} type="button" className={`chip${from === k ? " on" : ""}`} onClick={() => setFrom(k)}>{label}</button>
          ))}
        </div>
        <input className="input" placeholder="구분 이름 (선택, 예: 1208 또는 salary)" value={camp} onChange={(e) => setCamp(e.target.value)} aria-label="구분 이름" />
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <code className="small" style={{ wordBreak: "break-all" }}>{link}</code>
          <button type="button" className="btn sm" onClick={() => navigator.clipboard?.writeText(link).then(() => toast("링크를 복사했어요"), () => toast("복사하지 못했어요. 직접 골라 복사해 주세요"))}>복사</button>
        </div>
        <p className="small muted">링크 없이 들어온 사람은 들어온 사이트(구글·네이버 등)로, 그것도 모르면 '직접 방문·알 수 없음'으로 잡혀요. 카카오톡 대화방에서 누른 링크는 들어온 사이트가 안 보여서, 링크 값이 꼭 필요해요.</p>
      </div>
    </section>
  );
}

function Body() {
  const stats = useAsync(() => api.get<Stats>("/admin/stats"), []);
  const [tab, setTab] = useState<"v" | "l" | "e" | "r" | "o" | "f">("v");
  const s = stats.data;
  return (
    <div className="stack lg">
      <h1>운영</h1>
      {s && (
        <div className="stats">
          {[["이번 주 글·댓글 쓴 사람", s.weekWriters], ["이번 주 새 글", s.weekPosts], ["이번 주 가입", s.weekUsers], ["매물 올린 중개사무소", s.listingOffices], ["알림 켠 기기", s.pushDevices]].map(([k, v]) => (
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
      {s && <SignupSources rows={s.sources ?? []} />}
      <section className="card">
        <div className="tabs">
          <button className={tab === "v" ? "on" : ""} onClick={() => setTab("v")}>인증 서류 {s?.pendingV ? `(${s.pendingV})` : ""}</button>
          <button className={tab === "l" ? "on" : ""} onClick={() => setTab("l")}>매물 검수 {s?.reviewListings ? `(${s.reviewListings})` : ""}</button>
          <button className={tab === "e" ? "on" : ""} onClick={() => setTab("e")}>전속 확인 {s?.pendingExclusive ? `(${s.pendingExclusive})` : ""}</button>
          <button className={tab === "r" ? "on" : ""} onClick={() => setTab("r")}>신고 {s?.openReports ? `(${s.openReports})` : ""}</button>
          <button className={tab === "o" ? "on" : ""} onClick={() => setTab("o")}>이의 제기 {s?.openObj ? `(${s.openObj})` : ""}</button>
          <button className={tab === "f" ? "on" : ""} onClick={() => setTab("f")}>첫 글</button>
        </div>
        {tab === "v" && <Verifications onChange={stats.reload} />}
        {tab === "l" && <ListingReview onChange={stats.reload} />}
        {tab === "e" && <ExclusiveReview onChange={stats.reload} />}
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
