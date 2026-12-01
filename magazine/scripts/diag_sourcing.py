#!/usr/bin/env python3
"""매물 발굴(점포개발팀)용 공공 API가 지금 키로 되는지 점검합니다. 키는 출력하지 않습니다.

  DATA_GO_KR_KEY=... python magazine/scripts/diag_sourcing.py
"""
import json
import os
import urllib.parse
import urllib.request
from collections import Counter

KEY = os.environ.get("DATA_GO_KR_KEY", "")


def call(url: str, params: dict, timeout: int = 30):
    q = urllib.parse.urlencode({"serviceKey": KEY, **params})
    req = urllib.request.Request(url + "?" + q, headers={"Accept": "application/json", "User-Agent": "cadence-diag"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "ignore")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "ignore")
    except Exception as e:  # noqa: BLE001
        return 0, type(e).__name__


def short(text: str) -> str:
    return text.replace(KEY, "***")[:200].replace("\n", " ") if KEY else text[:200]


def main():
    print("키:", "있음" if KEY else "없음")
    hub = "https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo"
    # 1) 지번 없이 법정동 단위로 표제부 전체를 받을 수 있는지 (강남구 역삼동)
    st, body = call(hub, {"sigunguCd": "11680", "bjdongCd": "10100", "numOfRows": "100", "pageNo": "1", "_type": "json"})
    print("[건축HUB 표제부, 동 단위]", st)
    try:
        j = json.loads(body)
        b = j["response"]["body"]
        items = b.get("items", {}).get("item", [])
        items = items if isinstance(items, list) else [items]
        print("  totalCount:", b.get("totalCount"), "/ 이번 페이지:", len(items))
        print("  주용도:", Counter(i.get("mainPurpsCdNm", "") for i in items).most_common(6))
        old = [i for i in items if str(i.get("useAprDay", "")).strip()[:4].isdigit() and int(str(i["useAprDay"])[:4]) <= 1995]
        low = [i for i in old if int(i.get("grndFlrCnt") or 0) <= 5]
        print("  1995년 이전 준공:", len(old), "/ 그중 지상 5층 이하:", len(low))
    except Exception as e:  # noqa: BLE001
        print("  응답 해석 실패:", type(e).__name__, "길이", len(body), repr(short(body)))
    # 1-b) 지번 없이 대지구분만 주고, XML로도 받아 본다
    for extra in ({"platGbCd": "0", "_type": "json"}, {"_type": "xml"}):
        st, body = call(hub, {"sigunguCd": "11680", "bjdongCd": "10100", "numOfRows": "3", "pageNo": "1", **extra})
        print("[건축HUB 표제부, 동 단위]", extra, st, "길이", len(body), repr(short(body)))
    # 2) 온비드 캠코 공매물건 (서울)
    for base in ("https://openapi.onbid.co.kr", "http://openapi.onbid.co.kr", "https://apis.data.go.kr/B010003"):
        st, body = call(base + "/openapi/services/KamcoPblsalThingInquireSvc/getKamcoPbctCltrList" if "onbid" in base
                        else base + "/OnbidCltrBidRsltListSrvc/getCltrBidRsltList",
                        {"numOfRows": "3", "pageNo": "1"})
        print("[온비드]", base, st, short(body))
    # 3) 소상공인시장진흥공단 상가(상권)정보: 행정동 단위 점포 목록 (역삼1동 1168064000)
    st, body = call("https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInDong",
                    {"divId": "adongCd", "key": "1168064000", "numOfRows": "3", "pageNo": "1", "type": "json"})
    print("[상가(상권)정보]", st, short(body))


if __name__ == "__main__":
    main()
