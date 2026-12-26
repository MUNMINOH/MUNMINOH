# MUNMINOH 프로젝트 모음

이 저장소에는 서로 관계없는 프로젝트 일곱 개가 폴더별로 들어 있습니다. 쓰려는 프로젝트의 폴더 안 README 를 보세요.

| 프로젝트 | 폴더 | 무엇 | 시작하기 |
|---|---|---|---|
| **스마트스토어 구매대행 자동화** | [`shop/`](shop/README.md) | 라이징 상품 소싱, 상품명·옵션 정리, 상세페이지 기획, 지재권 검수, CS 답변, 판매가 계산, 대량 등록 엑셀, 주문 → 발주, 판매 성과 현황판 | [shop/README.md](shop/README.md) · 할 일 보드 `shop/todo.html` |
| **쇼츠 자동 생성기** | [`shorts/`](shorts/README.md) | 주제 하나로 대본 → 음성 → 자막 → 세로 쇼츠 영상(mp4) | [shorts/README.md](shorts/README.md) |
| **부동판 (가칭) 부동산 업계 플랫폼** | [`budongpan/`](budongpan/README.md) | 데이터 지도·매물 광고·업계 익명 라운지·구인구직 웹 서비스 (Cloudflare Worker + D1) | [budongpan/README.md](budongpan/README.md) |
| **교적노트 (가칭) 교회 교적 서비스** | [`church/`](church/README.md) | 교적·권한·엑셀 가져오기·접속 기록 웹 서비스 (Cloudflare Worker + D1), 기획은 PRD.md | [church/README.md](church/README.md) |
| **레벨업 코리안 (가칭) TOPIK 대비 웹앱** | [`topik/`](topik/README.md) | 베트남 TOPIK 준비생용 퀴즈·연습문제·3개월 패스, 틱톡 크리에이터 코드별 퍼널 (Cloudflare Worker + D1), 6주 실험판 | [topik/README.md](topik/README.md) |
| **차 없이 (가칭) 뚜벅이 당일치기** | [`noride/`](noride/README.md) | 예산으로 찾는 버스·기차 당일치기 지도와 다녀온 이야기 커뮤니티 (Cloudflare Worker + D1), 시간표 매주 자동 갱신 | [noride/README.md](noride/README.md) |
| **CADENCE 상업용 부동산 매거진** | [`magazine/`](magazine/README.md), [`workers/cadence-inquiry/`](workers/cadence-inquiry/README.md) | cadence.bldgrunner.com 사이트와 의뢰서 접수용 Cloudflare Worker | [magazine/README.md](magazine/README.md) |

## 폴더 구조

```
topik/                   레벨업 코리안(가칭) TOPIK 대비 웹앱 (화면 public/, 서버 worker/, 문항·문구 content/)
noride/                  차 없이(가칭) 당일치기 지도와 커뮤니티 (화면 public/, 서버 worker/, 시간표 scripts/)
church/                  교적노트(가칭) 웹 서비스 (화면 src/, 서버 worker/, DB migrations/, 기획 PRD.md)
budongpan/               부동판 웹 서비스 (화면 src/, 서버 worker/, DB migrations/)
shop/                    스마트스토어 구매대행 자동화
  shop.py                  모든 명령 (source, listing, check, cs, price, export, orders, report, dashboard …)
  settings.json            환율·배송비·수수료·부가세 방식·월 목표
  brand.md                 내 스토어 정책과 말투
  todo.html                직접 할 일 보드 (더블클릭)
  runs/2026-11-30/         첫 실행 결과와 현황판
shorts/                  쇼츠 자동 생성기
  make_short.py
  examples/
magazine/                CADENCE 매거진 사이트 (GitHub Actions 로 자동 배포)
workers/cadence-inquiry/ CADENCE 의뢰서 접수 Worker (magazine 의 일부)
.github/workflows/       CADENCE 매거진 배포·데이터 점검, 부동판 빌드 점검 (GitHub 규칙상 맨 위에 있어야 함)
```

## 받는 법

GitHub 에서 `Code → Download ZIP` 으로 저장소 전체를 받은 뒤, 쓰려는 프로젝트 폴더의 README 를 따라 하세요.
각 프로젝트는 필요한 패키지 목록(`requirements.txt`)을 자기 폴더에 따로 갖고 있습니다.

결과물이 만들어지는 `output/` 폴더(주문·발주 엑셀처럼 개인정보가 든 파일 포함)는 GitHub 에 올라가지 않습니다.
