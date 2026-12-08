import { type ComponentType, lazy as reactLazy, Suspense, useEffect } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { APP_NAME } from "../shared/constants";
import { AuthProvider, useAuth } from "./auth";
import { Icon, Loading, ToastProvider } from "./components/ui";
import Home from "./pages/Home";
import { BUSINESS, SITE_URL } from "./site";
import { useUnread } from "./pwa";
import { staticMeta } from "../shared/seo";
import { PromoBar, PromoPopup } from "./components/PromoBanner";

// 새로 배포되면 예전 화면 파일 이름이 바뀌어, 열어 둔 창에서 화면을 옮길 때 불러오기가 실패할 수 있어요.
// 그럴 땐 한 번만 새로고침해서 새 파일을 받아요 (같은 창에서 1분 안에 또 실패하면 그대로 오류를 보여 줘요)
function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return reactLazy(() =>
    load().catch((e) => {
      const last = Number(sessionStorage.getItem("bp_reload_at") || 0);
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem("bp_reload_at", String(Date.now()));
        location.reload();
        return new Promise<{ default: T }>(() => {});
      }
      throw e;
    }),
  );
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
function MarketGate({ children }: { children: React.ReactNode }) {
  const { config } = useAuth();
  if (!config) return <Loading />;
  if (config.marketOpen) return <>{children}</>;
  return (
    <main className="page narrow">
      <div className="empty">
        지도·매물은 준비 중이에요. 지금은 부동산 업계 사람이 재직을 확인하고 이름 없이 이야기하는 커뮤니티부터 열었어요.
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Link className="btn primary sm" to="/lounge">커뮤니티 보기</Link>
          <Link className="btn ghost sm" to="/">처음으로</Link>
        </div>
      </div>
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
              <Link className="btn ghost sm" to="/login">로그인</Link>
              <Link className="btn primary sm hide-sm" to="/signup">가입하기</Link>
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
          : `${APP_NAME}은 부동산 업계 사람이 재직을 확인하고 이름 없이 이야기하는 커뮤니티예요. 글은 쓴 사람의 의견이며, 거래를 중개하지 않아요.`}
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
              <Route path="/event" element={<MarketGate><Event /></MarketGate>} />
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
