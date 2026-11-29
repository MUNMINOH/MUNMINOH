"""한국부동산원 R-ONE Open API 점검 (키는 출력하지 않음).

통계 목록에서 상업용부동산 임대동향(공실률·임대가격지수·임대료) 표를 찾고,
그중 몇 개의 세부 항목(지역·상권)과 최근 값을 확인한다.
"""
import json
import os
import re
import urllib.parse
import urllib.request

KEY = os.environ.get("REB_KEY", "").strip()
BASE = "https://www.reb.or.kr/r-one/openapi/"
UA = {"User-Agent": "Mozilla/5.0 (CADENCE data check)"}


def call(op, **params):
    q = {"KEY": KEY, "Type": "json", "pIndex": "1", "pSize": "1000", **params}
    req = urllib.request.Request(BASE + op + "?" + urllib.parse.urlencode(q), headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        body = r.read().decode("utf-8", "replace")
    try:
        return json.loads(body)
    except Exception:  # noqa: BLE001
        print(f"[{op}] JSON 아님:", re.sub(r"\s+", " ", body[:300]))
        return {}


def rows(j, op):
    blk = j.get(op) or []
    head, data = {}, []
    for part in blk:
        if "head" in part:
            for h in part["head"]:
                head.update(h)
        if "row" in part:
            data = part["row"]
    if not blk:
        print(f"[{op}] 응답:", json.dumps(j, ensure_ascii=False)[:300])
    return head, data


print("key set:", bool(KEY), "len", len(KEY))
h, tbls = rows(call("SttsApiTbl.do"), "SttsApiTbl")
print("통계표 수:", h.get("list_total_count"), "result", h.get("RESULT"))
if tbls:
    print("열:", sorted(tbls[0].keys()))
pat = re.compile(r"공실|임대가격|임대료|임대|상가|오피스|투자수익|소득수익|권리금")
hits = [t for t in tbls if pat.search(json.dumps(t, ensure_ascii=False))]
print("상업용 관련 통계표", len(hits))
for t in hits[:80]:
    print("  ", t.get("STATBL_ID"), "|", t.get("STATBL_NM"), "|", t.get("DTACYCLE_CD") or t.get("DTACYCLE_NM"), "|", t.get("TOP_ELE_NM") or "", t.get("LAST_WRTTIME") or "")

# 공실률·임대가격지수 표 몇 개의 세부 항목과 최근 값
pick = [t for t in hits if re.search(r"공실률|임대가격지수|임대료", t.get("STATBL_NM", ""))][:6]
for t in pick:
    sid = t.get("STATBL_ID")
    _, items = rows(call("SttsApiTblItm.do", STATBL_ID=sid), "SttsApiTblItm")
    names = [i.get("ITM_FULLNM") or i.get("ITM_NM") or i.get("CLS_FULLNM") or i.get("CLS_NM") for i in items]
    seoul = [n for n in names if n and "서울" in n]
    print(f"\n[{sid}] {t.get('STATBL_NM')} 항목 {len(items)}개, 서울 포함 {len(seoul)}개")
    if items:
        print("  항목 열:", sorted(items[0].keys()))
    print("  서울 예:", seoul[:40])
    _, data = rows(call("SttsApiTblData.do", STATBL_ID=sid, DTACYCLE_CD=t.get("DTACYCLE_CD") or "QY", pSize="200"), "SttsApiTblData")
    if data:
        print("  값 열:", sorted(data[0].keys()))
        for d in data[-6:]:
            print("   ", {k: d.get(k) for k in ("WRTTIME_IDTFR_ID", "WRTTIME_DESC", "CLS_FULLNM", "CLS_NM", "ITM_NM", "DTA_VAL", "UI_NM")})
