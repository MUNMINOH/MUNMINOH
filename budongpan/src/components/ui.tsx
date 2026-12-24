import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { INDUSTRIES, REPORT_REASONS, TEAM_LABEL, TEAM_TAG, YEARS_BANDS, labelOf, memberRoleLabel } from "../../shared/constants";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { GoogleButton } from "./GoogleButton";
import { KakaoButton } from "./KakaoButton";

// ── 아이콘 ──
const paths: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14",
  chat: "M4 5h16v11H8l-4 4z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  download: "M12 3v12m-5-5 5 5 5-5M4 21h16",
  work: "M4 8h16v11H4zM9 8V5h6v3",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0",
  search: "m21 21-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z",
  filter: "M4 6h16M7 12h10M10 18h4",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z",
  building: "M5 21V4h10v17M15 9h4v12M8 8h2M8 12h2M8 16h2",
  flag: "M5 21V4m0 0h11l-2 4 2 4H5",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  bed: "M3 18V7m0 6h18v5M7 13V10h6a3 3 0 0 1 3 3",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z",
  plus: "M12 5v14M5 12h14",
  won: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7.5 8.5l1.8 7 2.7-5.5 2.7 5.5 1.8-7M7 12h10",
  chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  check: "m5 12 5 5L20 7",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  chevron: "m9 6 6 6-6 6",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0 0-6m2 15h3a5 5 0 0 0-4-5",
  flame: "M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5.5 1-8.5z",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v12m-4-8 4-4 4 4",
  key: "M12 15.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM10.8 12.7 20 3.5m-4.5 4.5 3 3",
  hammer: "m13 8.5-8.6 8.6a1.8 1.8 0 0 0 2.5 2.5l8.6-8.6M10.5 6 14 3.5l6.5 6.5-3 3z",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
};
export function Icon({ name, size = 20, color = "currentColor" }: { name: keyof typeof paths | string; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  );
}

// ── 시간 ──
export function timeAgo(s: string) {
  const t = new Date(s.replace(" ", "T") + (s.includes("Z") || s.includes("+") ? "" : "Z")).getTime();
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return "방금";
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}일 전`;
  const d = new Date(t + 9 * 3600e3);
  return `${d.getUTCFullYear() % 100}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}

