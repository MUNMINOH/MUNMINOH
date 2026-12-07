import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { disablePush, enablePush, isStandalone, usePushState } from "../pwa";
import { Icon, useToast } from "./ui";

// 내 정보 → 알림·앱
export function AppSettings() {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast((e as Error).message || "잠시 문제가 생겼어요");
    } finally {
      setBusy(false);
    }
  };
  const desc: Record<string, string> = {
    on: "이 기기로 댓글·채택 알림을 받고 있어요.",
    off: "켜면 내 글에 댓글이 달리거나 내 답이 채택될 때 이 기기로 알려 드려요.",
    denied: "브라우저 설정에서 부동판 알림이 막혀 있어요. 사이트 설정 → 알림에서 허용해 주세요.",
    "needs-install": "아이폰은 홈 화면에 추가한 앱에서만 알림을 받을 수 있어요.",
    unsupported: "이 브라우저는 알림을 지원하지 않아요. 크롬이나 사파리(홈 화면 앱)에서 켜 주세요.",
  };
  return (
    <section className="card stack" id="me-app">
      <h2 style={{ margin: 0 }}>알림·앱</h2>
      <div className="setting-row">
        <span className="setting-text"><b>휴대폰 알림</b><span className="small muted">{state ? desc[state] : "확인 중…"}</span></span>
        {state === "on" ? (
          <span className="row" style={{ gap: 6 }}>
            <button className="btn sm" disabled={busy} onClick={() => run(async () => { const r = await api.post<{ devices: number }>("/push/test"); toast(`알림 켠 기기 ${r.devices}대로 시험 알림을 보냈어요`); })}>시험 알림</button>
            <button className="btn ghost sm" disabled={busy} onClick={() => run(async () => { await disablePush(); setState("off"); toast("이 기기 알림을 껐어요"); })}>끄기</button>
          </span>
        ) : state === "off" ? (
          <button className="btn sm primary" disabled={busy} onClick={() => run(async () => setState(await enablePush()))}>켜기</button>
        ) : state === "needs-install" ? (
          <Link className="btn sm primary" to="/app">방법 보기</Link>
        ) : null}
      </div>
      <div className="setting-row">
        <span className="setting-text"><b>앱으로 쓰기</b><span className="small muted">{isStandalone() ? "지금 홈 화면 앱으로 쓰고 있어요." : "홈 화면에 추가하면 앱처럼 열려요."}</span></span>
        {!isStandalone() && <Link className="btn sm" to="/app"><Icon name="download" size={15} /> 설치 방법</Link>}
      </div>
      <Link className="link small" to="/notifications">받은 알림 보기</Link>
    </section>
  );
}
