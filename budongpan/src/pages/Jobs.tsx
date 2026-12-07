import { useState } from "react";
import { Link } from "react-router-dom";
import { EMPLOYMENT_TYPES, INDUSTRIES, JOB_ROLES, labelOf } from "../../shared/constants";
import { api, qs, type JobSummary } from "../api";
import { useAuth } from "../auth";
import { Empty, ErrorBox, Icon, Loading, timeAgo, useAsync } from "../components/ui";

const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

// 회사 이름 첫 글자로 만든 로고 자리 (색은 이름마다 고정)
const LOGO_COLORS = [["#e8f3ff", "#1b64da"], ["#fff1ea", "#e04a0c"], ["#e5f7ef", "#04794e"], ["#f3eefe", "#6d3fd6"], ["#fff8e6", "#a66b00"], ["#f2f4f6", "#4e5968"]];
export function CompanyLogo({ name }: { name: string }) {
  const clean = (name || "?").replace(/^\(?(주식회사|㈜|\(주\))\)?\s*/, "");
  let h = 0;
  for (const ch of clean) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = LOGO_COLORS[h % LOGO_COLORS.length];
  return <span className="co-logo" style={{ background: bg, color: fg }} aria-hidden>{clean.slice(0, 1)}</span>;
}

export default function Jobs() {
  const { me } = useAuth();
  const [industry, setIndustry] = useState<string[]>([]);
  const [role, setRole] = useState<string[]>([]);
  const [type, setType] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { data, loading, error } = useAsync(
    () => api.get<{ items: JobSummary[]; hasMore: boolean }>(`/jobs${qs({ industry, role, type, q: query, page })}`),
    [industry.join(), role.join(), type.join(), query, page],
  );
  return (
    <main className="page mid">
      <div className="page-head">
        <div>
          <h1>업계 채용</h1>
          <p className="muted">지원은 회사로 바로 연결돼요. 부동판은 채용 과정에 관여하지 않아요.</p>
        </div>
        <Link className="btn primary" to={me?.recruiter ? "/jobs/new" : "/verify?type=recruiter"}><Icon name="plus" size={16} /> 공고 올리기</Link>
      </div>
      <div className="stack">
        <div className="card stack lg">
          <form className="row" onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }}>
            <input className="input" placeholder="회사·공고·지역 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn primary">검색</button>
          </form>
          <div className="filter-group">
            <span className="lbl">직무</span>
            <div className="chips">
              {JOB_ROLES.map((r) => (
                <button key={r.id} className={`chip ${role.includes(r.id) ? "on" : ""}`} onClick={() => { setRole(toggle(role, r.id)); setPage(1); }}>{r.label}</button>
              ))}
            </div>
          </div>
          <div className="filter-group">
            <span className="lbl">업종</span>
            <div className="chips">
              {INDUSTRIES.map((r) => (
                <button key={r.id} className={`chip ${industry.includes(r.id) ? "on" : ""}`} onClick={() => { setIndustry(toggle(industry, r.id)); setPage(1); }}>{r.label}</button>
              ))}
            </div>
          </div>
          <div className="filter-group">
            <span className="lbl">고용 형태</span>
            <div className="chips">
            {EMPLOYMENT_TYPES.map((r) => (
              <button key={r.id} className={`chip ${type.includes(r.id) ? "on" : ""}`} onClick={() => { setType(toggle(type, r.id)); setPage(1); }}>{r.label}</button>
            ))}
            </div>
          </div>
        </div>
        <section className="card">
          <ErrorBox error={error} />
          {loading ? <Loading /> : data?.items.length ? (
            <div className="list">
              {data.items.map((j) => (
                <Link key={j.id} to={`/jobs/${j.id}`} className="list-item job-row">
                  <CompanyLogo name={j.company_name} />
                  <div className="grow">
                    <div className="muted small">{j.company_name}</div>
                    <div className="li-title">{j.title}</div>
                    <div className="li-meta">
                      <span style={{ color: "var(--ink-2)", fontWeight: 600 }}>{labelOf(JOB_ROLES, j.role)}</span>
                      <span>{labelOf(INDUSTRIES, j.industry)}</span>
                      <span>{labelOf(EMPLOYMENT_TYPES, j.employment_type)}</span>
                      {j.location && <span>{j.location}</span>}
                      {j.salary && <span>{j.salary}</span>}
                    </div>
                  </div>
                  <div className="tiny nowrap" style={{ textAlign: "right", color: j.deadline ? "var(--brand-ink)" : "var(--muted)", fontWeight: 600 }}>
                    {j.deadline ? `~${j.deadline.slice(5).replace("-", "/")}` : "상시"}
                    <div className="muted" style={{ fontWeight: 400, marginTop: 2 }}>{timeAgo(j.created_at)}</div>
                  </div>
                </Link>
              ))}
            </div>
          ) : <Empty>조건에 맞는 공고가 없어요.</Empty>}
          <div className="pager">
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</button>
            <span className="small muted">{page}쪽</span>
            <button className="btn sm" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>다음</button>
          </div>
        </section>
      </div>
    </main>
  );
}
