# 부동판 홍보 콘텐츠 (스레드·인스타·유튜브 쇼츠)

방향(대표 결정 2026-12-08): 커뮤니티 성격을 앞세웁니다. "건물주와 업계 사람이 이름 없이 이야기하는 곳"이 먼저 보이게, 원고 대부분은 질문을 던지고 부동판 게시판으로 넘기는 글로 씁니다. 데이터 글은 3분의 1 아래로 대화거리로만 쓰고, 매물·요금 안내는 2주에 한 번 이하로 짧게 합니다.

| 파일 | 내용 |
|---|---|
| `plan.md` | 채널별 운영 안내: 프로필 문구, 2주 게시 일정, 매일 루틴, 성과 보는 법 |
| `content.json` | 원고: 스레드 글, 인스타 카드뉴스, 쇼츠 대본 |
| `threads.md` | 스레드 원고를 날짜순으로 복사하기 좋게 뽑은 것 (`make_sheet.py` 로 만듦) |
| `data-digest.md` | 원고에 쓴 숫자의 출처 (CADENCE 수집 실데이터 요약) |
| `render.mjs` | 원고 → 카드뉴스 PNG(1080x1350), 쇼츠 장면 배경 PNG(1080x1920). 카드 종류: `cover` `q`(질문 카드) `stat` `list` `cta` |
| `make_shorts.py` | 장면 배경 + 대본 → 쇼츠 영상(mp4). `shorts/make_short.py` 를 씀 |
| `fonts/` | LINE Seed Sans KR (SIL OFL 1.1) |

## 만들기

```bash
NODE_PATH=/usr/local/lib/node_modules_global node budongpan/marketing/render.mjs   # 전역 playwright 를 쓸 때
CA_BUNDLE=/root/.ccr/ca-bundle.crt python3 budongpan/marketing/make_shorts.py      # 프록시 인증서가 필요할 때
python3 budongpan/marketing/make_sheet.py
```

결과는 `budongpan/marketing/out/` 에 생겨요 (저장소에는 올리지 않음).
- `out/c01/01.png …`, `caption.txt`: 인스타 카드뉴스와 본문
- `out/s01/s01.mp4`, `upload.txt`: 쇼츠 영상과 유튜브·릴스 업로드 문구

## 원칙

- 숫자는 `data-digest.md` 에 있는 출처 있는 것만 쓰고, 카드·영상에 출처를 적어요.
- 회원 수·후기·활동량을 지어내지 않아요. 없는 게시글을 인용하지 않고, 질문을 던지는 형식으로 써요. 운영자가 올리는 글은 '부동판 운영팀' 이름으로만 써요.
- 다른 회사·유명인 이름, "업계 플랫폼", 최초·유일·1위 같은 표현을 쓰지 않아요.
- 법률·세금이 얽힌 글에는 "판단은 전문가에게 확인" 한 줄을 둬요. 대표는 공인중개사가 아니라서 중개·투자 조언이나 개인 경험담을 쓰지 않아요.
- 링크는 원고가 가리키는 게시판으로 바로 가게 하고(예: `/lounge/owners?from=threads&c=t05`), 가입 경로 표시를 붙여 운영 화면의 가입 경로 표에서 원고별 성과를 봐요. 인스타는 운영 화면 링크 버튼과 같은 `from=insta` 를 써요.
- 매물·거래 문의에는 부동판이 중개를 하지 않는다고 안내하고, 특정 중개사무소로 연결하지 않아요.
- 게시는 대표가 해요.
