# cadence-inquiry (Cloudflare Worker)

CADENCE 사이트의 매도·매수 의뢰서를 받아 노션 데이터베이스 "CADENCE 매도·매수 의뢰"에 한 줄씩 저장합니다.
의뢰서를 받는 길은 이것 하나입니다(2026-12-23 대표 결정으로 메일 전달 FormSubmit 제거). 이 Worker가 멈추면 접수되지 않고, 화면에 카카오톡 채널로 문의하라는 안내가 나옵니다.

- 주소: `https://api.bldgrunner.com/inquiry` (POST, JSON)
- 허용 출처: `https://cadence.bldgrunner.com`, `https://munminoh.github.io`
- 환경 변수
  - `NOTION_DB`: 노션 데이터베이스 ID (일반 변수)
  - `NOTION_TOKEN`: 노션 통합(Internal integration) 시크릿. Cloudflare 대시보드 → Workers & Pages → cadence-inquiry → Settings → Variables and Secrets에 **Secret**으로 저장합니다. 저장소에는 넣지 않습니다.
- 노션 데이터베이스는 해당 통합에 연결(⋯ → Connections)돼 있어야 합니다.

## 배포 상태

- 스크립트 이름 `cadence-inquiry`, 라우트 `api.bldgrunner.com/*`, DNS `api` (Proxied, 자리 표시용 A 레코드)
- 다시 올릴 때는 Cloudflare API의 Workers 스크립트 업로드(`PUT /accounts/{account}/workers/scripts/cadence-inquiry`)에
  `keep_bindings: ["secret_text", "plain_text"]`를 넣어 `NOTION_TOKEN`과 `KAKAO_REST_KEY`가 지워지지 않게 합니다.
- `NOTION_TOKEN`이 없으면 `503 not_configured`를 돌려주고, 의뢰서는 접수되지 않습니다.

## 정기 갱신 (Cron Trigger)

GitHub Actions 예약 실행(`schedule`)은 자주 늦거나 빠집니다. 그래서 이 Worker가 3시간마다(`17 */3 * * *`, UTC)
GitHub API로 '매거진 배포' 워크플로를 실행시킵니다 (`workflow_dispatch`, `source=cron`).

- 필요한 시크릿: `GH_TOKEN`. GitHub fine-grained personal access token이며 조건은 다음과 같습니다.
  - 저장소: MUNMINOH/MUNMINOH만
  - 권한: Actions **Read and write**
  - Cloudflare 대시보드 → Workers & Pages → cadence-inquiry → Settings → Variables and Secrets에 **Secret**으로 저장합니다.
- 토큰이 없거나 만료되면 Worker 로그에 남기고 건너뜁니다. 이때는 GitHub 예약 실행만으로 갱신됩니다.
- 토큰 만료일이 다가오면 GitHub이 메일로 알려 줍니다. 새로 만들어 같은 이름으로 다시 저장하면 됩니다.

## 방문자 수 (`POST /visit`)

사이트 상단에 "오늘 방문 N · 지금 접속 N"을 보여 줍니다.

- 사이트가 브라우저마다 만든 무작위 번호(`vid`, localStorage `cadence-vid`)를 보냅니다. 이름·IP 같은 개인 정보는 저장하지 않습니다.
- Durable Object `Counter`(SQLite, 바인딩 `COUNTER`) 하나가 집계합니다.
  - 오늘 방문: 한국 날짜 기준 서로 다른 `vid` 수 (`daily` 표). 30일 지난 방문 기록은 지웁니다.
  - 지금 접속: 최근 3분 안에 신호를 보낸 `vid` 수. 사이트는 페이지를 보고 있는 동안 1분마다 신호를 보냅니다.
