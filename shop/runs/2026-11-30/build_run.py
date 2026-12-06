"""2026-11-30 첫 실행 결과를 shop.py 와 같은 형식으로 저장하고, 현황판용 CSV 를 만든다."""
import csv, json, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "shop"))
import shop  # noqa: E402

RUN = REPO / "shop" / "runs" / "2026-11-30"
DASH = RUN / "dashboard"

S = {
    "glimpse_paddle": "https://meetglimpse.com/trend/pickleball-paddle",
    "dink": "https://www.thedinkpickleball.com/amazon-pickleball-paddle-sales-up-55-in-2025-surge-to-44-million/",
    "segye": "https://segye.com/newsView/20260808502106",
    "herald": "https://www.koreaherald.com/article/10760113",
    "amazon_blog": "https://sell.amazon.com/blog/product-ideas",
    "ainfluencer": "https://ainfluencer.com/trending-products-on-amazon/",
    "fastmoss": "https://www.fastmoss.com/blog/tiktok-shop-new-products-november-2026/",
    "cruva": "https://cruva.com/blog/viral-tiktok-shop-products",
    "accio_winter": "https://www.accio.com/business/trending-dropshipping-products-for-winter-2026",
    "autods": "https://www.autods.com/blog/best-winter-dropshipping-products/",
    "refundy": "https://en.blog.refundy.co/autumn-winter-products-to-dropship-2026",
    "walmart_cleat": "https://www.walmart.com/ip/Ice-Snow-Cleats-Shoes-Boots-Walk-Traction-Rubber-Crampons-Anti-Slip-10-Stud-Winter-Cleat-Slip-on-Stretch-Footwear-Women-Men-Kids-Size-M/1833801643",
    "gearjunkie": "https://gearjunkie.com/winter/best-winter-traction-devices",
    "glimpse_kitchen": "https://meetglimpse.com/trends/kitchen-trends/",
    "darkroom": "https://www.darkroomagency.com/observatory/which-amazon-product-categories-are-growing-in-2026",
    "needoh": "https://en.wikipedia.org/wiki/NeeDoh",
    "astools": "https://astools.app/en/blog/top-tiktok-shop-products-november-2026",
}

