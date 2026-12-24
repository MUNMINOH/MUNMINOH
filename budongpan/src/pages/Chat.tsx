import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CHAT_MAX_LEN, CHAT_ROOMS, GROUP_MAX_OWNED, GROUP_TOPICS, INDUSTRIES, MEMBER_ROLES, TEAM_LABEL, TEAM_TAG, YEARS_BANDS, labelOf, memberRoleLabel } from "../../shared/constants";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { ONLINE_MIN } from "../components/Community";
import { Empty, ErrorBox, Icon, Loading, Modal, NameWarning, ReportButton, timeAgo, useToast } from "../components/ui";
import { IndustryLocked } from "./Lounge";

// 실시간 채팅: 정해진 채팅방 4개 + 회원이 만드는 모임.
// 방에 들어가면 WebSocket 으로 붙어서, 누가 말하면 모두에게 바로 보여요.
// 이름 없이 업종·연차(업계 인증) 또는 고른 역할 + 방·날짜마다 바뀌는 꼬리표(#K7Q)만 보여요.

type RoomInfo = (typeof CHAT_ROOMS)[number] & { online: number; readable: boolean; today: number; lastBody: string | null; lastAt: string | null };
type Msg = { id: number; ind: string; yrs: string; h: string; body: string; at: string; mine: boolean; host?: boolean; notice?: string };
type Me = { canWrite: boolean; why: string; ind: string; yrs: string; h: string; admin: boolean };
type GroupSummary = {
  id: number; code: string; name: string; intro: string; topic: string; area: string | null; visibility: "public" | "link"; joinMode: "open" | "approve";
  industryOnly: boolean; members: number; lastMsgAt: string | null; createdAt: string; state?: string;
};
type GroupDetail = {
  group: GroupSummary; state: "owner" | "member" | "pending" | "banned" | null; as: string; readable: boolean; isHost: boolean;
  pending: { uid: number; as: string; note: string; at: string; ind: string | null; yrs: string | null }[];
};

const AS_KEY = "bp_chat_as";
// 일주일 넘게 조용한 방은 예전 대화를 먼저 내세우지 않아요
const isOld = (at: string) => Date.now() - Date.parse(at.replace(" ", "T") + (at.includes("Z") ? "" : "Z")) > 7 * 864e5;
// 방 아이콘은 화면 쪽 목록에서 (서버 응답이 예전 것이어도 빠지지 않게)
const roomIcon = (id: string) => CHAT_ROOMS.find((r) => r.id === id)?.icon ?? "chat";
const topicOf = (id: string) => GROUP_TOPICS.find((t) => t.id === id) ?? GROUP_TOPICS[GROUP_TOPICS.length - 1];

function whoText(ind: string, yrs: string) {
  if (ind === TEAM_TAG) return TEAM_LABEL;
  const role = memberRoleLabel(ind);
  if (role) return role;
  return `${labelOf(INDUSTRIES, ind)} · ${labelOf(YEARS_BANDS, yrs)}`;
}
const asText = (as: string, ind?: string | null, yrs?: string | null) =>
  as === "industry" ? (ind ? whoText(ind, yrs ?? "") : "업계 · 업종·연차") : MEMBER_ROLES.find((r) => r.id === as)?.label ?? "회원";

