import { Link, useParams } from "react-router-dom";
import { EMPLOYMENT_TYPES, INDUSTRIES, JOB_ROLES, labelOf } from "../../shared/constants";
import { api, type JobSummary } from "../api";
import { ErrorBox, Loading, ReportButton, timeAgo, useAsync, useToast } from "../components/ui";

type Job = JobSummary & { description: string; apply_url: string | null; apply_email: string | null; views?: number; apply_clicks?: number };

export default function JobDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get<{ item: Job; mine: boolean }>(`/jobs/${id}`), [id]);
  if (loading) return <Loading />;
  if (error || !data) return <main className="page narrow"><ErrorBox error={error} /></main>;
  const j = data.item;
  const click = () => api.post(`/jobs/${j.id}/apply-click`).catch(() => {});
  return (
    <main className="page narrow">
      <div className="stack lg">
        <div className="stack" style={{ gap: 6 }}>
          <div className="muted">{j.company_name}</div>
          <h1>{j.title}</h1>
          <div className="row wrap">
            <span className="badge green">{labelOf(JOB_ROLES, j.role)}</span>
            <span className="badge">{labelOf(INDUSTRIES, j.industry)}</span>
            <span className="badge">{labelOf(EMPLOYMENT_TYPES, j.employment_type)}</span>
            {j.status === "closed" && <span className="badge red">마감</span>}
          </div>
        </div>
        {data.mine && (
          <div className="card pad-sm row between wrap">
            <span className="small">조회 <b>{j.views ?? 0}</b> · 지원 버튼 <b>{j.apply_clicks ?? 0}</b></span>
            <div className="row">
              <Link className="btn sm" to={`/jobs/${j.id}/edit`}>수정</Link>
              <button className="btn sm" onClick={async () => {
                await api.post(`/jobs/${j.id}/status`, { status: j.status === "open" ? "closed" : "open" });
                toast(j.status === "open" ? "마감했어요" : "다시 열었어요");
                reload();
              }}>{j.status === "open" ? "마감하기" : "다시 열기"}</button>
            </div>
          </div>
        )}
        <section className="card stack">
          <dl className="kv">
            <dt>근무지</dt><dd>{j.location || "-"}</dd>
            <dt>경력</dt><dd>{j.experience || "-"}</dd>
            <dt>급여</dt><dd>{j.salary || "-"}</dd>
            <dt>마감</dt><dd>{j.deadline || "상시 채용"}</dd>
            <dt>등록</dt><dd>{timeAgo(j.created_at)}</dd>
          </dl>
          <div className="divider" />
          <div className="pre">{j.description}</div>
        </section>
        <section className="card stack">
          <h2>지원하기</h2>
          <p className="small muted">아래 버튼을 누르면 회사의 지원 페이지나 메일로 바로 연결돼요. 부동판은 지원서를 받거나 전달하지 않아요.</p>
          <div className="row wrap">
            {j.apply_url && <a className="btn brand lg" href={j.apply_url} target="_blank" rel="noopener noreferrer nofollow" onClick={click}>회사 페이지에서 지원</a>}
            {j.apply_email && <a className="btn lg" href={`mailto:${j.apply_email}?subject=${encodeURIComponent(`[지원] ${j.title}`)}`} onClick={click}>메일로 지원 ({j.apply_email})</a>}
          </div>
        </section>
        <div className="row" style={{ justifyContent: "flex-end" }}><ReportButton type="job" id={j.id} label="공고 신고" /></div>
      </div>
    </main>
  );
}
