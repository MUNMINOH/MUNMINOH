import { useState } from "react";
import { Link } from "react-router-dom";
import { isStandalone } from "../pwa";

const KEY = "bp_app_banner";

// 휴대폰 첫 화면 맨 위: 앱 출시 예정 + 홈 화면 추가 안내 (닫으면 30일 동안 안 보여요, 앱 안에서는 안 보여요)
export function AppBanner() {
  const [hidden, setHidden] = useState(() => isStandalone() || Number(localStorage.getItem(KEY) || 0) > Date.now());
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
