import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MEMBER_FIELDS, STATUSES } from "../../shared/constants";
import { useApp } from "../App";
import { api, groupPaths } from "../api";

type M = Record<string, string | number | null> & { id: number; group_ids: number[]; household_id?: number | null };
type Fam = { id: number; name: string; relation: string | null; birth: string | null; status: string };
type Hist = { field: string; old_value: string | null; new_value: string | null; at: string; actor: string | null };

const LABEL: Record<string, string> = { ...Object.fromEntries(MEMBER_FIELDS.map((f) => [f.id, f.label])), groups: "교구·구역", household_id: "가족" };
const DATE = ["birth", "registered_on", "baptized_on"];

export default function MemberPage() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const { me, groups } = useApp();
  const admin = me.user!.role === "admin";
  const paths = useMemo(() => groupPaths(groups), [groups]);
  const [m, setM] = useState<M | null>(isNew ? ({ id: 0, status: "재적", group_ids: [] } as unknown as M) : null);
  const [family, setFamily] = useState<Fam[]>([]);
  const [history, setHistory] = useState<Hist[]>([]);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [msg, setMsg] = useState("");
  const [familyQ, setFamilyQ] = useState("");
  const [familyHits, setFamilyHits] = useState<{ id: number; name: string; birth?: string }[]>([]);

  const load = async () => {
    if (isNew) return;
    const r = await api.get<{ member: M; family: Fam[]; history: Hist[] }>(`/members/${id}`).catch((e) => (setMsg(e.message), null));
    if (!r) return;
    setM(r.member);
    setFamily(r.family);
    setHistory(r.history);
    setForm({});
  };
  useEffect(() => void load(), [id]);
  if (!m) return <p className="error">{msg}</p>;

  const val = (k: string) => (k in form ? form[k] : m[k]) as string | null;
  const set = (k: string, v: unknown) => setForm({ ...form, [k]: v });
  const gids = (form.groupIds as number[] | undefined) ?? m.group_ids;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    try {
      if (isNew) {
        const r = await api.post<{ id: number; warnings: string[] }>("/members", form);
        nav(`/members/${r.id}`, { replace: true });
      } else {
        const r = await api.patch<{ warnings: string[] }>(`/members/${id}`, form);
        setMsg(r.warnings.length ? r.warnings.join(" / ") : "저장했어요");
        await load();
      }
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const searchFamily = async () => {
    const r = await api.get<{ items: { id: number; name: string; birth?: string }[] }>(`/members?all=1&q=${encodeURIComponent(familyQ)}`);
    setFamilyHits(r.items.filter((x) => x.id !== m.id).slice(0, 8));
  };

  return (
    <section>
      <p><Link to="/">← 교적</Link></p>
      <form className="card" onSubmit={save}>
        <h2>{isNew ? "성도 등록" : m.name}</h2>
        <div className="grid">
          {MEMBER_FIELDS.filter((f) => isNew || f.id in m).map((f) => (
            <label key={f.id} className={f.id === "memo" || f.id === "address" ? "wide" : ""}>
              {f.label}
              {f.id === "status" ? (
                <select value={val("status") ?? "재적"} onChange={(e) => set("status", e.target.value)} disabled={!admin}>
                  {STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              ) : f.id === "gender" ? (
                <select value={val("gender") ?? ""} onChange={(e) => set("gender", e.target.value)} disabled={!admin}>
                  <option value="">-</option><option>남</option><option>여</option>
                </select>
              ) : f.id === "memo" ? (
                <>
                  <textarea value={val("memo") ?? ""} onChange={(e) => set("memo", e.target.value)} readOnly={!admin} rows={3} />
                  {admin && <span className="small muted">건강·질병·가정 문제·기도 제목 같은 민감한 내용은 적지 마세요.</span>}
                </>
              ) : (
                <input
                  type={DATE.includes(f.id) ? "date" : f.id === "phone" ? "tel" : "text"}
                  value={val(f.id) ?? ""}
                  onChange={(e) => set(f.id, e.target.value)}
                  readOnly={!admin}
                  required={f.id === "name"}
                />
              )}
            </label>
          ))}
        </div>
        <fieldset>
          <legend>교구·구역</legend>
          {admin ? (
            <div className="chips">
              {[...paths].sort((a, b) => a[1].localeCompare(b[1], "ko", { numeric: true })).map(([gid, p]) => (
                <label key={gid} className="check">
                  <input type="checkbox" checked={gids.includes(gid)} onChange={(e) => set("groupIds", e.target.checked ? [...gids, gid] : gids.filter((x) => x !== gid))} /> {p}
                </label>
              ))}
              {!groups.length && <span className="muted">교구·구역 메뉴에서 먼저 만들어 주세요</span>}
            </div>
          ) : (
            <p>{m.group_ids.map((g) => paths.get(g)).join(", ") || "-"}</p>
          )}
        </fieldset>
        {"household_id" in m || isNew ? (
          <fieldset>
            <legend>가족</legend>
            {family.length > 0 && (
              <ul className="plain">
                {family.map((f) => <li key={f.id}><Link to={`/members/${f.id}`}>{f.name}</Link> <span className="muted">{f.relation} {f.birth}</span></li>)}
              </ul>
            )}
            {admin && (
              <div className="row">
                <input placeholder="가족으로 묶을 성도 이름" value={familyQ} onChange={(e) => setFamilyQ(e.target.value)} aria-label="가족 찾기" />
                <button type="button" onClick={searchFamily}>찾기</button>
                {m.household_id && <button type="button" onClick={() => set("familyOf", null)}>가족에서 빼기</button>}
              </div>
            )}
            {familyHits.map((h) => (
              <label key={h.id} className="check">
                <input type="radio" name="fam" checked={form.familyOf === h.id} onChange={() => set("familyOf", h.id)} /> {h.name} {h.birth}
              </label>
            ))}
          </fieldset>
        ) : null}
        {msg && <p className="notice" role="status">{msg}</p>}
        {admin && (
          <div className="row">
            <button className="primary" disabled={!isNew && !Object.keys(form).length}>{isNew ? "등록" : "저장"}</button>
            {!isNew && (
              <button
                type="button"
                className="danger"
                onClick={async () => {
                  if (!confirm(`${m.name} 성도의 교적을 완전히 지울까요? 보통은 상태를 '제적'으로 바꿔요. 지우면 되돌릴 수 없어요.`)) return;
                  await api.del(`/members/${id}`);
                  nav("/", { replace: true });
                }}
              >
                완전 삭제
              </button>
            )}
          </div>
        )}
      </form>
      {history.length > 0 && (
        <div className="card">
          <h3>변경 이력</h3>
          <ul className="plain small">
            {history.map((h, i) => (
              <li key={i}>{h.at.slice(0, 16)} · {h.actor ?? "-"} · {LABEL[h.field] ?? h.field}: {h.field === "groups" ? "변경" : `${h.old_value ?? "(없음)"} → ${h.new_value ?? "(없음)"}`}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
