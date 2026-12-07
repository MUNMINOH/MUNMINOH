import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { CHAT_MAX_LEN, CHAT_ROOMS, INDUSTRIES, MEMBER_ROLES, TEAM_LABEL, TEAM_TAG, YEARS_BANDS, labelOf, memberRoleLabel } from "../../shared/constants";
import { api } from "../api";
import { useAuth } from "../auth";
import { ChannelBar } from "../components/Community";
import { Icon, Loading, NameWarning, ReportButton, timeAgo, useToast } from "../components/ui";
import { IndustryLocked } from "./Lounge";

// 실시간 채팅방: 방에 들어가면 WebSocket 으로 붙어서, 누가 말하면 모두에게 바로 보여요.
// 이름 없이 업종·연차(업계 인증) 또는 고른 역할 + 방·날짜마다 바뀌는 꼬리표(#K7Q)만 보여요.

type RoomInfo = (typeof CHAT_ROOMS)[number] & { online: number; readable: boolean; today: number; lastBody: string | null; lastAt: string | null };
type Msg = { id: number; ind: string; yrs: string; h: string; body: string; at: string; mine: boolean };
type Me = { canWrite: boolean; why: string; ind: string; yrs: string; h: string; admin: boolean };

const AS_KEY = "bp_chat_as";

function whoText(ind: string, yrs: string) {
  if (ind === TEAM_TAG) return TEAM_LABEL;
  const role = memberRoleLabel(ind);
  if (role) return role;
  return `${labelOf(INDUSTRIES, ind)} · ${labelOf(YEARS_BANDS, yrs)}`;
}

