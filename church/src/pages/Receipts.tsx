import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, won } from "../api";

type R = { id: number; name: string; birth: string | null; address: string | null; rrn_masked: string | null; total: number; receipt_id: number | null; serial: string | null; receipt_amount: number | null; issued_at: string | null; issued_count: number };
type Church = { name: string; biz_no: string | null; address: string | null; rep_name: string | null };

export default function Receipts() {
  const now = new Date();
  const [year, setYear] = useState(now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear()); // 1~3월엔 보통 지난해 영수증
  const [items, setItems] = useState<R[]>([]);
  const [anon, setAnon] = useState(0);
  const [church, setChurch] = useState<Church | null>(null);
  const [msg, setMsg] = useState("");
  const load = async () => {
    const r = await api.get<{ items: R[]; anonymous: number }>(`/receipts?year=${year}`);
    setItems(r.items);
    setAnon(r.anonymous);
  };
  useEffect(() => void load(), [year]);
  useEffect(() => void api.get<{ church: Church }>("/offerings/settings").then((r) => setChurch(r.church)), []);
  const run = async (fn: () => Promise<unknown>, ok = "") => {
    setMsg("");
    try {
      const r = await fn();
      setMsg(typeof r === "string" ? r : ok); // fn 이 문구를 돌려주면 그 문구
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const need = items.filter((r) => r.total > 0 && r.receipt_amount !== r.total);
  const setRrn = (r: R) => {
    const v = prompt(`${r.name} 님 주민등록번호 13자리 (본인이 영수증을 원할 때만 넣어 주세요)`);
    if (v) run(() => api.put(`/receipts/rrn/${r.id}`, { rrn: v }), "주민등록번호를 암호화해서 저장했어요");
  };

  return (
    <section>
      <h2>기부금영수증</h2>
      {church && <ChurchInfo church={church} onSaved={setChurch} />}
      <div className="toolbar">
        <label>
          연도
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[0, 1, 2, 3, 4].map((i) => <option key={i} value={now.getFullYear() - i}>{now.getFullYear() - i}년</option>)}
          </select>
        </label>
        <button className="primary" disabled={!need.length} onClick={() => run(async () => {
          const r = await api.post<{ issued: number }>("/receipts/issue", { year });
          return `${r.issued}건 발급했어요`;
        })}>영수증 만들기 ({need.length}명)</button>
        <Link className="button" to={`/receipts/print?year=${year}`}>모두 인쇄</Link>
        <a className="button" href={`/api/receipts/export.csv?year=${year}`}>발급명세 내려받기</a>
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
      <p className="muted small">
        {year}년 헌금한 성도 {items.length}명. 무명 헌금 {won(anon)}은 영수증 대상이 아니에요.
        발급명세에는 주민등록번호가 들어 있으니 내려받은 파일은 잠긴 곳에 두세요 (세법상 5년 보관).
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>이름</th><th>{year}년 합계</th><th>주민등록번호</th><th>영수증</th><th></th></tr></thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td>{r.name} <span className="muted small">{r.birth}</span></td>
                <td className="num">{won(r.total)}</td>
                <td>
                  {r.rrn_masked ?? <span className="muted">없음</span>}
                  <button className="link" onClick={() => setRrn(r)}>{r.rrn_masked ? "바꾸기" : "넣기"}</button>
                  {r.rrn_masked && <button className="link danger" onClick={() => confirm(`${r.name} 님 주민등록번호를 지울까요?`) && run(() => api.del(`/receipts/rrn/${r.id}`), "지웠어요")}>지우기</button>}
                </td>
                <td>
                  {r.serial ? <>{r.serial} <span className="small muted">{won(r.receipt_amount!)}</span></> : <span className="muted">아직 없음</span>}
                  {r.serial && r.receipt_amount !== r.total && <div className="red small">헌금 합계가 바뀌었어요. '영수증 만들기'로 다시 발급하세요</div>}
                  {r.issued_count > 1 && <div className="muted small">{r.issued_count - 1}번 다시 발급</div>}
                </td>
                <td>
                  {r.receipt_id && <Link to={`/receipts/print?id=${r.receipt_id}`}>인쇄</Link>}
                  {r.receipt_amount !== r.total && r.total > 0 && (
                    <button className="link" onClick={() => run(async () => (await api.post("/receipts/issue", { year, memberId: r.id }), `${r.name} 님 영수증을 발급했어요`))}>발급</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ChurchInfo({ church, onSaved }: { church: Church; onSaved: (c: Church) => void }) {
  const [open, setOpen] = useState(!church.biz_no);
  const [f, setF] = useState({ bizNo: church.biz_no ?? "", address: church.address ?? "", repName: church.rep_name ?? "" });
  const [msg, setMsg] = useState("");
  if (!open) return <p className="small muted">{church.name} · 고유번호 {church.biz_no} · {church.address} · 대표 {church.rep_name} <button className="link" onClick={() => setOpen(true)}>고치기</button></p>;
  return (
    <form className="card" onSubmit={async (e) => {
      e.preventDefault();
      try {
        await api.patch("/offerings/settings", f);
        const r = await api.get<{ church: Church }>("/offerings/settings");
        onSaved(r.church);
        setOpen(false);
      } catch (err) {
        setMsg((err as Error).message);
      }
    }}>
      <h3>영수증에 찍을 교회 정보</h3>
      <div className="grid">
        <label>고유번호 (사업자등록번호)<input value={f.bizNo} onChange={(e) => setF({ ...f, bizNo: e.target.value })} placeholder="123-82-12345" required /></label>
        <label className="wide">소재지<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} required /></label>
        <label>대표자 (담임목사)<input value={f.repName} onChange={(e) => setF({ ...f, repName: e.target.value })} required /></label>
      </div>
      <div className="row"><button className="primary">저장</button>{msg && <span className="red">{msg}</span>}</div>
    </form>
  );
}
