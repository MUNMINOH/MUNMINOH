"""지번 조회에 쓸 API 응답 점검 (키는 출력하지 않음).

1) 국토교통부 건축HUB 건축물대장정보 (공공데이터포털 키 DATA_GO_KR_KEY)
2) 서울 열린데이터광장 개별공시지가 (데이터셋 안내 페이지에서 서비스명 확인, sample 키로 응답 형식 확인)
"""
import json
import os
import re
import urllib.parse
import urllib.request

UA = {"User-Agent": "Mozilla/5.0 (CADENCE data check)"}
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()


def get(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read().decode("utf-8", "replace")


def hub(op, params):
    q = {"serviceKey": KEY, "_type": "json", "numOfRows": "10", "pageNo": "1", **params}
    url = f"https://apis.data.go.kr/1613000/BldRgstHubService/{op}?" + urllib.parse.urlencode(q)
    try:
        st, body = get(url)
    except Exception as e:  # noqa: BLE001
        print(f"[{op}] 요청 실패: {type(e).__name__} {getattr(e, 'code', '')}")
        return
    print(f"[{op}] HTTP {st}, {len(body)} bytes")
    try:
        j = json.loads(body)
        h = j.get("response", {}).get("header", {})
        b = j.get("response", {}).get("body", {})
        print("  resultCode", h.get("resultCode"), h.get("resultMsg"), "totalCount", b.get("totalCount"))
        items = (b.get("items") or {}).get("item") or []
        if isinstance(items, dict):
            items = [items]
        for it in items[:3]:
            print("  keys:", sorted(it.keys()))
            pick = {k: it.get(k) for k in ("platPlc", "bldNm", "mainPurpsCdNm", "etcPurps", "platArea", "archArea",
                                            "totArea", "vlRatEstmTotArea", "bcRat", "vlRat", "grndFlrCnt", "ugrndFlrCnt",
                                            "useAprDay", "strctCdNm", "mainAtchGbCdNm", "regstrKindCdNm", "rideUseElvtCnt",
                                            "indrMechUtcnt", "oudrMechUtcnt", "indrAutoUtcnt", "oudrAutoUtcnt")}
            print("  ", json.dumps(pick, ensure_ascii=False))
    except Exception:  # noqa: BLE001
        print("  JSON 아님:", re.sub(r"\s+", " ", body[:300]))


if KEY:
    # 강남구 역삼동 737 (강남파이낸스센터), 중구 을지로2가 (예시) — 응답 형식 확인용
    for op in ("getBrTitleInfo", "getBrRecapTitleInfo", "getBrBasisOulnInfo"):
        hub(op, {"sigunguCd": "11680", "bjdongCd": "10100", "platGbCd": "0", "bun": "0737", "ji": "0000"})
    hub("getBrFlrOulnInfo", {"sigunguCd": "11680", "bjdongCd": "10100", "platGbCd": "0", "bun": "0737", "ji": "0000"})
else:
    print("DATA_GO_KR_KEY 없음")

# 서울 열린데이터광장: 개별공시지가 데이터셋 안내 페이지에서 서비스명·요청인자 확인
for path in ("OA-1180/S/1/datasetView.do", "OA-1180/F/1/datasetView.do"):
    try:
        st, html = get("https://data.seoul.go.kr/dataList/" + path)
        print(f"[seoul {path}] HTTP {st}, {len(html)} bytes")
        text = re.sub(r"<[^>]+>", " ", html)
        text = re.sub(r"\s+", " ", text)
        for m in re.finditer(r"openapi\.seoul\.go\.kr:8088/[^\s\"'<]+", html, re.I):
            print("  url:", m.group(0)[:200])
        i = text.find("요청인자")
        if i >= 0:
            print("  요청인자:", text[i:i + 1500])
        j = text.find("출력값")
        if j >= 0:
            print("  출력값:", text[j:j + 1500])
    except Exception as e:  # noqa: BLE001
        print(f"[seoul {path}] 실패: {type(e).__name__} {e}")

for svc in ("IndividualizedLandPrice", "IndvdLandPrice", "landPriceInfo"):
    try:
        st, body = get(f"http://openapi.seoul.go.kr:8088/sample/json/{svc}/1/3/")
        print(f"[seoul sample {svc}] HTTP {st}:", re.sub(r"\s+", " ", body[:600]))
    except Exception as e:  # noqa: BLE001
        print(f"[seoul sample {svc}] 실패: {type(e).__name__} {e}")
