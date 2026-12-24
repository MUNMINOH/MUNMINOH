import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { INDUSTRIES, YEARS_BANDS } from "../../shared/constants";
import { api, type Me } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Gate, Icon, timeAgo, useAsync, useToast } from "../components/ui";

type Kind = "lounge" | "broker" | "recruiter" | "owner";
type V = { id: number; kind: Kind; method: string; status: string; reject_reason: string | null; created_at: string };

const KIND_LABEL: Record<Kind, string> = { lounge: "업계 인증 (라운지)", broker: "중개사 인증", recruiter: "구인 회사 인증", owner: "건물주 인증 (등기부)" };
const STATUS: Record<string, [string, string]> = {
  pending: ["확인 중", "blue"], approved: ["승인", "green"], rejected: ["반려", "red"], expired: ["만료", ""],
};

function FileField({ label, hint, onFile }: { label: string; hint: string; onFile: (f: File | null) => void }) {
  return (
    <label className="field">
      <span>{label} <span className="hint">{hint}</span></span>
      <input className="input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => onFile(e.target.files?.[0] ?? null)} required />
    </label>
  );
}

function LoungeForm({ done }: { done: () => void }) {
  const { setMe, config } = useAuth();
  // 메일을 보낼 수 없을 때는 회사 메일 칸을 숨기고 명함·재직증명서로 받아요
  const mailOn = config?.mailEnabled !== false;
  const toast = useToast();
  const [industry, setIndustry] = useState("");
  const [years, setYears] = useState("");
  const [pick, setMethod] = useState<"email" | "doc">("email");
  const method = mailOn ? pick : "doc";
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ id: number; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try { await fn(); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <div className="form-grid">
        <label className="field"><span>업종</span>
          <select className="select" value={industry} onChange={(e) => setIndustry(e.target.value)}><option value="">선택</option>{INDUSTRIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        </label>
        <label className="field"><span>연차</span>
          <select className="select" value={years} onChange={(e) => setYears(e.target.value)}><option value="">선택</option>{YEARS_BANDS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        </label>
      </div>
      {mailOn ? (
        <div className="chips">
          <button type="button" className={`chip ${method === "email" ? "on" : ""}`} onClick={() => setMethod("email")}>회사 이메일</button>
          <button type="button" className={`chip ${method === "doc" ? "on" : ""}`} onClick={() => setMethod("doc")}>명함·재직증명</button>
        </div>
      ) : (
        <p className="tiny muted mail-off">지금은 회사 메일 인증을 잠시 쉬고 있어요. 명함이나 재직증명서로 인증해 주세요.</p>
      )}
      {method === "email" ? (
        <div className="stack">
          <div className="row">
            <input className="input" type="email" placeholder="name@company.co.kr" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="button" className="btn" disabled={busy || !industry || !years || !email} onClick={() => run(async () => {
              const r = await api.post<{ id: number; devCode?: string }>("/verify/lounge/email", { industry, years, email });
              setSent(r);
              toast("인증번호를 보냈어요");
            })}>{sent ? "다시 받기" : "인증번호 받기"}</button>
          </div>
          {sent?.devCode && <div className="notice small">개발 모드라 메일 대신 여기 보여 줘요: <b>{sent.devCode}</b></div>}
          {sent && (
            <div className="row">
              <input className="input" inputMode="numeric" maxLength={6} placeholder="인증번호 6자리" value={code} onChange={(e) => setCode(e.target.value)} />
              <button type="button" className="btn primary" disabled={busy || code.length !== 6} onClick={() => run(async () => {
                const r = await api.post<{ user: Me }>(`/verify/${sent.id}/code`, { code, email });
                setMe(r.user);
                toast("업계 인증이 끝났어요");
                done();
              })}>확인</button>
            </div>
          )}
          <p className="tiny muted">등록된 부동산 회사 메일만 바로 인증돼요. 그 밖의 메일이면 명함·재직증명서로 인증해 주세요. 회사 이메일은 인증번호 확인에만 쓰고 저장하지 않아요.</p>
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); run(async () => {
          const fd = new FormData();
          fd.set("kind", "lounge"); fd.set("industry", industry); fd.set("years", years); if (file) fd.set("file", file);
          await api.post("/verify/doc", fd);
          toast("서류를 받았어요. 확인 후 알려 드릴게요");
          done();
        }); }}>
          <FileField label="명함 또는 재직증명서" hint="JPG·PNG·PDF, 5MB까지" onFile={setFile} />
          <p className="tiny muted">운영자가 재직만 확인하고 서류는 바로 지워요. 업종·연차는 위에서 직접 골라요. 주민등록번호 등은 가리고 올려 주세요.</p>
          <button className="btn primary" disabled={busy || !industry || !years || !file}>서류 보내기</button>
        </form>
      )}
      <ErrorBox error={err} />
    </div>
  );
}

