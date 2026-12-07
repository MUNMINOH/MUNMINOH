import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { EMPLOYMENT_TYPES, INDUSTRIES, JOB_ROLES } from "../../shared/constants";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Gate, Loading } from "../components/ui";

const EMPTY = { industry: "building", role: "broker", employment_type: "full", title: "", location: "", salary: "", experience: "", description: "", apply_url: "", apply_email: "", deadline: "" };

function Body() {
  const { id } = useParams();
  const nav = useNavigate();
  const { me } = useAuth();
  const [f, setF] = useState(EMPTY);
  const [loaded, setLoaded] = useState(!id);
  const [confirm, setConfirm] = useState(!!id);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!id) return;
    api.get<{ item: Record<string, unknown> }>(`/jobs/${id}`).then(({ item }) => {
      const o = { ...EMPTY };
      for (const k of Object.keys(EMPTY) as (keyof typeof EMPTY)[]) o[k] = item[k] == null ? "" : String(item[k]);
      setF(o);
      setLoaded(true);
    });
  }, [id]);
  if (!loaded) return <Loading />;

  return (
    <form className="stack lg" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setErr(null);
      try {
        if (id) {
          await api.put(`/jobs/${id}`, f);
          nav(`/jobs/${id}`);
        } else {
          const r = await api.post<{ id: number }>("/jobs", { ...f, confirmLawful: confirm });
          nav(`/jobs/${r.id}`);
        }
      } catch (e) {
        setErr(e);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } finally {
        setBusy(false);
      }
    }}>
      <div className="page-head">
        <div>
          <h1>{id ? "공고 수정" : "채용 공고 올리기"}</h1>
          <p className="muted">회사 이름은 인증한 이름(<b>{me?.recruiter?.company}</b>)으로 보여요.</p>
        </div>
      </div>
      <ErrorBox error={err} />
      <section className="card form-grid">
        <label className="field full"><span>공고 제목</span><input className="input" required maxLength={80} value={f.title} onChange={set("title")} placeholder="빌딩 매매 중개 컨설턴트 (경력 무관)" /></label>
        <label className="field"><span>직무</span><select className="select" value={f.role} onChange={set("role")}>{JOB_ROLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label className="field"><span>업종</span><select className="select" value={f.industry} onChange={set("industry")}>{INDUSTRIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label className="field"><span>고용 형태</span><select className="select" value={f.employment_type} onChange={set("employment_type")}>{EMPLOYMENT_TYPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label className="field"><span>근무지</span><input className="input" maxLength={60} value={f.location} onChange={set("location")} placeholder="서울 강남구" /></label>
        <label className="field"><span>경력</span><input className="input" maxLength={60} value={f.experience} onChange={set("experience")} placeholder="신입·경력 / 3년 이상" /></label>
        <label className="field"><span>급여</span><input className="input" maxLength={60} value={f.salary} onChange={set("salary")} placeholder="기본급 + 성과급 / 회사 내규" /></label>
        <label className="field"><span>마감일 <span className="hint">비우면 상시</span></span><input className="input" type="date" value={f.deadline} onChange={set("deadline")} /></label>
        <label className="field full"><span>상세 내용</span><textarea className="textarea" style={{ minHeight: 220 }} required maxLength={8000} value={f.description} onChange={set("description")} placeholder="하는 일, 자격 요건, 우대 사항, 근무 조건, 채용 절차" /></label>
        <label className="field"><span>지원 링크 <span className="hint">https://</span></span><input className="input" maxLength={300} value={f.apply_url} onChange={set("apply_url")} /></label>
        <label className="field"><span>지원 이메일</span><input className="input" type="email" maxLength={200} value={f.apply_email} onChange={set("apply_email")} /></label>
      </section>
      {!id && (
        <label className="check card">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          <span>실제로 채용하는 자리이고, 성별·나이·출신 등 차별 조건이나 거짓 근로조건이 없어요. 채용이 끝나면 마감할게요. (직업안정법·채용절차법)</span>
        </label>
      )}
      <button className="btn brand lg" disabled={busy || !confirm}>{id ? "저장" : "공고 올리기"}</button>
    </form>
  );
}

export default function JobForm() {
  return <main className="page mid"><Gate need="recruiter"><Body /></Gate></main>;
}
