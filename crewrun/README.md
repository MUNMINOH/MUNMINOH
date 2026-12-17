# GSC — 관악송파러닝크루 전용 앱 (MVP)

러닝크루 PRD(v1.0, 2026-12-10) Phase 1 MVP를 GSC 전용으로 만든 것입니다. 2026-12-17부터 **휴대폰 홈 화면에 설치하는 독립 앱**(Cloudflare Worker, PWA + 웹 푸시)입니다.

- 앱: https://gsc.alsdh1127.workers.dev (카카오 로그인. 처음 로그인한 사람이 크루장)
- 예전 Claude 아티팩트판: https://claude.ai/artifact/Ff1qjaehsrvTwbB8QB6FuJ (같은 `public/index.html` 이 Claude 앱 안에서는 Claude DB 를 씀. 더 고치지 않음)

## 구조

| 파일 | 하는 일 |
|---|---|
| `public/index.html` | 화면 전체. Claude 앱 밖이면 `/api/*` 를 쓰는 `httpDb()`(20초마다·저장 직후 전체 다시 받기) |
| `public/logic.js` | 계산 규칙(PRD 7.3). 화면과 서버가 같이 씀 |
| `public/races.json` | 2027 전국 로드 대회 일정 |
| `public/sw.js`, `manifest.webmanifest`, `icon-*.png` | 홈 화면 설치·푸시 알림 |
| `scripts/embed.mjs` | 배포·로컬 실행 때 public/ 를 `worker/static.gen.ts` 로 넣음(저장소에 안 올림) |
| `worker/main.ts` | 입구. `/api/*` 와 크론을 Durable Object `Store`(SQLite) 하나로 보냄 |
| `worker/index.ts` | 로그인(카카오), 읽기·쓰기 규칙, 운영진 지정, 푸시 등록, 매일 08:07 푸시 |
| `worker/push.ts` | 웹 푸시 암호화(부동판 `budongpan/worker/lib/push.ts` 복사본) |

- 테스트: `node crewrun/logic.test.cjs`, `cd crewrun && node worker.test.mjs`
- 로컬 실행: `cd crewrun && printf 'DEV_MODE="1"\n' > .dev.vars && npx wrangler dev` → 로그인 화면의 '개발용' 버튼
- 배포: `cd crewrun && npx wrangler deploy` (빌드 때 `scripts/embed.mjs` 가 public/ 파일을 Worker 코드에 넣음. D1·KV·정적 업로드 없음, Durable Object 만 씀). 이 작업 환경에서는 `CLOUDFLARE_API_TOKEN=아무값 CLOUDFLARE_ACCOUNT_ID=a7c9597fb777b65bc1b6289a12cbb32f` 를 붙이면 연결된 Cloudflare 계정으로 올라감
- 시크릿(대표가 Cloudflare 대시보드 → Workers → gsc → 설정 → 변수에서 넣음): `KAKAO_REST_KEY`, 카카오에서 켰다면 `KAKAO_CLIENT_SECRET`. 운영에 `DEV_MODE` 를 넣지 않는다.
- 카카오 개발자 콘솔: 플랫폼 Web 사이트 도메인 `https://gsc.alsdh1127.workers.dev`, Redirect URI `https://gsc.alsdh1127.workers.dev/api/auth/kakao/callback`

## 권한

| 크루 역할 | 정하는 법 | 할 수 있는 것 |
|---|---|---|
| 크루장 | 처음 로그인한 사람 | 전부, 앱 시작하기, 운영진 지정·해제(운영 → 회원) |
| 운영진 | 크루장이 지정 | 런 개설·취소, 조 편성, 출석 명단, 회원 승인·등급, 회비·정산, 설정, 감사 기록 |
| 크루원 | 카카오 로그인 → 온보딩 → 운영진 승인 | 투표·조 선택·코드 출석·기록·번개런(정회원부터)·입금/송금 알림 |

서버가 막는 것: 크루원은 자기 회원 문서·자기 번개런·자기 연락처만 쓴다. 휴대폰 뒷 4자리·응급 연락처(`priv/`)는 운영진과 본인만, 감사 기록(`audit/`)은 운영진만 읽는다. 승인 전에는 크루 정보·런 일정·자기 문서만 보인다. 새 크루는 '가입 자동 승인'이 꺼진 채로 시작한다(링크만 알면 누구나 로그인할 수 있으므로).