function BrokerForm({ done }: { done: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ office: "", regNo: "", bizNo: "", name: "", phone: "", address: "" });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      try {
        const fd = new FormData();
        fd.set("kind", "broker");
        for (const [k, v] of Object.entries(f)) fd.set(k, v);
        if (file) fd.set("file", file);
        await api.post("/verify/doc", fd);
        toast("신청을 받았어요. 확인 후 알려 드릴게요");
        done();
      } catch (e) { setErr(e); } finally { setBusy(false); }
    }}>
      <div className="form-grid">
        <label className="field"><span>중개사무소 이름</span><input className="input" required value={f.office} onChange={set("office")} /></label>
        <label className="field"><span>대표 공인중개사 이름</span><input className="input" required value={f.name} onChange={set("name")} /></label>
        <label className="field"><span>중개사무소 등록번호</span><input className="input" required placeholder="11680-2019-00123" value={f.regNo} onChange={set("regNo")} /></label>
        <label className="field"><span>사업자등록번호</span><input className="input" required placeholder="123-45-67890" value={f.bizNo} onChange={set("bizNo")} /></label>
        <label className="field"><span>사무소 전화번호</span><input className="input" required value={f.phone} onChange={set("phone")} /></label>
        <label className="field"><span>사무소 소재지</span><input className="input" required value={f.address} onChange={set("address")} /></label>
      </div>
      <FileField label="중개사무소등록증 또는 사업자등록증" hint="JPG·PNG·PDF, 5MB까지" onFile={setFile} />
      <p className="tiny muted">사무소 이름·대표·등록번호·소재지·전화번호는 공인중개사법에 따라 매물 광고에 함께 표시돼요. 서류 파일은 확인 후 바로 지워요.</p>
      <ErrorBox error={err} />
      <button className="btn primary" disabled={busy || !file}>신청하기</button>
    </form>
  );
}

function OwnerForm({ done }: { done: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", phone: "", property: "" });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      try {
        const fd = new FormData();
        fd.set("kind", "owner");
        for (const [k, v] of Object.entries(f)) fd.set(k, v);
        if (file) fd.set("file", file);
        await api.post("/verify/doc", fd);
        toast("신청을 받았어요. 등기부를 확인한 뒤 알려 드릴게요");
        done();
      } catch (e) { setErr(e); } finally { setBusy(false); }
    }}>
      <div className="info small">중개사 없이 <b>내 건물·토지를 직접 내놓는</b> 분을 위한 인증이에요. 매수 문의는 남겨 주신 연락처가 아니라 부동판 문의함으로 받아요.</div>
      <div className="form-grid">
        <label className="field"><span>소유자 이름 <span className="hint">등기부에 적힌 이름 (공개 안 됨)</span></span><input className="input" required maxLength={30} value={f.name} onChange={set("name")} /></label>
        <label className="field"><span>연락처 <span className="hint">확인용 (공개 안 됨)</span></span><input className="input" required inputMode="tel" placeholder="010-1234-5678" value={f.phone} onChange={set("phone")} /></label>
        <label className="field full"><span>내놓을 부동산 소재지</span><input className="input" required maxLength={120} placeholder="서울 마포구 연남동 000-00" value={f.property} onChange={set("property")} /></label>
      </div>
      <FileField label="등기사항전부증명서 (등기부등본)" hint="발급 1개월 이내, 인터넷등기소에서 발급 · JPG·PNG·PDF" onFile={setFile} />
      <p className="tiny muted">운영자가 소유자 이름과 소재지만 확인하고 서류는 바로 지워요. 공동 소유라면 대표 한 분이 신청하고, 다른 소유자의 동의를 받아 두세요. 매물은 올릴 때마다 운영자가 이 부동산과 같은지 확인한 뒤 공개돼요.</p>
      <ErrorBox error={err} />
      <button className="btn primary" disabled={busy || !file}>신청하기</button>
    </form>
  );
}