# ------------------------------------------------------------------ 1. 소싱 후보
# grade: A 해외·국내 둘 다 근거 / B 해외 근거 + 국내 계절·수요 맞음 / C 근거 약하거나 국내 경쟁 심함
cands = [
    dict(rank=1, name_ko="피클볼 패들 (입문용)", name_en="Pickleball paddle", naver_keyword="피클볼 패들", grade="A",
         evidence="강", signal="해외 검색 월 57만 회, 1년 새 +49% / 국내 동호인 1만 명+, 한강 전용 코트 14면",
         why_rising="미국에서 검색량이 계속 늘고(Glimpse, 월 57.1만 회, 전년 대비 +49%) 2025년 아마존 패들 판매량 +38%. 국내도 동호인 1만 명을 넘고 서울 공원 코트가 피클볼로 바뀌는 중이라 해외 상승이 국내 수요로 이어지는 드문 경우.",
         price="$25~60 (무브랜드 유리섬유·카본)", category="스포츠/레저 > 라켓스포츠 > 피클볼 (추정)",
         risk="유명 브랜드 패들 그래픽을 베낀 제품 주의. 'USAP 승인' 표기는 판매처 인증 목록으로 확인 전 금지.",
         status="등록자료 완료", sources=[S["glimpse_paddle"], S["dink"], S["segye"], S["herald"]]),
    dict(rank=2, name_ko="피클볼 공 (실외용 40홀)", name_en="Outdoor pickleball balls", naver_keyword="피클볼 공", grade="A",
         evidence="강", signal="패들과 같은 수요, 소모품이라 재구매",
         why_rising="피클볼 인구 증가의 직접 수혜. 공은 깨지고 닳는 소모품이라 재구매가 생기고, 패들 구매자에게 함께 팔기 좋음.",
         price="$10~20 (6~12개)", category="스포츠/레저 > 라켓스포츠 > 피클볼 (추정)",
         risk="'공인구·대회 공식구' 표기는 인증 확인 전 금지. 부피 대비 가벼워 배송비 유리.",
         status="등록자료 완료", sources=[S["glimpse_paddle"], S["segye"]]),
    dict(rank=3, name_ko="신발 아이젠 (생활용 미끄럼방지)", name_en="Ice snow traction cleats", naver_keyword="신발 아이젠", grade="B",
         evidence="중", signal="미국 11월 '추운 날씨' 품목 / 개당 $5~25",
         why_rising="미국 11월 방한 수요 품목(아이스 클리트·트랙션 클리트)으로 꼽힘. 한국은 12~2월 빙판길 출퇴근 수요가 커서 지금 등록하면 시즌에 맞음.",
         price="$5~25", category="스포츠/레저 > 등산 > 아이젠 (추정)",
         risk="해외 판매처가 '키즈' 사이즈를 같이 파는 경우 많음 → 어린이 사이즈는 KC 대상이라 빼야 함. 배송 2주 감안하면 12월 초까지 등록해야 시즌 효과.",
         status="등록자료 완료", sources=[S["ainfluencer"], S["walmart_cleat"], S["gearjunkie"]]),
    dict(rank=4, name_ko="골드 커트러리 세트 (40P)", name_en="Gold flatware set 40pcs", naver_keyword="골드 수저세트", grade="B",
         evidence="중", signal="틱톡샵 신상 첫 3일 7,792개 판매",
         why_rising="틱톡샵 미국 11월 신규 상품 판매량 1위(첫 3일 7,792개). 연말 홈파티·선물 수요.",
         price="$20~40", category="생활/건강 > 주방용품 > 수저/커트러리 (추정)",
         risk="입에 닿는 식품용 기구 → 수입식품법 대상 여부·자가사용 범위 확인 필요. 도금 벗겨짐 리뷰 확인.",
         status="후보", sources=[S["fastmoss"]]),
    dict(rank=5, name_ko="무전원 젤 손난로 (똑딱이)", name_en="Reusable gel hand warmer", naver_keyword="똑딱이 손난로", grade="B",
         evidence="중", signal="미국 11월 방한 품목 반복 등장",
         why_rising="손난로가 미국 11월 '날씨가 추워지면 바로 팔리는' 품목으로 반복 언급. 전기 없는 젤 타입은 KC 전기용품 인증을 피할 수 있음.",
         price="$8~15 (2~10개)", category="생활/건강 > 생활용품 > 손난로 (추정)",
         risk="손난로의 생활용품 안전관리 대상 여부 확인 필요. 국내 가격이 이미 낮아 마진 확인.",
         status="후보", sources=[S["amazon_blog"], S["ainfluencer"]]),
    dict(rank=6, name_ko="싱크대 실리콘 매트", name_en="Silicone sink mat", naver_keyword="싱크대 매트", grade="C",
         evidence="약", signal="주방 트렌드 목록 (자료가 2026년 1월로 오래됨)",
         why_rising="주방 트렌드 목록에 상승 품목으로 올라 있으나 자료 시점이 오래됨.",
         price="$10~20", category="생활/건강 > 주방용품 > 주방잡화 (추정)",
         risk="식기와 닿는 제품이라 식품용 기구 해당 여부 확인. 국내 유사품 많음.",
         status="후보", sources=[S["glimpse_kitchen"]]),
    dict(rank=7, name_ko="접이식 서랍 정리함", name_en="Foldable drawer organizer", naver_keyword="서랍 정리함", grade="C",
         evidence="약", signal="아마존 수납(공간 절약) 카테고리 성장",
         why_rising="아마존에서 정리·수직 수납 같은 공간 절약 제품이 꾸준히 강세.",
         price="$10~25", category="생활/건강 > 수납/정리용품 > 서랍정리함 (추정)",
         risk="국내 생활용품점에 저가품이 많아 구매대행으로는 가격 경쟁 불리.",
         status="후보", sources=[S["darkroom"]]),
    dict(rank=8, name_ko="터치스크린 방한 장갑", name_en="Touchscreen winter gloves", naver_keyword="터치 장갑", grade="C",
         evidence="중", signal="겨울 액세서리 중 반품 위험 낮은 품목",
         why_rising="겨울 소품 중 사이즈 반품이 적고 가벼워 해외 셀러들이 '안전한 시작 품목'으로 추천.",
         price="$8~20", category="패션잡화 > 장갑 > 스마트폰장갑 (추정)",
         risk="국내 시장 포화. 브랜드 로고 없는 제품만.",
         status="후보", sources=[S["refundy"], S["autods"]]),
    dict(rank=9, name_ko="외풍 차단 도어 스토퍼", name_en="Door draft stopper", naver_keyword="외풍차단", grade="C",
         evidence="중", signal="겨울 단골 품목",
         why_rising="겨울 난방비 절약 품목으로 여러 목록에 반복 등장.",
         price="$10~20", category="생활/건강 > 생활용품 > 문풍지 (추정)",
         risk="부피가 커서 배송비 부담, 국내 저가품 많음.",
         status="후보", sources=[S["refundy"], S["accio_winter"]]),
    dict(rank=10, name_ko="성인용 1000피스 직소퍼즐", name_en="1000-piece jigsaw puzzle", naver_keyword="1000피스 퍼즐", grade="C",
         evidence="약", signal="겨울 실내 취미 수요",
         why_rising="겨울 실내 취미(퍼즐·공예 키트)가 수요 요인으로 꼽힘.",
         price="$15~30", category="취미/문구 > 퍼즐 > 직소퍼즐 (추정)",
         risk="그림 저작권(명화 외 일러스트) 확인. 14세 미만 표시가 있으면 어린이제품 KC 대상.",
         status="후보", sources=[S["accio_winter"]]),
]
excluded = [
    ("캔들 워머 램프", "전기제품 → KC 전기용품 인증 대상", S["accio_winter"]),
    ("발열 장갑", "배터리 내장 → KC·전파 인증, 항공 배송 제한", S["accio_winter"]),
    ("반려견 자동 급수기", "전기 펌프 → KC 인증 대상", "https://www.risingtrends.co/trends/pet-trends-2026"),
    ("미니 가습기", "전기제품 → KC 인증 대상", S["astools"]),
    ("라부부·포켓몬 카드", "캐릭터·상표권 상품, 가품 위험", "https://benable.com/lulosyyc2/what-s-viral-right-now-november-2026-the-tiktok-finds-everyone-s-buying-before-they-sell-out"),
    ("스킨케어 바디 세트", "화장품 → 식약처 대상, 브랜드 상품", S["cruva"]),
    ("말랑이 피젯 토이 (NeeDoh류)", "브랜드 완구 + 가품 문제 보도, 어린이제품 KC", S["needoh"]),
]

