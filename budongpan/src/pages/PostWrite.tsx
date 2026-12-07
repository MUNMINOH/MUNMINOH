import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { INDUSTRIES, LOUNGES, YEARS_BANDS, labelOf, loungeGroup } from "../../shared/constants";
import { RolePicker, savedRole } from "../components/RolePicker";
import { findNameMentions, type NameHit } from "../../shared/names";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Gate, NameWarning } from "../components/ui";

function Body() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { me } = useAuth();
  const [lounge, setLounge] = useState(sp.get("lounge") || (me?.lounge ? "building" : "owners"));
  const [role, setRole] = useState(() => savedRole(!!me?.lounge));
  const [area, setArea] = useState(sp.get("area") || "");
  const open = loungeGroup(lounge) === "open";
  const boards = LOUNGES.filter((l) => l.group === "open" || me?.lounge);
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
        const r = await api.post<{ id: number }>("/lounge/posts", { lounge, title, body: text, ackNames: ack, ...(open ? { role, area } : {}) });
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
          {!open && (
            <p className="muted">
              이 글은 <b>{labelOf(INDUSTRIES, me?.lounge?.industry)} · {labelOf(YEARS_BANDS, me?.lounge?.years)}</b>(으)로만 보여요. 회사명·이름은 보이지 않아요.
            </p>
          )}
          {open && <p className="muted">건물주·임차인 모임 글은 이름 없이 고른 역할만 보여요.</p>}
        </div>
      </div>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {!id && (
          <label className="field"><span>게시판</span>
            <select className="select" value={lounge} onChange={(e) => setLounge(e.target.value)}>
              {me?.lounge && <optgroup label="업계 라운지">{boards.filter((l) => l.group === "industry").map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>}
              <optgroup label="건물주·임차인 모임">{boards.filter((l) => l.group === "open").map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>
            </select>
          </label>
        )}
        {!id && open && (
          <>
            <RolePicker value={role} onChange={setRole} />
            <label className="field"><span>동네 (선택)</span>
              <input className="input" placeholder="예: 성수동, 연남동" maxLength={12} value={area} onChange={(e) => setArea(e.target.value)} />
            </label>
          </>
        )}
        <label className="field"><span>제목</span><input className="input" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>내용</span><textarea className="textarea" style={{ minHeight: 260 }} required maxLength={10000} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="notice small">
          {open ? "임차인·임대인·이웃 등 특정인을 알아볼 수 있게 쓰거나 건물 주소를 적어 비방하면" : "특정 회사나 사람을 알아볼 수 있게 쓰면"} 명예훼손 신고 대상이 될 수 있고, 신고가 들어오면 글이 바로 임시 비공개돼요. {open ? "사람 이름·연락처·정확한 호수는 빼고 써 주세요." : "업계가 좁으니 회사·사람 이름, 알아볼 수 있는 사건은 빼고 써 주세요."}
        </div>
        <ErrorBox error={err} />
        <button className="btn primary lg" disabled={busy || !title.trim() || !text.trim()}>{id ? "저장" : "올리기"}</button>
      </form>
      {warn && <NameWarning hits={warn} onCancel={() => setWarn(null)} onConfirm={() => submit(true)} />}
    </div>
  );
}

export default function PostWrite() {
  const [sp] = useSearchParams();
  const { id } = useParams();
  // 모임 게시판 글은 가입만 하면 쓸 수 있어요 (수정은 내 글이라 로그인만 확인)
  const need = id || loungeGroup(sp.get("lounge") || "") === "open" ? "login" : "lounge";
  return (
    <main className="page narrow">
      <Gate need={need}><Body /></Gate>
    </main>
  );
}