function RecruiterForm({ done }: { done: () => void }) {
  const toast = useToast();
  const [company, setCompany] = useState("");
  const [bizNo, setBizNo] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      try {
        const fd = new FormData();
        fd.set("kind", "recruiter"); fd.set("company", company); fd.set("bizNo", bizNo); if (file) fd.set("file", file);
        await api.post("/verify/doc", fd);
        toast("신청을 받았어요. 확인 후 알려 드릴게요");
        done();
      } catch (e) { setErr(e); } finally { setBusy(false); }
    }}>
      <div className="form-grid">
        <label className="field"><span>회사 이름 <span className="hint">공고에 이 이름으로 보여요</span></span><input className="input" required value={company} onChange={(e) => setCompany(e.target.value)} /></label>
        <label className="field"><span>사업자등록번호</span><input className="input" required placeholder="123-45-67890" value={bizNo} onChange={(e) => setBizNo(e.target.value)} /></label>
      </div>
      <FileField label="사업자등록증명원" hint="홈택스에서 발급, JPG·PNG·PDF" onFile={setFile} />
      <p className="tiny muted">직업안정법에 따라 공고를 올리는 회사의 사업자등록증명원을 확인해요. 확인 후 파일은 지워요.</p>
      <ErrorBox error={err} />
      <button className="btn primary" disabled={busy || !file}>신청하기</button>
    </form>
  );
}

