import { useState } from "react";
import { Link } from "react-router-dom";
import { enablePush, usePushState } from "../pwa";
import { Icon, useToast } from "./ui";

const KEY = "bp_push_nudge";

// 글을 쓴 사람에게: "댓글이 달리면 알려 드릴까요?" (한 번 닫으면 14일 동안 안 보여요)
export function PushNudge({ text = "이 글에 댓글이 달리면 바로 알려 드릴까요?" }: { text?: string }) {
  const [state, setState] = usePushState();
  const toast = useToast();
  const [hidden, setHidden] = useState(() => Number(localStorage.getItem(KEY) || 0) > Date.now());
  const [busy, setBusy] = useState(false);
  if (hidden || !state || state === "on" || state === "unsupported" || state === "denied") return null;
  const close = () => {
    localStorage.setItem(KEY, String(Date.now() + 14 * 864e5));
    setHidden(true);
  };
  return (
    <div className="push-nudge" role="region" aria-label="알림 받기">
      <span className="pn-icon"><Icon name="bell" size={18} /></span>
      <div className="pn-text">
        <b>{text}</b>
        {state === "needs-install" ? <span>아이폰은 홈 화면에 추가한 앱에서 알림을 받을 수 있어요.</span> : <span>휴대폰 알림으로 받아요. 언제든 내 정보에서 끌 수 있어요.</span>}
      </div>
      {state === "needs-install" ? (
        <Link className="btn sm primary" to="/app">방법 보기</Link>
      ) : (
        <button
          className="btn sm primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const s = await enablePush();
              setState(s);
              toast(s === "on" ? "알림을 켰어요" : s === "denied" ? "브라우저에서 알림이 막혀 있어요. 설정에서 허용해 주세요" : "알림을 켜지 않았어요");
            } catch (e) {
              toast((e as Error).message || "알림을 켜지 못했어요");
            } finally {
              setBusy(false);
            }
          }}
        >
          알림 받기
        </button>
      )}
      <button className="pn-close" aria-label="닫기" onClick={close}>×</button>
    </div>
  );
}