- 자동화 브라우저(`navigator.webdriver`)와 검색엔진 로봇·미리보기 수집기(User-Agent: bot, crawl, spider, Yeti, Daumoa, Headless 등)는 세지 않습니다. 사이트와 Worker 양쪽에서 거릅니다.
- 같은 브라우저 번호는 localStorage → 쿠키(cadence_vid) → sessionStorage 순서로 저장해, 앱 안 브라우저에서 페이지마다 새 사람으로 세지 않습니다.
- "지금 접속"은 집계값 그대로 보여 줍니다 (최소값 보정 없음). Worker를 다시 배포하면 "지금 접속"은 1분 안에 다시 채워집니다.
- 운영자 기기 제외: 아무 페이지나 `?nocount=1`을 붙여 한 번 열면 그 기기(브라우저)는 세지 않습니다. `?nocount=0`으로 해제. 상단에 "(내 기기 제외)"가 보이면 적용된 것입니다.
- 다시 올릴 때 metadata에 `bindings: [{type: "durable_object_namespace", name: "COUNTER", class_name: "Counter"}]`를 넣습니다 (마이그레이션 `v1`은 이미 적용됨).

## 지번 조회 (`GET /parcel`)

`/lookup/` 페이지에서 구·동·지번을 넣으면 그 필지의 건축물대장과 개별공시지가를 보여 줍니다.

- 요청: `/parcel?gu=강남구&dong=역삼동&bun=737&ji=0&san=0` (산 지번이면 `san=1`)
- 구·동 이름 → 법정동코드는 Worker 안의 서울 법정동 표(467개 동, `magazine/data/seoul_bdong.json`과 같음)로 바꿉니다.
- 건축물대장: 국토교통부 건축HUB `BldRgstHubService` (표제부 `getBrTitleInfo`, 총괄표제부 `getBrRecapTitleInfo`, 층별개요 `getBrFlrOulnInfo`)
  - 시크릿 `DATA_GO_KR_KEY`: 공공데이터포털 일반 인증키 (**Decoding** 키). 실거래 수집에 쓰는 키와 같습니다.
- 개별공시지가: 서울 열린데이터광장 `IndividuallyPostedLandPriceService` (올해부터 10년 전까지 연도별로 조회)
  - 시크릿 `SEOUL_KEY`: 서울 열린데이터광장 일반 인증키
  - 주소 형식: `http://openapi.seoul.go.kr:8088/{KEY}/json/IndividuallyPostedLandPriceService/1/5/{구}/{동}/{본번}/{부번}/{1 토지·2 임야}/{연도}/`
- 같은 지번은 하루 동안 Cloudflare 캐시에 둡니다 (오류가 섞인 결과는 캐시하지 않음).
- 키가 없으면 해당 부분만 `errors`에 `not_configured`로 남기고 나머지는 돌려줍니다.
- 점검용: 키 없이 `t=sample`을 붙이면 서울시 sample 키(최대 5건)로 공시지가만 확인할 수 있습니다.
- 다시 올릴 때 `keep_bindings: ["secret_text", "plain_text"]`를 넣어 시크릿이 지워지지 않게 합니다.

## 관리자 화면

- 주소: `https://api.bldgrunner.com/admin`. 공개 사이트에는 링크를 두지 않습니다.
- 들어오는 사람: 카카오 회원번호가 일반 변수 `ADMIN_KAKAO_ID`에 있는 사람(쉼표로 여러 명). 등록하지 않은 계정으로 로그인하면 등록할 번호를 화면에 보여 줍니다. 12시간 뒤 다시 로그인합니다.
- 보이는 것: 확인할 것, 방문·로그인 횟수, 노션 의뢰(목록에서는 이름·연락처를 가림), 많이 조회한 동네, 사이트 갱신 상태
- 횟수는 Durable Object `cadence`의 `ev` 표에 날짜별로만 쌓고 400일 뒤 지웁니다. 누구인지와 지번은 남기지 않습니다.
- 의뢰를 읽으려면 노션 통합에 '콘텐츠 읽기' 권한이 있어야 합니다.

## 회원 (카카오·네이버·구글 로그인, 아이디 가입)

