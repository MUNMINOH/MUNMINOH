import { lazy, Suspense } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { APP_NAME } from "../shared/constants";
import { AuthProvider, useAuth } from "./auth";
import { Icon, Loading, ToastProvider } from "./components/ui";
import Home from "./pages/Home";

const MapPage = lazy(() => import("./pages/MapPage"));
const ListingDetail = lazy(() => import("./pages/ListingDetail"));
const ListingForm = lazy(() => import("./pages/ListingForm"));
const Lounge = lazy(() => import("./pages/Lounge"));
const LoungeBoard = lazy(() => import("./pages/LoungeBoard"));
const PostDetail = lazy(() => import("./pages/PostDetail"));
const PostWrite = lazy(() => import("./pages/PostWrite"));
const Jobs = lazy(() => import("./pages/Jobs"));
const JobDetail = lazy(() => import("./pages/JobDetail"));
const JobForm = lazy(() => import("./pages/JobForm"));
const Login = lazy(() => import("./pages/Login"));
const Verify = lazy(() => import("./pages/Verify"));
const MyPage = lazy(() => import("./pages/MyPage"));
const Admin = lazy(() => import("./pages/Admin"));
const Legal = lazy(() => import("./pages/Legal"));
const Sell = lazy(() => import("./pages/Sell"));

function Header() {
  const { me } = useAuth();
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
          <NavLink to="/map">지도</NavLink>
          <NavLink to="/lounge">라운지</NavLink>
          <NavLink to="/jobs">채용</NavLink>
          <NavLink to="/sell">매물 내놓기</NavLink>
        </nav>
        <div className="header-right">
          {me?.isAdmin && <NavLink className="btn ghost sm hide-sm" to="/admin">운영</NavLink>}
          {me ? (
            <NavLink className="btn ghost sm" to="/me"><Icon name="user" size={17} /> 내 정보</NavLink>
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

function TabBar() {
  const { me } = useAuth();
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      <NavLink to="/" end><Icon name="home" />홈</NavLink>
      <NavLink to="/map"><Icon name="map" />지도</NavLink>
      <NavLink to="/lounge"><Icon name="chat" />라운지</NavLink>
      <NavLink to="/jobs"><Icon name="work" />채용</NavLink>
      <NavLink to={me ? "/me" : "/login"}><Icon name="user" />{me ? "내 정보" : "로그인"}</NavLink>
    </nav>
  );
}

function Footer() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/map")) return null;
  return (
    <footer className="footer">
      <span>© {new Date().getFullYear()} {APP_NAME}</span>
      <Link to="/legal/terms">이용약관</Link>
      <Link to="/legal/privacy"><b>개인정보 처리방침</b></Link>
      <Link to="/legal/policy">운영정책·게시물 신고</Link>
      <span>{APP_NAME}은 거래·채용을 중개하지 않으며, 매물은 개업공인중개사 또는 등기부로 확인한 소유자가 직접 올려요.</span>
      <span>직업정보제공사업 신고번호: 신고 후 기재</span>
    </footer>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Header />
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/map" element={<MapPage />} />
              <Route path="/listings/new" element={<ListingForm />} />
              <Route path="/listings/:id/edit" element={<ListingForm />} />
              <Route path="/listings/:id" element={<ListingDetail />} />
              <Route path="/lounge" element={<Lounge />} />
              <Route path="/lounge/write" element={<PostWrite />} />
              <Route path="/lounge/post/:id" element={<PostDetail />} />
              <Route path="/lounge/post/:id/edit" element={<PostWrite />} />
              <Route path="/lounge/:slug" element={<LoungeBoard />} />
              <Route path="/jobs" element={<Jobs />} />
              <Route path="/jobs/new" element={<JobForm />} />
              <Route path="/jobs/:id/edit" element={<JobForm />} />
              <Route path="/jobs/:id" element={<JobDetail />} />
              <Route path="/login" element={<Login mode="login" />} />
              <Route path="/signup" element={<Login mode="signup" />} />
              <Route path="/verify" element={<Verify />} />
              <Route path="/me" element={<MyPage />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/legal/:doc" element={<Legal />} />
              <Route path="/sell" element={<Sell />} />
              <Route path="*" element={<main className="page narrow"><div className="empty">없는 페이지예요. <Link className="link" to="/">처음으로</Link></div></main>} />
            </Routes>
          </Suspense>
          <Footer />
          <TabBar />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
