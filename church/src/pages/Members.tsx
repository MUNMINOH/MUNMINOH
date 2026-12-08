import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { STATUSES } from "../../shared/constants";
import { useApp } from "../App";
import { api, groupPaths } from "../api";

type Row = { id: number; name: string; gender?: string; birth?: string; phone?: string; office?: string; status: string; group_ids: number[] };

export default function Members() {
  const { me, groups } = useApp();
  const admin = me.user!.role === "admin";
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState<{ items: Row[]; total: number; page: number } | null>(null);
  const [err, setErr] = useState("");
  const paths = useMemo(() => groupPaths(groups), [groups]);
  const q = sp.get("q") || "";
  const [text, setText] = useState(q);
  const offset = Number(sp.get("offset")) || 0;

  useEffect(() => {
    const p = new URLSearchParams(sp);
    api.get<typeof data>("/members?" + p.toString()).then(setData, (e) => setErr(e.message));
  }, [sp.toString()]);

  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(sp);
    v ? p.set(k, v) : p.delete(k);
    p.delete("offset");
    setSp(p);
  };

  return (
    <section>
      <div className="toolbar">
        <form onSubmit={(e) => (e.preventDefault(), setParam("q", text.trim()))}>
          <input type="search" placeholder="이름, 초성(ㄱㅁㅅ), 전화 뒷자리" value={text} onChange={(e) => setText(e.target.value)} aria-label="성도 검색" />
        </form>
        <select value={sp.get("group") || ""} onChange={(e) => setParam("group", e.target.value)} aria-label="교구·구역">
          <option value="">모든 교구·구역</option>
          {[...paths].sort((a, b) => a[1].localeCompare(b[1], "ko", { numeric: true })).map(([id, p]) => <option key={id} value={id}>{p}</option>)}
          {admin && <option value="none">소속 없음</option>}
        </select>
        <select value={sp.get("status") || ""} onChange={(e) => setParam("status", e.target.value)} aria-label="상태">
          <option value="">상태: 재적·새가족·장기결석</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        {admin && <Link className="button primary" to="/members/new">성도 등록</Link>}
        {admin && <a className="button" href="/api/members/export.csv">엑셀로 내보내기</a>}
      </div>
      {err && <p className="error">{err}</p>}
      {data && (
        <>
          <p className="muted">{data.total.toLocaleString()}명</p>
          {data.total === 0 && admin && !q && !sp.get("group") && (
            <p className="card">아직 성도가 없어요. <Link to="/import">기존 프로그램 엑셀을 가져오거나</Link> 한 명씩 등록해 보세요.</p>
          )}
          <table>
            <thead>
              <tr><th>이름</th><th>직분</th><th>교구·구역</th><th>휴대폰</th>{"birth" in (data.items[0] ?? {}) && <th>생년월일</th>}<th>상태</th></tr>
            </thead>
            <tbody>
              {data.items.map((m) => (
                <tr key={m.id}>
                  <td><Link to={`/members/${m.id}`}>{m.name}</Link>{m.gender && <span className="muted small"> {m.gender}</span>}</td>
                  <td>{m.office}</td>
                  <td className="small">{m.group_ids.map((g) => paths.get(g)).join(", ")}</td>
                  <td>{m.phone && <a href={`tel:${m.phone}`}>{m.phone}</a>}</td>
                  {"birth" in m && <td>{m.birth}</td>}
                  <td>{m.status !== "재적" && <span className="tag">{m.status}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            {offset > 0 && <button onClick={() => setParam("offset", String(Math.max(0, offset - data.page)))}>이전</button>}
            {offset + data.page < data.total && <button onClick={() => { const p = new URLSearchParams(sp); p.set("offset", String(offset + data.page)); setSp(p); }}>다음</button>}
          </div>
        </>
      )}
    </section>
  );
}
