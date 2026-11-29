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
    # data.go.kr 개별공시지가 (NSDI) — 활용신청 여부·서비스 존재 확인
    for u in ("https://apis.data.go.kr/1611000/nsdi/IndvdLandPriceService/attr/getIndvdLandPriceAttr",):
        q = {"serviceKey": KEY, "pnu": "1168010100107370000", "format": "json", "numOfRows": "3", "pageNo": "1"}
        try:
            st, body = get(u + "?" + urllib.parse.urlencode(q))
            print("[nsdi]", st, re.sub(r"\s+", " ", body[:400]))
        except Exception as e:  # noqa: BLE001
            print("[nsdi] 실패", type(e).__name__, getattr(e, "code", ""))
# 서울 열린데이터광장: 개별공시지가 데이터셋 안내 페이지에서 서비스명·요청인자 확인
for path in ("dataList/OA-1180/S/1/datasetView.do", "dataList/openApiView.do?infId=OA-1180&srvType=A",
             "dataList/openApiView.do?infId=OA-1180&srvType=S"):
    try:
        st, html = get("https://data.seoul.go.kr/" + path)
        print(f"[seoul {path}] HTTP {st}, {len(html)} bytes")
        for pat in (r"8088[^\s\"'<]{0,120}", r"[A-Za-z]*[Ll]and[A-Za-z]*Price[A-Za-z]*", r"srvNm[^\n]{0,120}", r"openApiView[^\s\"'<]{0,120}",
                    r"SERVICE[^\n]{0,160}", r"(?:요청인자|출력값|서비스명)[^\n]{0,200}"):
            hits = sorted(set(m.group(0)[:200] for m in re.finditer(pat, html)))[:12]
            if hits:
                print("  ", pat, "->", hits)
    except Exception as e:  # noqa: BLE001
        print(f"[seoul {path}] 실패: {type(e).__name__} {e}")
