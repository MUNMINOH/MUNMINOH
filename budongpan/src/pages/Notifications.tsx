import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { labelOf, LOUNGES } from "../../shared/constants";
import { api } from "../api";
import { PushNudge } from "../components/PushNudge";
import { Empty, ErrorBox, Gate, Icon, Loading, timeAgo, useAsync } from "../components/ui";
import { setUnread } from "../pwa";

type Item = { id: number; kind: "comment" | "reply" | "solved"; post_id: number; n: number; created_at: string; read_at: string | null; title: string; lounge: string; snippet: string | null };

const WHAT: Record<Item["kind"], (n: number) => string> = {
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
    nav(`/lounge/post/${it.post_id}`);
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
          {items.map((it) => (
            <button key={it.id} className={`noti ${it.read_at ? "" : "unread"}`} onClick={() => open(it)}>
              <span className={`noti-icon ${it.kind}`}><Icon name={it.kind === "solved" ? "check" : "chat"} size={17} /></span>
              <span className="noti-body">
                <b>{WHAT[it.kind](it.n)}</b>
                <span className="noti-title">「{it.title}」 · {labelOf(LOUNGES, it.lounge)}</span>
                {it.snippet && it.kind !== "solved" && <span className="noti-snippet">{it.snippet}</span>}
              </span>
              <span className="noti-time">{timeAgo(it.created_at)}</span>
            </button>
          ))}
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
