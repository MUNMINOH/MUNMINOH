// 토픽·건물주·임차인 모임에서 글·댓글에 보일 역할 고르기 (마지막 선택을 기억)
import { INDUSTRIES, MEMBER_ROLES, YEARS_BANDS, labelOf } from "../../shared/constants";
import { useAuth } from "../auth";

const KEY = "bp_role";
export function savedRole(industryOk: boolean) {
  let v = "";
  try { v = localStorage.getItem(KEY) || ""; } catch { /* 없음 */ }
  if (v === "industry" && !industryOk) v = "";
  return v || "owner";
}

export function RolePicker({ value, onChange, compact }: { value: string; onChange: (v: string) => void; compact?: boolean }) {
  const { me } = useAuth();
  const set = (v: string) => {
    onChange(v);
    try { localStorage.setItem(KEY, v); } catch { /* 없음 */ }
  };
  const opts: { id: string; label: string }[] = MEMBER_ROLES.map((r) => ({
    id: r.id,
    label: r.id === "owner" && me?.owner ? "건물주 · 등기 확인" : r.label,
  }));
  if (me?.lounge) opts.push({ id: "industry", label: `${labelOf(INDUSTRIES, me.lounge.industry)} · ${labelOf(YEARS_BANDS, me.lounge.years)}` });
  return (
    <div className={`role-picker ${compact ? "compact" : ""}`} role="radiogroup" aria-label="보일 역할">
      {!compact && <span className="small muted">이 글에는 이름 대신 이 역할만 보여요</span>}
      <div className="chips wrap">
        {opts.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={`chip ${value === o.id ? "on" : ""}`} onClick={() => set(o.id)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}
