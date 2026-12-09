import { useEffect, useMemo, useState } from "react";
import { ROLES } from "../../shared/constants";
import { useApp } from "../App";
import { api, groupPaths } from "../api";

type U = { id: number; email: string; name: string; role: string; disabled_at: string | null; group_ids: number[] };

export default function Users() {
  const { me, groups, reload } = useApp();
  const paths = useMemo(() => [...groupPaths(groups)].sort((a, b) => a[1].localeCompare(b[1], "ko", { numeric: true })), [groups]);
  const [items, setItems] = useState<U[]>([]);
  const [f, setF] = useState({ name: "", email: "", password: "", role: "pastor", groupIds: [] as number[] });
  const [msg, setMsg] = useState("");
  const load = async () => setItems((await api.get<{ items: U[] }>("/users")).items);
  useEffect(() => void load(), []);
  const run = async (fn: () => Promise<unknown>, ok = "") => {
    setMsg("");
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const scoped = (role: string) => role === "pastor" || role === "leader";

  return (
    <section>
      <h2>사용자</h2>
      <p className="muted">교역자는 맡은 교구(아래 구역 포함), 구역장·교사는 맡은 구역 성도만 봐요. 재정은 교적에서 이름·연락처만 보고, 헌금·기부금영수증을 맡아요. 교적을 고치고 내보내는 일은 관리자만 할 수 있어요.</p>
      {msg && <p className="notice" role="status">{msg}</p>}
      <table>
        <thead><tr><th>이름</th><th>이메일</th><th>역할</th><th>맡은 교구·구역</th><th></th></tr></thead>
        <tbody>
          {items.map((u) => (
            <tr key={u.id} className={u.disabled_at ? "muted" : ""}>
              <td>{u.name}</td>
              <td className="small">{u.email}</td>
              <td>
                <select value={u.role} onChange={(e) => run(() => api.patch(`/users/${u.id}`, { role: e.target.value }), "역할을 바꿨어요")} aria-label={`${u.name} 역할`}>
                  {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </td>
              <td className="small">
                {scoped(u.role) ? (
                  <select multiple value={u.group_ids.map(String)} aria-label={`${u.name} 맡은 교구·구역`}
                    onChange={(e) => run(() => api.patch(`/users/${u.id}`, { groupIds: [...e.target.selectedOptions].map((o) => Number(o.value)) }), "맡은 범위를 바꿨어요")}>
                    {paths.map(([id, p]) => <option key={id} value={id}>{p}</option>)}
                  </select>
                ) : "전체"}
              </td>
              <td>
                {u.id !== me.user!.id && (
                  <>
                    <button className="link" onClick={() => { const pw = prompt("새 비밀번호 (8자 이상)"); if (pw) run(() => api.patch(`/users/${u.id}`, { password: pw }), "비밀번호를 바꿨어요. 본인에게 알려 주세요"); }}>비밀번호</button>
                    <button className="link" onClick={() => run(() => api.patch(`/users/${u.id}`, { disabled: !u.disabled_at }))}>{u.disabled_at ? "다시 켜기" : "끄기"}</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="card" onSubmit={(e) => { e.preventDefault(); run(() => api.post("/users", f), `${f.name}님을 추가했어요. 이메일과 비밀번호를 본인에게 알려 주세요`).then(() => setF({ ...f, name: "", email: "", password: "" })); }}>
        <h3>사용자 추가</h3>
        <div className="grid">
          <label>이름<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
          <label>이메일<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
          <label>첫 비밀번호<input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} minLength={8} required /></label>
          <label>역할
            <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </label>
          {scoped(f.role) && (
            <label className="wide">맡은 교구·구역 (Ctrl/⌘ 누르고 여러 개)
              <select multiple value={f.groupIds.map(String)} onChange={(e) => setF({ ...f, groupIds: [...e.target.selectedOptions].map((o) => Number(o.value)) })}>
                {paths.map(([id, p]) => <option key={id} value={id}>{p}</option>)}
              </select>
            </label>
          )}
        </div>
        <button className="primary">추가</button>
      </form>
      <div className="card">
        <h3>헌금 정보</h3>
        <label className="check">
          <input type="checkbox" checked={!!me.church?.adminFinance}
            onChange={(e) => run(async () => (await api.patch("/offerings/settings", { adminFinance: e.target.checked }), await reload()), e.target.checked ? "관리자도 헌금·기부금영수증을 볼 수 있어요" : "이제 재정 담당만 헌금을 봐요")} />
          관리자도 헌금·기부금영수증 보기
        </label>
        <p className="muted small">기본은 꺼져 있고, 관리자가 켜지 않으면 재정 담당만 헌금을 봐요. 켜면 재정 담당 화면에도 누가 언제 켰는지 보이고, 접속 기록에도 남아요. 재정 담당이 따로 없을 때만 켜세요.</p>
      </div>
    </section>
  );
}
