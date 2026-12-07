# 부동판 홍보 콘텐츠 (스레드·인스타·유튜브 쇼츠)

| 파일 | 내용 |
|---|---|
| `plan.md` | 채널별 운영 안내: 프로필 문구, 2주 게시 일정, 매일 루틴, 성과 보는 법 |
| `content.json` | 원고: 스레드 글, 인스타 카드뉴스, 쇼츠 대본 |
| `threads.md` | 스레드 원고를 날짜순으로 복사하기 좋게 뽑은 것 (`make_sheet.py` 로 만듦) |
| `data-digest.md` | 원고에 쓴 숫자의 출처 (CADENCE 수집 실데이터 요약) |
| `render.mjs` | 원고 → 카드뉴스 PNG(1080x1350), 쇼츠 장면 배경 PNG(1080x1920) |
| `make_shorts.py` | 장면 배경 + 대본 → 쇼츠 영상(mp4). `shorts/make_short.py` 를 씀 |
| `fonts/` | LINE Seed Sans KR (SIL OFL 1.1) |

## 만들기

```bash
node budongpan/marketing/render.mjs
python budongpan/marketing/make_shorts.py
python3 budongpan/marketing/make_sheet.py
```

결과는 `budongpan/marketing/out/` 에 생겨요 (저장소에는 올리지 않음).
- `out/c01/01.png …`, `caption.txt`: 인스타 카드뉴스와 본문
- `out/s01/s01.mp4`, `upload.txt`: 쇼츠 영상과 유튜브·릴스 업로드 문구

## 원칙

- 숫자는 `data-digest.md` 에 있는 출처 있는 것만 쓰고, 카드·영상에 출처를 적어요.
- 회원 수·후기·활동량을 지어내지 않아요. 다른 회사·유명인 이름을 쓰지 않아요.
- 링크에는 가입 경로 표시(`?from=threads&c=t01` 등)를 붙여서, 운영 화면의 가입 경로 표에서 원고별 성과를 봐요.
- 게시는 대표가 해요.
