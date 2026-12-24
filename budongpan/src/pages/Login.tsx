import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LOUNGES } from "../../shared/constants";
import { api, type Me } from "../api";
import { useAuth } from "../auth";
import { GoogleButton } from "../components/GoogleButton";
import { InAppNotice } from "../components/InAppNotice";
import { KakaoButton } from "../components/KakaoButton";
import { ErrorBox } from "../components/ui";
import { readDraft } from "../draft";
import { clearSource, signupSource } from "../source";

// 카카오·구글 로그인에서 돌아왔을 때 주소에 붙는 오류
const SOCIAL_ERRORS: Record<string, string> = Object.fromEntries(
  ([["kakao", "카카오", "를"], ["google", "구글", "을"]] as const).flatMap(([id, n, eul]) => [
    [`${id}_cancel`, `${n} 로그인을 취소했어요.`],
    [`${id}_state`, `${n} 로그인 시간이 지났어요. 다시 눌러 주세요.`],
    [`${id}_fail`, `${n}에서 정보를 받지 못했어요. 잠시 뒤 다시 해 주세요.`],
    [`${id}_off`, `${n} 로그인은 준비 중이에요. 다른 방법으로 이용해 주세요.`],
    [`${id}_email_taken`, `${n} 계정의 이메일로 이미 가입한 계정이 있어요. 원래 방법으로 로그인한 뒤 내 정보에서 ${n}${eul} 연결해 주세요.`],
  ]),
);

export default function Login({ mode }: { mode: "login" | "signup" }) {
  const [sp] = useSearchParams();
  const next = sp.get("next") || "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const nav = useNavigate();
  const { setMe, config } = useAuth();
  const socialErr = SOCIAL_ERRORS[sp.get("error") || ""];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  // 글·업계 인증에서 넘어왔으면 끝나고 어디로 가는지 알려 줘요
  const postId = safeNext.match(/^\/lounge\/post\/(\d+)/)?.[1];
  // 업계 전용 화면은 인증이 더 필요해서 바로 이어진다고 쓰지 않아요
  const toIndustry = safeNext.startsWith("/lounge/chat/industry") || LOUNGES.some((l) => l.group === "industry" && safeNext.startsWith("/lounge/write") && new URLSearchParams(safeNext.split("?")[1]).get("lounge") === l.id);
  const verb = signup ? "가입하면" : "로그인하면";
  const back = postId ? (readDraft(postId).trim() ? `${verb} 쓰던 댓글로 돌아가요.` : `${verb} 보던 글로 돌아가요.`)
    : signup && safeNext.startsWith("/verify?type=lounge") ? `${verb} 바로 업계 인증으로 이어져요.`
    : toIndustry ? ""
    : safeNext.startsWith("/lounge/chat/new") ? `${verb} 모임 만들기로 이어져요.`
    : safeNext.startsWith("/lounge/write") ? `${verb} 글쓰기로 이어져요.`
    : /^\/lounge\/chat\/./.test(safeNext) ? `${verb} 채팅으로 이어져요.` : "";

  return (
    <main className="page narrow" style={{ maxWidth: 440 }}>
      <form
        className="card stack"
        style={{ marginTop: 24 }}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const r = await api.post<{ user: Me }>(signup ? "/auth/signup" : "/auth/login", signup ? { email, password, agreeTerms, agreePrivacy, src: signupSource() } : { email, password });
            if (signup) clearSource();
            setMe(r.user);
            nav(signup && safeNext === "/" ? "/verify?welcome=1" : safeNext, { replace: true });
          } catch (e) {
            setErr(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>{signup ? "가입하기" : "로그인"}</h1>
        <p className="muted small">
          {signup
            ? config?.marketOpen
              ? "가입하면 필지 정보·실거래가를 제한 없이 보고, 관심 매물을 저장하고, 커뮤니티에 글을 쓸 수 있어요. 업계 인증은 업계 라운지에 들어갈 때만 필요해요."
              : `가입하면 이름 없이 글과 댓글을 쓸 수 있어요. 업계 라운지는 ${config?.mailEnabled === false ? "명함·재직증명서" : "회사 메일·명함·재직증명서"}로 재직을 확인받으면 들어가요.`
            : "다시 오셨네요."}
        </p>
        {back && <div className="notice small plain">{back}</div>}
        {socialErr && <div className="notice small">{socialErr}</div>}
        <InAppNotice />
        {(config?.kakaoLogin || config?.googleLogin) && (
          <>
            {config?.kakaoLogin && <KakaoButton next={safeNext} block label={signup ? "카카오로 가입" : "카카오로 로그인"} />}
            {config?.googleLogin && <GoogleButton next={safeNext} block label={signup ? "구글로 가입" : "구글로 로그인"} />}
            <div className="or"><span>또는 이메일로</span></div>
          </>
        )}
        <label className="field"><span>이메일</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>비밀번호 {signup && <span className="hint">8자 이상</span>}</span>
          <input className="input" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {signup && (
          <div className="stack" style={{ gap: 8 }}>
            <label className="check small"><input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} /><span>(필수) 만 14세 이상이며 <Link className="link" to="/legal/terms" target="_blank">이용약관</Link>에 동의해요</span></label>
            <label className="check small"><input type="checkbox" checked={agreePrivacy} onChange={(e) => setAgreePrivacy(e.target.checked)} /><span>(필수) <Link className="link" to="/legal/privacy" target="_blank">개인정보 수집·이용</Link>에 동의해요</span></label>
          </div>
        )}
        <ErrorBox error={err} />
        <button className="btn primary lg" disabled={busy || (signup && (!agreeTerms || !agreePrivacy))}>{signup ? "가입" : "로그인"}</button>
        <p className="small muted" style={{ textAlign: "center" }}>
          {signup ? <>이미 계정이 있나요? <Link className="link" to={`/login?next=${encodeURIComponent(safeNext)}`}>로그인</Link></> : <>처음이세요? <Link className="link" to={`/signup?next=${encodeURIComponent(safeNext)}`}>가입하기</Link></>}
        </p>
      </form>
    </main>
  );
}
