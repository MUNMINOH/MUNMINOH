import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { INDUSTRIES, LOUNGES, YEARS_BANDS, labelOf } from "../../shared/constants";
import { findNameMentions, type NameHit } from "../../shared/names";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Gate, NameWarning } from "../components/ui";

function Body() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { me } = useAuth();
  const [lounge, setLounge] = useState(sp.get("lounge") || "building");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [warn, setWarn] = useState<NameHit[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.get<{ post: { lounge: string; title: string; body: string } }>(`/lounge/posts/${id}`).then(({ post }) => {
      setLounge(post.lounge);
      setTitle(post.title);
      setText(post.body);
    });
  }, [id]);

  const submit = async (ack = false) => {
    setErr(null);
    if (!ack) {
      const hits = findNameMentions(title + "\n" + text);
      if (hits.length) return setWarn(hits);
    }
    setBusy(true);
    try {
      if (id) {
        await api.put(`/lounge/posts/${id}`, { title, body: text, ackNames: ack });
        nav(`/lounge/post/${id}`);
      } else {
        const r = await api.post<{ id: number }>("/lounge/posts", { lounge, title, body: text, ackNames: ack });
        nav(`/lounge/post/${r.id}`);
      }
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
      setWarn(null);
    }
  };

  return (
    <div className="stack lg">
      <div className="page-head">
        <div>
          <h1>{id ? "글 수정" : "글쓰기"}</h1>
          <p className="muted">
            이 글은 <b>{labelOf(INDUSTRIES, me?.lounge?.industry)} · {labelOf(YEARS_BANDS, me?.lounge?.years)}</b>(으)로만 보여요. 회사명·이름은 보이지 않아요.
          </p>
        </div>
      </div>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {!id && (
          <label className="field"><span>라운지</span>
            <select className="select" value={lounge} onChange={(e) => setLounge(e.target.value)}>
              {LOUNGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>제목</span><input className="input" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>내용</span><textarea className="textarea" style={{ minHeight: 260 }} required maxLength={10000} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="notice small">
          특정 회사나 사람을 알아볼 수 있게 쓰면 명예훼손 신고 대상이 될 수 있고, 신고가 들어오면 글이 바로 임시 비공개돼요. 업계가 좁으니 회사·사람 이름, 알아볼 수 있는 사건은 빼고 써 주세요.
        </div>
        <ErrorBox error={err} />
        <button className="btn primary lg" disabled={busy || !title.trim() || !text.trim()}>{id ? "저장" : "올리기"}</button>
      </form>
      {warn && <NameWarning hits={warn} onCancel={() => setWarn(null)} onConfirm={() => submit(true)} />}
    </div>
  );
}

export default function PostWrite() {
  return (
    <main className="page narrow">
      <Gate need="lounge"><Body /></Gate>
    </main>
  );
}
