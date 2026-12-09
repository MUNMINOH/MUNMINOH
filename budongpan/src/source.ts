import { refHost } from "../shared/source";

// 처음 들어온 경로를 기억해요 (가입 경로 통계용, 자세한 설명은 shared/source.ts).
// 광고 링크 값(?from=)이 있으면 그걸, 없으면 들어온 사이트 도메인만 남겨요. 주소 전체는 남기지 않아요.
const KEY = "bp_src";
const KEEP_MS = 30 * 24 * 3600 * 1000;
// 로그인하러 다녀온 사이트는 경로가 아니에요
const SKIP_REF = /(^|\.)(budongpan\.com|kauth\.kakao\.com|accounts\.kakao\.com|logins\.daum\.net|accounts\.google\.com|workers\.dev)$/;
const PARAMS = ["from", "c", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"];

type Saved = { s?: string; c?: string; r?: string; t: number };

function read(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null") as Saved | null;
    return v && Date.now() - v.t < KEEP_MS ? v : null;
  } catch {
    return null;
  }
}

export function captureSource() {
  try {
    const url = new URL(location.href);
    const s = (url.searchParams.get("from") || url.searchParams.get("utm_source") || "").slice(0, 40);
    const c = (url.searchParams.get("c") || url.searchParams.get("utm_campaign") || "").slice(0, 60);
    let r = "";
    if (document.referrer) {
      const h = refHost(new URL(document.referrer).hostname);
      if (h && h !== location.hostname && !SKIP_REF.test(h)) r = h;
    }
    // 주소창은 깔끔하게: 경로 표시값은 지워서, 이 주소를 다시 공유해도 따라가지 않게 해요
    if (PARAMS.some((p) => url.searchParams.has(p))) {
      PARAMS.forEach((p) => url.searchParams.delete(p));
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    if (!s && !r) return;
    const old = read();
    // 처음 들어온 경로가 우선이에요. 다만 예전 기록에 링크 값이 없고 이번엔 있으면 바꿔요.
    if (old && (old.s || !s)) return;
    localStorage.setItem(KEY, JSON.stringify({ s: s || undefined, c: c || undefined, r: r || undefined, t: Date.now() }));
  } catch {
    /* 저장소를 못 쓰면 기록하지 않아요 */
  }
}

// 가입할 때 한 번 보내고 지워요
export function signupSource() {
  const v = read();
  return v ? { s: v.s, c: v.c, r: v.r } : undefined;
}
export function clearSource() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 무시 */
  }
}

// 앱 안 브라우저에서 외부 브라우저로 옮길 때, 들어온 경로가 끊기지 않게 주소에 다시 붙여요
export function sourceQuery(): string {
  const v = read();
  if (!v?.s) return "";
  const q = new URLSearchParams({ from: v.s });
  if (v.c) q.set("c", v.c);
  return q.toString();
}