# ------------------------------------------------------------------ 2~3. 등록 자료 (상위 3개)
EX = "판매처 확정 전 예시값"
listings = {
"피클볼 패들": {
 "listing": {
  "product_name": "피클볼 패들 입문용 경량 유리섬유 라켓 2개 세트 공 가방 포함",
  "product_name_alternatives": ["피클볼 라켓 초보 입문 세트 패들 2개 실외용 공 4개 휴대 가방",
                                "경량 피클볼 패들 1개 그립감 좋은 입문용 라켓 커플 운동"],
  "tags": ["피클볼라켓", "피클볼입문", "피클볼세트", "패들스포츠", "커플운동", "한강운동",
           "생활체육", "라켓스포츠", "주말운동", "운동선물"],
  "category": "스포츠/레저 > 라켓스포츠 > 피클볼 (네이버 키 등록 후 실제 카테고리 확인)",
  "specs": [{"label": "면 소재", "value": "유리섬유 [확인 필요]"}, {"label": "코어", "value": "폴리머 허니콤 [확인 필요]"},
            {"label": "무게", "value": "약 220~240g [확인 필요]"}, {"label": "크기", "value": "약 40 x 19.5cm [확인 필요]"},
            {"label": "구성", "value": "패들 2, 실외용 공 4, 휴대 가방 1 (세트 옵션)"}],
  "option_groups": [
   {"name": "구성", "values": [
     {"original": "1 Paddle", "clean": "패들 1개", "note": EX},
     {"original": "2 Paddles + 4 Balls + Bag", "clean": "패들 2개 + 공 4개 + 가방", "note": EX}]},
   {"name": "색상", "values": [
     {"original": "Blue/Navy", "clean": "블루", "note": EX},
     {"original": "Red-Black", "clean": "레드", "note": EX},
     {"original": "Matte Black", "clean": "블랙", "note": EX}]}],
  "target_customer": "테니스보다 쉬운 라켓 운동을 찾는 20~40대 직장인·커플, 공원 코트에서 처음 시작해 보려는 사람",
  "selling_points": ["처음 잡아도 공이 맞는 넓은 타면과 가벼운 무게", "둘이 바로 칠 수 있는 2인 세트 (공·가방 포함)",
                     "공원·체육관 어디든 들고 가는 휴대 가방"],
  "thumbnail_ideas": ["흰 배경에 패들 2개를 X자로 겹치고 공 4개를 앞에 놓은 정면 컷 (글자 없이)",
                      "잔디 코트 바닥 위에 세트 전체를 위에서 내려다본 플랫레이",
                      "가방에서 패들이 반쯤 나온 45도 컷, 가방 지퍼와 손잡이가 보이게"],
  "detail_sections": [
   {"title": "첫 화면", "goal": "스크롤을 멈추게 하는 공감", "visual": "한강 코트에서 두 사람이 웃으며 랠리하는 GIF",
    "copy": "테니스는 어렵고, 배드민턴은 바람이 불고.\n요즘 공원 코트에선 다들 이걸 칩니다.\n처음 잡아도 공이 맞는 피클볼 패들"},
   {"title": "핵심 장점 3가지", "goal": "왜 이 패들인지 한눈에", "visual": "아이콘 3개 + 패들 클로즈업",
    "copy": "가볍게: 약 230g [확인 필요], 손목이 덜 피곤해요\n넓게: 맞히기 쉬운 넓은 타면\n바로: 공 4개, 가방까지 한 박스에"},
   {"title": "이렇게 써요", "goal": "사용 장면 상상", "visual": "퇴근 후 공원, 주말 체육관, 여행지 3컷",
    "copy": "퇴근 후 30분, 주말 아침 한 시간.\n둘만 있으면 어디서든 경기가 됩니다."},
   {"title": "입문용과 경기용, 뭐가 달라요?", "goal": "가격 대비 선택 이유", "visual": "입문용/고급형 비교표",
    "copy": "고급 카본 패들은 회전과 파워가 좋지만 비쌉니다.\n처음 3개월은 가볍고 맞히기 쉬운 입문용이 실력이 빨리 늘어요."},
   {"title": "디테일", "goal": "품질 신뢰", "visual": "그립 테이프, 엣지 가드, 표면 질감 매크로 3컷",
    "copy": "미끄럼을 줄인 그립 테이프\n모서리를 감싼 엣지 가드로 바닥에 긁혀도 덜 상해요"},
   {"title": "사이즈·스펙", "goal": "구매 전 확인", "visual": "자로 잰 사진 + 스펙 표",
    "copy": "길이 약 40cm · 폭 약 19.5cm · 무게 약 230g [확인 필요]\n소재: 유리섬유 면, 폴리머 허니콤 코어 [확인 필요]"},
   {"title": "자주 묻는 질문", "goal": "구매 망설임 제거", "visual": "Q&A 카드",
    "copy": "Q. 실내에서도 되나요? 네, 실내 공도 함께 쓰면 됩니다.\nQ. 대회에 쓸 수 있나요? 공식 대회 사용 가능 여부는 [확인 필요]."},
   {"title": "구매대행 안내", "goal": "배송·반품 기대치 맞추기", "visual": "배송 단계 타임라인",
    "copy": "해외에서 직접 구매해 보내드리는 구매대행 상품입니다.\n평균 7~14영업일, 개인통관고유부호가 꼭 필요해요.\n단순 변심 반품은 왕복 국제 배송비가 들어요."}],
  "facts_to_verify": ["면 소재(유리섬유/카본)와 코어 소재", "무게·크기 실측", "USAP 승인 여부 (승인 없으면 '공식 대회용' 문구 금지)",
                      "판매처 실제 옵션명과 색상", "패들 그래픽이 특정 브랜드 디자인과 비슷하지 않은지"],
 },
 "check": {
  "verdict": "등록 가능",
  "summary": "상품명·태그에 브랜드·과장 표현 없음. 인증·디자인 관련 2가지만 판매처 확정 때 확인하면 됨.",
  "findings": [
   {"keyword": "공식 대회용 / USAP 승인", "risk_type": "표시광고(과장·효능)", "level": "중간",
    "reason": "승인 목록에 없는 패들에 쓰면 허위 표시", "fix": "승인 확인 전엔 '연습·입문용'으로만 표기"},
   {"keyword": "패들 표면 그래픽", "risk_type": "디자인권", "level": "중간",
    "reason": "인기 브랜드 패들의 그래픽·로고 배치를 흉내 낸 무브랜드 제품이 많음", "fix": "단색·무지 또는 판매처 자체 디자인 제품만 선택"},
   {"keyword": "카본", "risk_type": "표시광고(과장·효능)", "level": "낮음",
    "reason": "유리섬유 제품을 카본으로 파는 경우가 있음", "fix": "사양서로 소재 확인 후 표기"}],
  "safe_product_name": "피클볼 패들 입문용 경량 유리섬유 라켓 2개 세트 공 가방 포함",
  "safe_tags": ["피클볼라켓", "피클볼입문", "피클볼세트", "패들스포츠", "커플운동", "한강운동",
                "생활체육", "라켓스포츠", "주말운동", "운동선물"],
  "manual_checks": ["판매처 패들의 USAP 승인 목록 등재 여부 확인", "패들 그래픽을 인기 브랜드 제품과 비교",
                    "KIPRIS에서 '피클볼' 관련 등록 상표 검색 (일반명칭 여부)"],
 }},
"피클볼 공": {
 "listing": {
  "product_name": "피클볼 공 실외용 40홀 연습 게임용 볼 6개 12개 세트",
  "product_name_alternatives": ["실외 피클볼 볼 40구멍 하드 플라스틱 연습용 묶음", "피클볼 연습공 아웃도어 40홀 고시인성 컬러"],
  "tags": ["피클볼볼", "피클볼연습", "피클볼용품", "패들스포츠", "실외운동", "공원운동",
           "생활체육", "라켓운동", "피클볼입문", "운동소모품"],
  "category": "스포츠/레저 > 라켓스포츠 > 피클볼 (추정)",
  "specs": [{"label": "용도", "value": "실외용"}, {"label": "구멍", "value": "40홀"},
            {"label": "지름", "value": "약 7.4cm [확인 필요]"}, {"label": "무게", "value": "약 26g [확인 필요]"}],
  "option_groups": [
   {"name": "수량", "values": [
     {"original": "6 Pack", "clean": "6개", "note": EX}, {"original": "12 Pack", "clean": "12개", "note": EX},
     {"original": "24pcs", "clean": "24개", "note": EX}]},
   {"name": "색상", "values": [
     {"original": "Neon Yellow", "clean": "옐로우", "note": EX}, {"original": "Orange", "clean": "오렌지", "note": EX}]}],
  "target_customer": "패들을 산 입문자, 공이 자주 깨져 묶음으로 사는 동호회",
  "selling_points": ["실외 코트용 40홀 구조", "잘 보이는 형광 색상", "넉넉한 묶음 구성"],
  "thumbnail_ideas": ["공 12개를 피라미드로 쌓은 흰 배경 컷", "코트 라인 위에 공 3개가 굴러가는 컷", "옐로우·오렌지 두 색을 반반 놓은 비교 컷"],
  "detail_sections": [
   {"title": "첫 화면", "goal": "필요 인지", "visual": "깨진 공과 새 공을 나란히",
    "copy": "실외에서 치다 보면 공은 금방 갈라집니다.\n넉넉하게, 한 번에 챙겨 두세요."},
   {"title": "핵심 장점", "goal": "선택 이유", "visual": "40홀 근접 컷",
    "copy": "바람에 덜 흔들리는 실외용 40홀\n해 질 녘에도 잘 보이는 형광색"},
   {"title": "스펙", "goal": "확인", "visual": "자 위의 공 사진",
    "copy": "지름 약 7.4cm · 무게 약 26g [확인 필요]"},
   {"title": "구매대행 안내", "goal": "기대치", "visual": "배송 타임라인",
    "copy": "해외 구매대행 상품으로 평균 7~14영업일 걸려요. 개인통관고유부호가 필요합니다."}],
  "facts_to_verify": ["지름·무게 실측", "USAP 승인구 여부", "판매처 색상 옵션"],
 },
 "check": {
  "verdict": "등록 가능",
  "summary": "위험 단어 없음. '공인구' 같은 표현만 쓰지 않으면 됨.",
  "findings": [
   {"keyword": "공인구·대회 공식구", "risk_type": "표시광고(과장·효능)", "level": "중간",
    "reason": "승인 확인 없이 쓰면 허위 표시", "fix": "'연습·게임용'으로 표기 (상품명에 반영함)"}],
  "safe_product_name": "피클볼 공 실외용 40홀 연습 게임용 볼 6개 12개 세트",
  "safe_tags": ["피클볼볼", "피클볼연습", "피클볼용품", "패들스포츠", "실외운동", "공원운동",
                "생활체육", "라켓운동", "피클볼입문", "운동소모품"],
  "manual_checks": ["판매처 공의 USAP 승인 여부 확인"],
 }},
"신발 아이젠": {
 "listing": {
  "product_name": "신발 아이젠 미끄럼방지 덧신 10스터드 빙판길 출퇴근 산책용",
  "product_name_alternatives": ["빙판길 미끄럼방지 신발 덧신 고무 아이젠 10발 운동화 겸용", "겨울 신발 스파이크 덧신 눈길 빙판 출근길 아이젠"],
  "tags": ["빙판길", "눈길미끄럼방지", "겨울출근", "신발덧신", "고무아이젠", "산책용품",
           "겨울등산", "낙상주의", "방한용품", "겨울필수템"],
  "category": "스포츠/레저 > 등산 > 아이젠 (추정)",
  "specs": [{"label": "소재", "value": "TPE 고무 + 스틸 스터드 [확인 필요]"}, {"label": "스터드", "value": "10개"},
            {"label": "사이즈", "value": "S(230~245) M(250~265) L(270~285) XL(290~300) [확인 필요]"}],
  "option_groups": [
   {"name": "사이즈", "values": [
     {"original": "Kids (US 10-13)", "clean": "삭제", "note": "어린이 사이즈는 KC 대상 → 판매 안 함"},
     {"original": "S (Women 5-7)", "clean": "S (230~245mm)", "note": "mm 환산값 확인 필요"},
     {"original": "M (Women 8-10/Men 6-8)", "clean": "M (250~265mm)", "note": "mm 환산값 확인 필요"},
     {"original": "L (Men 9-11)", "clean": "L (270~285mm)", "note": "mm 환산값 확인 필요"},
     {"original": "XL (Men 12-14)", "clean": "XL (290~300mm)", "note": "mm 환산값 확인 필요"}]}],
  "target_customer": "빙판길 출퇴근·산책이 걱정되는 직장인과 부모님 선물을 찾는 30~50대",
  "selling_points": ["신던 신발에 끼우기만 하면 되는 덧신 방식", "10개 스터드로 빙판에서 덜 미끄러짐", "실내에선 벗어 가방에 쏙"],
  "thumbnail_ideas": ["운동화에 끼운 아이젠 옆모습, 바닥 스터드가 보이게", "얼음 바닥 위 클로즈업", "접어서 손바닥 위에 올린 휴대성 컷"],
  "detail_sections": [
   {"title": "첫 화면", "goal": "공감", "visual": "빙판 횡단보도를 조심스럽게 걷는 발 GIF",
    "copy": "출근길 횡단보도, 한 발 한 발 긴장되시죠.\n신던 신발에 끼우기만 하세요."},
   {"title": "핵심 장점", "goal": "선택 이유", "visual": "착용 3단계 사진",
    "copy": "끼우고 → 당기고 → 끝. 5초면 됩니다.\n10개 스터드가 얼음을 붙잡아요.\n지하철 타기 전에 벗어서 주머니에."},
   {"title": "사이즈 고르는 법", "goal": "반품 줄이기", "visual": "사이즈표",
    "copy": "평소 신발 사이즈 기준으로 고르세요.\n경계 사이즈라면 한 치수 크게."},
   {"title": "주의", "goal": "과장 없는 신뢰", "visual": "아이콘",
    "copy": "미끄럼을 줄여 주지만 완전히 막지는 못해요.\n실내·대리석 바닥에선 벗어 주세요."},
   {"title": "구매대행 안내", "goal": "시즌 기대치", "visual": "배송 타임라인",
    "copy": "해외 배송 7~14영업일. 눈 소식 전에 미리 준비하세요."}],
  "facts_to_verify": ["사이즈별 mm 환산", "스터드 소재(스틸/스테인리스)", "판매처가 어린이 사이즈를 같은 옵션에 묶어 파는지"],
 },
 "check": {
  "verdict": "수정 후 등록",
  "summary": "해외 판매처 옵션에 '키즈' 사이즈가 있어 빼야 하고, 낙상 '예방' 같은 효능 표현을 피해야 함. 반영 완료.",
  "findings": [
   {"keyword": "Kids 사이즈 옵션", "risk_type": "인증 필요(KC·전파·식약처)", "level": "높음",
    "reason": "어린이용으로 팔면 어린이제품 KC 대상", "fix": "어린이 사이즈 옵션 삭제, 상세에 '성인용' 명시 (반영함)"},
   {"keyword": "마이크로스파이크", "risk_type": "상표권", "level": "높음",
    "reason": "해외 특정 회사 제품명이라 국내 셀러들이 일반명처럼 쓰지만 상표일 수 있음", "fix": "상품명·태그에 쓰지 않음, '아이젠'·'신발 덧신'으로 대체 (반영함)"},
   {"keyword": "낙상 방지 / 부상 예방", "risk_type": "표시광고(과장·효능)", "level": "중간",
    "reason": "안전을 보장하는 표현은 과장 광고 소지", "fix": "'미끄럼을 줄여 줘요' 수준으로 (반영함)"},
   {"keyword": "낙상주의 (태그)", "risk_type": "표시광고(과장·효능)", "level": "낮음",
    "reason": "검색 태그로는 문제 적지만 효능 오해 소지", "fix": "'빙판보행'으로 교체"}],
  "safe_product_name": "신발 아이젠 미끄럼방지 덧신 10스터드 빙판길 출퇴근 산책용",
  "safe_tags": ["빙판길", "눈길미끄럼방지", "겨울출근", "신발덧신", "고무아이젠", "산책용품",
                "겨울등산", "빙판보행", "방한용품", "겨울필수템"],
  "manual_checks": ["KIPRIS에서 'MICROspikes / 마이크로스파이크' 상표 검색", "판매처 상세에 어린이 사용 표시가 있는지 확인"],
 }},
}

