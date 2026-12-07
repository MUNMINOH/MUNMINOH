import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LOUNGES, isAskTag, labelOf, loungeGroup } from "../../shared/constants";
import { areaUrl } from "./Lounge";
import { RolePicker, savedRole } from "../components/RolePicker";
import { findNameMentions, type NameHit } from "../../shared/names";
import { api } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, ErrorBox, Icon, Loading, Modal, NameWarning, ReportButton, timeAgo, useAsync, useToast } from "../components/ui";
import { PushNudge } from "../components/PushNudge";

type Post = {
  id: number; lounge: string; author_industry: string; author_years: string; title: string; body: string; status: string;
  views: number; comment_count: number; like_count: number; created_at: string; updated_at: string; mine: boolean; liked: boolean;
  area?: string | null; tag?: string | null; solved_comment_id?: number | null;
};
type Comment = { id: number; author_industry: string; author_years: string; body: string; status: string; created_at: string; isAuthor: boolean; mine: boolean };

function Objection({ id }: { id: number }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<unknown>(null);
  return (
    <>
      <button className="btn sm" onClick={() => setOpen(true)}>이의 제기 (다시 공개 요청)</button>
      {open && (
        <Modal onClose={() => setOpen(false)}>
          <h2>이의 제기</h2>
          <p className="small muted">이 글이 다른 사람의 권리를 침해하지 않는 이유를 적어 주세요. 운영자가 확인한 뒤 다시 공개하거나 비공개를 유지해요.</p>
          <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
          <ErrorBox error={err} />
          <div className="modal-actions">
            <button className="btn" onClick={() => setOpen(false)}>취소</button>
            <button className="btn primary" disabled={!text.trim()} onClick={async () => {
              try {
                await api.post(`/lounge/posts/${id}/objection`, { body: text });
                setOpen(false);
                toast("이의를 접수했어요");
              } catch (e) { setErr(e); }
            }}>보내기</button>
          </div>
        </Modal>
      )}
    </>
  );
}