- 켜고 끄는 곳: `.github/workflows/magazine-pages.yml`의 `MEMBER_ON`. `"0"`이면 사이트가 전부 공개됩니다.
- 켜는 순서
  1. 카카오디벨로퍼스 앱의 REST API 키를 일반 변수 `KAKAO_REST_KEY`로, 클라이언트 시크릿을 Secret `KAKAO_CLIENT_SECRET`으로 저장합니다. 동의항목은 켜지 않습니다.
  2. 카카오 로그인 리다이렉트 URI에 `https://api.bldgrunner.com/auth/kakao/callback`을 등록합니다.
  3. 이 Worker를 먼저 올립니다 (`node workers/cadence-inquiry/test_member.mjs` 통과 후).
  4. `magazine/scripts/build_site.py`의 `PRIVACY`에 책임자·메일·시행일을 채우고 `MEMBER_ON`을 `"1"`로 바꿉니다.
- 네이버를 여는 순서
  1. 네이버 개발자센터 앱의 Client ID를 일반 변수 `NAVER_CLIENT_ID`로, Client Secret을 Secret `NAVER_CLIENT_SECRET`으로 저장합니다. 이름·이메일 같은 추가 정보는 고르지 않습니다.
  2. Callback URL에 `https://api.bldgrunner.com/auth/naver/callback`을 등록합니다.
  3. `https://cadence.bldgrunner.com/?naver=1`에서만 네이버 단추가 보입니다. 앱을 만든 네이버 아이디로 로그인하며 화면을 캡처해 사전 검수를 신청합니다.
  4. 통과하면 `magazine-pages.yml`의 `NAVER_FROM`에 여는 날짜를 적습니다. 단추, 개인정보 처리방침, 자주 묻는 질문이 함께 바뀝니다.
- 구글을 여는 순서
  1. Google Cloud 콘솔에서 OAuth 클라이언트(웹 애플리케이션)를 만들고, 승인된 리디렉션 URI에 `https://api.bldgrunner.com/auth/google/callback`을 넣습니다. 범위는 `openid`만 씁니다.
  2. 클라이언트 ID를 일반 변수 `GOOGLE_CLIENT_ID`로, 보안 비밀번호를 Secret `GOOGLE_CLIENT_SECRET`으로 저장합니다.
  3. `https://cadence.bldgrunner.com/?google=1`에서만 단추가 보입니다. 확인한 뒤 `magazine-pages.yml`의 `GOOGLE_FROM`에 여는 날짜를 적습니다. 카카오톡 같은 앱 안에서 연 화면에는 구글이 로그인을 막아 단추를 숨깁니다.
- 아이디 가입: 아이디, 바꾼 비밀번호(PBKDF2), 가입일, 마지막 로그인 날짜를 Durable Object `member`의 `acct` 표에 둡니다. 비밀번호 찾기는 없습니다. 탈퇴는 개인정보 처리방침 2번의 단추로 하고, 1년 동안 로그인하지 않으면 지웁니다. 시험은 `test_admin.mjs`에 있습니다.
- 카카오·네이버·구글 로그인은 저장하는 개인정보가 없습니다. 회원번호·토큰은 버리고, 만료 시각(30일)만 서명한 쿠키를 줍니다. 서명 키는 Durable Object `member`가 처음 한 번 만듭니다.
- `/member/data`: 쌓아 온 전체 거래와 중개소 상세가 들어 있습니다. 회원은 읽기만, '매거진 배포' 워크플로는 GitHub OIDC 토큰으로 읽고 씁니다. **회원제를 켠 뒤에는 이 자료가 전체 거래의 원본**이라 Durable Object를 지우면 안 됩니다.
- 다시 끌 때는 `MEMBER_ON`만 `"0"`으로 바꿉니다. 다음 배포가 전체 자료를 여기서 받아 다시 공개합니다. 이때 처리방침과 탈퇴 단추도 사라지므로, 아이디 회원에게 알리고 `acct` 표를 비운 뒤에 끕니다.
