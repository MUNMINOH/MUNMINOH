"""실거래 API 응답 점검 (키는 출력하지 않음). 한 구·한 달만 받아 결과 코드, 건수, 항목 이름을 본다."""
import os, sys, urllib.parse, urllib.request, xml.etree.ElementTree as ET
key = (os.environ.get("DATA_GO_KR_KEY") or "").strip()
print("key set:", bool(key), "len", len(key))
for ymd in ("202611", "202610", "202609"):
    q = urllib.parse.urlencode({"serviceKey": key, "LAWD_CD": "11680", "DEAL_YMD": ymd, "numOfRows": 1000, "pageNo": 1}, safe="%")
    url = f"https://apis.data.go.kr/1613000/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade?{q}"
    try:
        raw = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read()
    except Exception as e:
        print(ymd, "HTTP error:", e); continue
    print(ymd, "bytes", len(raw), "head:", raw[:160].decode("utf-8", "replace").replace(key, "***"))
    try:
        root = ET.fromstring(raw)
    except Exception as e:
        print(ymd, "not XML:", e); continue
    print(ymd, "resultCode", root.findtext(".//resultCode"), root.findtext(".//resultMsg"), "totalCount", root.findtext(".//totalCount"))
    items = list(root.iter("item"))
    print(ymd, "items", len(items))
    if items:
        print(ymd, "fields", [c.tag for c in items[0]])
        from collections import Counter
        print(ymd, "buildingType", Counter((it.findtext("buildingType") or it.findtext("btype") or "?") for it in items))
        print(ymd, "cdealType", Counter((it.findtext("cdealType") or "") for it in items))
        print(ymd, "일반 거래의 지분구분(shareDealingType)", Counter(repr(it.findtext("shareDealingType")) for it in items if (it.findtext("buildingType") or "") == "일반"))

# 지분 거래가 '건물 단위' 거래에 얼마나 섞이는지: 작은 거래가 많은 구 3곳
for code, ymd in (("11350", "202612"), ("11560", "202612"), ("11530", "202611"), ("11500", "202609")):
    q = urllib.parse.urlencode({"serviceKey": key, "LAWD_CD": code, "DEAL_YMD": ymd, "numOfRows": 1000, "pageNo": 1}, safe="%")
    try:
        r = ET.fromstring(urllib.request.urlopen(f"https://apis.data.go.kr/1613000/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade?{q}", timeout=20).read())
    except Exception as e:
        print(code, ymd, "error", e); continue
    for it in r.iter("item"):
        g = lambda k: (it.findtext(k) or "").strip()
        if g("buildingType") == "일반":
            print(code, ymd, g("umdNm"), g("jibun"), g("buildingUse"), "대지", g("plottageAr"), "건물", g("buildingAr"), "금액", g("dealAmount"), "층", g("floor"), "지분", repr(g("shareDealingType")), "해제", repr(g("cdealType")))

# 같은 키로 다른 실거래 서비스(아파트 매매)도 되는지: 둘 다 안 되면 포털·기관 쪽 장애
for svc in ("RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade", "RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade"):
    for scheme in ("https", "http"):
        q = urllib.parse.urlencode({"serviceKey": key, "LAWD_CD": "11110", "DEAL_YMD": "202610", "numOfRows": 5, "pageNo": 1}, safe="%")
        try:
            raw = urllib.request.urlopen(urllib.request.Request(f"{scheme}://apis.data.go.kr/1613000/{svc}?{q}", headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read()
            r = ET.fromstring(raw)
            print(svc.split("/")[0], scheme, "resultCode", r.findtext(".//resultCode"), "err", r.findtext(".//errMsg"), "items", len(list(r.iter("item"))))
        except Exception as e:
            print(svc.split("/")[0], scheme, "error", e)

