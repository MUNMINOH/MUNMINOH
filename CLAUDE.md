# CLAUDE.md

이 저장소에서 일할 때 항상 지키는 규칙입니다. 자세한 구조와 데이터 출처는 `magazine/README.md`와 `README.md`에 있습니다.

## 저장소 구성

- `magazine/`: CADENCE(빌딩러너가 만드는 서울 빌딩·상업용 부동산 데이터 매거진). `cadence.bldgrunner.com`
  - `index.html` 한 파일이 화면 전체, `scripts/fetch_live.py`가 공개 API에서 `data/live.json`을 모으고, `scripts/build_site.py`가 페이지별 주소·SEO 본문·sitemap·공유 이미지를 `_site/`로 만듭니다.
  - 건물주 가이드 기준은 `content/guide.json`, 기관별 분기 지표는 `content/market.json`에서만 고칩니다.
- `make_short.py`: 주제 하나로 세로 쇼츠(대본 → edge-tts 음성 → 자막 → mp4)를 만드는 스크립트.
- `workers/cadence-inquiry/`: 의뢰서 접수(노션 저장), 지번 조회(`/parcel`), 3시간마다 배포를 깨우는 Cloudflare Worker.
- 기본 브랜치는 `claude/pensive-ptolemy-ycux69`이고, 여기에 `magazine/`이 바뀌어 올라오면 바로 배포됩니다.

## 독자

CADENCE의 독자는 건물주, 예비 건물주, 매수·매도를 검토하는 사람입니다. 화면과 기능은 "이 사람이 처음 궁금한 것"부터 보여 줍니다.
CADENCE는 매물 광고, 감정평가, 투자 권유, 세무 자문을 하지 않습니다. 문구가 그렇게 읽히지 않게 씁니다.

## 콘텐츠 원칙 (가장 중요)

- **지어낸 숫자나 기사를 싣지 않습니다.** 화면의 모든 숫자는 수집한 원자료나 계산 결과에서 나오고, 출처와 기준일을 함께 표시합니다. 예시·일러스트에도 임의 수치를 넣지 않습니다.
- 분기 시장 지표(`market.json`)는 기사 2곳 이상에서 같은 값으로 확인한 것만 넣고 출처 링크를 답니다.
- 법령·세율 기준(`guide.json`, 건물주 캘린더)은 근거 법령과 확인일을 붙입니다. 바꿀 때는 법제처 원문이나 국세청·서울시 공식 안내로 다시 확인하고 확인일을 고칩니다. 세법은 매년 1월에 다시 확인합니다.
- 뉴스는 제목·출처·날짜·원문 링크만 저장하고 본문은 옮기지 않습니다. 칼럼도 블로그 본문 전체를 옮기지 않습니다.
- 신고 기한이 남은 최근 두 달 실거래는 "잠정치"로 표시합니다.

## 데이터 수집 안전장치

- 수집이 실패하면 지난 데이터를 유지하고, 사이트는 공개된 마지막 데이터로라도 배포합니다.
- API 오류 응답을 "0건"으로 읽지 않습니다. 새로 받은 양이 지난번보다 크게 줄면 응답 이상으로 보고 지난 자료를 지킵니다.
- 수집 스크립트를 바꾸면 `magazine-data-check` 워크플로 로그로 실제 응답을 확인합니다.

## 함께 고쳐야 하는 짝

- `OWNER_CAL`: `magazine/index.html`과 `magazine/scripts/build_site.py`
- `AREA_ALIAS`(지명 목록): `magazine/index.html`과 `magazine/scripts/build_site.py`
- 화면·주소·데이터 출처를 바꾸면 `magazine/README.md`의 해당 표와 설명도 고칩니다.

## 비밀값

- API 키·토큰은 저장소, 로그, 커밋 메시지에 넣지 않습니다. GitHub Actions secrets와 Cloudflare Worker secret에만 둡니다. 점검 스크립트(`diag_*.py`)는 키를 출력하지 않습니다.
- Worker를 다시 올릴 때는 `keep_bindings: ["secret_text"]`를 넣어 기존 secret이 지워지지 않게 합니다.
- `INDEXNOW_KEY`, 검색엔진 확인 코드, GA4 ID는 원래 공개되는 값입니다.

## 바꾼 뒤 확인

- `python magazine/scripts/build_site.py`로 `_site/`가 오류 없이 만들어지는지 봅니다.
- 화면을 바꾸면 휴대폰 폭(375px 안팎)과 데스크톱에서 넘침·겹침이 없는지 스크린샷으로 확인합니다. 방문자 대부분이 휴대폰입니다.
- 쇼츠 스크립트를 바꾸면 `--tts silent`로 빠르게 한 편 만들어 봅니다.

## 글쓰기

- 사이트와 README 문구는 짧고 쉬운 한국어 합니다체로 씁니다. 업계 용어는 처음 나올 때 풀어 씁니다.
- 커밋 제목은 영어 한 줄로 무엇을 바꿨는지 쓰고, 본문에 바뀐 점을 항목으로 적습니다.

## 쇼츠 생성기

- 사용자는 Windows PowerShell에서 실행합니다. 설명과 예시 명령은 Windows 기준으로 씁니다.
- API 키 없이도 `--script`로 만들 수 있는 경로와 무료 도구(edge-tts, imageio-ffmpeg) 우선 원칙을 유지합니다.

## AI 팀

`.claude/agents/`에 역할별 팀원이 있습니다. 메인 세션이 팀장으로 일을 나눠 맡기고 결과를 모아 보고합니다.

| 팀원 | 맡는 일 | 부르는 때 |
|---|---|---|
| `data-checker` | live.json·실행 기록 점검 (보고만) | 매일 점검, 배포 뒤, 데이터가 이상할 때 |
| `fact-checker` | 숫자·세율·법령을 원문과 대조 (보고만) | 가이드·리포트·문구에 숫자나 법령이 들어갈 때 |
| `copy-editor` | 독자용 문구 쓰기·다듬기 | 새 화면·리포트 문구, 어려운 문구 고칠 때 |
| `site-qa` | 빌드 후 휴대폰·데스크톱 스크린샷 검수 (보고만) | 화면이나 `build_site.py`를 바꾼 뒤 합치기 전 |
| `shorts-producer` | 쇼츠 대본과 영상 제작 | 쇼츠 요청 |

- 화면을 바꾸는 작업은 개발 → `copy-editor` → `fact-checker`(숫자가 있으면) → `site-qa` 순서로 확인한 뒤 PR을 올립니다.
- 서로 관계없는 점검은 동시에 맡깁니다.

## 스킬과 규칙을 두는 곳

- 이 저장소에서만 지키는 규칙은 이 파일에 적습니다.
- 저장소와 상관없이 쓰는 부동산 실무 스킬(매물 자료, 시세 조사, 번역 등)은 claude.ai 계정 스킬로 둡니다.