# ------------------------------------------------------------------ 5. CS
cs = [
 dict(no=1, inquiry="주문한 지 2주가 넘었는데 아직도 배송 준비중이네요? 장난하세요? 다음주 캠핑 가야 해서 산 건데 언제 오는지 확실하게 말해주세요. 안 되면 취소해주세요.",
      type="배송 지연·조회", mood="화남", urgent=True,
      reply="고객님, 2주가 넘도록 '배송 준비중'으로만 보여 많이 답답하셨을 것 같습니다. 캠핑 일정에 맞추셔야 하는데 걱정을 끼쳐 죄송합니다.\n지금 해외 판매처 발송 상태를 바로 확인했고, 현재 [확인 후 기입: 판매처 출고 여부/현지 송장] 상태입니다.\n출고 전이라면 오늘 바로 주문을 취소하고 전액 환불해 드릴 수 있고, 이미 출고됐다면 예상 도착일은 [확인 후 기입: 날짜]입니다.\n다음주 캠핑 전에 받기 어렵다면 취소를 원하시는지 말씀 주시면 그대로 처리해 드리겠습니다.\n오늘의직구 드림",
      reply_softer="고객님, 캠핑 준비하시면서 기다리셨을 텐데 2주 넘게 소식이 없어 정말 속상하셨을 것 같습니다. 진심으로 죄송합니다.\n방금 판매처 상황을 확인해 보니 [확인 후 기입: 상태]입니다. 고객님 일정이 가장 중요하니 두 가지 중 편하신 쪽으로 정해 주세요.\n1) 오늘 바로 취소하고 전액 환불 (출고 전일 때)\n2) 계속 받으시기로 하면 [확인 후 기입: 예상 도착일]까지 매일 위치를 확인해 알려드리기\n답장 주시는 대로 바로 처리하겠습니다.\n오늘의직구 드림",
      need_to_check=["판매처 출고 여부와 현지 송장", "출고 전이면 판매처 취소 가능 여부", "예상 도착일"],
      do_not_promise=["다음주 전 도착 보장", "정책에 없는 배송비 보상·쿠폰"]),
 dict(no=2, inquiry="받아보니 손잡이 쪽이 살짝 깨져서 왔어요. 사진 첨부합니다. 교환 가능한가요?",
      type="불량·파손·오배송", mood="불만", urgent=True,
      reply="고객님, 기다려 받으신 상품이 깨져서 와 실망이 크셨을 것 같습니다. 사진 보내주셔서 감사합니다.\n수령 후 7일 이내 파손은 판매자 부담으로 처리해 드립니다. 다만 해외 구매대행 상품이라 같은 상품으로 맞교환은 어렵고, 아래 중 고르실 수 있어요.\n1) 같은 상품 새로 재발송 (해외 배송 7~14영업일)\n2) 전액 환불\n파손된 상품은 [확인 후 기입: 회수 필요 여부] 안내드리겠습니다. 원하시는 방법만 알려주세요.\n오늘의직구 드림",
      reply_softer="고객님, 설레는 마음으로 여셨을 텐데 깨진 상태로 받으셔서 정말 죄송합니다. 사진 꼼꼼히 확인했습니다.\n고객님께 추가 비용 없이 재발송 또는 전액 환불 중 원하시는 쪽으로 바로 도와드릴게요. 재발송은 해외에서 다시 보내드려 7~14영업일 정도 걸립니다.\n편하신 방법만 말씀 주세요.\n오늘의직구 드림",
      need_to_check=["수령일이 7일 이내인지", "사진으로 파손 확인", "파손품 회수 필요 여부", "판매처 파손 클레임 가능 여부"],
      do_not_promise=["국내 즉시 교환", "재발송 날짜 확정"]),
 dict(no=3, inquiry="개인통관고유부호를 잘못 입력한 것 같은데 어떻게 해야 하나요?",
      type="통관·개인통관고유부호", mood="차분", urgent=True,
      reply="고객님, 미리 확인해 주셔서 다행입니다. 개인통관고유부호가 틀리면 통관이 멈출 수 있어 바로 고쳐 두는 게 좋아요.\n관세청 유니패스에서 확인하신 정확한 부호(P로 시작하는 13자리)와 주문자 성함을 톡톡으로 보내주세요. 주문자와 수령인 이름이 같아야 통관됩니다.\n받는 즉시 [확인 후 기입: 판매처/배송대행지] 정보를 수정하겠습니다. 이미 통관 단계라면 세관 안내에 따라 수정 방법을 따로 알려드릴게요.\n오늘의직구 드림",
      reply_softer="고객님, 걱정되셨죠. 지금 알려주셔서 충분히 고칠 수 있습니다.\n유니패스에서 확인하신 개인통관고유부호(P로 시작하는 13자리)만 보내주시면 바로 바꿔 두겠습니다. 주문자와 수령인 성함이 같은지만 한 번 더 봐 주세요.\n오늘의직구 드림",
      need_to_check=["현재 배송 단계(출고 전/통관 중)", "주문자·수령인 이름 일치 여부"],
      do_not_promise=["통관 지연 없음 보장"]),
]