export default function PostDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { me } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload, setData } = useAsync(() => api.get<{ post: Post; comments: Comment[] }>(`/lounge/posts/${id}`), [id]);
  const [comment, setComment] = useState("");
  const [warn, setWarn] = useState<NameHit[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState(() => savedRole(!!me?.lounge));
  const [commented, setCommented] = useState(false);

  if (loading) return <Loading />;
  if (error || !data) return <main className="page narrow"><ErrorBox error={error} /></main>;
  const p = data.post;
  const hidden = p.status === "temp_hidden";
  const g = loungeGroup(p.lounge);
  const open = g !== "industry"; // 토픽·건물주·임차인 모임: 가입하면 고른 역할로 댓글
  const team = !!me?.isAdmin;
  const canComment = open || team ? !!me : !!me?.lounge;

  const sendComment = async (ack = false) => {
    setErr(null);
    if (!ack) {
      const hits = findNameMentions(comment);
      if (hits.length) return setWarn(hits);
    }
    setBusy(true);
    try {
      await api.post(`/lounge/posts/${p.id}/comments`, { body: comment, ackNames: ack, ...(open && !team ? { role } : {}) });
      setComment("");
      setWarn(null);
      setCommented(true);
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const askable = isAskTag(p.tag) && p.mine && !hidden;
  const solve = async (commentId: number) => {
    try {
      const r = await api.post<{ solvedCommentId: number | null }>(`/lounge/posts/${p.id}/solve`, { commentId });
      setData({ ...data, post: { ...p, solved_comment_id: r.solvedCommentId } });
      toast(r.solvedCommentId ? "답변을 채택했어요" : "채택을 취소했어요");
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const like = async () => {
    try {
      const r = await api.post<{ liked: boolean }>(`/lounge/posts/${p.id}/like`);
      setData({ ...data, post: { ...p, liked: r.liked, like_count: p.like_count + (r.liked ? 1 : -1) } });
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <main className="page narrow">
      <div className="stack lg">
        <div className="row"><Link className="badge" to={`/lounge/${p.lounge}`}>{labelOf(LOUNGES, p.lounge)}{g === "topic" ? " 토픽" : g === "industry" ? " 라운지" : ""}</Link>{p.tag && <Link className="badge tagb" to={`/lounge/${p.lounge}?tag=${encodeURIComponent(p.tag)}`}>{p.tag}</Link>}{p.area && <Link className="badge area" to={areaUrl(p.area)}>{p.area}</Link>}{p.solved_comment_id ? <span className="badge green"><Icon name="check" size={12} /> 해결</span> : null}</div>
        {hidden && (
          <div className="notice row between wrap">
            <span>권리침해 신고로 <b>임시 비공개</b>된 글이에요. {p.mine ? "작성자인 나에게만 보이고, 이의를 제기할 수 있어요." : ""}</span>
            {p.mine && <Objection id={p.id} />}
          </div>
        )}
        <article className="card stack">
          <h1>{p.title}</h1>
          <div className="li-meta" style={{ marginTop: 0 }}>
            <AuthorTag industry={p.author_industry} years={p.author_years} />
            <span>{timeAgo(p.created_at)}</span>
            <span>조회 {p.views}</span>
          </div>
          <div className="divider" />
          {p.body ? <div className="post-body">{p.body}</div> : <p className="muted">신고 확인 중이라 내용을 가렸어요.</p>}
          <div className="row between wrap" style={{ marginTop: 8 }}>
            <button className={`btn sm ${p.liked ? "primary" : ""}`} onClick={like} disabled={hidden}>
              <Icon name="heart" size={15} /> 공감 {p.like_count}
            </button>
            <div className="row">
              {p.mine && !hidden && <Link className="btn ghost sm" to={`/lounge/post/${p.id}/edit`}>수정</Link>}
              {p.mine && (
                <button className="btn ghost sm danger" onClick={async () => {
                  if (!confirm("글을 지울까요?")) return;
                  await api.del(`/lounge/posts/${p.id}`);
                  nav(`/lounge/${p.lounge}`);
                }}>삭제</button>
              )}
              {!p.mine && <ReportButton type="post" id={p.id} />}
            </div>
          </div>
        </article>

        {me && (p.mine || commented) && !hidden && <PushNudge text={p.mine ? "이 글에 댓글이 달리면 바로 알려 드릴까요?" : "이 글에 새 댓글이 달리면 알려 드릴까요?"} />}

        <section className="card">
          <h3>댓글 {data.comments.filter((c) => c.status === "visible").length}</h3>
          <div>
            {data.comments.map((c) => (
              <div key={c.id} className={`comment ${c.isAuthor ? "op" : ""} ${p.solved_comment_id === c.id ? "solved" : ""}`}>
                {p.solved_comment_id === c.id && <div className="solved-label"><Icon name="check" size={13} /> 글쓴이가 채택한 답변</div>}
                <div className="row between">
                  <AuthorTag industry={c.author_industry} years={c.author_years} op={c.isAuthor} />
                  <span className="tiny muted">{timeAgo(c.created_at)}</span>
                </div>
                <div className="pre" style={{ marginTop: 6 }}>
                  {c.status === "visible" || c.body ? c.body : <span className="muted">신고로 임시 비공개된 댓글이에요.</span>}
                </div>
                <div className="row" style={{ justifyContent: "flex-end" }}>
                  {askable && !c.mine && c.status === "visible" && (
                    <button className={`btn sm ${p.solved_comment_id === c.id ? "" : "ghost"}`} onClick={() => solve(c.id)}>
                      {p.solved_comment_id === c.id ? "채택 취소" : "이 답변 채택"}
                    </button>
                  )}
                  {c.mine ? (
                    <button className="btn ghost sm danger" onClick={async () => { await api.del(`/lounge/comments/${c.id}`); reload(); }}>삭제</button>
                  ) : c.status === "visible" ? <ReportButton type="comment" id={c.id} /> : null}
                </div>
              </div>
            ))}
          </div>
          {!hidden && (canComment ? (
            <div className="stack" style={{ marginTop: 12 }}>
              {open && !team && <RolePicker value={role} onChange={setRole} compact />}
              <textarea className="textarea" style={{ minHeight: 80 }} placeholder={team ? "댓글은 부동판 운영팀으로 보여요" : open ? "댓글은 고른 역할로만 보여요" : "댓글은 업종·연차로만 보여요"} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} />
              <ErrorBox error={err} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button className="btn primary" disabled={busy || !comment.trim()} onClick={() => sendComment()}>댓글 달기</button>
              </div>
            </div>
          ) : (
            <div className="info" style={{ marginTop: 12 }}>
              {open ? "댓글은 로그인하면 달 수 있어요." : "댓글은 업계 인증 후에 달 수 있어요."}{" "}
              <Link className="link" to={me ? "/verify?type=lounge" : `/login?next=/lounge/post/${p.id}`}>{me ? "업계 인증하기" : "로그인"}</Link>
            </div>
          ))}
        </section>
      </div>
      {warn && <NameWarning hits={warn} onCancel={() => setWarn(null)} onConfirm={() => sendComment(true)} />}
    </main>
  );
}
