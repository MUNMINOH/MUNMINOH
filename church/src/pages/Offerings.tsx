import { useEffect, useMemo, useRef, useState } from "react";
import { parseAmount } from "../../shared/normalize";
import { useApp } from "../App";
import { api, groupPaths, won } from "../api";

export type Church = {
  name: string; biz_no: string | null; address: string | null; rep_name: string | null; basis: string | null;
  admin_finance: number; admin_finance_by: string | null; admin_finance_at: string | null;
};
// 재정 담당이 '관리자도 헌금을 볼 수 있게 켜졌는지' 알 수 있게
export function AdminFinanceNotice({ church }: { church: Church }) {
  if (!church.admin_finance) return null;
  return <p className="notice small">관리자도 헌금·기부금영수증을 볼 수 있게 켜져 있어요 ({church.admin_finance_by ?? "누군가"}, {church.admin_finance_at?.slice(0, 16)}). 끄기는 관리자 '사용자' 화면에서 해요.</p>;
}

type T = { id: number; name: string; sort: number; active: number };
type O = { id: number; member_id: number | null; name: string | null; birth: string | null; type_id: number; type: string; amount: number; memo: string | null; created_by: string; canceled_at: string | null; cancel_reason: string | null };
type D = { id: number; name: string; birth: string | null; office: string | null; status: string; group_ids: number[] };

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const lastSunday = () => {
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  return local(d);
};

export default function Offerings() {
  const [tab, setTab] = useState<"entry" | "summary">("entry");
  const [types, setTypes] = useState<T[] | null>(null); // null: 아직 불러오는 중
  const [church, setChurch] = useState<Church | null>(null);
  useEffect(() => void api.get<{ church: Church }>("/offerings/settings").then((r) => setChurch(r.church)), []);
  const loadTypes = async () => setTypes((await api.get<{ items: T[] }>("/offerings/types")).items);
  useEffect(() => void loadTypes(), []);
  return (
    <section>
      <h2>헌금</h2>
      {church && <AdminFinanceNotice church={church} />}
      <div className="toolbar">
        <button className={tab === "entry" ? "primary" : ""} onClick={() => setTab("entry")}>입력</button>
        <button className={tab === "summary" ? "primary" : ""} onClick={() => setTab("summary")}>합계</button>
      </div>
      {tab === "entry" ? <Entry types={types} /> : <Summary />}
      <TypeAdmin types={types ?? []} reload={loadTypes} />
    </section>
  );
}