export function AuthorTag({ industry, years, op }: { industry: string; years: string; op?: boolean }) {
  if (industry === TEAM_TAG) {
    return (
      <span className="author team">
        <span className="dot">부</span>
        {TEAM_LABEL}
        {op && <span className="badge blue">글쓴이</span>}
      </span>
    );
  }
  const role = memberRoleLabel(industry);
  const ind = role ?? labelOf(INDUSTRIES, industry);
  return (
    <span className={`author${role ? " member" : ""}${industry === "m:owner_v" ? " verified" : ""}`}>
      <span className="dot">{ind.slice(0, 1)}</span>
      {role ? ind : <>{ind} · {labelOf(YEARS_BANDS, years)}</>}
      {op && <span className="badge blue">글쓴이</span>}
    </span>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof ApiError || error instanceof Error ? error.message : String(error);
  return <div className="error" role="alert">{msg}</div>;
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  const w = ["w80", "", "w60", "w40"];
  return (
    <div className="skeleton" aria-hidden>
      {Array.from({ length: lines }, (_, i) => <div key={i} className={`sk-line ${w[i % w.length]}`} />)}
    </div>
  );
}

export function Loading() {
  return (
    <div role="status" aria-label="불러오는 중" style={{ padding: "8px 0" }}>
      <Skeleton lines={4} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Modal({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">{children}</div>
    </div>,
    document.body,
  );
}

// ── 알림 토스트 ──
const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg((cur) => (cur === m ? null : cur)), 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ── 로그인·인증이 필요할 때 보여 주는 안내 ──
// guest: 로그인 전 화면의 제목·설명을 바꿔요 (예: 업계 인증 안내). 처음 온 사람이 많아서 가입이 먼저, 로그인은 글자 링크예요
export function Gate({ need, guest, children }: { need: "login" | "lounge" | "broker" | "seller" | "recruiter" | "admin"; guest?: ReactNode; children: ReactNode }) {
  const { me, ready, config } = useAuth();
  const loc = useLocation();
  if (!ready) return <Loading />;
  const next = encodeURIComponent(loc.pathname + loc.search);
  if (!me) {
    return (
      <div className="card stack" style={{ maxWidth: 440, margin: "40px auto", textAlign: "center", padding: 32 }}>
        {guest ?? (
          <>
            <h2>로그인이 필요해요</h2>
            <p className="muted">처음이면 가입하고, 이미 회원이면 로그인해 주세요.</p>
          </>
        )}
        <div className="stack" style={{ gap: 8, marginTop: 8 }}>
          {config?.kakaoLogin && <KakaoButton next={loc.pathname + loc.search} block label="카카오로 시작하기" />}
          {config?.googleLogin && <GoogleButton next={loc.pathname + loc.search} block label="구글로 시작하기" />}
          <Link className="btn primary lg block" to={`/signup?next=${next}`}>{config?.kakaoLogin || config?.googleLogin ? "이메일로 가입하기" : "가입하기"}</Link>
        </div>
        <p className="small muted">이미 회원인가요? <Link className="link gate-login" to={`/login?next=${next}`}>로그인</Link></p>
      </div>
    );
  }
  const missing =
    (need === "lounge" && !me.lounge) || (need === "broker" && !me.broker) || (need === "recruiter" && !me.recruiter) || (need === "admin" && !me.isAdmin) ||
    (need === "seller" && !me.broker && !me.owner);
  if (missing && need === "seller") {
    return (
      <div className="card stack" style={{ maxWidth: 480, margin: "40px auto", textAlign: "center", padding: 32 }}>
        <h2>매물을 올리려면 인증이 필요해요</h2>
        <p className="muted">내 건물을 직접 내놓는 건물주라면 등기부등본으로, 중개사라면 중개사무소 등록번호로 인증해요.</p>
        <div className="stack" style={{ gap: 8, marginTop: 8 }}>
          <Link className="btn primary lg block" to={`/verify?type=owner&next=${next}`}>건물주 인증 (내 건물 내놓기)</Link>
          <Link className="btn lg block" to={`/verify?type=broker&next=${next}`}>중개사 인증</Link>
        </div>
      </div>
    );
  }
  if (missing) {
    const text = {
      lounge: ["업계 인증이 필요해요", "업계 라운지는 업계 인증을 마친 분만 읽고 쓸 수 있어요. 글에는 회사명 없이 업종과 연차만 보여요."],
      broker: ["중개사 인증이 필요해요", "중개 매물은 중개사무소 등록번호를 확인한 개업공인중개사만 올릴 수 있어요 (공인중개사법)."],
      recruiter: ["구인 회사 인증이 필요해요", "채용 공고는 사업자등록증명원을 확인한 회사만 올릴 수 있어요 (직업안정법)."],
      admin: ["운영자만 볼 수 있어요", ""],
      seller: ["", ""],
      login: ["", ""],
    }[need];
    return (
      <div className="card stack" style={{ maxWidth: 480, margin: "40px auto", textAlign: "center", padding: 32 }}>
        <h2>{text[0]}</h2>
        {text[1] && <p className="muted">{text[1]}</p>}
        {need !== "admin" && (
          <Link className="btn primary lg block" style={{ marginTop: 8 }} to={`/verify?type=${need}&next=${next}`}>인증하러 가기</Link>
        )}
      </div>
    );
  }
  return <>{children}</>;
}

// ── 신고 버튼 ──
export function ReportButton({ type, id, label = "신고", className = "btn ghost sm" }: { type: "listing" | "post" | "comment" | "job" | "chat" | "group"; id: number; label?: string; className?: string }) {
  const { me } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [contact, setContact] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const reasons = type === "comment" || type === "chat" || type === "group" ? REPORT_REASONS.post : REPORT_REASONS[type];
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ hidden?: boolean }>("/reports", { target_type: type, target_id: id, reason, detail, contact });
      setOpen(false);
      toast(r.hidden ? "신고를 받았어요. 확인할 때까지 임시로 가려 둘게요" : "신고를 받았어요. 확인 후 처리할게요");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} type="button">
        <Icon name="flag" size={15} /> {label}
      </button>
      {open && (
        <Modal onClose={() => setOpen(false)}>
          <h2>신고하기</h2>
          <div className="stack" style={{ gap: 8 }}>
            {reasons.map((r) => (
              <label key={r.id} className="check">
                <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} />
                {r.label}
              </label>
            ))}
          </div>
          {reason === "rights" && (
            <div className="notice">
              권리침해 신고가 들어오면 확인 전이라도 글을 임시로 가려요 (정보통신망법 임시조치). 가입한 지 얼마 안 된 계정의 신고는 운영자가 먼저 확인해요. 글쓴이는 이의를 제기할 수 있어요.
            </div>
          )}
          <label className="field">
            <span>자세한 내용 (선택)</span>
            <textarea className="textarea" style={{ minHeight: 90 }} value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={2000} />
          </label>
          {!me && (
            <label className="field">
              <span>연락처 {reason === "rights" ? "(필수)" : "(선택)"} <span className="hint">처리 결과를 알려 드릴 이메일이나 전화번호</span></span>
              <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={100} />
            </label>
          )}
          <ErrorBox error={err} />
          <div className="modal-actions">
            <button className="btn" onClick={() => setOpen(false)}>취소</button>
            <button className="btn primary" disabled={!reason || busy} onClick={submit}>신고</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// 실명 경고 확인 창
export function NameWarning({ hits, onCancel, onConfirm }: { hits: { kind: string; text: string }[]; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Modal onClose={onCancel}>
      <h2>실명이 들어 있는 것 같아요</h2>
      <p className="muted small">업계가 좁아서 회사나 사람 이름이 나오면 누군지 금방 드러나요. 명예훼손 신고가 들어오면 글이 바로 가려질 수 있어요.</p>
      <div className="chips">
        {hits.map((h) => (
          <span key={h.text} className="badge red">{h.kind === "company" ? "회사" : "사람"} · {h.text}</span>
        ))}
      </div>
      <div className="modal-actions">
        <button className="btn" onClick={onCancel}>고칠게요</button>
        <button className="btn primary" onClick={onConfirm}>그래도 올리기</button>
      </div>
    </Modal>
  );
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}
