import { useState } from "react";
import { APP_NAME, FREE_MEMBER_LIMIT } from "../../shared/constants";
import { api } from "../api";

export default function Login({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [f, setF] = useState({ churchName: "", name: "", email: "", password: "", agreeTerms: false, agreePrivacy: false });
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      if (mode === "login") await api.post("/auth/login", { email: f.email, password: f.password });
      else await api.post("/auth/signup", f);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>{APP_NAME}</h1>
      <p className="muted">{mode === "login" ? "교회 교적 관리" : `교회 가입 · 성도 ${FREE_MEMBER_LIMIT}명 이하 교회는 무료`}</p>
      {mode === "signup" && (
        <>
          <label>교회 이름<input value={f.churchName} onChange={set("churchName")} required /></label>
          <label>관리자 이름<input value={f.name} onChange={set("name")} required /></label>
        </>
      )}
      <label>이메일<input type="email" value={f.email} onChange={set("email")} autoComplete="username" required /></label>
      <label>비밀번호<input type="password" value={f.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required /></label>
      {mode === "signup" && (
        // shortcut: 약관·처리방침 문서는 아직 없음. 정식 출시 전에 검수 담당이 쓴 문서로 연결합니다.
        <>
          <label className="check"><input type="checkbox" checked={f.agreeTerms} onChange={set("agreeTerms")} required /> 이용약관에 동의합니다 (필수)</label>
          <label className="check"><input type="checkbox" checked={f.agreePrivacy} onChange={set("agreePrivacy")} required /> 개인정보 처리방침에 동의합니다 (필수)</label>
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      <button className="primary">{mode === "login" ? "로그인" : "가입하기"}</button>
      <button type="button" className="link" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
        {mode === "login" ? "처음이신가요? 교회 가입" : "이미 가입했어요. 로그인"}
      </button>
    </form>
  );
}
