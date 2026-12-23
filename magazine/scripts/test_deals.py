"""실거래 수집 규칙 점검 (인터넷 없이 돈다): 지분 거래 제외, 끊긴 구의 지난 자료 유지, '새로 공개' 표시, 뉴스 거르기."""
import datetime as dt
import fetch_live as F

XML = "<response><header><resultCode>000</resultCode></header><body><items>{}</items></body></response>"
IT = ("<item><dealAmount>{amt}</dealAmount><dealYear>2026</dealYear><dealMonth>{m}</dealMonth><dealDay>5</dealDay><umdNm>가동</umdNm>"
      "<buildingUse>업무</buildingUse><buildingType>일반</buildingType><buildingAr>100</buildingAr><plottageAr>50</plottageAr><shareDealingType>{sh}</shareDealingType></item>")
down = set()


def fake_get(url, timeout=15):
    code, ym = url.split("LAWD_CD=")[1][:5], url.split("DEAL_YMD=")[1][:6]
    if code in down:
        raise OSError("끊김")
    if code not in ("11110", "11140"):
        return XML.format("").encode()
    return XML.format(IT.format(amt="10,000", m=int(ym[4:]), sh=" ") + IT.format(amt="500", m=int(ym[4:]), sh="지분")).encode()


F.get, F.time.sleep, F.log = fake_get, lambda s: None, lambda m: None
day = dt.date(2026, 12, 22)
res, months = F.fetch_deals("k", day, {}, "")
rows = res["history"]["rows"]
assert len(rows) == 24 and all(r["amount"] == 10000 for r in rows), "지분 거래가 섞임"
assert len(res["history"]["noShare"]) == 12

# 종로구가 끊기면 지난 거래를 유지하고, 다시 붙었을 때 '새로 공개'로 세지 않는다
down.add("11110")
res, months = F.fetch_deals("k", day, months, "", res["history"]["noShare"])
assert len(res["history"]["rows"]) == 24, "끊긴 구의 거래가 사라짐"
down.clear()
res, months = F.fetch_deals("k", day + dt.timedelta(days=1), months, "", res["history"]["noShare"])
assert not any(r.get("seen") for r in res["history"]["rows"]), "끊겼던 구가 새 거래로 잡힘"

# 서로 떨어진 4곳이 끊겨도 서버 장애로 보지 않고, 그 구만 지난 자료를 둔다
down.update(("11110", "11200", "11350", "11740"))
res, _ = F.fetch_deals("k", day, months, "", [])
assert len(res["history"]["rows"]) == 24 and res["lastOk"], "떨어진 구 몇 곳 때문에 수집이 멈춤"
down.clear()

# 진짜 새 거래만 오늘 날짜가 붙고, 예전 달을 다시 받을 때는 붙지 않는다
cut = {m: [r for r in rs if r["gu"] != "중구"] for m, rs in months.items()}
res, _ = F.fetch_deals("k", day, cut, "", [])
assert sorted({r["date"][:7] for r in res["history"]["rows"] if r.get("seen")}) == ["2026.11", "2026.12"]

# 지분 거래가 절반을 넘는 달도 '응답 이상'으로 막히지 않는다 (지난 자료에는 지분 거래가 섞여 있었다)
mixed = {m: rs + [{**r, "amount": 500 + i} for i, r in enumerate(rs * 2)] for m, rs in months.items()}
XML1, F.get = F.get, lambda url, timeout=15: fake_get(url).replace(b"</items>", IT.format(amt="501", m=1, sh="지분").encode() + b"</items>") if "11110" in url or "11140" in url else fake_get(url)
res, _ = F.fetch_deals("k", day, mixed, "", [])
assert len(res["history"]["noShare"]) == 12 and len(res["history"]["rows"]) == 24
F.get = XML1

# 처음 받는 달에 일부 구가 끊기면 저장하지 않는다
down.add("11110")
assert F.fetch_deals("k", day, {}, "") is None
down.clear()

# 서버가 통째로 멈추면 네 번 만에 포기하고 지난 자료를 그대로 쓴다
calls = []
def dead(url, timeout=15):
    calls.append(url); raise OSError("시간 초과")
F.get = dead
res, _ = F.fetch_deals("k", day, months, "지난 시각", ["202611"])
assert len(calls) == 4 and len(res["history"]["rows"]) == 24 and res["lastOk"] == "지난 시각" and res["history"]["noShare"] == ["202611"]
F.get = fake_get

