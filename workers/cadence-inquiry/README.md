# cadence-inquiry (Cloudflare Worker)

CADENCE 사이트의 매도·매수 의뢰서를 받아 노션 데이터베이스 "CADENCE 매도·매수 의뢰"에 한 줄씩 저장합니다.
메일 알림(FormSubmit)은 사이트에서 따로 보내므로, 이 Worker가 멈춰도 메일은 계속 옵니다.

- 주소: `https://api.bldgrunner.com/inquiry` (POST, JSON)
- 허용 출처: `https://cadence.bldgrunner.com`, `https://munminoh.github.io`
- 환경 변수
  - `NOTION_DB`: 노션 데이터베이스 ID (일반 변수)
  - `NOTION_TOKEN`: 노션 통합(Internal integration) 시크릿. Cloudflare 대시보드 → Workers & Pages → cadence-inquiry → Settings → Variables and Secrets에 **Secret**으로 저장합니다. 저장소에는 넣지 않습니다.
- 노션 데이터베이스는 해당 통합에 연결(⋯ → Connections)돼 있어야 합니다.

## 배포 상태

- 스크립트 이름 `cadence-inquiry`, 라우트 `api.bldgrunner.com/*`, DNS `api` (Proxied, 자리 표시용 A 레코드)
- 다시 올릴 때는 Cloudflare API의 Workers 스크립트 업로드(`PUT /accounts/{account}/workers/scripts/cadence-inquiry`)에
  `keep_bindings: ["secret_text"]`를 넣어 `NOTION_TOKEN`이 지워지지 않게 합니다.
- `NOTION_TOKEN`이 없으면 `503 not_configured`를 돌려주고, 사이트는 메일(FormSubmit)만으로 접수를 계속합니다.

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
