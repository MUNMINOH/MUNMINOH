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

# 진짜 새 거래만 오늘 날짜가 붙고, 예전 달을 다시 받을 때는 붙지 않는다
cut = {m: [r for r in rs if r["gu"] != "중구"] for m, rs in months.items()}
res, _ = F.fetch_deals("k", day, cut, "", [])
assert sorted({r["date"][:7] for r in res["history"]["rows"] if r.get("seen")}) == ["2026.11", "2026.12"]

for t, ok in {"메리츠증권, 차트분석 기업 손잡고 플랫폼에 투자분석 기능 강화": False, "폴라리스오피스, 글로벌 AI 영상 플랫폼 힉스필드와 맞손": False,
              "[한경 매물마당] 인천 도화지구 독점 약국 상가 등 5건": False, "임차인 못 구해도 월세 못 낮춰…충청권 상가 공실의 악순환": False,
              "코람코리츠, 강남 빌딩 매각": True, "서울 오피스 공실률 5.4%": True, "전국 일반상가 공실률 13.7% 역대 최고": True}.items():
    assert F.is_cre(t) is ok, t
print("점검 통과")