for t, ok in {"메리츠증권, 차트분석 기업 손잡고 플랫폼에 투자분석 기능 강화": False, "폴라리스오피스, 글로벌 AI 영상 플랫폼 힉스필드와 맞손": False,
              "[한경 매물마당] 인천 도화지구 독점 약국 상가 등 5건": False, "임차인 못 구해도 월세 못 낮춰…충청권 상가 공실의 악순환": False,
              "코람코리츠, 강남 빌딩 매각": True, "삼성전자 서울 R&D캠퍼스, 스마트빌딩 인증 획득": False, "패션노바, LA다운타운 오피스빌딩 매입": False, "롯데 PLAZA 빌딩 매각": True, "이지스, 여의도 스마트 빌딩 인수": True, "상가 관리 경영종합 대책": True, "세종대로 프라임 오피스 매각": True, "용산 빌딩 거래액 전주 대비 20% 증가": True, "일본계 자금, 마포 오피스 빌딩 매입": True, "서울 오피스 공실률 5.4%": True, "전국 일반상가 공실률 13.7% 역대 최고": True}.items():
    assert F.is_cre(t) is ok, t

# 같은 거래를 쓴 기사는 하나로: 딱 떨어지지 않는 억 단위 금액과 이름이 함께 같을 때만
_g = lambda t: (F._bigrams(t), F._figures(t), F._keys(t), F._won(t))
for a, b, same in [
    ("고 김정주 창업주 두 딸, 비제바노 빌딩 2550억 매입", "넥슨 창업주 두 딸, 2550억 강남 빌딩 대출 없이 매입", True),
    ("원빈, 145억 청담동 빌딩이 432억 된 이유는", "원빈·이나영 145억에 산 빌딩…8년 만에 가격이 '깜짝'", True),
    ("박중훈, 60억에 산 강남 빌딩 700억에 내놨다", "스틱인베, 스케일업펀드 첫 투자…'데이터센터' 이온에 700억원", False),
    ("성수동 사옥 145억 매각", "여의도 호텔 145억 리모델링", False),
    ("정용화, 153억에 산 상수동 빌딩", "한화리츠, 153억에 부산 사옥 매각", False),
    ("강남 꼬마빌딩 150억 거래", "강남 사옥 150억원 리모델링", False),
    ("신한리츠, 광화문 빌딩 1조2550억 매각", "고 김정주 창업주 두 딸, 비제바노 빌딩 2550억 매입", False),
    ("코람코, 역삼 오피스 1250억에 매입", "이지스, 판교 물류센터 1250억 대출 약정", False)]:
    assert F._similar(_g(a), _g(b)) is same, (a, b)
for a, b, same in [
    ("'착한 건물주' 서장훈, 양재 이어 홍대 빌딩 매각 추진", "'재테크 고수' 서장훈, 양재 빌딩 450억에 내놓더니 이번엔", True),
    ("불 꺼진 상가들… 공실률 13.7% ‘최악’", "상가 비어도 임대료 내리기 어려운 이유…전국 일반상가 공실률 13.7% 역대 최고", True),
    ("강남 오피스 공실률 3.2%", "판교 오피스 공실률 3.2% 유지", False), ("강남 사무실 공실률 3%로 하락", "여의도 프라임 시장 회복…공실률 3%대", False)]:
    assert F._same_topic(_g(a), _g(b)) is same, (a, b)
# 같은 유명인 기사는 새 것을 남긴다: 오래된 언론사 원문이 새 구글 뉴스 기사를 밀어내면 안 된다
def _down(url, timeout=15): raise OSError("시험")
F.get = _down
import datetime as _dt
_n = lambda d, t, l: {"date": d, "title": t, "link": l, "source": "x", "section": None}
_o = F.fetch_news(_dt.datetime(2026, 12, 23, tzinfo=F.KST), [
    _n("2026-12-15T09:00", "서장훈, 7월 이어 또 내놨다…매입가 16배 오른 빌딩 어디", "https://fn.example/1"),
    _n("2026-12-20T06:00", "'재테크 고수' 서장훈, 양재 빌딩 450억에 내놓더니 이번엔", "https://news.google.com/2")])
assert [x["date"][:10] for x in _o] == ["2026-12-20"], _o
# 부동판 동네 숫자: 가·동 번호를 떼어 묶고, 3건 미만이면 평당가를 비우고, 같은 이름의 동은 구별로 나눈다
import build_site as B
_r = lambda gu, dong, amt: {"gu": gu, "dong": dong, "use": "", "landArea": 33.058, "buildingArea": 1, "amount": amt, "date": "2026.12.01"}
_a = B.area_numbers({"deals": {"history": {"months": ["202612"]}}}, [_r("성동구", "성수동1가", 100), _r("성동구", "성수동2가", 200), _r("성동구", "성수동2가", 300), _r("강남구", "신사동", 1), _r("은평구", "신사동", 1)])["areas"]
assert (_a["성수동"][0]["n"], _a["성수동"][0]["land"]) == (3, 20), _a["성수동"]
assert [(x["gu"], x["land"]) for x in _a["신사동"]] == [("강남구", None), ("은평구", None)], _a["신사동"]
print("점검 통과")
