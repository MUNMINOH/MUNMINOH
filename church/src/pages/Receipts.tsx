import { useEffect, useState } from "react";
import { RRN_VIA } from "../../shared/constants";
import { Link } from "react-router-dom";
import { api, won } from "../api";
import { AdminFinanceNotice, type Church } from "./Offerings";

type R = {
  id: number; name: string; birth: string | null; rrn_masked: string | null; requested_via: string | null; total: number;
  receipt_id: number | null; serial: string | null; receipt_amount: number | null; issued_at: string | null; issued_count: number; rrn_changed: number; needs: number;
};

export default function Receipts() {
  const now = new Date();
  const [year, setYear] = useState(now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear()); // 1~3월엔 보통 지난해 영수증
  const [items, setItems] = useState<R[]>([]);
  const [anon, setAnon] = useState(0);
  const [church, setChurch] = useState<Church | null>(null);
  const [defaultBasis, setDefaultBasis] = useState("");
  const [rrnFor, setRrnFor] = useState<R | null>(null);
  const [msg, setMsg] = useState("");
  const load = async () => {
    const r = await api.get<{ items: R[]; anonymous: number }>(`/receipts?year=${year}`);
    setItems(r.items);
    setAnon(r.anonymous);
  };
  useEffect(() => void load(), [year]);
  const loadChurch = () => api.get<{ church: Church; defaultBasis: string }>("/offerings/settings").then((r) => (setChurch(r.church), setDefaultBasis(r.defaultBasis)));
  useEffect(() => void loadChurch(), []);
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
  const need = items.filter((r) => r.needs);
  const noRrn = need.filter((r) => r.total > 0 && !r.rrn_masked).length;
  const issueMsg = (x: { issued: number; voided: number }) => `${x.issued}건 발급했어요${x.voided ? `, ${x.voided}건 무효로 했어요` : ""}`;

  return (
    <section>
      <h2>기부금영수증</h2>
      {church && <AdminFinanceNotice church={church} />}
      {church && <ChurchInfo church={church} defaultBasis={defaultBasis} onSaved={loadChurch} />}
      <div className="toolbar">
        <label>
          연도
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[0, 1, 2, 3, 4].map((i) => <option key={i} value={now.getFullYear() - i}>{now.getFullYear() - i}년</option>)}
          </select>
        </label>
        <button className="primary" disabled={!need.length} onClick={() => run(async () => {
          return issueMsg(await api.post<{ issued: number; voided: number }>("/receipts/issue", { year }));
        })}>영수증 만들기 ({need.length}명)</button>
        <Link className="button" to={`/receipts/print?year=${year}`}>모두 인쇄</Link>
        <a className="button" href={`/api/receipts/export.csv?year=${year}`}>발급명세 내려받기</a>
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
      {noRrn > 0 && <p className="small">주민등록번호가 없는 {noRrn}명은 영수증의 번호 칸이 비어요 (본인이 직접 적거나, 신청을 받아 넣어 주세요).</p>}
      {rrnFor && <RrnForm r={rrnFor} onDone={(m) => (setRrnFor(null), m && run(async () => m))} />}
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
                  {r.requested_via && <span className="muted small"> ({r.requested_via})</span>}
                  <button className="link" onClick={() => setRrnFor(r)}>{r.rrn_masked ? "바꾸기" : "넣기"}</button>
                  {r.rrn_masked && <button className="link danger" onClick={() => confirm(`${r.name} 님 주민등록번호를 지울까요?`) && run(() => api.del(`/receipts/rrn/${r.id}`), "지웠어요")}>지우기</button>}
                </td>
                <td>
                  {r.serial ? <>{r.serial} <span className="small muted">{won(r.receipt_amount!)}</span></> : <span className="muted">아직 없음</span>}
                  {r.serial && r.needs ? (
                    <div className="red small">{r.total === 0 ? "헌금이 모두 취소됐어요. 무효로 처리하세요" : r.receipt_amount !== r.total ? "헌금 합계가 바뀌었어요. 다시 발급하세요" : "주민등록번호가 바뀌었어요. 다시 발급하세요"}</div>
                  ) : null}
                  {r.issued_count > 1 && <div className="muted small">{r.issued_count - 1}번 다시 발급</div>}
                </td>
                <td>
                  {r.receipt_id && <Link to={`/receipts/print?id=${r.receipt_id}`}>인쇄</Link>}
                  {!!r.needs && (
                    <button className="link" onClick={() => run(async () => issueMsg(await api.post("/receipts/issue", { year, memberId: r.id })))}>{r.total === 0 ? "무효 처리" : "발급"}</button>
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

function RrnForm({ r, onDone }: { r: { id: number; name: string }; onDone: (msg: string) => void }) {
  const [rrn, setRrn] = useState("");
  const [via, setVia] = useState("");
  const [msg, setMsg] = useState("");
  return (
    <form className="card" autoComplete="off" onSubmit={async (e) => {
      e.preventDefault();
      try {
        await api.put(`/receipts/rrn/${r.id}`, { rrn, via });
        onDone(`${r.name} 님 주민등록번호를 암호화해서 저장했어요`);
      } catch (err) {
        setMsg((err as Error).message);
      }
    }}>
      <h3>{r.name} 님 주민등록번호</h3>
      <p className="small muted">본인이 기부금영수증을 신청했을 때만 넣어 주세요. 기부금영수증과 발급명세(소득세법)에만 쓰고, 암호화해서 따로 보관해요.</p>
      <div className="grid">
        <label>주민등록번호 13자리<input value={rrn} onChange={(e) => setRrn(e.target.value)} inputMode="numeric" required autoFocus /></label>
        <label>
          본인 신청 방법
          <select value={via} onChange={(e) => setVia(e.target.value)} required>
            <option value="">고르기</option>
            {RRN_VIA.map((v) => <option key={v}>{v}</option>)}
          </select>
        </label>
      </div>
      <div className="row">
        <button className="primary">저장</button>
        <button type="button" onClick={() => onDone("")}>닫기</button>
        {msg && <span className="red">{msg}</span>}
      </div>
    </form>
  );
}

function ChurchInfo({ church, defaultBasis, onSaved }: { church: Church; defaultBasis: string; onSaved: () => Promise<unknown> }) {
  const [open, setOpen] = useState(!church.biz_no);
  const [f, setF] = useState({ bizNo: church.biz_no ?? "", address: church.address ?? "", repName: church.rep_name ?? "", basis: church.basis ?? "" });
  const [msg, setMsg] = useState("");
  if (!open) return <p className="small muted">{church.name} · 고유번호 {church.biz_no} · {church.address} · 대표 {church.rep_name} <button className="link" onClick={() => setOpen(true)}>고치기</button></p>;
  return (
    <form className="card" onSubmit={async (e) => {
      e.preventDefault();
      try {
        await api.patch("/offerings/settings", f);
        await onSaved();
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
        <label className="wide">
          기부금단체 근거법령 (비우면 기본값)
          <input value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value })} placeholder={defaultBasis} maxLength={100} />
          <span className="small muted">기본값은 교단에 속한 교회 기준이에요. 교단에 속하지 않았거나 법인 교회면 세무사에게 확인해서 바꿔 주세요.</span>
        </label>
      </div>
      <div className="row"><button className="primary">저장</button>{msg && <span className="red">{msg}</span>}</div>
    </form>
  );
}
