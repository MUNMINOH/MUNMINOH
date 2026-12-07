import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, type Me } from "../api";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";

export default function Login({ mode }: { mode: "login" | "signup" }) {
  const [sp] = useSearchParams();
  const next = sp.get("next") || "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const nav = useNavigate();
  const { setMe } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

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
            const r = await api.post<{ user: Me }>(signup ? "/auth/signup" : "/auth/login", { email, password, agreeTerms, agreePrivacy });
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
          {signup ? "가입은 이메일로 해요. 업계 인증은 가입 후에 따로 해요 (라운지 쓸 때만 필요)." : "다시 오셨네요."}
        </p>
        <label className="field"><span>이메일</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>비밀번호 {signup && <span className="hint">8자 이상</span>}</span>
          <input className="input" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {signup && (
          <div className="stack" style={{ gap: 8 }}>
            <label className="check small"><input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} /><span>(필수) <Link className="link" to="/legal/terms" target="_blank">이용약관</Link>에 동의해요</span></label>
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
