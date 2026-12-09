import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { APP_NAME, ROLES } from "../shared/constants";
import { type Group, type Me, api } from "./api";
import Audit from "./pages/Audit";
import Groups from "./pages/Groups";
import Import from "./pages/Import";
import Login from "./pages/Login";
import MemberPage from "./pages/MemberPage";
import Members from "./pages/Members";
import Offerings from "./pages/Offerings";
import ReceiptPrint from "./pages/ReceiptPrint";
import Receipts from "./pages/Receipts";
import Users from "./pages/Users";

type Ctx = { me: Me; reload: () => Promise<void>; groups: Group[]; reloadGroups: () => Promise<void> };
const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const reload = async () => setMe(await api.get<Me>("/auth/me").catch(() => ({ user: null })));
  const reloadGroups = async () => setGroups((await api.get<{ items: Group[] }>("/groups")).items);
  useEffect(() => void reload(), []);
  useEffect(() => void (me?.user && reloadGroups()), [me?.user?.id]);
  if (!me) return null;
  // shortcut: 시험판 안내를 화면에 고정, 정식 출시(약관·2단계 인증) 때 지움
  const trial = <p className="trial no-print">시험판이에요. 실제 교인 정보는 아직 넣지 말고 시험용 자료로만 써 주세요.</p>;
  if (!me.user) return <>{trial}<Login onDone={reload} /></>;
  const admin = me.user.role === "admin";
  const finance = !!me.finance;
  const over = me.church && me.church.members > me.church.freeLimit;
  return (
    <AppCtx.Provider value={{ me, reload, groups, reloadGroups }}>
      {trial}
      <header className="top no-print">
        <strong>{APP_NAME}</strong>
        <span className="muted">{me.church?.name}</span>
        <nav>
          <NavLink to="/" end>교적</NavLink>
          {finance && <NavLink to="/offerings">헌금</NavLink>}
          {finance && <NavLink to="/receipts" end>기부금영수증</NavLink>}
          {admin && <NavLink to="/groups">교구·구역</NavLink>}
          {admin && <NavLink to="/import">가져오기</NavLink>}
          {admin && <NavLink to="/users">사용자</NavLink>}
          {admin && <NavLink to="/audit">접속 기록</NavLink>}
        </nav>
        <span className="muted small">
          {me.user.name} · {ROLES.find((r) => r.id === me.user!.role)?.label}
        </span>
        <button className="link" onClick={async () => (await api.post("/auth/logout"), reload())}>로그아웃</button>
      </header>
      {admin && over && (
        <p className="notice">성도 {me.church!.members}명: 무료 구간({me.church!.freeLimit}명 이하)을 넘었어요. 유료 요금은 정식 출시 때 안내해 드려요.</p>
      )}
      <main>
        <Routes>
          <Route path="/" element={<Members />} />
          <Route path="/members/new" element={admin ? <MemberPage /> : <Navigate to="/" />} />
          <Route path="/members/:id" element={<MemberPage />} />
          {finance && <Route path="/offerings" element={<Offerings />} />}
          {finance && <Route path="/receipts" element={<Receipts />} />}
          {finance && <Route path="/receipts/print" element={<ReceiptPrint />} />}
          {admin && <Route path="/groups" element={<Groups />} />}
          {admin && <Route path="/import" element={<Import />} />}
          {admin && <Route path="/users" element={<Users />} />}
          {admin && <Route path="/audit" element={<Audit />} />}
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </AppCtx.Provider>
  );
}
