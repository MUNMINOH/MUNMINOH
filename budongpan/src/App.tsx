import { Component, type ReactNode, Suspense, useEffect } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { APP_NAME, PROMO, priceList } from "../shared/constants";
import { AuthProvider, useAuth } from "./auth";
import { Icon, Loading, ToastProvider } from "./components/ui";
import Home from "./pages/Home";
import { BUSINESS, SITE_URL } from "./site";
import { useUnread } from "./pwa";
import { staticMeta } from "../shared/seo";
import { PromoBar, PromoPopup } from "./components/PromoBanner";

import { lazy, reloadOnce } from "./lazy";

// 화면 조각을 미리 불러오다 실패해도(새 배포 직후) 한 번 새로고침해요
if (typeof window !== "undefined") window.addEventListener("vite:preloadError", (e) => { if (reloadOnce()) e.preventDefault(); });

// 화면을 그리다 오류가 나도 하얀 화면 대신 새로고침 안내를 보여요
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.error(e);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page narrow crash">
        <div className="empty">
          <p><b>화면을 불러오지 못했어요.</b></p>
          <p className="small muted">새 버전이 나왔거나 연결이 잠깐 끊겼을 수 있어요.</p>
          <button className="btn primary" onClick={() => location.reload()}>새로고침</button>
        </div>
      </main>
    );
  }
}

const MapPage = lazy(() => import("./pages/MapPage"));
const ListingDetail = lazy(() => import("./pages/ListingDetail"));
const ListingForm = lazy(() => import("./pages/ListingForm"));
const Lounge = lazy(() => import("./pages/Lounge"));
const LoungeBoard = lazy(() => import("./pages/LoungeBoard"));
const LoungeArea = lazy(() => import("./pages/LoungeArea"));
const PostDetail = lazy(() => import("./pages/PostDetail"));
const PostWrite = lazy(() => import("./pages/PostWrite"));
const Jobs = lazy(() => import("./pages/Jobs"));
const JobDetail = lazy(() => import("./pages/JobDetail"));
const JobForm = lazy(() => import("./pages/JobForm"));
const Login = lazy(() => import("./pages/Login"));
const OAuthSignup = lazy(() => import("./pages/OAuthSignup"));
const Verify = lazy(() => import("./pages/Verify"));
const MyPage = lazy(() => import("./pages/MyPage"));
const Admin = lazy(() => import("./pages/Admin"));
const Legal = lazy(() => import("./pages/Legal"));
const Sell = lazy(() => import("./pages/Sell"));
const Event = lazy(() => import("./pages/Event"));
const ChatRooms = lazy(() => import("./pages/Chat"));
const ChatRoom = lazy(() => import("./pages/Chat").then((m) => ({ default: m.ChatRoomPage })));
const GroupPage = lazy(() => import("./pages/Chat").then((m) => ({ default: m.GroupPage })));
const GroupForm = lazy(() => import("./pages/Chat").then((m) => ({ default: m.GroupForm })));
const Notifications = lazy(() => import("./pages/Notifications"));
const AppPage = lazy(() => import("./pages/AppPage"));

// 채용 게시판은 직업정보제공사업 신고 전까지 닫아 둡니다 (서버 JOBS_OPEN).
function JobsGate({ children }: { children: React.ReactNode }) {
  const { config } = useAuth();
  if (!config) return <Loading />;
  if (config.jobsOpen) return <>{children}</>;
  return (
    <main className="page narrow">
      <div className="empty">채용 게시판은 준비 중이에요. 직업정보제공사업 신고를 마치면 열어요. <Link className="link" to="/">처음으로</Link></div>
    </main>
  );
}

// 지도·매물·매물 내놓기·오픈 이벤트는 2단계에 열어요. 1단계는 업계 익명 커뮤니티만 (서버 MARKET_OPEN, 2026-12-08 대표 결정).
// 운영자는 신고·검수 대기 매물을 확인해야 해서 닫힌 동안에도 들어가요 (서버도 운영자 읽기만 통과).
// /event 는 이용약관이 가리키는 문서라 닫힌 동안에도 이벤트를 멈춘 사실과 확정된 혜택을 알려요.
function MarketGate({ children, event }: { children: React.ReactNode; event?: boolean }) {
  const { config, me, ready } = useAuth();
  if (!ready) return <Loading />;
  if (config?.marketOpen || me?.isAdmin) return <>{children}</>;
  if (event) return <EventPaused />;
  return (
    <main className="page narrow">
      <div className="empty">
        지도·매물은 준비 중이에요. 지금은 부동산 업계 익명 커뮤니티부터 열었어요.
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Link className="btn primary sm" to="/lounge">커뮤니티 보기</Link>
          <Link className="btn ghost sm" to="/">처음으로</Link>
        </div>
      </div>
    </main>
  );
}

