"""서울시 상권분석서비스 행정동 추정매출 → magazine/data/dongsales.json

키는 Cloudflare Worker(api.bldgrunner.com/seoulraw)에만 있고, 이 스크립트는 그 중계를 통해 받는다.
최신 분기가 지금 공개된 파일과 같으면 다시 받지 않고 공개본을 그대로 쓴다(분기 자료).
금액 단위가 '당월'로 표기돼 있어 화면에는 금액 대신 비중·전년 같은 분기 대비 증감만 쓴다.
"""
import json, sys, time, urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

RELAY = "https://api.bldgrunner.com/seoulraw"
OUT = Path(__file__).resolve().parent.parent / "data" / "dongsales.json"
PUBLISHED = "https://cadence.bldgrunner.com/data/dongsales.json"
GU = {"11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구", "11215": "광진구", "11230": "동대문구",
      "11260": "중랑구", "11290": "성북구", "11305": "강북구", "11320": "도봉구", "11350": "노원구", "11380": "은평구",
      "11410": "서대문구", "11440": "마포구", "11470": "양천구", "11500": "강서구", "11530": "구로구", "11545": "금천구",
      "11560": "영등포구", "11590": "동작구", "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구",
      "11740": "강동구"}
SLOTS = ["00_06", "06_11", "11_14", "14_17", "17_21", "21_24"]
AGES = ["10", "20", "30", "40", "50", "60_ABOVE"]


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "cadence-build"}), timeout=90) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            print("  재시도", i + 1, url.split("?")[-1], e)
            time.sleep(5 * (i + 1))
    raise RuntimeError("relay failed: " + url)


def page(q, n):
    d = get(f"{RELAY}?svc=VwsmAdstrdSelngW&q={q}&page={n}")
    v = d.get("VwsmAdstrdSelngW") or {}
    return v.get("list_total_count", 0), v.get("row") or []


def quarters_back(k):
    now = datetime.now(timezone(timedelta(hours=9)))
    y, q = now.year, (now.month - 1) // 3 + 1
    out = []
    for _ in range(k):
        out.append(f"{y}{q}")
        q -= 1
        if q == 0:
            y, q = y - 1, 4
    return out


def rows_of(q):
    total, rows = page(q, 0)
    for n in range(1, (total + 999) // 1000):
        rows += page(q, n)[1]
    if len(rows) < total * 0.98:
        raise RuntimeError(f"{q}: {len(rows)}/{total} rows")
    return rows


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def summarize(rows):
    g = defaultdict(lambda: {"n": "", "s": 0.0, "wk": 0.0, "f": 0.0, "m": 0.0, "t": [0.0] * 6, "a": [0.0] * 6, "ind": defaultdict(float)})
    for r in rows:
        x = g[r["ADSTRD_CD"]]
        x["n"] = r["ADSTRD_CD_NM"]
        amt = num(r["THSMON_SELNG_AMT"])
        x["s"] += amt
        x["wk"] += num(r["WKEND_SELNG_AMT"])
        x["f"] += num(r["FML_SELNG_AMT"])
        x["m"] += num(r["ML_SELNG_AMT"])
        for i, k in enumerate(SLOTS):
            x["t"][i] += num(r[f"TMZON_{k}_SELNG_AMT"])
        for i, k in enumerate(AGES):
            x["a"][i] += num(r[f"AGRDE_{k}_SELNG_AMT"])
        x["ind"][r["SVC_INDUTY_CD_NM"]] += amt
    return g


def main():
    try:
        latest = next(q for q in quarters_back(6) if page(q, 0)[0] > 0)
    except StopIteration:
        print("행정동 추정매출: 최근 분기 자료 없음")
        return 1
    try:
        pub = get(PUBLISHED + f"?v={int(time.time())}", tries=1)
    except Exception:  # noqa: BLE001
        pub = None
    if pub and pub.get("quarter") == latest and pub.get("gu"):
        OUT.write_text(json.dumps(pub, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("행정동 추정매출: 공개본과 같은 분기", latest)
        return 0
    yoy = f"{int(latest[:4]) - 1}{latest[4]}"
    cur, prev = summarize(rows_of(latest)), summarize(rows_of(yoy))
    out = {"quarter": latest, "yoyQuarter": yoy, "source": "서울시 상권분석서비스(추정매출-행정동)", "gu": defaultdict(list)}
    pct = lambda a, b: round(a / b * 100, 1) if b else None
    for code, x in sorted(cur.items()):
        gu = GU.get(code[:5])
        if not gu or x["s"] <= 0:
            continue
        p = prev.get(code)
        top = sorted(x["ind"].items(), key=lambda kv: -kv[1])[:5]
        out["gu"][gu].append({
            "c": code, "n": x["n"],
            "yoy": round((x["s"] / p["s"] - 1) * 100, 1) if p and p["s"] > 0 else None,
            "wk": pct(x["wk"], x["s"]),
            "f": pct(x["f"], x["f"] + x["m"]),
            "t": [pct(v, sum(x["t"])) for v in x["t"]],
            "a": [pct(v, sum(x["a"])) for v in x["a"]],
            "top": [[k, pct(v, x["s"])] for k, v in top],
            "share": None,
        })
    # 구 안에서 매출 비중 (동끼리 규모 비교용, 금액 대신 비율)
    for gu, lst in out["gu"].items():
        tot = sum(cur[d["c"]]["s"] for d in lst)
        for d in lst:
            d["share"] = pct(cur[d["c"]]["s"], tot)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("행정동 추정매출:", latest, "대비", yoy, sum(len(v) for v in out["gu"].values()), "개 동")
    return 0


if __name__ == "__main__":
    sys.exit(main())
