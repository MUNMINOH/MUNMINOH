import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../App";
import { type Group, api } from "../api";

export default function Groups() {
  const { groups, reloadGroups } = useApp();
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setErr("");
    try {
      await fn();
      await reloadGroups();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const add = (parentId: number | null) => {
    const name = prompt(parentId ? "아래에 만들 이름 (예: 3구역)" : "새 교구·그룹 이름 (예: 1교구, 남선교회)");
    if (name?.trim()) run(() => api.post("/groups", { name, parentId }));
  };
  const Node = ({ g, depth }: { g: Group; depth: number }) => (
    <>
      <li style={{ paddingLeft: depth * 24 }}>
        <Link to={`/?group=${g.id}`}>{g.name}</Link> <span className="muted small">{g.members}명</span>
        <span className="actions">
          <button className="link" onClick={() => add(g.id)}>아래 추가</button>
          <button className="link" onClick={() => { const n = prompt("새 이름", g.name); if (n?.trim()) run(() => api.patch(`/groups/${g.id}`, { name: n })); }}>이름 바꾸기</button>
          <button className="link" onClick={() => confirm(`'${g.name}'을(를) 지울까요?`) && run(() => api.del(`/groups/${g.id}`))}>지우기</button>
        </span>
      </li>
      {groups.filter((c) => c.parent_id === g.id).map((c) => <Node key={c.id} g={c} depth={depth + 1} />)}
    </>
  );
  return (
    <section>
      <h2>교구·구역</h2>
      <p className="muted">교구 아래 구역처럼 단계를 만들 수 있어요. 선교회·찬양대 같은 모임도 여기서 만들어요. 교역자에게 교구를 맡기면 그 아래 구역 성도까지 볼 수 있어요.</p>
      {err && <p className="error" role="alert">{err}</p>}
      <ul className="plain tree card">
        {groups.filter((g) => !g.parent_id).map((g) => <Node key={g.id} g={g} depth={0} />)}
        {!groups.length && <li className="muted">아직 없어요. 엑셀을 가져오면 교구·구역이 자동으로 만들어져요.</li>}
      </ul>
      <button className="primary" onClick={() => add(null)}>교구·그룹 추가</button>
    </section>
  );
}