function Body() {
  const { me, config } = useAuth();
  const mailOn = config?.mailEnabled !== false;
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const open = (k: string) => k === "lounge" || ((k === "broker" || k === "owner") && !!config?.marketOpen) || (k === "recruiter" && !!config?.jobsOpen);
  const initial = (open(sp.get("type") || "") ? sp.get("type") : null) as Kind | null;
  const [kind, setKind] = useState<Kind | null>(initial);
  const mine = useAsync(() => api.get<{ items: V[] }>("/verify/mine"), []);
  const next = sp.get("next");
  const done = () => {
    mine.reload();
    setKind(null);
    if (next && next.startsWith("/") && !next.startsWith("//")) nav(next);
  };
  const has = (k: Kind) => (k === "lounge" ? !!me?.lounge : k === "broker" ? !!me?.broker : k === "owner" ? !!me?.owner : !!me?.recruiter);
  const pending = (k: Kind) => mine.data?.items.some((v) => v.kind === k && v.status === "pending" && v.method === "doc");

  const options: { k: Kind; icon: string; bg: string; color: string; desc: string }[] = ([
    { k: "lounge", icon: "shield", bg: "#eaf0ff", color: "#2557d6", desc: `업계 라운지에 들어가 읽고 쓸 수 있어요. ${mailOn ? "회사 메일·명함·재직증명서" : "명함·재직증명서"}로 재직을 확인하고, 글에는 업종·연차만 보여요.` },
    { k: "owner", icon: "home", bg: "#e5f7ef", color: "#04794e", desc: "내 건물·토지를 중개사 없이 직접 내놓을 수 있어요. 등기부등본으로 소유자를 확인해요." },
    { k: "broker", icon: "building", bg: "#fff0e8", color: "#c2410c", desc: "매물을 올리고 문의를 받을 수 있어요. 중개사무소 등록번호와 사업자등록을 확인해요." },
    { k: "recruiter", icon: "work", bg: "#e3f6ee", color: "#12805c", desc: "채용 공고를 올릴 수 있어요. 직업안정법에 따라 사업자등록증명원을 확인해요." },
  ] as { k: Kind; icon: string; bg: string; color: string; desc: string }[]).filter((o) => (o.k !== "recruiter" || !!config?.jobsOpen) && ((o.k !== "broker" && o.k !== "owner") || !!config?.marketOpen || has(o.k)));

  return (
    <div className="stack lg">
      <div className="page-head">
        <div>
          <h1>{sp.get("welcome") ? "가입을 환영해요" : "인증"}</h1>
          <p className="muted">
            {config?.marketOpen
              ? <>지도·매물{config?.jobsOpen ? "·채용" : ""}과 토픽·모임 글은 인증 없이 볼 수 있어요. 필요한 것만 인증하면 돼요.</>
              : <>토픽·모임 글은 인증 없이 읽고, 가입하면 써요. 업계 라운지는 {mailOn ? "회사 메일·명함·재직증명서" : "명함·재직증명서"}로 재직을 확인받으면 들어가요.</>}
          </p>
        </div>
        {sp.get("welcome") && <Link className="btn" to="/">나중에 할게요</Link>}
      </div>
      {!kind ? (
        <div className="stack">
          {options.map((o) => (
            <button key={o.k} className="verify-option" onClick={() => !has(o.k) && !pending(o.k) && setKind(o.k)} disabled={has(o.k) || pending(o.k)}>
              <div className="ico" style={{ background: o.bg }}><Icon name={o.icon} color={o.color} /></div>
              <div className="grow">
                <div className="row between">
                  <h3>{KIND_LABEL[o.k]}</h3>
                  {has(o.k) ? <span className="badge green">완료</span> : pending(o.k) ? <span className="badge blue">확인 중</span> : null}
                </div>
                <p className="small muted" style={{ marginTop: 4 }}>{o.desc}</p>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <section className="card stack">
          <div className="row between">
            <h2>{KIND_LABEL[kind]}</h2>
            <button className="btn ghost sm" onClick={() => setKind(null)}>뒤로</button>
          </div>
          {kind === "lounge" && <LoungeForm done={done} />}
          {kind === "broker" && <BrokerForm done={done} />}
          {kind === "recruiter" && <RecruiterForm done={done} />}
          {kind === "owner" && <OwnerForm done={done} />}
        </section>
      )}
      {!!mine.data?.items.length && (
        <section className="card">
          <h3>신청 내역</h3>
          <div className="list">
            {mine.data.items.filter((v) => v.method === "doc" || v.status === "approved").map((v) => (
              <div key={v.id} className="list-item row between">
                <span>{KIND_LABEL[v.kind]} <span className="muted small">· {timeAgo(v.created_at)}</span></span>
                <span className="row">
                  {v.reject_reason && <span className="small muted">{v.reject_reason}</span>}
                  <span className={`badge ${STATUS[v.status]?.[1] ?? ""}`}>{STATUS[v.status]?.[0] ?? v.status}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// 로그인 전에 업계 인증으로 들어온 사람에게: 무엇을 하러 왔고 어떤 순서인지부터 알려 줘요
function LoungeGuest() {
  const { config } = useAuth();
  return (
    <>
      <span className="badge" style={{ alignSelf: "center" }}><Icon name="shield" size={12} /> 업계 라운지</span>
      <h2>업계 인증은 가입하고 바로 해요</h2>
      <ol className="steps vg-steps">
        <li>가입하기</li>
        <li>{config?.mailEnabled === false ? "명함이나 재직증명서 올리기" : "회사 메일이나 명함·재직증명서로 재직 확인"}</li>
        <li>확인되면 업계 라운지 입장</li>
      </ol>
      <p className="small muted">서류는 확인 후 바로 지우고, 글에는 업종·연차만 보여요.</p>
    </>
  );
}

export default function Verify() {
  const [sp] = useSearchParams();
  return <main className="page narrow"><Gate need="login" guest={sp.get("type") === "lounge" ? <LoungeGuest /> : undefined}><Body /></Gate></main>;
}
