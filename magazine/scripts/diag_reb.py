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
pat = re.compile(r"임대동향.*(공실률|임대료|임대가격지수)|공실률")
hits = [t for t in tbls if pat.search(t.get("STATBL_NM", ""))]
print("임대동향 공실률·임대료·임대가격지수 표", len(hits))
for t in hits:
    print("  ", t.get("STATBL_ID"), "|", t.get("STATBL_NM"), "|", t.get("DTACYCLE_CD"), "|", t.get("DATA_START_YY"), "~", t.get("DATA_END_YY"))

def latest(sid, cyc):
    h, _ = rows(call("SttsApiTblData.do", STATBL_ID=sid, DTACYCLE_CD=cyc, pSize="1"), "SttsApiTblData")
    n = int(h.get("list_total_count") or 0)
    if not n:
        return n, []
    last = max(1, (n - 1) // 1000 + 1)
    _, data = rows(call("SttsApiTblData.do", STATBL_ID=sid, DTACYCLE_CD=cyc, pIndex=str(last), pSize="1000"), "SttsApiTblData")
    return n, data

for t in hits:
    nm = t.get("STATBL_NM", "")
    if not re.search(r"중대형|소규모|오피스|통합", nm) or not re.search(r"공실률|임대료|임대가격지수", nm):
        continue
    sid, cyc = t.get("STATBL_ID"), (t.get("DTACYCLE_CD") or "QY").split(",")[-1]
    n, data = latest(sid, cyc)
    ws = sorted({d.get("WRTTIME_IDTFR_ID") for d in data})
    seoul = [d for d in data if str(d.get("CLS_FULLNM", "")).startswith("서울") and d.get("WRTTIME_IDTFR_ID") == (ws[-1] if ws else None)]
    print(f"\n[{sid}] {nm} 총 {n}행, 마지막 페이지 기간 {ws[-3:]}, 서울 최신 {len(seoul)}개")
    for d in seoul[:8]:
        print("   ", d.get("WRTTIME_DESC"), d.get("CLS_FULLNM"), d.get("ITM_NM"), d.get("DTA_VAL"), d.get("UI_NM"))