## 푸시 알림

홈 화면에 추가한 앱에서 '휴대폰 알림 켜기'를 누르면 받는다(아이폰은 iOS 16.4 이상, 홈 화면 앱에서만).
- 운영진이 정기런을 열면: 모든 크루원에게 "런 투표가 열렸어요"
- 매일 08:07: 다음 24시간 안에 마감되는 런 투표(안 한 사람만), 관심 대회 접수 시작·마감 3일 전부터, 접수한·단체 대회 7일 전부터

## 들어간 것 (PRD P0 중심)

크루 만들기 · 뉴비 3단계 온보딩(기본 정보 → 목적·첫 참석 약속 → 안전·개인정보·촬영 동의) · 가입 승인/자동 승인 · 홈 배번호 카드(D-day, 1탭 참석/불참/미정) · 정원·대기 순번·자동 승격 · 페이스 조 선택(예상 완주 시간) · 런 캘린더 · 번개런 · 현장 4자리 코드 출석(10분마다 바뀜)과 운영진 명단 체크 · 지각/노쇼/지각 취소 자동 집계 · 거리 기록(이상 기록은 운영진 확인 전 랭킹 제외) · 랭킹(출석/거리/연속) · 배지 · 회비(입금 알림 → 확인) · 뒤풀이 1/N 정산 · 알림함(상태에서 계산) · 운영 대시보드(할 일 3개) · 런 템플릿·4주 초안 · 카톡 공지/변경/취소/리마인드 문구 복사 · 조 이동·페이서/스위퍼 지정·조 확정 · 휴회·탈퇴·익명화 · CSV 복사 · 감사 기록.

## 대회 일정·알림 (2026-12-17 추가)

- `races.json` 에 전국 로드 대회(풀·하프·10K·5K, 트레일·울트라 제외)를 모은다. 형식: `{"asOf":"YYYY-MM-DD","races":[{id,name,date,sido,place,courses,regOpen,regClose,url,tentative,src}]}`. 모르는 접수일은 null, 추정 금지.
- 크루원이 대회에 **관심**/**접수했어요**를 누르면 홈 알림에 뜬다: 접수 시작 3일 전부터, 마감 3일 전부터(관심), 대회 7일 전부터(접수함). 운영진이 **크루 단체**로 지정한 대회는 전원에게 뜬다. "이번 주 접수 시작하는 대회"도 모두에게 뜬다.
- 운영진은 대회 탭에서 대회 추가·수정·숨기기를 할 수 있다(DB `races/`, races.json 보다 우선).
- 같은 알림이 휴대폰 푸시로도 간다(위 '푸시 알림').

## 클릭 프로토타입 (2026-12-17)
- `node scripts/proto.mjs` → `proto/gsc-prototype.html`(커밋 안 함). 화면은 `public/` 그대로, 서버는 `proto/mock.js` 가 브라우저 메모리로 흉내 내고 예시 데이터는 `proto/seed.json`.
- 위쪽 띠에서 크루원·운영진(크루장) 보기를 고른 뒤 로그인 → 가입 3단계 → 홈부터 눌러 볼 수 있다. 크루원 보기는 가입 승인을 건너뛴다. 새로고침하면 처음으로 돌아간다. 운영 배포(`scripts/embed.mjs`)에는 `public/` 만 들어간다.

## 빠진 것 (다음 단계)

날씨·미세먼지, 위치 체크, QR, 오프라인 큐, 승격 30분 확정, 이의제기, 회비 사용 내역, 영수증 사진, 동반 게스트, 다크루.

## 알고 쓰는 한계

- 대기 순번은 각자 기기 시각 순서다. 시계를 바꾸면 앞설 수 있다.
- 다른 사람이 바꾼 내용은 최대 20초 뒤에 보인다(실시간 아님).
- 현장 코드는 신뢰 기반이다(마음먹으면 데이터에서 읽을 수 있음). 운영진 명단 체크가 최종이다.
- 앱이 닫혀 있으면 자동 마감은 다음에 열 때 계산된다(저장하지 않고 매번 계산).
