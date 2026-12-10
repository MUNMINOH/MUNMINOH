import { sourceQuery } from "./source";

// 인스타그램·스레드·카카오톡·페이스북·네이버 앱 안에서 열린 브라우저(웹뷰)인지 알아봐요.
// 구글은 앱 안 브라우저에서 로그인을 막아서(403 disallowed_useragent), 이때는 외부 브라우저로 안내해요.
export type InApp = { app: "kakao" | "instagram" | "threads" | "facebook" | "naver" | "line" | "webview"; ios: boolean; android: boolean } | null;

export function detectInApp(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): InApp {
  const ios = /iPhone|iPad|iPod/i.test(ua);
  const android = /Android/i.test(ua);
  const app = /KAKAOTALK/i.test(ua)
    ? "kakao"
    : /Barcelona|Threads/i.test(ua)
      ? "threads"
      : /Instagram/i.test(ua)
        ? "instagram"
        : /FBAN|FBAV|FB_IAB/i.test(ua)
          ? "facebook"
          : /NAVER\(inapp|NAVER\//i.test(ua)
            ? "naver"
            : /\bLine\//i.test(ua)
              ? "line"
              : android && /; wv\)/.test(ua)
                ? "webview"
                : null;
  return app ? { app, ios, android } : null;
}

// 지금 화면을 외부 브라우저로 여는 주소 (안 되는 곳이면 null → 메뉴에서 직접 열도록 안내)
export function externalUrl(inApp: InApp, href = location.href): string | null {
  if (!inApp) return null;
  const u = new URL(href);
  const q = sourceQuery();
  if (q && !u.searchParams.has("from")) for (const [k, v] of new URLSearchParams(q)) u.searchParams.set(k, v);
  if (inApp.app === "kakao") return `kakaotalk://web/openExternal?url=${encodeURIComponent(u.href)}`;
  if (inApp.android) return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
  return null;
}
