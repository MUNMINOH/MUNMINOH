import { useState } from "react";
import { Link } from "react-router-dom";
import { isStandalone } from "../pwa";

const KEY = "bp_app_banner";
const SEEN = "bp_first_visit";

// 처음 온 날에는 글부터 보이게 띠를 띄우지 않고, 다른 날 다시 오면 보여 줘요
function firstDay() {
  const today = new Date().toDateString();
  const first = localStorage.getItem(SEEN);
  if (!first) localStorage.setItem(SEEN, today);
  return !first || first === today;
}

// 휴대폰 첫 화면 맨 위: 앱 출시 예정 + 홈 화면 추가 안내 (다시 온 사람에게만, 닫으면 30일 동안 안 보여요, 앱 안에서는 안 보여요)
export function AppBanner() {
  const [hidden, setHidden] = useState(() => isStandalone() || firstDay() || Number(localStorage.getItem(KEY) || 0) > Date.now());
  if (hidden) return null;
  return (
    <div className="app-banner">
      <img src="/icons/icon-192.png" alt="" width={36} height={36} />
      <span><b>앱 출시 예정</b>지금은 홈 화면에 추가해 알림을 받아요</span>
      <Link className="btn sm primary" to="/app">추가 방법</Link>
      <button aria-label="닫기" onClick={() => { localStorage.setItem(KEY, String(Date.now() + 30 * 864e5)); setHidden(true); }}>×</button>
    </div>
  );
}
