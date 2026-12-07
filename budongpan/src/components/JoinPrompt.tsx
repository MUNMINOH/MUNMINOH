// 비회원에게 가입을 권하는 카드 (카카오 로그인이 켜져 있으면 카카오 버튼도)
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { GoogleButton } from "./GoogleButton";
import { KakaoButton } from "./KakaoButton";

export function JoinPrompt({ title, desc, next, compact }: { title: string; desc: string; next: string; compact?: boolean }) {
  const { config } = useAuth();
  const n = encodeURIComponent(next);
  return (
    <div className={`join-prompt${compact ? " compact" : ""}`}>
      <b>{title}</b>
      <span>{desc}</span>
      <div className="row wrap" style={{ gap: 8 }}>
        {config?.kakaoLogin && <KakaoButton next={next} label="카카오로 3초 만에 시작" />}
        {config?.googleLogin && <GoogleButton next={next} label="구글로 시작" />}
        <Link className="btn primary" to={`/signup?next=${n}`}>이메일로 가입</Link>
        <Link className="btn ghost" to={`/login?next=${n}`}>로그인</Link>
      </div>
    </div>
  );
}