// ── 방 목록 ──
export default function ChatRooms() {
  const [rooms, setRooms] = useState<RoomInfo[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.get<{ items: RoomInfo[] }>("/chat/rooms").then((r) => alive && setRooms(r.items)).catch(() => {});
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const total = rooms?.reduce((n, r) => n + r.online, 0) ?? 0;
  return (
    <main className="page community">
      <div className="cm-head">
        <h1>실시간 채팅 <span className="live-dot">{total > 0 ? `${total}명 대화 중` : "실시간"}</span></h1>
        <p className="muted">방에 들어가면 바로 대화해요. 이름 없이 업종·연차나 역할만 보이고, 대화는 30일 뒤 지워져요.</p>
      </div>
      <ChannelBar active="chat" />
      {!rooms ? (
        <Loading />
      ) : (
        <div className="room-grid">
          {rooms.map((r) => (
            <Link key={r.id} to={`/lounge/chat/${r.id}`} className={`room-card${r.access === "industry" ? " industry" : ""}`}>
              <div className="rc-top">
                <span className="rc-emoji" aria-hidden>{r.emoji}</span>
                <div className="rc-title">
                  <h3>{r.label}</h3>
                  <span className={`rc-online${r.online ? " on" : ""}`}><i />{r.online ? `${r.online}명 접속 중` : "지금은 조용해요"}</span>
                </div>
                {r.access === "industry" && <span className="badge blue"><Icon name="shield" size={12} /> 업계 인증</span>}
              </div>
              <p className="rc-desc">{r.desc}</p>
              <div className="rc-last">
                {r.readable ? (
                  r.lastBody ? <><span className="rc-quote">“{r.lastBody}”</span><span className="tiny muted">{timeAgo(r.lastAt!)}</span></> : <span className="muted small">첫 마디를 남겨 보세요</span>
                ) : (
                  <span className="muted small"><Icon name="shield" size={13} /> 업계 인증하면 대화를 볼 수 있어요</span>
                )}
              </div>
              <div className="rc-foot">
                <span className="tiny muted">{r.today ? `오늘 메시지 ${r.today}개` : ""}</span>
                <span className="btn sm primary">들어가기</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      <p className="tiny muted" style={{ marginTop: 18 }}>
        욕설·광고·특정인 비방은 <Link className="link" to="/legal/policy#p5">운영정책</Link>에 따라 바로 지우고 이용을 제한해요. 메시지마다 신고할 수 있어요.
      </p>
    </main>
  );
}

// ── 연결 ──
function useChat(room: string, as: string, enabled: boolean) {
  const [status, setStatus] = useState<"connecting" | "open" | "closed">("connecting");
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<Msg[]>([]);
  const [more, setMore] = useState(false);
  const [online, setOnline] = useState(0);
  const [warn, setWarn] = useState<{ hits: { kind: string; text: string }[]; body: string } | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const incoming = useRef<(m: Msg) => void>(() => {});
  const older = useRef<() => void>(() => {});

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    let tries = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    const connect = () => {
      if (stop) return;
      setStatus("connecting");
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const s = new WebSocket(`${proto}//${location.host}/api/chat/rooms/${room}/ws${as ? `?as=${as}` : ""}`);
      ws.current = s;
      s.onopen = () => {
        tries = 0;
        setStatus("open");
        ping = setInterval(() => s.readyState === 1 && s.send('{"t":"ping"}'), 25_000);
      };
      s.onmessage = (e) => {
        const d = JSON.parse(e.data);
        if (d.t === "hello") {
          setMe(d.me);
          setItems(d.items);
          setMore(d.more);
          setOnline(d.online);
        } else if (d.t === "msg") {
          setItems((xs) => (xs.some((x) => x.id === d.m.id) ? xs : [...xs, d.m]));
          incoming.current(d.m);
        } else if (d.t === "older") {
          setItems((xs) => [...d.items.filter((m: Msg) => !xs.some((x) => x.id === m.id)), ...xs]);
          setMore(d.more);
          older.current();
        } else if (d.t === "del") setItems((xs) => xs.filter((x) => x.id !== d.id));
        else if (d.t === "online") setOnline(d.n);
        else if (d.t === "err") {
          if (d.code === "name_warning") setWarn({ hits: d.hits, body: d.body });
          else setError({ code: d.code, message: d.message });
        }
      };
      s.onclose = (e) => {
        clearInterval(ping);
        if (ws.current !== s) return;
        setStatus("closed");
        // 업계 인증이 없거나 없는 방이면 다시 붙지 않아요 (서버가 403·404 로 거절 → 브라우저에선 1006)
        if (stop) return;
        if (tries >= 6 && e.code === 1006) {
          setFatal("채팅 서버에 연결하지 못했어요. 잠시 뒤 새로고침해 주세요");
          return;
        }
        retry = setTimeout(connect, Math.min(15_000, 1000 * 2 ** tries++));
      };
    };
    connect();
    // 화면으로 돌아왔는데 끊겨 있으면 바로 다시 붙어요 (휴대폰 잠금 후)
    const vis = () => {
      if (document.visibilityState === "visible" && ws.current && ws.current.readyState > 1) {
        clearTimeout(retry);
        tries = 0;
        connect();
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      stop = true;
      clearTimeout(retry);
      clearInterval(ping);
      document.removeEventListener("visibilitychange", vis);
      const s = ws.current;
      ws.current = null;
      s?.close();
      setItems([]);
      setMe(null);
      setFatal(null);
    };
  }, [room, as, enabled]);

  const send = useCallback((body: string, ack = false) => {
    const s = ws.current;
    if (!s || s.readyState !== 1) return false;
    s.send(JSON.stringify({ t: "send", body, ack }));
    return true;
  }, []);
  const loadOlder = useCallback((before: number) => ws.current?.readyState === 1 && ws.current.send(JSON.stringify({ t: "more", before })), []);
  return { status, me, items, more, online, send, loadOlder, warn, setWarn, error, setError, fatal, incoming, older };
}

// 날짜 구분선용 (한국 시간)
const kstDate = (at: string) => new Date(at.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });
const kstTime = (at: string) => new Date(at.replace(" ", "T") + "Z").toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" });
const sameAuthor = (a: Msg, b: Msg) => a.ind === b.ind && a.yrs === b.yrs && a.h === b.h && a.mine === b.mine;

// ── 대화 화면 ──
export function ChatRoomPage() {
  const { room: id = "" } = useParams();
  const room = CHAT_ROOMS.find((r) => r.id === id);
  const { me: user, ready } = useAuth();
  const loading = !ready;
  const loc = useLocation();
  const toast = useToast();
  const [as, setAs] = useState(() => localStorage.getItem(AS_KEY) || "");
  const readable = !!room && (room.access === "open" || !!user?.lounge || !!user?.isAdmin);
  const chat = useChat(id, user ? as : "", !!room && !loading && readable);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [unseen, setUnseen] = useState(0);
  const atBottom = useRef(true);
  const prevHeight = useRef(0);
  const firstLoad = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastSent = useRef("");
  const [sel, setSel] = useState(0); // 휴대폰: 메시지를 누르면 신고·삭제 버튼이 보여요

  // 새 메시지: 맨 아래를 보고 있으면 따라 내려가고, 위를 보고 있으면 '새 메시지' 알림
  chat.incoming.current = (m) => {
    if (m.mine || atBottom.current) requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }));
    else setUnseen((n) => n + 1);
  };
  // 예전 대화를 불러오면 보던 자리를 그대로
  chat.older.current = () => {
    requestAnimationFrame(() => {
      const el = list.current;
      if (el) el.scrollTop = el.scrollHeight - prevHeight.current;
    });
  };
  // 처음 들어오면 맨 아래로
  useLayoutEffect(() => {
    if (chat.me && firstLoad.current && list.current) {
      list.current.scrollTop = list.current.scrollHeight;
      firstLoad.current = false;
    }
  }, [chat.me, chat.items]);
  useEffect(() => {
    firstLoad.current = true;
  }, [id, as]);
  useEffect(() => {
    if (chat.error) {
      toast(chat.error.message);
      // 보내지 못한 말은 입력창에 되돌려 둬요
      if (["slow_down", "too_long", "restricted"].includes(chat.error.code)) setText((t) => t || lastSent.current);
      chat.setError(null);
    }
  }, [chat.error]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) setUnseen(0);
    if (el.scrollTop < 60 && chat.more && chat.items.length) {
      prevHeight.current = el.scrollHeight;
      chat.loadOlder(chat.items[0].id);
    }
  };
  const submit = (ack = false, body = text) => {
    const v = body.trim();
    if (!v) return;
    if (chat.send(v, ack)) {
      lastSent.current = v;
      setText("");
      atBottom.current = true;
      box.current?.focus();
    } else toast("연결이 끊겼어요. 다시 연결하는 중이에요");
  };
  const pickRole = (r: string) => {
    localStorage.setItem(AS_KEY, r);
    setAs(r);
  };
  const remove = async (m: Msg) => {
    if (!confirm("이 메시지를 내릴까요?")) return;
    await api.del(`/chat/messages/${m.id}`).catch((e) => toast(e.message));
  };

  if (!room) return <main className="page narrow"><div className="empty">없는 채팅방이에요. <Link className="link" to="/lounge/chat">채팅방 목록</Link></div></main>;
  if (!loading && !readable) {
    return (
      <main className="page narrow">
        <Link className="small link" to="/lounge/chat">← 채팅방 목록</Link>
        <div style={{ marginTop: 16 }}><IndustryLocked /></div>
      </main>
    );
  }

  const next = encodeURIComponent(loc.pathname);
  const asLabel = chat.me?.ind ? whoText(chat.me.ind, chat.me.yrs) : "";
  return (
    <main className="chat-page">
      <header className="chat-head">
        <Link to="/lounge/chat" className="ch-back" aria-label="채팅방 목록"><Icon name="chevron" size={20} /></Link>
        <span className="ch-emoji" aria-hidden>{room.emoji}</span>
        <div className="ch-title">
          <h1>{room.label}</h1>
          <span className={`ch-online${chat.status === "open" ? " on" : ""}`}>
            <i />
            {chat.status === "open" ? `${chat.online}명 대화 중` : chat.status === "connecting" ? "연결하는 중…" : "연결이 끊겼어요 · 다시 연결하는 중"}
          </span>
        </div>
        <Link className="tiny link ch-rule" to="/legal/policy#p5">대화 규칙</Link>
      </header>

      <div className="chat-list" ref={list} onScroll={onScroll} aria-live="polite">
        <div className="chat-inner">
          {chat.more && <div className="chat-more tiny muted">위로 올리면 예전 대화를 불러와요</div>}
          {!chat.more && chat.me && (
            <div className="chat-intro">
              <span className="ci-emoji">{room.emoji}</span>
              <b>{room.label}</b>
              <p>{room.desc}</p>
              <p className="tiny muted">이름 없이 {room.access === "industry" ? "업종·연차" : "역할"}과 꼬리표(#)만 보여요. 꼬리표는 방·날짜마다 바뀌어요. 대화는 30일 뒤 지워져요.</p>
            </div>
          )}
          {!chat.me && !chat.fatal && <Loading />}
          {chat.fatal && <div className="empty">{chat.fatal}</div>}
          {chat.items.map((m, i) => {
            const prev = chat.items[i - 1];
            const newDay = !prev || kstDate(prev.at) !== kstDate(m.at);
            const grouped = !newDay && prev && sameAuthor(prev, m) && Date.parse(m.at.replace(" ", "T") + "Z") - Date.parse(prev.at.replace(" ", "T") + "Z") < 180_000;
            const nx = chat.items[i + 1];
            const showTime = !nx || !sameAuthor(nx, m) || kstTime(nx.at) !== kstTime(m.at);
            return (
              <div key={m.id}>
                {newDay && <div className="chat-day"><span>{kstDate(m.at)}</span></div>}
                <div className={`msg${m.mine ? " mine" : ""}${grouped ? " grouped" : ""}${m.ind === TEAM_TAG ? " team" : ""}${sel === m.id ? " sel" : ""}`}>
                  {!m.mine && !grouped && (
                    <div className="msg-who">
                      <span className="mw-dot">{m.ind === TEAM_TAG ? "부" : whoText(m.ind, m.yrs).slice(0, 1)}</span>
                      <b>{whoText(m.ind, m.yrs)}</b>
                      {m.h && <span className="mw-h">#{m.h}</span>}
                    </div>
                  )}
                  <div className="msg-row">
                    <div className="bubble" onClick={() => !m.mine && setSel(sel === m.id ? 0 : m.id)}>{m.body}</div>
                    <div className="msg-side">
                      {!m.mine && (
                        <span className="msg-acts">
                          {chat.me?.admin ? (
                            <button className="msg-act" onClick={() => remove(m)}>삭제</button>
                          ) : (
                            user && <ReportButton type="chat" id={m.id} label="" className="msg-act" />
                          )}
                        </span>
                      )}
                      {showTime && <time className="msg-time">{kstTime(m.at)}</time>}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {unseen > 0 && (
        <button className="chat-unseen" onClick={() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); setUnseen(0); }}>
          새 메시지 {unseen}개 ↓
        </button>
      )}

      <footer className="chat-compose">
        {!user ? (
          <div className="cc-gate">
            <span>가입하면 바로 대화에 낄 수 있어요. 지금은 구경 중이에요.</span>
            <span className="row">
              <Link className="btn sm" to={`/login?next=${next}`}>로그인</Link>
              <Link className="btn sm primary" to={`/signup?next=${next}`}>가입하기</Link>
            </span>
          </div>
        ) : chat.me?.why === "role" ? (
          <div className="cc-role">
            <span className="small"><b>어떻게 보일까요?</b> 이름 대신 이 역할로 보여요</span>
            <div className="chips">
              {user.lounge && <button className="chip" onClick={() => pickRole("industry")}>업계 · {labelOf(INDUSTRIES, user.lounge.industry ?? "")}</button>}
              {MEMBER_ROLES.map((r) => <button key={r.id} className="chip" onClick={() => pickRole(r.id)}>{r.label}</button>)}
            </div>
          </div>
        ) : chat.me?.why === "restricted" ? (
          <div className="cc-gate"><span>운영정책 위반으로 지금은 대화에 참여할 수 없어요.</span><Link className="btn sm" to="/me">사유 보기</Link></div>
        ) : chat.me?.why === "verify" ? (
          <div className="cc-gate"><span>업계 인증한 사람만 말할 수 있어요.</span><Link className="btn sm primary" to="/verify?type=lounge">업계 인증</Link></div>
        ) : (
          <>
            {chat.me && (
              <div className="cc-as tiny muted">
                <b>{asLabel}</b>{chat.me.h && <> #{chat.me.h}</>} 로 보여요
                {room.access === "open" && !chat.me.admin && <button className="link tiny" onClick={() => { localStorage.removeItem(AS_KEY); setAs(""); }}>바꾸기</button>}
              </div>
            )}
            <form className="cc-row" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <textarea
                ref={box}
                className="cc-input"
                rows={1}
                maxLength={CHAT_MAX_LEN}
                placeholder={chat.status === "open" ? "메시지 보내기" : "연결하는 중…"}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
                }}
                onKeyDown={(e) => {
                  // 한글 조합 중 Enter 는 글자 확정이라 보내지 않아요
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover)").matches) {
                    e.preventDefault();
                    submit();
                  }
                }}
                aria-label="메시지"
              />
              <button className="cc-send" disabled={!text.trim() || chat.status !== "open"} aria-label="보내기">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              </button>
            </form>
            {text.length > CHAT_MAX_LEN - 80 && <div className="tiny muted cc-count">{text.length}/{CHAT_MAX_LEN}</div>}
          </>
        )}
      </footer>

      {chat.warn && (
        <NameWarning
          hits={chat.warn.hits}
          onCancel={() => { setText(chat.warn!.body); chat.setWarn(null); }}
          onConfirm={() => { const b = chat.warn!.body; chat.setWarn(null); submit(true, b); }}
        />
      )}
    </main>
  );
}