function EventPaused() {
  const { me } = useAuth();
  return (
    <main className="page narrow">
      <section className="card stack">
        <h1>오픈 이벤트를 잠시 멈췄어요</h1>
        <p>부동판은 지금 부동산 업계 익명 커뮤니티부터 열고, 지도·매물 서비스는 잠시 닫아 두었어요. 그래서 매물 등록으로 얼리버드 혜택을 받는 오픈 이벤트도 함께 멈췄어요.</p>
        <p>지도·매물 서비스를 다시 열 때 이벤트 기간과 요금을 미리 알려 드릴게요.</p>
        {me?.earlyBird && <p className="info small"><b>얼리버드 확정 회원이에요.</b> 아래 혜택은 그대로 유지돼요.</p>}
        <h2 className="h3">이미 확정된 얼리버드 혜택</h2>
        <ul className="small muted" style={{ lineHeight: 1.8, paddingLeft: 18, margin: 0 }}>
          <li>매물 요금이 생기면 유료 전환일부터 {PROMO.earlyBirdFreeMonths}개월 동안, 그 기간에 올려 두는 매물 전부 100% 할인돼요.</li>
          <li>정상가는 유료 전환 뒤 적용할 매물 1건 월 요금이에요: {priceList()}. 거래 수수료는 받지 않아요.</li>
          <li>유료 전환일은 시작 최소 14일 전(건물주 매물은 30일 전)에 사이트와 메일로 알려 드려요.</li>
          <li>결제 수단을 직접 등록하지 않으면 요금이 자동으로 나가지 않아요.</li>
          <li>허위 매물이나 인증 정보 위반으로 이용이 제한되면 혜택도 없어져요.</li>
        </ul>
        <div className="row"><Link className="btn primary sm" to="/lounge">커뮤니티 보기</Link><Link className="btn ghost sm" to="/legal/terms">이용약관</Link></div>
      </section>
    </main>
  );
}