// ── 채팅 첫 화면: 채팅방 + 내 모임 + 모임 둘러보기 ──
export default function ChatRooms() {
  const { me } = useAuth();
  const [rooms, setRooms] = useState<RoomInfo[] | null>(null);
  const [mine, setMine] = useState<GroupSummary[]>([]);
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
  useEffect(() => {
    if (me) api.get<{ items: GroupSummary[] }>("/chat/groups?mine=1").then((r) => setMine(r.items)).catch(() => {});
    else setMine([]);
  }, [me]);
  const total = rooms?.reduce((n, r) => n + r.online, 0) ?? 0;
  return (
    <main className="page community">
      <div className="cm-head">
        <h1>실시간 채팅 {total >= ONLINE_MIN && <span className="live-dot">{total}명 접속 중</span>}</h1>
        <p className="muted">방에 들어가면 이름 없이 바로 대화해요. 대화는 30일 뒤 지워져요.</p>
      </div>

      <section className="chat-sec">
        <div className="sec-head"><h2>채팅방</h2><span className="muted small">부동판이 열어 둔 방이에요</span></div>
        {!rooms ? (
          <Loading />
        ) : (
          <div className="room-grid">
            {rooms.map((r) => (
              <Link key={r.id} to={`/lounge/chat/${r.id}`} className={`room-card${r.access === "industry" ? " industry" : ""}`}>
                <div className="rc-top">
                  <span className="rc-ico" aria-hidden><Icon name={roomIcon(r.id)} size={24} /></span>
                  <div className="rc-title">
                    <h3>{r.label}</h3>
                    {r.online >= ONLINE_MIN && <span className="rc-online on"><i />{r.online}명 접속 중</span>}
                  </div>
                  {r.access === "industry" && <span className="badge blue"><Icon name="shield" size={12} /> 업계 인증</span>}
                </div>
                <p className="rc-desc">{r.desc}</p>
                <div className="rc-last">
                  {r.readable ? (
                    r.lastBody && !isOld(r.lastAt!) ? <><span className="rc-quote">“{r.lastBody}”</span><span className="tiny muted">{timeAgo(r.lastAt!)}</span></> : <span className="muted small">들어가서 이야기를 시작해 보세요</span>
                  ) : (
                    <span className="muted small"><Icon name="shield" size={13} /> 업계 인증하면 대화를 볼 수 있어요</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {mine.length > 0 && (
        <section className="chat-sec">
          <div className="sec-head"><h2>내 모임</h2></div>
          <div className="group-grid">{mine.map((g) => <GroupCard key={g.code} g={g} />)}</div>
        </section>
      )}

      <GroupBrowser />

      <p className="tiny muted" style={{ marginTop: 18 }}>
        욕설·광고·특정인 비방은 <Link className="link" to="/legal/policy#p5">운영정책</Link>에 따라 바로 지우고 이용을 제한해요. 메시지와 모임마다 신고할 수 있어요.
      </p>
    </main>
  );
}

function GroupCard({ g }: { g: GroupSummary }) {
  const t = topicOf(g.topic);
  return (
    <Link to={`/lounge/chat/g/${g.code}`} className="group-card">
      <span className="gc-ico" aria-hidden><Icon name={t.icon} size={22} /></span>
      <div className="gc-body">
        <div className="gc-top">
          <h3>{g.name}</h3>
          {g.state === "owner" && <span className="badge brand">방장</span>}
          {g.state === "pending" && <span className="badge">승인 대기</span>}
        </div>
        {g.intro && <p className="gc-intro">{g.intro}</p>}
        <div className="gc-meta">
          <span>{t.label}</span>
          {g.area && <span><Icon name="pin" size={12} />{g.area}</span>}
          <span><Icon name="users" size={12} />{g.members}명</span>
          {g.joinMode === "approve" && <span className="gc-flag">승인제</span>}
          {g.industryOnly && <span className="gc-flag blue">업계 인증</span>}
          {g.visibility === "link" && <span className="gc-flag">링크로만</span>}
          <span className="gc-time">{g.lastMsgAt ? `대화 ${timeAgo(g.lastMsgAt)}` : `${timeAgo(g.createdAt)} 생김`}</span>
        </div>
      </div>
    </Link>
  );
}

function GroupBrowser() {
  const { me } = useAuth();
  const [sp, setSp] = useSearchParams();
  const topic = sp.get("topic") || "";
  const sort = sp.get("sort") || "";
  const query = sp.get("q") || "";
  const [q, setQ] = useState(query);
  const [items, setItems] = useState<GroupSummary[] | null>(null);
  useEffect(() => {
    setItems(null);
    const p = new URLSearchParams();
    if (topic) p.set("topic", topic);
    if (sort) p.set("sort", sort);
    if (query) p.set("q", query);
    api.get<{ items: GroupSummary[] }>(`/chat/groups?${p}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [topic, sort, query]);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v); else n.delete(k);
    setSp(n, { replace: true });
  };
  return (
    <section className="chat-sec">
      <div className="sec-head">
        <h2>모임</h2>
        <span className="muted small">회원이 만드는 채팅 모임. 동네·투자·임대 관리처럼 관심사가 같은 사람끼리</span>
        <Link className="btn sm primary sec-act" to={me ? "/lounge/chat/new" : "/login?next=%2Flounge%2Fchat%2Fnew"}><Icon name="plus" size={15} /> 모임 만들기</Link>
      </div>
      <div className="chips tag-chips">
        <button className={`chip ${!topic ? "on" : ""}`} onClick={() => set("topic", "")}>전체</button>
        {GROUP_TOPICS.map((t) => (
          <button key={t.id} className={`chip ${topic === t.id ? "on" : ""}`} onClick={() => set("topic", topic === t.id ? "" : t.id)}><Icon name={t.icon} size={15} /> {t.label}</button>
        ))}
      </div>
      <div className="bf-row" style={{ marginTop: 10 }}>
        <div className="seg">
          <button className={!sort ? "on" : ""} onClick={() => set("sort", "")}>대화 많은</button>
          <button className={sort === "big" ? "on" : ""} onClick={() => set("sort", "big")}>사람 많은</button>
          <button className={sort === "new" ? "on" : ""} onClick={() => set("sort", "new")}>새로 생긴</button>
        </div>
        <form className="bf-search grow" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
          <Icon name="search" size={14} />
          <input placeholder="모임 이름·동네로 찾기" value={q} onChange={(e) => setQ(e.target.value)} aria-label="모임 찾기" />
          {query && <button type="button" aria-label="검색 지우기" onClick={() => { setQ(""); set("q", ""); }}>×</button>}
        </form>
      </div>
      {!items ? (
        <Loading />
      ) : items.length ? (
        <div className="group-grid">{items.map((g) => <GroupCard key={g.code} g={g} />)}</div>
      ) : (
        <Empty>
          {query || topic ? "조건에 맞는 모임이 없어요." : "아직 모임이 없어요."}{" "}
          <Link className="link" to={me ? "/lounge/chat/new" : "/login?next=%2Flounge%2Fchat%2Fnew"}>첫 모임을 만들어 보세요</Link>
        </Empty>
      )}
    </section>
  );
}

// ── 연결 ──
function useChat(url: string | null) {
  const [status, setStatus] = useState<"connecting" | "open" | "closed">("connecting");
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<Msg[]>([]);
  const [more, setMore] = useState(false);
  const [online, setOnline] = useState(0);
  const [warn, setWarn] = useState<{ hits: { kind: string; text: string }[]; body: string } | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const ws = useRef<WebSocket | null>(null);
  // 연결이 막 열리는 중에 보낸 말은 잠깐 들고 있다가, 열리면 바로 보내요 (모임 참여 직후 등)
  const pending = useRef<string[]>([]);
  const incoming = useRef<(m: Msg) => void>(() => {});
  const older = useRef<() => void>(() => {});

  useEffect(() => {
    if (!url) return;
    let stop = false;
    let tries = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    const connect = () => {
      if (stop) return;
      setStatus("connecting");
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const s = new WebSocket(`${proto}//${location.host}/api${url}`);
      ws.current = s;
      s.onopen = () => {
        tries = 0;
        setStatus("open");
        for (const p of pending.current.splice(0)) s.send(p);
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
        else if (d.t === "notice") setItems((xs) => [...xs, { id: -Date.now(), ind: "", yrs: "", h: "", body: "", at: new Date().toISOString().replace("T", " ").slice(0, 19), mine: false, notice: d.message }]);
        else if (d.t === "kicked") {
          stop = true;
          setFatal(d.message);
        } else if (d.t === "err") {
          if (d.code === "name_warning") setWarn({ hits: d.hits, body: d.body });
          else setError({ code: d.code, message: d.message });
        }
      };
      s.onclose = (e) => {
        clearInterval(ping);
        if (ws.current !== s) return;
        setStatus("closed");
        if (stop || e.code === 4001) return;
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
      if (!stop && document.visibilityState === "visible" && ws.current && ws.current.readyState > 1) {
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
      pending.current = [];
      s?.close();
      setItems([]);
      setMe(null);
      setFatal(null);
    };
  }, [url]);

  const send = useCallback((body: string, ack = false) => {
    const s = ws.current;
    const msg = JSON.stringify({ t: "send", body, ack });
    if (s?.readyState === 1) {
      s.send(msg);
      return true;
    }
    // 여는 중이거나 다시 붙는 중이면 열릴 때 보내요
    if (s && pending.current.length < 5) {
      pending.current.push(msg);
      return true;
    }
    return false;
  }, []);
  const loadOlder = useCallback((before: number) => ws.current?.readyState === 1 && ws.current.send(JSON.stringify({ t: "more", before })), []);
  return { status, me, items, more, online, send, loadOlder, warn, setWarn, error, setError, fatal, incoming, older };
}

// 날짜 구분선용 (한국 시간)
const kstDate = (at: string) => new Date(at.replace(" ", "T") + "Z").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });
const kstTime = (at: string) => new Date(at.replace(" ", "T") + "Z").toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" });
const sameAuthor = (a: Msg, b: Msg) => !a.notice && !b.notice && a.ind === b.ind && a.yrs === b.yrs && a.h === b.h && a.mine === b.mine;

// 역할 고르기 (모임·채팅방에서 이름 대신 보일 것)
function RolePicker({ onPick, value, industry = true }: { onPick: (r: string) => void; value?: string; industry?: boolean }) {
  const { me } = useAuth();
  return (
    <div className="chips">
      {industry && me?.lounge && (
        <button type="button" className={`chip${value === "industry" ? " on" : ""}`} onClick={() => onPick("industry")}>업계 · {labelOf(INDUSTRIES, me.lounge.industry ?? "")}</button>
      )}
      {MEMBER_ROLES.map((r) => <button type="button" key={r.id} className={`chip${value === r.id ? " on" : ""}`} onClick={() => onPick(r.id)}>{r.label}</button>)}
    </div>
  );
}

// ── 대화 화면 (채팅방·모임 같이 씀) ──
function ChatView(props: {
  url: string | null;
  icon: string;
  title: string;
  head?: ReactNode; // 오른쪽 위 (메뉴 등)
  intro: ReactNode;
  gate: (me: Me | null) => ReactNode | null; // 말할 수 없을 때 입력창 자리에 보일 것
  asNote?: ReactNode; // "이렇게 보여요: OO" 옆
  hostKick?: (m: Msg) => void;
  panel?: boolean; // 첫 화면 오른쪽에 붙는 작은 채팅창
}) {
  const { me: user } = useAuth();
  const toast = useToast();
  const chat = useChat(props.url);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [unseen, setUnseen] = useState(0);
  const atBottom = useRef(true);
  const prevHeight = useRef(0);
  const firstLoad = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastSent = useRef("");
  const [showOld, setShowOld] = useState(false);
  const last = chat.items[chat.items.length - 1];
  const folded = !!props.panel && !showOld && !!last && isOld(last.at); // 첫 화면 채팅창: 오래된 대화는 접어 둬요
  useEffect(() => {
    if (showOld) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [showOld]);
  const [sel, setSel] = useState(0); // 휴대폰: 메시지를 누르면 신고·삭제 버튼이 보여요

  chat.incoming.current = (m) => {
    if (m.mine || atBottom.current) requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }));
    else setUnseen((n) => n + 1);
  };
  chat.older.current = () => {
    requestAnimationFrame(() => {
      const el = list.current;
      if (el) el.scrollTop = el.scrollHeight - prevHeight.current;
    });
  };
  useLayoutEffect(() => {
    if (chat.me && firstLoad.current && list.current) {
      list.current.scrollTop = list.current.scrollHeight;
      firstLoad.current = false;
    }
  }, [chat.me, chat.items]);
  useEffect(() => {
    firstLoad.current = true;
  }, [props.url]);
  useEffect(() => {
    if (chat.error) {
      toast(chat.error.message);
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
      chat.loadOlder(chat.items.find((m) => m.id > 0)!.id);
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
  const remove = async (m: Msg) => {
    if (!confirm("이 메시지를 내릴까요?")) return;
    await api.del(`/chat/messages/${m.id}`).catch((e) => toast(e.message));
  };
  const gate = props.gate(chat.me);
  const asLabel = chat.me?.ind ? whoText(chat.me.ind, chat.me.yrs) : "";

  const Root = props.panel ? "section" : "main";
  return (
    <Root className={`chat-page${props.panel ? " chat-panel" : ""}`} aria-label={props.panel ? `실시간 채팅 · ${props.title}` : undefined}>
      <header className="chat-head">
        {!props.panel && <Link to="/lounge/chat" className="ch-back" aria-label="채팅 목록"><Icon name="chevron" size={20} /></Link>}
        {!props.panel && <span className="ch-ico" aria-hidden><Icon name={props.icon} size={22} /></span>}
        <div className="ch-title">
          {props.panel ? props.head : <h1>{props.title}</h1>}
          <span className={`ch-online${chat.status === "open" ? " on" : ""}`}>
            <i />
            {chat.fatal ? "연결 끊김" : chat.status === "open" ? (chat.online >= ONLINE_MIN ? `${chat.online}명 접속 중` : "연결됨") : chat.status === "connecting" ? "연결하는 중…" : "연결이 끊겼어요 · 다시 연결하는 중"}
          </span>
        </div>
        {!props.panel && props.head}
      </header>

      <div className="chat-list" ref={list} onScroll={onScroll} aria-live={props.panel ? "off" : "polite"}>
        <div className="chat-inner">
          {chat.more && !folded && <div className="chat-more tiny muted">위로 올리면 예전 대화를 불러와요</div>}
          {(!chat.more || folded) && chat.me && <div className="chat-intro">{props.intro}</div>}
          {!chat.me && !chat.fatal && props.url && <Loading />}
          {chat.fatal && <div className="empty">{chat.fatal} <Link className="link" to="/lounge/chat">채팅 목록</Link></div>}
          {folded && <button className="btn sm chat-old" onClick={() => setShowOld(true)}>지난 대화 보기</button>}
          {!folded && chat.items.map((m, i) => {
            if (m.notice) return <div key={m.id} className="chat-day notice"><span>{m.notice}</span></div>;
            const prev = chat.items[i - 1];
            const newDay = !prev || kstDate(prev.at) !== kstDate(m.at);
            const grouped = !newDay && prev && sameAuthor(prev, m) && Date.parse(m.at.replace(" ", "T") + "Z") - Date.parse(prev.at.replace(" ", "T") + "Z") < 180_000;
            const nx = chat.items[i + 1];
            const showTime = !nx || !sameAuthor(nx, m) || kstTime(nx.at) !== kstTime(m.at);
            const canKick = props.hostKick && !m.mine && m.ind !== TEAM_TAG;
            return (
              <div key={m.id}>
                {newDay && <div className="chat-day"><span>{kstDate(m.at)}</span></div>}
                <div className={`msg${m.mine ? " mine" : ""}${grouped ? " grouped" : ""}${m.ind === TEAM_TAG ? " team" : ""}${sel === m.id ? " sel" : ""}`}>
                  {!m.mine && !grouped && (
                    <div className="msg-who">
                      <span className="mw-dot">{m.ind === TEAM_TAG ? "부" : whoText(m.ind, m.yrs).slice(0, 1)}</span>
                      <b>{whoText(m.ind, m.yrs)}</b>
                      {m.h && <span className="mw-h">#{m.h}</span>}
                      {m.host && <span className="mw-host">방장</span>}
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
                          {canKick && <button className="msg-act" onClick={() => props.hostKick!(m)}>내보내기</button>}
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
        {chat.fatal ? (
          <div className="cc-gate"><span>{chat.fatal}</span></div>
        ) : gate ? (
          gate
        ) : (
          <>
            {chat.me && (
              <div className="cc-as tiny muted">
                이렇게 보여요: <b>{asLabel}</b>{chat.me.h && <> #{chat.me.h}</>}{props.asNote}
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
                  // 한글 조합 중 Enter 는 글자 확정이라 보내지 않아요. 휴대폰에서는 Enter 가 줄바꿈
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
    </Root>
  );
}

function LoginGate({ text, quiet }: { text: string; quiet?: boolean }) {
  const loc = useLocation();
  const next = encodeURIComponent(loc.pathname);
  return (
    <div className="cc-gate">
      <span>{text}</span>
      <span className="row">
        <Link className="btn sm" to={`/login?next=${next}`}>로그인</Link>
        <Link className={`btn sm${quiet ? "" : " primary"}`} to={`/signup?next=${next}`}>가입하기</Link>
      </span>
    </div>
  );
}
function RestrictedGate() {
  return <div className="cc-gate"><span>운영정책 위반으로 지금은 대화에 참여할 수 없어요.</span><Link className="btn sm" to="/me">사유 보기</Link></div>;
}

// ── 정해진 채팅방 ──
export function ChatRoomPage() {
  const { room: id = "" } = useParams();
  return <RoomChat id={id} />;
}

// 첫 화면(넓은 화면) 오른쪽 채팅창: 들어가지 않고 바로 대화해요. 위에서 방을 바꿀 수 있어요
const PANEL_KEY = "bp_home_room";
export function HomeChat() {
  const { me: user } = useAuth();
  const rooms = CHAT_ROOMS.filter((r) => r.access === "open" || user?.lounge || user?.isAdmin);
  const [id, setId] = useState(() => localStorage.getItem(PANEL_KEY) || "talk");
  const room = rooms.find((r) => r.id === id) ?? rooms[0];
  const pick = (r: string) => {
    localStorage.setItem(PANEL_KEY, r);
    setId(r);
  };
  return (
    <RoomChat
      key={room.id} // 방을 바꾸면 쓰던 글·안 읽은 수를 비워요
      id={room.id}
      panel={
        <div className="cp-tools">
          <select className="cp-room" value={room.id} onChange={(e) => pick(e.target.value)} aria-label="채팅방 바꾸기">
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <Link className="cp-open" to={`/lounge/chat/${room.id}`} aria-label="채팅방 크게 보기" title="크게 보기"><Icon name="chevron" size={16} /></Link>
        </div>
      }
    />
  );
}

function RoomChat({ id, panel }: { id: string; panel?: ReactNode }) {
  const room = CHAT_ROOMS.find((r) => r.id === id);
  const { me: user, ready } = useAuth();
  const [as, setAs] = useState(() => localStorage.getItem(AS_KEY) || "");
  const readable = !!room && (room.access === "open" || !!user?.lounge || !!user?.isAdmin);
  if (!room) return <main className="page narrow"><div className="empty">없는 채팅방이에요. <Link className="link" to="/lounge/chat">채팅 목록</Link></div></main>;
  if (ready && !readable) {
    return (
      <main className="page narrow">
        <Link className="small link" to="/lounge/chat">← 채팅 목록</Link>
        <div style={{ marginTop: 16 }}><IndustryLocked /></div>
      </main>
    );
  }
  const pick = (r: string) => {
    localStorage.setItem(AS_KEY, r);
    setAs(r);
  };
  const qs = user && as ? `?as=${as}` : "";
  return (
    <ChatView
      url={ready ? `/chat/rooms/${room.id}/ws${qs}` : null}
      icon={room.icon}
      title={room.label}
      panel={!!panel}
      head={panel ?? <Link className="tiny link ch-rule" to="/legal/policy#p5">대화 규칙</Link>}
      intro={
        <>
          <span className="ci-ico" aria-hidden><Icon name={room.icon} size={30} /></span>
          <b>{room.label}</b>
          <p>{room.desc}</p>
          <p className="tiny muted">이름 없이 {room.access === "industry" ? "업종·연차" : "역할"}과 꼬리표(#)만 보여요. 꼬리표는 방·날짜마다 바뀌어요. 대화는 30일 뒤 지워져요.</p>
        </>
      }
      gate={(me) => {
        if (!user) return <LoginGate quiet={!!panel} text={panel ? "가입하면 바로 대화할 수 있어요." : "가입하면 바로 대화할 수 있어요. 지금은 구경 중이에요."} />;
        if (me?.why === "role") {
          return (
            <div className="cc-role">
              <span className="small"><b>어떻게 보일까요?</b> 이름 대신 이 역할로 보여요</span>
              <RolePicker onPick={pick} />
            </div>
          );
        }
        if (me?.why === "restricted") return <RestrictedGate />;
        if (me?.why === "verify") return <div className="cc-gate"><span>업계 인증한 사람만 말할 수 있어요.</span><Link className="btn sm primary" to="/verify?type=lounge">업계 인증</Link></div>;
        return null;
      }}
      asNote={room.access === "open" && !user?.isAdmin && <button className="link tiny" onClick={() => { localStorage.removeItem(AS_KEY); setAs(""); }}>바꾸기</button>}
    />
  );
}

// ── 모임 ──
export function GroupPage() {
  const { code = "" } = useParams();
  const { me: user, ready } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [d, setD] = useState<GroupDetail | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [v, setV] = useState(0); // 참여하면 다시 연결
  const [menu, setMenu] = useState(false);
  const [info, setInfo] = useState(false);
  const [reqs, setReqs] = useState(false);
  const load = useCallback(() => api.get<GroupDetail>(`/chat/groups/${code}`).then(setD).catch(setErr), [code]);
  useEffect(() => {
    if (ready) load();
  }, [ready, user?.id, load]);

  if (err) return <main className="page narrow"><ErrorBox error={err} /><Link className="link" to="/lounge/chat">채팅 목록</Link></main>;
  if (!d) return <main className="page narrow"><Loading /></main>;
  const g = d.group;
  const t = topicOf(g.topic);
  const joined = d.state === "owner" || d.state === "member";
  const refresh = async () => {
    await load();
    setV((x) => x + 1);
  };
  const leave = async () => {
    if (!confirm(d.state === "pending" ? "참여 신청을 취소할까요?" : "모임에서 나갈까요?")) return;
    await api.post(`/chat/groups/${code}/leave`).catch((e) => toast(e.message));
    setMenu(false);
    refresh();
  };
  const close = async () => {
    if (!confirm("모임을 닫을까요? 모든 사람이 모임에서 나가고 다시 열 수 없어요.")) return;
    await api.del(`/chat/groups/${code}`).catch((e) => toast(e.message));
    nav("/lounge/chat");
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(location.origin + `/lounge/chat/g/${code}`).catch(() => {});
    toast("모임 주소를 복사했어요");
    setMenu(false);
  };
  const kick = async (m: Msg) => {
    if (!confirm("이 메시지를 쓴 사람을 모임에서 내보낼까요? 다시 참여할 수 없어요. (누구인지는 방장에게도 알려 주지 않아요)")) return;
    await api.post(`/chat/groups/${code}/kick`, { messageId: m.id }).then(() => toast("내보냈어요")).catch((e) => toast(e.message));
  };

  const infoBody = (
    <>
      <span className="ci-ico" aria-hidden><Icon name={t.icon} size={30} /></span>
      <b>{g.name}</b>
      {g.intro && <p className="gi-intro">{g.intro}</p>}
      <div className="gc-meta center">
        <span>{t.label}</span>
        {g.area && <span><Icon name="pin" size={12} />{g.area}</span>}
        <span><Icon name="users" size={12} />{g.members}명</span>
        {g.joinMode === "approve" && <span className="gc-flag">승인제</span>}
        {g.industryOnly && <span className="gc-flag blue">업계 인증</span>}
        {g.visibility === "link" && <span className="gc-flag">링크로만</span>}
      </div>
      <p className="tiny muted">회원이 만든 모임이에요. 방장은 부동판 운영자가 아니에요. 모임에서 매물 광고, 투자금·회비 모집, 특정인 비방은 할 수 없어요.</p>
    </>
  );

  // 대화를 볼 수 없는 경우: 모임 소개와 참여 버튼
  if (!d.readable) {
    return (
      <main className="page narrow">
        <Link className="small link" to="/lounge/chat">← 채팅 목록</Link>
        <div className="group-gate card">
          <div className="chat-intro flat">{infoBody}</div>
          <JoinBox d={d} code={code} onDone={refresh} onLeave={leave} />
        </div>
      </main>
    );
  }

  return (
    <>
      <ChatView
        key={v}
        url={`/chat/groups/${code}/ws?v=${v}`}
        icon={t.icon}
        title={g.name}
        head={
          <div className="ch-menu">
            {d.isHost && d.pending.length > 0 && <button className="btn sm" onClick={() => setReqs(true)}>참여 신청 {d.pending.length}</button>}
            <button className="ch-more" aria-label="모임 메뉴" onClick={() => setMenu(!menu)}>⋯</button>
            {menu && (
              <div className="menu-pop" onMouseLeave={() => setMenu(false)}>
                <button onClick={() => { setInfo(true); setMenu(false); }}>모임 정보</button>
                <button onClick={copy}>모임 주소 복사</button>
                {d.isHost && <Link to={`/lounge/chat/g/${code}/edit`}>모임 고치기</Link>}
                {d.isHost && <button onClick={() => { setReqs(true); setMenu(false); }}>참여 신청 보기</button>}
                {d.isHost && <button className="danger" onClick={close}>모임 닫기</button>}
                {(d.state === "member" || d.state === "pending") && <button className="danger" onClick={leave}>모임 나가기</button>}
                {user?.isAdmin && <button className="danger" onClick={close}>운영자: 모임 닫기</button>}
                {user && !d.isHost && <ReportButton type="group" id={g.id} label="모임 신고" className="menu-report" />}
              </div>
            )}
          </div>
        }
        intro={infoBody}
        gate={(me) => {
          if (!user) return <LoginGate text="가입하고 모임에 참여하면 대화할 수 있어요. 지금은 구경 중이에요." />;
          if (me?.why === "restricted") return <RestrictedGate />;
          if (!joined && !user.isAdmin) return <JoinBox d={d} code={code} onDone={refresh} onLeave={leave} compact />;
          return null;
        }}
        hostKick={d.isHost ? kick : undefined}
      />
      {info && <Modal onClose={() => setInfo(false)}><div className="chat-intro flat">{infoBody}</div><div className="modal-actions"><button className="btn" onClick={() => setInfo(false)}>닫기</button></div></Modal>}
      {reqs && <Requests d={d} code={code} onClose={() => setReqs(false)} onChange={load} />}
    </>
  );
}

// 참여하기 / 참여 신청
function JoinBox({ d, code, onDone, onLeave, compact }: { d: GroupDetail; code: string; onDone: () => void; onLeave: () => void; compact?: boolean }) {
  const { me } = useAuth();
  const loc = useLocation();
  const [as, setAs] = useState(d.group.industryOnly ? "industry" : localStorage.getItem(AS_KEY) || "");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const next = encodeURIComponent(loc.pathname);
  if (!me) {
    return (
      <div className="join-box">
        <p className="small">모임에 참여하려면 로그인해 주세요.</p>
        <div className="row"><Link className="btn" to={`/login?next=${next}`}>로그인</Link><Link className="btn primary" to={`/signup?next=${next}`}>가입하기</Link></div>
      </div>
    );
  }
  if (d.state === "banned") return <div className="join-box"><p className="small muted">방장이 내보낸 모임이라 다시 참여할 수 없어요.</p></div>;
  if (d.state === "pending") {
    return (
      <div className={`join-box${compact ? " compact" : ""}`}>
        <p className="small"><b>참여 신청을 보냈어요.</b> 방장이 승인하면 대화할 수 있어요.</p>
        <button className="btn sm" onClick={onLeave}>신청 취소</button>
      </div>
    );
  }
  if (d.group.industryOnly && !me.lounge) {
    return <div className="join-box"><p className="small">업계 인증한 회원만 참여하는 모임이에요.</p><Link className="btn primary" to="/verify?type=lounge">업계 인증</Link></div>;
  }
  const approve = d.group.joinMode === "approve";
  const join = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (as !== "industry") localStorage.setItem(AS_KEY, as);
      await api.post(`/chat/groups/${code}/join`, { as, note });
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`join-box${compact ? " compact" : ""}`}>
      {!d.group.industryOnly && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="small"><b>이 모임에서 어떻게 보일까요?</b> 이름 대신 이 역할로 보여요</span>
          <RolePicker value={as} onPick={setAs} />
        </div>
      )}
      {approve && (
        <input className="input" maxLength={100} placeholder="방장에게 한마디 (선택, 예: 마포에서 상가 임대해요)" value={note} onChange={(e) => setNote(e.target.value)} />
      )}
      <ErrorBox error={err} />
      <button className="btn primary block" disabled={!as || busy} onClick={join}>{approve ? "참여 신청" : "모임 참여하기"}</button>
    </div>
  );
}

function Requests({ d, code, onClose, onChange }: { d: GroupDetail; code: string; onClose: () => void; onChange: () => void }) {
  const toast = useToast();
  const act = async (uid: number, action: "approve" | "reject") => {
    await api.post(`/chat/groups/${code}/requests/${uid}`, { action }).catch((e) => toast(e.message));
    onChange();
  };
  return (
    <Modal onClose={onClose}>
      <h2>참여 신청</h2>
      {d.pending.length ? (
        <div className="stack">
          {d.pending.map((p) => (
            <div key={p.uid} className="req-row">
              <div>
                <b className="small">{asText(p.as, p.ind, p.yrs)}</b> <span className="tiny muted">{timeAgo(p.at)}</span>
                {p.note && <p className="small">“{p.note}”</p>}
              </div>
              <div className="row">
                <button className="btn sm" onClick={() => act(p.uid, "reject")}>거절</button>
                <button className="btn sm primary" onClick={() => act(p.uid, "approve")}>승인</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small">기다리는 신청이 없어요.</p>
      )}
      <div className="modal-actions"><button className="btn" onClick={onClose}>닫기</button></div>
    </Modal>
  );
}

// ── 모임 만들기·고치기 ──
export function GroupForm() {
  const { code } = useParams();
  const { me, ready } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", intro: "", topic: "", area: "", visibility: "public", joinMode: "open", industryOnly: false, as: localStorage.getItem(AS_KEY) || "" });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [warn, setWarn] = useState<{ kind: string; text: string }[] | null>(null);
  useEffect(() => {
    if (!code) return;
    api.get<GroupDetail>(`/chat/groups/${code}`).then((d) => {
      const g = d.group;
      setF((x) => ({ ...x, name: g.name, intro: g.intro, topic: g.topic, area: g.area ?? "", visibility: g.visibility, joinMode: g.joinMode, industryOnly: g.industryOnly }));
    }).catch(setErr);
  }, [code]);
  if (ready && !me) return <main className="page narrow"><div className="empty">로그인하면 모임을 만들 수 있어요. <Link className="link" to="/login?next=%2Flounge%2Fchat%2Fnew">로그인</Link></div></main>;
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const save = async (ackNames = false) => {
    setBusy(true);
    setErr(null);
    try {
      if (code) {
        await api.patch(`/chat/groups/${code}`, { ...f, ackNames });
        nav(`/lounge/chat/g/${code}`);
      } else {
        if (!f.industryOnly && f.as !== "industry") localStorage.setItem(AS_KEY, f.as);
        const r = await api.post<{ code: string }>("/chat/groups", { ...f, as: f.industryOnly ? "industry" : f.as, ackNames });
        nav(`/lounge/chat/g/${r.code}`);
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === "name_warning") setWarn((e.data as { hits: { kind: string; text: string }[] }).hits);
      else setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const ready2 = f.name.trim().length >= 2 && f.topic && (code || f.industryOnly || f.as);
  return (
    <main className="page narrow">
      <Link className="small link" to={code ? `/lounge/chat/g/${code}` : "/lounge/chat"}>← {code ? "모임으로" : "채팅 목록"}</Link>
      <div className="page-head" style={{ marginTop: 12 }}>
        <div>
          <h1>{code ? "모임 고치기" : "모임 만들기"}</h1>
          {!code && <p className="muted">관심사가 같은 사람끼리 대화하는 채팅 모임이에요. 한 사람이 {GROUP_MAX_OWNED}개까지 만들 수 있어요.</p>}
        </div>
      </div>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field">
          <span>모임 이름</span>
          <input className="input" maxLength={30} placeholder="예: 마포 상가 건물주 모임, 꼬마빌딩 투자 스터디" value={f.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <div className="field">
          <span>주제</span>
          <div className="chips">
            {GROUP_TOPICS.map((t) => <button type="button" key={t.id} className={`chip${f.topic === t.id ? " on" : ""}`} onClick={() => set("topic", t.id)}><Icon name={t.icon} size={15} /> {t.label}</button>)}
          </div>
        </div>
        <label className="field">
          <span>소개 <span className="hint">(선택) 어떤 사람들이 무슨 이야기를 하는 모임인지</span></span>
          <textarea className="textarea" maxLength={300} style={{ minHeight: 90 }} value={f.intro} onChange={(e) => set("intro", e.target.value)} />
        </label>
        <label className="field">
          <span>동네 <span className="hint">(선택) 예: 성수동</span></span>
          <input className="input" maxLength={12} value={f.area} onChange={(e) => set("area", e.target.value)} />
        </label>
        <div className="field">
          <span>참여 방식</span>
          <div className="seg wide">
            <button type="button" className={f.joinMode === "open" ? "on" : ""} onClick={() => set("joinMode", "open")}>바로 참여</button>
            <button type="button" className={f.joinMode === "approve" ? "on" : ""} onClick={() => set("joinMode", "approve")}>방장 승인</button>
          </div>
          <span className="hint">{f.joinMode === "open" ? "누구나 바로 참여하고, 참여 전에도 대화를 구경할 수 있어요." : "방장이 승인한 사람만 대화를 보고 말할 수 있어요."}</span>
        </div>
        <div className="field">
          <span>공개 범위</span>
          <div className="seg wide">
            <button type="button" className={f.visibility === "public" ? "on" : ""} onClick={() => set("visibility", "public")}>모임 목록에 보이기</button>
            <button type="button" className={f.visibility === "link" ? "on" : ""} onClick={() => set("visibility", "link")}>링크로만</button>
          </div>
          <span className="hint">{f.visibility === "public" ? "채팅 화면의 모임 목록과 검색에 나와요." : "목록과 검색에는 안 나오고, 주소를 받은 사람만 들어올 수 있어요."}</span>
        </div>
        {!code && me?.lounge && (
          <label className="check">
            <input type="checkbox" checked={f.industryOnly} onChange={(e) => set("industryOnly", e.target.checked)} />
            업계 인증한 회원만 참여 (모두 업종·연차로 보여요)
          </label>
        )}
        {!code && !f.industryOnly && (
          <div className="field">
            <span>이 모임에서 나는 어떻게 보일까요?</span>
            <RolePicker value={f.as} onPick={(r) => set("as", r)} />
          </div>
        )}
        <div className="notice small">
          모임에도 <Link className="link" to="/legal/policy#p5">운영정책</Link>이 그대로 적용돼요. 매물 광고, 투자금·회비 모집, 특정인 비방은 안 돼요. 신고가 들어오면 운영자가 모임을 닫을 수 있어요.
        </div>
        <ErrorBox error={err} />
        <button className="btn primary lg block" disabled={!ready2 || busy}>{code ? "저장" : "모임 만들기"}</button>
      </form>
      {warn && <NameWarning hits={warn} onCancel={() => setWarn(null)} onConfirm={() => { setWarn(null); save(true); }} />}
    </main>
  );
}
