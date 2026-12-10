import { useAuth } from "../auth";
import { detectInApp, externalUrl } from "../inapp";

// 인스타·스레드·카카오톡 같은 앱 안 브라우저로 들어왔을 때 가입·로그인 화면 위에 띄우는 안내
export function InAppNotice() {
  const { config } = useAuth();
  const inApp = detectInApp();
  if (!inApp) return null;
  const ways = config?.kakaoLogin ? "카카오·이메일" : "이메일";
  const url = externalUrl(inApp);
  return (
    <div className="notice small inapp-notice" role="note">
      <b>앱 안 브라우저로 열려 있어요.</b> 구글 로그인은 여기서 되지 않아요. {ways}로 가입하거나, 외부 브라우저에서 열어 주세요.
      {url ? (
        <a className="btn sm" href={url}>외부 브라우저로 열기</a>
      ) : (
        <span className="tiny muted">{inApp.ios ? "오른쪽 위·아래의 ··· 메뉴에서 'Safari로 열기'를 눌러 주세요." : "메뉴에서 '다른 브라우저로 열기'를 눌러 주세요."}</span>
      )}
    </div>
  );
}