function Header() {
  const { me, config } = useAuth();
  const { pathname } = useLocation();
  const unread = useUnread(!!me);
  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="logo" aria-label={`${APP_NAME} 처음으로`}>
          <span className="logo-mark">
            <svg width="18" height="18" viewBox="0 0 64 64"><path d="M14 46V24l18-10 18 10v22H38V34H26v12z" fill="#fff" /></svg>
          </span>
          {APP_NAME}
        </Link>
        <nav className="nav">
          <NavLink to="/lounge" className={() => (pathname.startsWith("/lounge") && !pathname.startsWith("/lounge/chat") ? "active" : "")}>커뮤니티</NavLink>
          <NavLink to="/lounge/chat" className={({ isActive }) => `nav-chat${isActive ? " active" : ""}`}>채팅<span className="nav-live" aria-hidden /></NavLink>
          {config?.marketOpen && <NavLink to="/map">지도</NavLink>}
          {config?.jobsOpen && <NavLink to="/jobs">채용</NavLink>}
          {config?.marketOpen && <NavLink to="/sell">매물 내놓기</NavLink>}
        </nav>
        <div className="header-right">
          {me?.isAdmin && <NavLink className="btn ghost sm hide-sm" to="/admin">운영</NavLink>}
          {me && (
            <NavLink className="bell" to="/notifications" aria-label={unread ? `알림 ${unread}개` : "알림"}>
              <Icon name="bell" size={21} />
              {unread > 0 && <span className="bell-dot">{unread > 99 ? "99+" : unread}</span>}
            </NavLink>
          )}
          {me ? (
            <NavLink className="btn ghost sm hide-sm" to="/me"><Icon name="user" size={17} /> 내 정보</NavLink>
          ) : (
            <>
              {/* 휴대폰은 아래 탭에 로그인이 있어서 위에는 가입하기만 */}
              <Link className="btn ghost sm hide-sm" to="/login">로그인</Link>
              <Link className="btn primary sm" to="/signup">가입하기</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

// 휴대폰 아래 탭: 커뮤니티가 먼저예요. 첫 화면(/)이 곧 커뮤니티 피드라서 커뮤니티 탭은 첫 화면과 커뮤니티 화면 모두에서 켜져요.
function TabBar() {
  const { me, config } = useAuth();
  const { pathname } = useLocation();
  const inCommunity = pathname === "/" || (pathname.startsWith("/lounge") && !pathname.startsWith("/lounge/chat"));
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      <NavLink to="/" end className={() => (inCommunity ? "active" : "")}><Icon name="users" />커뮤니티</NavLink>
      <NavLink to="/lounge/chat"><Icon name="chat" />채팅</NavLink>
      {config?.marketOpen && <NavLink to="/map"><Icon name="map" />지도</NavLink>}
      {config?.jobsOpen && <NavLink to="/jobs"><Icon name="work" />채용</NavLink>}
      <NavLink to={me ? "/me" : "/login"}><Icon name="user" />{me ? "내 정보" : "로그인"}</NavLink>
    </nav>
  );
}

// 검색엔진에 대표 주소(budongpan.com)를 알려 줘요. www·workers.dev 로 들어와도 같은 페이지로 봐요.
function Canonical() {
  const { pathname } = useLocation();
  const { config } = useAuth();
  useEffect(() => {
    let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!el) {
      el = document.createElement("link");
      el.rel = "canonical";
      document.head.appendChild(el);
    }
    el.href = SITE_URL + (pathname.replace(/\/+$/, "") || "/");
    // 페이지를 옮길 때 탭 제목도 바꿔요 (매물·글 화면은 그 화면이 직접 정해요)
    const m = staticMeta(pathname, { market: !!config?.marketOpen });
    if (m) document.title = m.title;
  }, [pathname, config]);
  return null;
}

function Footer() {
  const { pathname } = useLocation();
  const { config } = useAuth();
  if ((pathname.startsWith("/map") && config?.marketOpen) || /^\/lounge\/chat\/(?!new)[^/]+$|^\/lounge\/chat\/g\/[^/]+$/.test(pathname)) return null;
  return (
    <footer className="footer">
      <span>© {new Date().getFullYear()} {APP_NAME}</span>
      <Link to="/legal/terms">이용약관</Link>
      <Link to="/legal/privacy"><b>개인정보 처리방침</b></Link>
      <Link to="/legal/policy">운영정책·게시물 신고</Link>
      <Link to="/app">앱(출시 예정)</Link>
      <span>
        {config?.marketOpen
          ? `${APP_NAME}은 거래·채용을 중개하지 않아요. 매물은 인증한 개업공인중개사나 등기부로 확인한 소유자가 직접 올려요.`
          : `${APP_NAME}은 재직을 확인한 업계 사람과 건물주·임차인이 이름 없이 이야기하는 커뮤니티예요. 글은 쓴 사람의 의견이에요. ${APP_NAME}은 거래를 중개하지 않아요.`}
      </span>
      <span className="biz">
        {BUSINESS.name} · 대표 {BUSINESS.ceo} · 사업자등록번호 {BUSINESS.bizNo} · {BUSINESS.address} · 문의 <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
      </span>
    </footer>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Canonical />
          <PromoBar />
          <Header />
          <PromoPopup />
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/map" element={<MarketGate><MapPage /></MarketGate>} />
              <Route path="/listings/new" element={<MarketGate><ListingForm /></MarketGate>} />
              <Route path="/listings/:id/edit" element={<MarketGate><ListingForm /></MarketGate>} />
              <Route path="/listings/:id" element={<MarketGate><ListingDetail /></MarketGate>} />
              <Route path="/lounge" element={<Lounge />} />
              <Route path="/lounge/write" element={<PostWrite />} />
              <Route path="/lounge/post/:id" element={<PostDetail />} />
              <Route path="/lounge/post/:id/edit" element={<PostWrite />} />
              <Route path="/lounge/area/:area" element={<LoungeArea />} />
              <Route path="/lounge/chat" element={<ChatRooms />} />
              <Route path="/lounge/chat/:room" element={<ChatRoom />} />
              <Route path="/lounge/chat/new" element={<GroupForm key="new" />} />
              <Route path="/lounge/chat/g/:code" element={<GroupPage />} />
              <Route path="/lounge/chat/g/:code/edit" element={<GroupForm key="edit" />} />
              <Route path="/lounge/:slug" element={<LoungeBoard />} />
              <Route path="/jobs" element={<JobsGate><Jobs /></JobsGate>} />
              <Route path="/jobs/new" element={<JobsGate><JobForm /></JobsGate>} />
              <Route path="/jobs/:id/edit" element={<JobsGate><JobForm /></JobsGate>} />
              <Route path="/jobs/:id" element={<JobsGate><JobDetail /></JobsGate>} />
              <Route path="/login" element={<Login mode="login" />} />
              <Route path="/signup" element={<Login mode="signup" />} />
              <Route path="/signup/kakao" element={<OAuthSignup key="kakao" provider="kakao" />} />
              <Route path="/signup/google" element={<OAuthSignup key="google" provider="google" />} />
              <Route path="/verify" element={<Verify />} />
              <Route path="/me" element={<MyPage />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/app" element={<AppPage />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/legal/:doc" element={<Legal />} />
              <Route path="/sell" element={<MarketGate><Sell /></MarketGate>} />
              <Route path="/event" element={<MarketGate event><Event /></MarketGate>} />
              <Route path="*" element={<main className="page narrow"><div className="empty">찾는 페이지가 없어요. <Link className="link" to="/">처음으로</Link></div></main>} />
            </Routes>
          </Suspense>
          <Footer />
          <TabBar />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
