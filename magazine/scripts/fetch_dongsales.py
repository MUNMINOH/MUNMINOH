"""서울시 상권분석서비스 행정동 추정매출 → magazine/data/dongsales.json

키는 Cloudflare Worker(api.bldgrunner.com/seoulraw)에만 있고, 이 스크립트는 그 중계를 통해 받는다.
최신 분기가 지금 공개된 파일과 같으면 다시 받지 않고 공개본을 그대로 쓴다(분기 자료).
금액은 분기 합계라 3으로 나눠 월평균으로 옮긴다(컬럼 이름은 '당월_매출_금액'이지만 열린데이터광장 OA-15572 질문 답변이 '분기당 매출 금액'·'분기 총 매출액'이라고 설명한다).
점포당 월평균 = 매출 자료가 있는 업종의 분기 매출 ÷ 같은 업종의 점포 수(점포-행정동) ÷ 3.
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
VER = 2          # 파일 모양이 바뀌면 올린다(공개본 재사용 판단)
STORE_FIELD = "SIMILR_INDUTY_STOR_CO"   # 유사_업종_점포_수 (프랜차이즈 포함)


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "cadence-build"}), timeout=90) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            print("  재시도", i + 1, url.split("?")[-1], e)
            time.sleep(5 * (i + 1))
    raise RuntimeError("relay failed: " + url)


def page(q, n, svc="VwsmAdstrdSelngW"):
    d = get(f"{RELAY}?svc={svc}&q={q}&page={n}")
    v = d.get(svc) or {}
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


def rows_of(q, svc="VwsmAdstrdSelngW"):
    total, rows = page(q, 0, svc)
    for n in range(1, (total + 999) // 1000):
        rows += page(q, n, svc)[1]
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


def per_store(ind_amt, stores, code):
    """업종별 [이름, 분기 매출, 점포 수]. 점포 수가 없는 업종은 평균에서 뺀다."""
    return [(k, v, stores.get((code, k), 0)) for k, v in ind_amt.items()]


def man(v):   # 원 → 만 원 (10만 원 단위로 반올림: 추정값이라 끝자리까지 쓰지 않는다)
    return int(round(v / 1e5) * 10)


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
    # 점포 수를 못 받아 금액이 빠진 공개본은 다시 쓰지 않고 새로 받는다
    if (pub and pub.get("v") == VER and pub.get("quarter") == latest and pub.get("gu")
            and any(x.get("avg") for l in pub["gu"].values() for x in l)):
        OUT.write_text(json.dumps(pub, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("행정동 추정매출: 공개본과 같은 분기", latest)
        return 0
    yoy = f"{int(latest[:4]) - 1}{latest[4]}"
    cur, prev = summarize(rows_of(latest)), summarize(rows_of(yoy))
    stores = defaultdict(float)   # (행정동 코드, 업종 이름) → 점포 수
    try:
        for r in rows_of(latest, "VwsmAdstrdStorW"):
            stores[(r["ADSTRD_CD"], r["SVC_INDUTY_CD_NM"])] += num(r.get(STORE_FIELD))
    except Exception as e:  # noqa: BLE001  점포 수를 못 받으면 금액 없이 비율만 낸다
        print("점포-행정동 받기 실패:", e)
        stores = {}
    out = {"v": VER, "quarter": latest, "yoyQuarter": yoy, "source": "서울시 상권분석서비스(추정매출-행정동)", "gu": defaultdict(list)}
    pct = lambda a, b: round(a / b * 100, 1) if b else None
    for code, x in sorted(cur.items()):
        gu = GU.get(code[:5])
        if not gu or x["s"] <= 0:
            continue
        p = prev.get(code)
        top = sorted(x["ind"].items(), key=lambda kv: -kv[1])[:5]
        ps = [t for t in per_store(x["ind"], stores, code) if t[2] > 0]
        s_amt, s_st = sum(t[1] for t in ps), sum(t[2] for t in ps)
        # 점포 수가 잡힌 업종이 매출의 90% 이상을 덮을 때만 평균을 낸다
        ok = bool(ps) and s_st >= 10 and s_amt >= x["s"] * 0.9
        out["gu"][gu].append({
            "c": code, "n": x["n"],
            "yoy": round((x["s"] / p["s"] - 1) * 100, 1) if p and p["s"] > 0 else None,
            "wk": pct(x["wk"], x["s"]),
            "f": pct(x["f"], x["f"] + x["m"]),
            "t": [pct(v, sum(x["t"])) for v in x["t"]],
            "a": [pct(v, sum(x["a"])) for v in x["a"]],
            "top": [[k, pct(v, x["s"])] for k, v in top],   # 업종별 점포당 금액은 점포 수가 적어 튀는 값이 많아 내지 않는다
            "st": int(round(s_st)) if ok else None,                 # 매출 자료가 있는 업종의 점포 수
            "avg": man(s_amt / s_st / 3) if ok else None,           # 점포당 월평균 추정 매출 (만 원)
            "amt": round(x["s"] / 3 / 1e8, 1),                      # 행정동 월평균 추정 매출 (억 원)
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
