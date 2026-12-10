# 레벨업 코리안 (가칭) — TOPIK 대비 웹앱, 6주 실험판

베트남 TOPIK 준비생이 틱톡 크리에이터 링크로 들어와 13문항 퀴즈 → 예상 등급 → 3개월 패스(9.9달러, 1회 결제) → 연습문제로 가는 웹앱입니다. Cloudflare Worker 하나가 화면(`public/`)과 API(`worker/index.js`)를 같이 냅니다.

| 폴더 | 무엇 |
|---|---|
| `content/` | 퀴즈(`quiz.json`), 화면 문구(`copy.json`), 연습문제 60개(`practice.json`), 크리에이터 모집·정산안(`creator.md`), 결제·세무 조사와 세무사 질문지(`payments-tax.md`) |
| `public/` | 화면 (HTML·JS·CSS, 빌드 없음) |
| `worker/` | API: 내용 주기, 퀴즈 채점(정답은 서버에만), 퍼널 기록, 알림 신청, 연습문제 |
| `migrations/` | D1 표 (events·results·waitlist) |
| `scripts/` | 배포(`cf-deploy.mjs`), 현황 조회(`stats.sql`) |

- 크리에이터 포털 `/creator.html`: 크리에이터가 가입하면 코드·링크를 받고, 영상 링크와 7일 뒤 조회수를 냅니다. 정산은 Go Prep 방식(2,000뷰 이상 영상당 5달러 + 1,000뷰당 0.4달러, 영상당 500달러 상한, `worker/creators.js` 의 `PAY`). 운영자 연락처(`CONTACT_EMAIL`)가 없으면 가입이 닫혀 있습니다.
- 운영자 화면 `/admin.html`: 틱톡 링크를 열어 조회수를 확인·승인, 크리에이터별 정산표. 열쇠는 저장소 시크릿 `TOPIK_ADMIN_KEY`(대표가 직접 넣음).
- 크리에이터 링크: `https://<주소>/?ref=코드` (영문·숫자·`-_` 32자까지). 퍼널은 방문 1번당 단계별 1번만 셉니다.
- 결제: `wrangler.toml` 의 `CHECKOUT_URL` 에 결제사(Polar 등) 3개월 패스 결제 링크를 넣으면 결제 버튼이 그리로 갑니다. 비어 있으면 '결제 열리면 알림' 이메일만 받습니다.
- 아직 없는 것: 결제 후 유료 문제 열기(결제사 웹훅), 주간 학습 계획 화면. 결제 링크를 넣기 전에 만들어야 합니다.

```
npm install
npm test          # 채점·정산 계산·API 입력 검사
node tests/creators.test.mjs   # dev 서버를 띄운 뒤 크리에이터 포털 API 검사 (.dev.vars 필요)
npm run dev       # http://localhost:8789
npx wrangler d1 execute levelup --remote --file scripts/stats.sql   # 실험 현황
```
