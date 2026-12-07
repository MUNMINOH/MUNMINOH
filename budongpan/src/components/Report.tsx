import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Empty, Loading, useAsync } from "./ui";

type Day = { d: string; views: number; calls: number; inquiries: number };
type Row = { id: number; title: string; status: string; views: number; calls: number; inquiries: number };
type Res = { days: number; since: string; daily: Day[]; listings: Row[] };

function fillDays(since: string, days: number, rows: Day[]): Day[] {
  const by = new Map(rows.map((r) => [r.d, r]));
  const start = new Date(since + "T00:00:00Z").getTime();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(start + i * 86400e3).toISOString().slice(0, 10);
    return by.get(d) ?? { d, views: 0, calls: 0, inquiries: 0 };
  });
}

// 하루 조회수 막대 (한 계열이라 범례 없이 제목으로 이름을 붙임)
function ViewsBars({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.views));
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  return (
    <div>
      <div className="small bold" style={{ marginBottom: 4 }}>하루 조회수</div>
      <div className="bars" role="img" aria-label={`최근 ${days.length}일 하루 조회수, 가장 많은 날 ${max}회`}>
        {days.map((d, i) => (
          <div key={d.d} className="bar-hit" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <div className="bar" style={{ height: `${(d.views / max) * 100}%` }} />
          </div>
        ))}
        {hover !== null && (
          <div
            className="bar-tip"
            style={{
              left: `${((hover + 0.5) / days.length) * 100}%`,
              // 양 끝에서는 말풍선이 밖으로 나가지 않게
              transform: `translate(${hover < days.length * 0.15 ? "0" : hover > days.length * 0.85 ? "-100%" : "-50%"}, -100%)`,
            }}
          >
            {md(days[hover].d)} · 조회 {days[hover].views} · 전화 {days[hover].calls} · 문의 {days[hover].inquiries}
          </div>
        )}
      </div>
      <div className="bars-axis"><span>{md(days[0].d)}</span><span>{md(days[days.length - 1].d)}</span></div>
    </div>
  );
}

export function BrokerReport() {
  const [days, setDays] = useState(30);
  const { data, loading } = useAsync(() => api.get<Res>(`/listings/report?days=${days}`), [days]);
  if (loading || !data) return <Loading />;
  const series = fillDays(data.since, data.days, data.daily);
  const sum = (k: "views" | "calls" | "inquiries") => series.reduce((a, d) => a + d[k], 0);
  return (
    <div className="stack">
      <div className="row between">
        <h3>성과 리포트</h3>
        <div className="chips">
          {[7, 30, 90].map((n) => <button key={n} className={`chip ${days === n ? "on" : ""}`} onClick={() => setDays(n)}>{n}일</button>)}
        </div>
      </div>
      <div className="stats">
        <div className="stat"><span className="small muted">조회</span><b>{sum("views").toLocaleString()}</b></div>
        <div className="stat"><span className="small muted">전화 버튼</span><b>{sum("calls").toLocaleString()}</b></div>
        <div className="stat"><span className="small muted">문의</span><b>{sum("inquiries").toLocaleString()}</b></div>
      </div>
      {sum("views") + sum("calls") + sum("inquiries") === 0 ? (
        <Empty>최근 {data.days}일 동안 쌓인 기록이 없어요.</Empty>
      ) : (
        <>
          <ViewsBars days={series} />
          <div style={{ overflowX: "auto" }}>
            <table className="table">
              <thead><tr><th>매물</th><th>조회</th><th>전화</th><th>문의</th><th>문의율</th></tr></thead>
              <tbody>
                {data.listings.map((l) => (
                  <tr key={l.id}>
                    <td><Link className="link" to={`/listings/${l.id}`}>{l.title}</Link></td>
                    <td>{l.views}</td><td>{l.calls}</td><td>{l.inquiries}</td>
                    <td>{l.views ? `${(((l.calls + l.inquiries) / l.views) * 100).toFixed(1)}%` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="tiny muted">문의율 = (전화 버튼 + 문의) ÷ 조회. 내가 내 매물을 본 것은 세지 않아요.</p>
    </div>
  );
}