function Entry({ types }: { types: T[] | null }) {
  const { groups } = useApp();
  const paths = useMemo(() => groupPaths(groups), [groups]);
  const active = (types ?? []).filter((t) => t.active);
  const [date, setDate] = useState(lastSunday);
  const [items, setItems] = useState<O[]>([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<D[]>([]);
  const [donor, setDonor] = useState<D | "anon" | null>(null);
  const [typeId, setTypeId] = useState(0);
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [msg, setMsg] = useState("");
  const who = useRef<HTMLInputElement>(null);
  const amt = useRef<HTMLInputElement>(null);
  const load = async () => setItems((await api.get<{ items: O[] }>(`/offerings?date=${date}`)).items);
  useEffect(() => void load(), [date]);
  useEffect(() => void (!typeId && active[0] && setTypeId(active[0].id)), [types]);
  useEffect(() => {
    if (!q.trim() || donor) return setFound([]);
    const t = setTimeout(async () => setFound((await api.get<{ items: D[] }>(`/offerings/donors?q=${encodeURIComponent(q)}`)).items), 200);
    return () => clearTimeout(t);
  }, [q, donor]);

  const pick = (d: D | "anon") => {
    setDonor(d);
    setQ(d === "anon" ? q : d.name);
    setFound([]);
    amt.current?.focus();
  };
  const label = (d: D) => [d.birth, d.office, d.group_ids.map((g) => paths.get(g)).filter(Boolean).join(", "), d.status !== "재적" ? d.status : ""].filter(Boolean).join(" · ");
  const amountWon = parseAmount(amount);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    if (!donor) return setMsg("헌금한 분을 골라 주세요 (모르면 '무명')");
    if (!amountWon) return setMsg("금액을 확인해 주세요 (예: 30000, 5만, 1만5천)");
    try {
      const item = donor === "anon" ? { memberId: null, donorName: q.trim(), typeId, amount: amountWon, memo } : { memberId: donor.id, typeId, amount: amountWon, memo };
      await api.post("/offerings", { date, items: [item] });
      setDonor(null);
      setQ("");
      setAmount("");
      setMemo("");
      await load();
      who.current?.focus();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  const cancel = async (o: O) => {
    const reason = prompt(`${o.name ?? "무명"} ${won(o.amount)} 을(를) 취소할까요? 사유를 적어 주세요 (기록은 남아요)`);
    if (reason === null) return;
    try {
      await api.post(`/offerings/${o.id}/cancel`, { reason });
      await load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const live = items.filter((o) => !o.canceled_at);
  const byType = active.map((t) => [t.name, live.filter((o) => o.type_id === t.id).reduce((s, o) => s + o.amount, 0)] as const).filter(([, v]) => v);
  return (
    <>
      <form className="card" onSubmit={add}>
        <div className="grid">
          <label>날짜<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label>
            헌금한 분 (이름·초성·전화 뒷자리)
            <input ref={who} value={q} autoFocus autoComplete="off" placeholder="예: 김민수, ㄱㅁㅅ, 2222"
              onChange={(e) => (setQ(e.target.value), setDonor(null))}
              onKeyDown={(e) => { if (e.key === "Enter" && !donor && found[0]) (e.preventDefault(), pick(found[0])); }} />
          </label>
          <label>
            종류
            <select value={typeId} onChange={(e) => setTypeId(Number(e.target.value))}>
              {active.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label>
            금액 {amountWon ? <span className="muted">{won(amountWon)}</span> : null}
            <input ref={amt} value={amount} inputMode="numeric" placeholder="예: 30000, 5만" onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>메모<input value={memo} maxLength={200} onChange={(e) => setMemo(e.target.value)} /></label>
        </div>
        {!donor && q.trim() && (
          <ul className="plain picks">
            {found.map((d) => (
              <li key={d.id}><button type="button" className="link" onClick={() => pick(d)}><strong>{d.name}</strong> <span className="muted small">{label(d)}</span></button></li>
            ))}
            <li><button type="button" className="link" onClick={() => pick("anon")}>무명 헌금으로 넣기{q.trim() ? ` (이름 '${q.trim()}' 메모)` : ""}</button></li>
          </ul>
        )}
        {donor && <p className="small">고른 분: <strong>{donor === "anon" ? `무명${q.trim() ? ` (${q.trim()})` : ""}` : donor.name}</strong> {donor !== "anon" && <span className="muted">{label(donor)}</span>}</p>}
        {types && !active.length && <p className="red small">헌금 종류가 없어요. 아래 '헌금 종류'에서 먼저 추가해 주세요.</p>}
        <div className="row">
          <button className="primary" disabled={!active.length}>넣기 (Enter)</button>
          {msg && <span className="red" role="alert">{msg}</span>}
        </div>
      </form>

      <p>
        <strong>{date}</strong> 합계 {won(live.reduce((s, o) => s + o.amount, 0))} ({live.length}건)
        {byType.map(([n, v]) => <span key={n} className="tag" style={{ marginLeft: 8 }}>{n} {won(v)}</span>)}
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>이름</th><th>종류</th><th>금액</th><th>메모</th><th>입력</th><th></th></tr></thead>
          <tbody>
            {items.map((o) => (
              <tr key={o.id} className={o.canceled_at ? "muted canceled" : ""}>
                <td>{o.member_id ? o.name : `무명${o.name ? ` (${o.name})` : ""}`} {o.birth && <span className="muted small">{o.birth.slice(0, 4)}</span>}</td>
                <td>{o.type}</td>
                <td className="num">{won(o.amount)}</td>
                <td className="small">{o.canceled_at ? `취소: ${o.cancel_reason || "사유 없음"}` : o.memo}</td>
                <td className="small">{o.created_by}</td>
                <td>{!o.canceled_at && <button className="link danger" onClick={() => cancel(o)}>취소</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">잘못 넣은 헌금은 '취소'하고 다시 넣어 주세요. 취소한 기록도 지워지지 않고 남아요. 여러 사람이 동시에 넣어도 돼요.</p>
    </>
  );
}

type S = { k: string | number | null; label: string; birth?: string | null; count: number; total: number };
function Summary() {
  const y = new Date().getFullYear();
  const [f, setF] = useState({ from: `${y}-01-01`, to: local(new Date()), by: "member" });
  const [items, setItems] = useState<S[] | null>(null);
  const [msg, setMsg] = useState("");
  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setMsg("");
    try {
      setItems((await api.get<{ items: S[] }>(`/offerings/summary?from=${f.from}&to=${f.to}&by=${f.by}`)).items);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  useEffect(() => void run(), []);
  const total = items?.reduce((s, x) => s + x.total, 0) ?? 0;
  return (
    <>
      <form className="card toolbar" onSubmit={run}>
        <label>시작일<input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label>끝날<input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <label>
          기준
          <select value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })}>
            <option value="member">성도별</option>
            <option value="type">종류별</option>
            <option value="date">날짜(주일)별</option>
            <option value="month">달별</option>
          </select>
        </label>
        <button className="primary">보기</button>
        {msg && <span className="red" role="alert">{msg}</span>}
      </form>
      {items && (
        <table>
          <thead><tr><th>{{ member: "이름", type: "종류", date: "날짜", month: "달" }[f.by]}</th><th>건수</th><th>합계</th></tr></thead>
          <tbody>
            {items.map((x) => (
              <tr key={String(x.k)}><td>{x.label} {x.birth && <span className="muted small">{x.birth}</span>}</td><td>{x.count}</td><td className="num">{won(x.total)}</td></tr>
            ))}
            <tr><th>합계</th><th>{items.reduce((s, x) => s + x.count, 0)}</th><th className="num">{won(total)}</th></tr>
          </tbody>
        </table>
      )}
    </>
  );
}

function TypeAdmin({ types, reload }: { types: T[]; reload: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setMsg("");
    try {
      await fn();
      await reload();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  return (
    <details className="card">
      <summary>헌금 종류</summary>
      <ul className="plain">
        {types.map((t) => (
          <li key={t.id} className={t.active ? "" : "muted"}>
            {t.name}
            <button className="link" onClick={() => run(() => api.patch(`/offerings/types/${t.id}`, { active: !t.active }))}>{t.active ? "끄기" : "다시 켜기"}</button>
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={(e) => (e.preventDefault(), run(async () => (await api.post("/offerings/types", { name }), setName(""))))}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="새 종류 (예: 부활절헌금)" maxLength={30} aria-label="새 헌금 종류" />
        <button>추가</button>
        {msg && <span className="red">{msg}</span>}
      </form>
      <p className="muted small">한 번 쓴 종류는 지우지 않고 '끄기'로 입력 목록에서만 뺍니다.</p>
    </details>
  );
}
