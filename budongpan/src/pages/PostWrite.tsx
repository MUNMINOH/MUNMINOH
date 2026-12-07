import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { INDUSTRIES, LOUNGES, NOTICE_TAG, TEAM_LABEL, YEARS_BANDS, boardTags, isAskTag, isIndustryBoard, labelOf, loungeGroup } from "../../shared/constants";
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
  const team = !!me?.isAdmin; // 운영자는 '부동판 운영팀'으로 써요
  const industryOk = !!me?.lounge || team;
  const [lounge, setLounge] = useState(sp.get("lounge") || (industryOk ? "building" : "owners"));
  const [role, setRole] = useState(() => savedRole(!!me?.lounge));
  const [area, setArea] = useState(sp.get("area") || "");
  const [tag, setTag] = useState(sp.get("tag") || "");
  const tags = team ? [NOTICE_TAG, ...boardTags(lounge)] : boardTags(lounge);
  const g = loungeGroup(lounge);
  const open = g !== "industry"; // 토픽·건물주·임차인 모임은 고른 역할로 써요
  const boards = LOUNGES.filter((l) => l.group !== "industry" || industryOk);
  const [title, setTitle] = useState(sp.get("title") || "");
  const [text, setText] = useState(sp.get("body") || "");
  const [warn, setWarn] = useState<NameHit[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.get<{ post: { lounge: string; title: string; body: string; tag: string | null; area: string | null } }>(`/lounge/posts/${id}`).then(({ post }) => {
      setLounge(post.lounge);
      setTag(post.tag || "");
      setArea(post.area || "");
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
        await api.put(`/lounge/posts/${id}`, { title, body: text, tag, area, ackNames: ack });
        nav(`/lounge/post/${id}`);
      } else {
        const r = await api.post<{ id: number }>("/lounge/posts", { lounge, title, body: text, tag, area, ackNames: ack, ...(open && !team ? { role } : {}) });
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
          {team && <p className="muted">운영자 글은 <b>{TEAM_LABEL}</b>으로 보여요. 회원인 척하는 글은 쓰지 않아요.</p>}
          {!team && !open && (
            <p className="muted">
              이 글은 <b>{labelOf(INDUSTRIES, me?.lounge?.industry)} · {labelOf(YEARS_BANDS, me?.lounge?.years)}</b>으로만 보여요. 회사명·이름은 보이지 않아요.
            </p>
          )}
          {!team && open && <p className="muted">{g === "topic" ? "토픽" : "건물주·임차인 모임"} 글에는 이름 없이 고른 역할만 보여요.</p>}
        </div>
      </div>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {!id && (
          <label className="field"><span>게시판</span>
            <select className="select" value={lounge} onChange={(e) => { setLounge(e.target.value); setTag(""); }}>
              <optgroup label="토픽">{boards.filter((l) => l.group === "topic").map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>
              {industryOk && <optgroup label="업계 라운지">{boards.filter((l) => l.group === "industry").map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>}
              <optgroup label="건물주·임차인 모임">{boards.filter((l) => l.group === "open").map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</optgroup>
            </select>
          </label>
        )}
        {!id && open && !team && <RolePicker value={role} onChange={setRole} />}
        <div className="field">
          <span>말머리</span>
          <div className="chips wrap">
            {tags.map((t) => (
              <button type="button" key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setTag(tag === t ? "" : t)}>{t}</button>
            ))}
          </div>
          {isAskTag(tag) && <span className="tiny muted">답을 받으면 가장 도움 된 댓글을 '채택'할 수 있어요.</span>}
        </div>
        <label className="field"><span>{g === "open" ? "동네 (선택)" : "지역 (선택)"}</span>
          <input className="input" placeholder={g === "open" ? "예: 성수동, 연남동 — 같은 동네 글끼리 모여요" : "예: 강남구, 성수동"} maxLength={12} value={area} onChange={(e) => setArea(e.target.value)} />
        </label>
        <label className="field"><span>제목</span><input className="input" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>내용</span><textarea className="textarea" style={{ minHeight: 260 }} required maxLength={10000} value={text} onChange={(e) => setText(e.target.value)} /></label>
        {lounge === "coop" && (
          <div className="info small">
            공동중개 글에는 물건·손님 조건을 적고, 주소는 동까지만 적어 주세요. 연락처를 직접 적으면 익명이 아니게 되니 사무소 대표번호처럼 공개해도 되는 것만 적어 주세요.
          </div>
        )}
        {lounge === "deals" && (
          <div className="info small">
            주소는 동까지만, 가격·면적·임대 현황처럼 판단에 필요한 숫자를 적으면 더 정확한 의견을 받아요. 매도인·임차인을 알아볼 수 있는 정보는 빼 주세요.
          </div>
        )}
        <div className="notice small">
          {g === "open" ? "임차인·임대인·이웃 등 특정인을 알아볼 수 있게 쓰거나 건물 주소를 적어 비방하면" : "특정 회사나 사람을 알아볼 수 있게 쓰면"} 명예훼손 신고 대상이 될 수 있고, 권리침해 신고가 들어오면 글이 바로 임시 비공개돼요. {g === "open" ? "사람 이름·연락처·정확한 호수는 빼고 써 주세요." : "업계가 좁으니 회사·사람 이름, 알아볼 수 있는 사건은 빼고 써 주세요."}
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
  // 토픽·건물주·임차인 모임 글은 가입만 하면 쓸 수 있어요 (수정은 내 글이라 로그인만 확인)
  const { me } = useAuth();
  const need = id || me?.isAdmin || !isIndustryBoard(sp.get("lounge") || "owners") ? "login" : "lounge";
  return (
    <main className="page narrow">
      <Gate need={need}><Body /></Gate>
    </main>
  );
}
