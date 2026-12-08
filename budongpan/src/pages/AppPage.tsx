import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { PushNudge } from "../components/PushNudge";
import { Icon, useToast } from "../components/ui";
import { isAndroid, isIOS, isStandalone, useInstallPrompt } from "../pwa";

// 앱 안내: 정식 앱은 출시 예정. 그 전까지는 홈 화면에 추가(PWA)하면 바로 열고 댓글 알림을 받아요.
// Play 스토어 주소(ANDROID_APP_URL)를 넣으면 안드로이드에서 받기 버튼이 보여요.
export default function AppPage() {
  const { me, config } = useAuth();
  const { canPrompt, install } = useInstallPrompt();
  const toast = useToast();
  const standalone = isStandalone();
  const ios = isIOS();
  const android = isAndroid();
  const playUrl = config?.androidAppUrl;
  return (
    <main className="page narrow app-page">
      <section className="app-hero">
        <img src="/icons/icon-192.png" alt="" width={72} height={72} />
        <h1>부동판 앱, 출시 예정이에요</h1>
        <p>정식 앱은 준비하고 있어요. 그 전에도 홈 화면에 추가하면 아이콘으로 바로 열고, 내 글에 댓글이 달리면 휴대폰 알림으로 받을 수 있어요.</p>
        {standalone ? (
          <div className="app-done"><Icon name="check" size={18} /> 지금 홈 화면에서 쓰고 있어요</div>
        ) : canPrompt ? (
          <button className="btn primary lg" onClick={async () => toast((await install()) ? "홈 화면에 추가했어요" : "다음에 언제든 추가할 수 있어요")}>
            <Icon name="download" size={18} /> 홈 화면에 추가
          </button>
        ) : playUrl && android ? (
          <a className="btn primary lg" href={playUrl}>Play 스토어에서 받기</a>
        ) : null}
      </section>

      <ul className="app-benefits">
        <li><Icon name="bell" size={18} /><span><b>댓글·채택 알림</b>내 글에 댓글이 달리거나 내 답이 채택되면 바로 알려 드려요</span></li>
        <li><Icon name="home" size={18} /><span><b>한 번에 열기</b>주소를 칠 필요 없이 홈 화면 아이콘으로</span></li>
        <li><Icon name="shield" size={18} /><span><b>익명은 그대로</b>홈 화면에서 열어도 업종·연차나 고른 역할로만 보여요</span></li>
      </ul>

      {!standalone && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>{ios ? "아이폰에서 추가하기" : android ? "안드로이드에서 추가하기" : "휴대폰에서 추가하기"}</h2>
          {(ios || !android) && (
            <ol className="app-steps">
              <li><b>사파리</b>로 budongpan.com 을 열어요 (카카오톡 안 브라우저에서는 오른쪽 아래 메뉴 → 다른 브라우저로 열기)</li>
              <li>아래쪽 <b>공유 버튼</b>(네모에 위 화살표)을 눌러요</li>
              <li><b>홈 화면에 추가</b> → 오른쪽 위 <b>추가</b></li>
              <li>홈 화면의 부동판 아이콘으로 열고, 내 정보에서 <b>알림 받기</b>를 눌러요 (iOS 16.4 이상)</li>
            </ol>
          )}
          {(android || !ios) && (
            <ol className="app-steps">
              <li><b>크롬</b>으로 budongpan.com 을 열어요</li>
              <li>오른쪽 위 <b>⋮ 메뉴</b> → <b>앱 설치</b> 또는 <b>홈 화면에 추가</b></li>
              <li>홈 화면의 부동판 아이콘으로 열고, 알림을 허용해요</li>
            </ol>
          )}
        </section>
      )}

      {me ? <PushNudge text="댓글·채택 알림 받기" /> : <p className="small muted">알림은 <Link className="link" to="/signup">가입</Link>한 뒤에 켤 수 있어요.</p>}
    </main>
  );
}
