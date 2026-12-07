// 카카오·구글로 처음 온 사람: 약관 동의 후 가입 완료
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type Me } from "../api";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";
import { clearSource, signupSource } from "../source";

const LABEL = { kakao: "카카오", google: "구글" } as const;

export default function OAuthSignup({ provider }: { provider: keyof typeof LABEL }) {
  const nav = useNavigate();
  const { setMe } = useAuth();
  // 토큰은 주소의 # 뒤에 와요 (서버 기록·Referer 에 남지 않게)
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("t") || "");
  const [info, setInfo] = useState<{ email: string | null; nickname: string | null } | null>(null);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    history.replaceState(null, "", location.pathname);
    api.post<{ email: string | null; nickname: string | null }>(`/auth/${provider}/pending`, { token }).then(setInfo, setErr);
  }, [token, provider]);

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
            const r = await api.post<{ user: Me; next: string }>(`/auth/${provider}/complete`, { token, agreeTerms, agreePrivacy, src: signupSource() });
            clearSource();
            setMe(r.user);
            nav(r.next === "/" ? "/verify?welcome=1" : r.next, { replace: true });
          } catch (e) {
            setErr(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>{LABEL[provider]}로 가입하기</h1>
        <p className="muted small">
          {info?.nickname ? <><b>{info.nickname}</b>님, </> : null}
          약관에 동의하면 가입이 끝나요.{info?.email ? ` 안내 메일은 ${info.email} 주소로 보내 드려요.` : ""}
        </p>
        <div className="stack" style={{ gap: 8 }}>
          <label className="check small"><input type="checkbox" checked={agreeTerms && agreePrivacy} onChange={(e) => { setAgreeTerms(e.target.checked); setAgreePrivacy(e.target.checked); }} /><span><b>모두 동의</b></span></label>
          <label className="check small"><input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} /><span>(필수) 만 14세 이상이며 <Link className="link" to="/legal/terms" target="_blank">이용약관</Link>에 동의해요</span></label>
          <label className="check small"><input type="checkbox" checked={agreePrivacy} onChange={(e) => setAgreePrivacy(e.target.checked)} /><span>(필수) <Link className="link" to="/legal/privacy" target="_blank">개인정보 수집·이용</Link>에 동의해요</span></label>
        </div>
        <ErrorBox error={err} />
        <button className="btn primary lg" disabled={busy || !info || !agreeTerms || !agreePrivacy}>가입 완료</button>
        <p className="small muted" style={{ textAlign: "center" }}>
          <Link className="link" to="/login">로그인 화면으로 돌아가기</Link>
        </p>
      </form>
    </main>
  );
}