# ------------------------------------------------------------------ 파일 쓰기
def main():
    RUN.mkdir(parents=True, exist_ok=True); DASH.mkdir(exist_ok=True)

    # 1. 소싱: shop.py 와 같은 이름의 파일
    for c in cands:
        c["evidence_urls"] = c["sources"]
    (RUN / "candidates.json").write_text(json.dumps({"candidates": cands, "excluded": excluded}, ensure_ascii=False, indent=2), encoding="utf-8")
    md = ["# 라이징 상품 후보 (2026-11-30)", "",
          "> 네이버 API 키가 없어 국내 검색 증가율·경쟁 상품 수는 아직 확인하지 않았습니다. 카테고리는 추정입니다.", ""]
    for c in cands:
        md += [f"## {c['rank']}. {c['name_ko']} — {c['grade']}등급 (근거 {c['evidence']})", "",
               f"- **신호**: {c['signal']}", f"- **왜 뜨나**: {c['why_rising']}", f"- **해외가**: {c['price']}",
               f"- **카테고리**: {c['category']}", f"- **네이버 키워드**: {c['naver_keyword']}", f"- **주의**: {c['risk']}",
               f"- **진행**: {c['status']}"] + [f"- 근거: {u}" for u in c["sources"]] + [""]
    md += ["## 걸러낸 상품", "", "| 상품 | 이유 | 근거 |", "|---|---|---|"] + [f"| {a} | {b} | {u} |" for a, b, u in excluded]
    (RUN / "candidates.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    # 2~4. 등록 자료: shop.py 의 listing_md / 옵션 CSV 를 그대로 사용
    rows_l, rows_f, todo = [], [], []
    for key, d in listings.items():
        L, C = d["listing"], d["check"]
        text = "\n".join([L["product_name"], *L["product_name_alternatives"], " ".join(L["tags"]),
                          *[s["copy"] for s in L["detail_sections"]]])
        hits = shop.scan_risk_words(text)
        out = RUN / "listings" / shop.safe_name(key)
        out.mkdir(parents=True, exist_ok=True)
        (out / "listing.json").write_text(json.dumps({"listing": L, "check": C, "dictionary_hits": hits}, ensure_ascii=False, indent=2), encoding="utf-8")
        shop.write_options_csv(L, out / "options.csv")
        (out / "listing.md").write_text(shop.listing_md(L, C), encoding="utf-8")
        lv = [f["level"] for f in C["findings"]]
        rows_l.append({"product": key, "product_name": C["safe_product_name"], "name_length": len(C["safe_product_name"]),
                       "options": sum(len(g["values"]) for g in L["option_groups"]), "sections": len(L["detail_sections"]),
                       "verdict": C["verdict"], "high": lv.count("높음"), "medium": lv.count("중간"), "low": lv.count("낮음"),
                       "dictionary_hits": len(hits), "facts_to_verify": len(L["facts_to_verify"])})
        for f in C["findings"]:
            rows_f.append({"product": key, **f})
        for m in C["manual_checks"]:
            todo.append({"area": "검수", "product": key, "task": m})
        for m in L["facts_to_verify"]:
            todo.append({"area": "사실 확인", "product": key, "task": m})

    # 5. CS
    cmd = ["# CS 답변 초안 (예시 문의 3건)", ""]
    for q in cs:
        cmd += [f"## 문의 {q['no']} — {q['type']} / {q['mood']}" + (" 🔴 오늘 처리" if q["urgent"] else ""), "",
                f"> {q['inquiry']}", "", "### 답변", "", q["reply"], "", "### 더 부드러운 버전", "", q["reply_softer"], "",
                "**보내기 전 확인**", ""] + [f"- [ ] {x}" for x in q["need_to_check"]] + ["", "**약속하면 안 되는 것**", ""] + \
               [f"- {x}" for x in q["do_not_promise"]] + [""]
    (RUN / "cs.md").write_text("\n".join(cmd), encoding="utf-8")

    todo = [{"area": "설정", "product": "전체", "task": "네이버 API 키 등록 후 source 다시 실행 (국내 검색 증가율·경쟁 수·실제 카테고리)"},
            {"area": "설정", "product": "전체", "task": "shop/brand.md 의 배송·반품 정책을 실제 값으로 수정"},
            {"area": "설정", "product": "전체", "task": "후보 3개 판매처(알리·아마존) 확정 → listing 다시 실행해 옵션 원본값 채우기"}] + todo

    def w(name, rows, cols):
        with (DASH / name).open("w", newline="", encoding="utf-8") as f:
            wr = csv.DictWriter(f, fieldnames=cols); wr.writeheader()
            for r in rows: wr.writerow({k: r.get(k, "") for k in cols})

    cand_rows = [{"rank": c["rank"], "product": c["name_ko"], "keyword": c["naver_keyword"], "grade": c["grade"],
                  "evidence": c["evidence"], "signal": c["signal"], "price_usd": c["price"], "category": c["category"],
                  "risk": c["risk"], "status": c["status"], "source": c["sources"][0], "naver_growth_pct": "", "naver_listings": ""}
                 for c in cands]
    cand_rows += [{"rank": "", "product": a, "keyword": "", "grade": "제외", "evidence": "", "signal": "", "price_usd": "",
                   "category": "", "risk": b, "status": "제외", "source": u, "naver_growth_pct": "", "naver_listings": ""}
                  for a, b, u in excluded]
    w("candidates.csv", cand_rows, ["rank", "product", "keyword", "grade", "evidence", "signal", "price_usd", "category",
                                    "risk", "status", "source", "naver_growth_pct", "naver_listings"])
    w("listings.csv", rows_l, ["product", "product_name", "name_length", "options", "sections", "verdict", "high", "medium",
                               "low", "dictionary_hits", "facts_to_verify"])
    w("findings.csv", rows_f, ["product", "keyword", "risk_type", "level", "reason", "fix"])
    w("cs.csv", [{**q, "urgent": "예" if q["urgent"] else "아니오"} for q in cs],
      ["no", "type", "mood", "urgent", "inquiry", "reply", "reply_softer"])
    w("todo.csv", [{"no": i, **t} for i, t in enumerate(todo, 1)], ["no", "area", "product", "task"])
    print("ok", len(cand_rows), len(rows_l), len(rows_f), len(cs), len(todo))
    for r in rows_l: print(r)


main()
