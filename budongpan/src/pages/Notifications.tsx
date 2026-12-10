import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { labelOf, LOUNGES } from "../../shared/constants";
import { api } from "../api";
import { PushNudge } from "../components/PushNudge";
import { Empty, ErrorBox, Gate, Icon, Loading, timeAgo, useAsync } from "../components/ui";
import { setUnread } from "../pwa";

type Item = { id: number; kind: "comment" | "reply" | "solved" | "verify"; post_id: number; n: number; created_at: string; read_at: string | null; title: string | null; lounge: string | null; snippet: string | null; note: string | null };

const VERIFY_LABEL: Record<string, string> = { lounge: "업계 인증", broker: "중개사 인증", owner: "건물주 인증", recruiter: "구인 회사 인증" };
// 인증 결과 알림: note = "ok|lounge" 또는 "no|lounge|사유"
function verifyInfo(note: string | null) {
  const [res, kind = "", ...rest] = (note || "").split("|");
  const ok = res === "ok";
  const label = VERIFY_LABEL[kind] ?? "인증";
  return { ok, title: ok ? `${label}이 승인됐어요` : `${label}이 반려됐어요`, detail: ok ? (kind === "lounge" ? "이제 업계 라운지에서 읽고 쓸 수 있어요" : "내 정보에서 확인해 주세요") : rest.join("|") || "사유를 확인하고 다시 신청해 주세요", to: ok && kind === "lounge" ? "/lounge?ch=industry" : "/verify" };
}

const WHAT: Record<Exclude<Item["kind"], "verify">, (n: number) => string> = {
  comment: (n) => (n > 1 ? `내 글에 새 댓글 ${n}개` : "내 글에 새 댓글"),
  reply: (n) => (n > 1 ? `댓글 단 글에 새 댓글 ${n}개` : "댓글 단 글에 새 댓글"),
  solved: () => "내 답이 채택됐어요",
};

function Body() {
  const nav = useNavigate();
  const { data, loading, error, reload } = useAsync(() => api.get<{ items: Item[]; unread: number }>("/notifications"), []);
  useEffect(() => {
    if (data) setUnread(data.unread);
  }, [data]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const items = data?.items ?? [];
  const open = async (it: Item) => {
    if (!it.read_at) await api.post("/notifications/read", { id: it.id }).catch(() => {});
    nav(it.kind === "verify" ? verifyInfo(it.note).to : `/lounge/post/${it.post_id}`);
  };
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 style={{ margin: 0 }}>알림</h1>
        {!!data?.unread && (
          <button className="btn ghost sm" onClick={async () => { await api.post("/notifications/read", {}); reload(); }}>모두 읽음</button>
        )}
      </div>
      <PushNudge text="새 알림을 휴대폰으로도 받아 보세요" />
      {items.length ? (
        <div className="noti-list">
          {items.map((it) => {
            const v = it.kind === "verify" ? verifyInfo(it.note) : null;
            return (
              <button key={it.id} className={`noti ${it.read_at ? "" : "unread"}`} onClick={() => open(it)}>
                <span className={`noti-icon ${it.kind}`}><Icon name={v ? "shield" : it.kind === "solved" ? "check" : "chat"} size={17} /></span>
                {v ? (
                  <span className="noti-body">
                    <b>{v.title}</b>
                    <span className="noti-snippet">{v.detail}</span>
                  </span>
                ) : (
                  <span className="noti-body">
                    <b>{WHAT[it.kind as Exclude<Item["kind"], "verify">](it.n)}</b>
                    <span className="noti-title">「{it.title}」 · {labelOf(LOUNGES, it.lounge ?? "")}</span>
                    {it.snippet && it.kind !== "solved" && <span className="noti-snippet">{it.snippet}</span>}
                  </span>
                )}
                <span className="noti-time">{timeAgo(it.created_at)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <Empty>
          아직 알림이 없어요. 글을 쓰거나 댓글을 달면, 새 댓글과 채택 소식이 여기 모여요. <Link className="link" to="/lounge/write">글쓰기</Link>
        </Empty>
      )}
    </div>
  );
}

export default function Notifications() {
  return (
    <main className="page narrow">
      <Gate need="login">
        <Body />
      </Gate>
    </main>
  );
}
