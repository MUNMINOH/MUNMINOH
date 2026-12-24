import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LOUNGES, isAskTag, labelOf, loungeGroup } from "../../shared/constants";
import { areaUrl } from "./Lounge";
import { RolePicker, savedRole } from "../components/RolePicker";
import { findNameMentions, type NameHit } from "../../shared/names";
import { ApiError, api, qs, type PostSummary } from "../api";
import { useAuth } from "../auth";
import { AuthorTag, ErrorBox, Icon, Loading, Modal, NameWarning, ReportButton, timeAgo, useAsync, useToast } from "../components/ui";
import { PushNudge } from "../components/PushNudge";
import { FeedCard, Waiting, useWaiting } from "../components/Community";

// 공유: 휴대폰은 공유 창, PC는 링크 복사. 링크에 from=share 를 붙여 가입 경로를 셉니다
// 업계 라운지 글은 인증한 사람만 읽으니, 공유할 때 제목도 내보내지 않아요
async function sharePost(id: number, title: string, toast: (m: string) => void) {
  const url = `${location.origin}/lounge/post/${id}?from=share&c=p${id}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("링크를 복사했어요");
    } catch {
      toast("링크를 복사하지 못했어요");
    }
  };
  if (!navigator.share) return copy();
  try {
    await navigator.share({ title: `${title} | 부동판`, url });
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") await copy();
  }
}

// 댓글 초안: 탭 안에서만 남기고(sessionStorage) 서버로 보내지 않아요. 탭을 닫거나 댓글을 달면 지워져요
const draftKey = (id?: string) => `bp_draft_c_${id}`;
function readDraft(id?: string) {
  try { return sessionStorage.getItem(draftKey(id)) || ""; } catch { return ""; }
}
function writeDraft(id: string | undefined, v: string) {
  try {
    if (v) sessionStorage.setItem(draftKey(id), v);
    else sessionStorage.removeItem(draftKey(id));
  } catch { /* 저장소를 못 쓰면 그냥 넘어가요 */ }
}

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

// 업계 라운지 글을 비회원·미인증으로 열었을 때 (공유 링크 등): 제목도 보여 주지 않고 인증 안내만
function LockedPost({ loggedIn }: { loggedIn: boolean }) {
  const { config } = useAuth();
  const how = config?.mailEnabled === false ? "명함·재직증명서" : "회사 메일·명함·재직증명서";
  const verify = `/verify?type=lounge&next=${encodeURIComponent(location.pathname)}`;
  return (
    <main className="page narrow">
      <section className="card stack locked-post">
        <span className="badge"><Icon name="shield" size={12} /> 업계 라운지</span>
        <h1>인증한 업계 사람만 읽는 글이에요</h1>
        <p className="muted">업계 라운지는 중개·시행·자산운용·신탁·PM 같은 부동산 업계 사람이 재직을 확인하고 이름 없이 이야기하는 곳이에요. {how}로 재직을 확인하고, 서류는 확인하고 바로 지워요. 글에는 업종·연차만 보여요.</p>
        <Link className="btn primary block" to={loggedIn ? verify : `/signup?next=${encodeURIComponent(verify)}`}>{loggedIn ? "업계 인증하고 읽기" : "가입하고 업계 인증하기"}</Link>
        {!loggedIn && <p className="tiny muted center">이미 인증했나요? <Link className="link" to={`/login?next=${encodeURIComponent(location.pathname)}`}>로그인</Link></p>}
        <p className="small muted">업계 사람이 아니라면 <Link className="link" to="/lounge?ch=open">건물주·임차인 모임</Link>에서 업계 사람에게 익명으로 물어보세요.</p>
      </section>
    </main>
  );
}

// 같은 게시판의 다른 글. 없으면 빈 칸 대신 다른 게시판의 답을 기다리는 질문을 보여 줘요
function Related({ id, lounge }: { id: number; lounge: string }) {
  const same = useAsync(() => api.get<{ items: PostSummary[] }>(`/lounge/posts${qs({ lounge })}`), [lounge]);
  const waiting = useWaiting();
  if (same.loading) return null;
  const items = (same.data?.items ?? []).filter((x) => x.id !== id).slice(0, 5);
  if (!items.length) return <Waiting items={waiting.items.filter((x) => x.id !== id)} />;
  return (
    <section className="related">
      <div className="row between"><h3>{labelOf(LOUNGES, lounge)}의 다른 이야기</h3><Link className="tiny link" to={`/lounge/${lounge}`}>게시판 가기 ›</Link></div>
      <div className="feed">{items.map((x) => <FeedCard key={x.id} p={x} showBoard={false} />)}</div>
    </section>
  );
}

// 다른 글로 옮겨 가면 입력 중이던 댓글·상태를 새로 시작해요 (엉뚱한 글에 달리지 않게)
export default function PostDetail() {
  const { id } = useParams();
  return <PostView key={id} id={id} />;
}

function PostView({ id }: { id?: string }) {
  const nav = useNavigate();
  const { me } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload, setData } = useAsync(() => api.get<{ post: Post; comments: Comment[] }>(`/lounge/posts/${id}`), [id]);
  // 로그인 전에 쓴 댓글은 가입·로그인하고 돌아오면 그대로 이어서 달 수 있게 남겨 둬요
  const [comment, setCommentState] = useState(() => readDraft(id));
  const setComment = (v: string) => { setCommentState(v); writeDraft(id, v); };
  const guestBox = useRef<HTMLTextAreaElement>(null);
  const [warn, setWarn] = useState<NameHit[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState(() => savedRole(!!me?.lounge));
  const [commented, setCommented] = useState(false);

  if (loading) return <Loading />;
  const code = (error as ApiError | null)?.code;
  if (code === "login_required" || code === "lounge_verification_required") return <LockedPost loggedIn={!!me} />;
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
        <div className="row badge-row"><Link className="badge" to={`/lounge/${p.lounge}`}>{labelOf(LOUNGES, p.lounge)}{g === "topic" ? " 토픽" : g === "industry" ? " 라운지" : ""}</Link>{p.tag && <Link className="badge tagb" to={`/lounge/${p.lounge}?tag=${encodeURIComponent(p.tag)}`}>{p.tag}</Link>}{p.area && <Link className="badge area" to={areaUrl(p.area)}>{p.area}</Link>}{p.solved_comment_id ? <span className="badge green"><Icon name="check" size={12} /> 해결</span> : null}</div>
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
              <Icon name="heart" size={15} /> 공감{p.like_count > 0 ? ` ${p.like_count}` : ""}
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
              {!hidden && <button className="btn ghost sm" onClick={() => sharePost(p.id, g === "industry" ? "업계 라운지 글" : p.title, toast)}><Icon name="share" size={15} /> 공유</button>}
              {!p.mine && <ReportButton type="post" id={p.id} />}
            </div>
          </div>
        </article>

        {me && (p.mine || commented) && !hidden && <PushNudge text={p.mine ? "이 글에 댓글이 달리면 바로 알려 드릴까요?" : "이 글에 새 댓글이 달리면 알려 드릴까요?"} />}

        <section className="card">
          <h3>댓글 {data.comments.filter((c) => c.status === "visible").length || ""}</h3>
          {!hidden && !data.comments.length && (
            <p className="small muted first-answer">{isAskTag(p.tag) ? (p.mine ? "아직 답이 없어요. 답이 달리면 알림함으로 알려 드려요." : "아직 답이 없어요. 비슷한 일을 겪어 봤다면 경험 한 줄이면 충분해요.") : open ? "첫 댓글을 남겨 보세요. 이름 없이 역할만 보여요." : "첫 댓글을 남겨 보세요. 이름 없이 업종·연차만 보여요."}</p>
          )}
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
          ) : open && !me ? (
            // 비회원도 먼저 써 보고, 보낼 때 가입·로그인 (쓴 내용은 남겨 둬요)
            <div className="stack" style={{ marginTop: 12 }}>
              <RolePicker value={role} onChange={setRole} compact />
              <textarea ref={guestBox} className="textarea" style={{ minHeight: 80 }} placeholder="이름 없이 고른 역할만 보여요. 먼저 써 두고, 보낼 때 가입하면 돼요" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} />
              <div className="row between wrap">
                <span className="tiny muted">이미 회원이면 <Link className="link" to={`/login?next=${encodeURIComponent(`/lounge/post/${p.id}`)}`}>로그인</Link></span>
                <Link className="btn primary" to={`/signup?next=${encodeURIComponent(`/lounge/post/${p.id}`)}`} onClick={(e) => { if (!comment.trim()) { e.preventDefault(); toast("댓글을 먼저 써 주세요"); guestBox.current?.focus(); } }}>가입하고 댓글 달기</Link>
              </div>
            </div>
          ) : (
            <div className="info" style={{ marginTop: 12 }}>
              댓글은 업계 인증 후에 달 수 있어요.{" "}
              <Link className="link" to={me ? "/verify?type=lounge" : `/login?next=/lounge/post/${p.id}`}>{me ? "업계 인증하기" : "로그인"}</Link>
            </div>
          ))}
        </section>

        {!hidden && <Related id={p.id} lounge={p.lounge} />}
      </div>
      {warn && <NameWarning hits={warn} onCancel={() => setWarn(null)} onConfirm={() => sendComment(true)} />}
    </main>
  );
}
