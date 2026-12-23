"""중개소 개업 분석 자료 → magazine/data/brokers.json (행정동별 중개소 수·올해 등록·세대수·예상 월매출과 지도 경계)

서울 열린데이터광장 파일이 커서(매매·전월세 합쳐 약 100MB) 배포 때마다 받지 않고, 분기에 한 번 손으로 돌려 결과만 저장소에 넣는다.
  pip install pyshp pyproj shapely
  python magazine/scripts/make_brokers.py <내려받은 폴더> <수집일 YYYY-MM-DD>
폴더에 둘 파일 (모두 CSV 내려받기, cp949):
  reg.csv     OA-23037 부동산 중개업소 정보          sale.csv  OA-21275 부동산 실거래가
  rent/*.csv  OA-21276 부동산 전월세가 (구별로 나눠도 됨)   hh.csv    OA-22183 상권분석서비스(상주인구-행정동)
  dong.zip    OA-22160 상권분석서비스(영역-행정동)
중개업자 이름·전화번호는 읽기만 하고 저장하지 않는다. 결과에는 동별 개수만 남는다.
"""
import collections as C
import csv
import datetime as dt
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "brokers.json"
# 서울특별시 주택 중개보수 등에 관한 조례 별표 1 상한요율: (미만 금액, 요율, 한도액)
SALE = [(5e7, .006, 25e4), (2e8, .005, 80e4), (9e8, .004, 0), (12e8, .005, 0), (15e8, .006, 0), (9e99, .007, 0)]
RENT = [(5e7, .005, 20e4), (1e8, .004, 30e4), (6e8, .003, 0), (12e8, .004, 0), (15e8, .005, 0), (9e99, .006, 0)]
MIN_HH = 1000   # 세대수가 이보다 적은 동은 도심이거나 재건축·입주가 자료에 덜 반영된 곳이라 경쟁 순위에서 뺀다


def cap(v, table):
    for lim, rate, top in table:
        if v < lim:
            return min(v * rate, top or 9e99)


def fee_sale(v, officetel=False):
    return v * .005 if officetel else cap(v, SALE)


def fee_rent(deposit, monthly, officetel=False):
    v = deposit + monthly * 100
    if v < 5e7:                       # 환산액이 5천만 원 미만이면 월세 × 70
        v = deposit + monthly * 70
    return v * .004 if officetel else cap(v, RENT)


def grades(vals):
    """세대수/중개소가 적을수록 경쟁이 세다. 적은 순으로 5등분해 5(매우 높음)~1(매우 낮음)."""
    order = sorted(vals, key=vals.get)
    return {k: (i + 1, 5 - i * 5 // len(order)) for i, k in enumerate(order)}


def rows(path):
    with open(path, encoding="cp949", errors="replace", newline="") as fp:
        r = csv.reader(fp)
        head = next(r)
        for x in r:
            if len(x) == len(head):
                yield dict(zip(head, x))


def main(src, day):
    import shapefile
    import shapely
    from pyproj import Transformer
    from shapely.geometry import shape

    asof = dt.date.fromisoformat(day)
    # 계약 뒤 30일 안에 신고하므로 지난달까지만, 올해 접수 자료만 받으므로 올해 1월부터
    months = asof.month - 1
    lo, hi = f"{asof.year}0101", f"{asof.year}{months:02d}31"
    assert months >= 6, "반년 치가 안 되면 월평균이 흔들린다: 지난해 자료를 함께 받아 기간을 고칠 것"

    sf = shapefile.Reader(str(src / "dong.zip"), encoding="utf-8")
    codes = [r[0] for r in sf.records()]
    name = {r[0]: r[1] for r in sf.records()}
    geo = [shapely.make_valid(shape(s.__geo_interface__)) for s in sf.shapes()]
    tree = shapely.STRtree(geo)
    to_tm = Transformer.from_crs(5179, 5181, always_xy=True)

    off, new, by_l, pair, l_name, gu_of, lost, seen = C.Counter(), C.Counter(), C.Counter(), C.Counter(), {}, {}, 0, set()
    for x in rows(src / "reg.csv"):
        if x["시스템등록번호"] in seen or x["상태구분"] != "영업중":
            continue
        seen.add(x["시스템등록번호"])
        law = x["법정동코드"]
        l_name[law] = x["법정동명"]
        by_l[law] += 1
        try:
            hit = tree.query(shapely.Point(*to_tm.transform(float(x["X좌표"]), float(x["Y좌표"]))), predicate="within")
        except ValueError:
            hit = []
        if not len(hit):
            lost += 1
            continue
        c = codes[hit[0]]
        off[c] += 1
        pair[c, law] += 1
        gu_of[c[:5]] = gu_of.get(c[:5]) or C.Counter()
        gu_of[c[:5]][x["자치구명"]] += 1
        no = x["중개업등록번호"].split("-")
        new[c] += len(no) == 3 and no[1] == str(asof.year)

    fee, n_sale, n_rent, months_seen = C.Counter(), C.Counter(), C.Counter(), C.Counter()
    for x in rows(src / "sale.csv"):
        if lo <= x["계약일"] <= hi and not x["취소일"] and x["신고구분"] == "중개거래":
            law = x["자치구코드"] + x["법정동코드"]
            fee[law] += 2 * fee_sale(float(x["물건금액(만원)"]) * 1e4, x["건물용도"] == "오피스텔")
            n_sale[law] += 1
            months_seen["매매" + x["계약일"][4:6]] += 1
    for f in sorted((src / "rent").glob("*.csv")):
        for x in rows(f):
            if lo <= x["계약일"] <= hi and x["신규갱신여부"] == "신규":
                law = x["자치구코드"] + x["법정동코드"]
                fee[law] += 2 * fee_rent(float(x["보증금(만원)"] or 0) * 1e4, float(x["임대료(만원)"] or 0) * 1e4, x["건물용도"] == "오피스텔")
                n_rent[law] += 1
                months_seen["전월세" + x["계약일"][4:6]] += 1
    assert len(months_seen) == months * 2, f"빠진 달이 있다: {sorted(months_seen)}"

    hh_rows = list(rows(src / "hh.csv"))
    quarter = max(x["기준_년분기_코드"] for x in hh_rows)
    hh = {x["행정동_코드"]: int(x["총_가구_수"]) for x in hh_rows if x["기준_년분기_코드"] == quarter}

    # 화면용 경계: 1000칸 너비 SVG 경로
    box = shapely.total_bounds(geo)
    k = 1000 / (box[2] - box[0])

    def path(p):
        o = ""
        for q in getattr(p, "geoms", [p]):
            if q.geom_type == "Polygon" and q.area > 200:
                o += "M" + "L".join(f"{(x - box[0]) * k:.1f} {(box[3] - y) * k:.1f}" for x, y in q.exterior.coords[:-1]) + "Z"
        return o

    grade = grades({c: hh[c] / off[c] for c in codes if off[c] and hh.get(c, 0) >= MIN_HH})
    out, gus = [], {}
    for c, g in zip(codes, geo):
        laws = sorted(((law, n) for (cc, law), n in pair.items() if cc == c), key=lambda z: -z[1])
        # 실거래는 법정동까지만 나온다. 행정동 값 = 걸친 법정동의 '중개소 1곳당 값'을 중개소 수로 가중평균
        per = lambda t: sum(n * t[law] / by_l[law] for law, n in laws) / off[c] / months if off[c] else None
        gu = gu_of[c[:5]].most_common(1)[0][0]
        gus.setdefault(gu, []).append(g)
        out.append(dict(c=c, gu=gu, n=name[c], off=off[c], new=new[c], hh=hh.get(c),
                        rank=grade.get(c, (None, None))[0], lv=grade.get(c, (None, None))[1],
                        fee=off[c] and round(per(fee) / 1e4), s=off[c] and round(per(n_sale), 2), r=off[c] and round(per(n_rent), 2),
                        l=[l_name[law] for law, _ in laws], p=path(shapely.simplify(g, 18))))
    gu_paths = {}
    for gu, gs in gus.items():
        u = shapely.union_all([x.buffer(3) for x in gs])
        at = u.representative_point()
        gu_paths[gu] = [path(shapely.simplify(u, 25)), round((at.x - box[0]) * k), round((box[3] - at.y) * k)]
    fees = sorted(o["fee"] for o in out if o["off"])
    res = dict(asOf=day, year=asof.year, months=months, quarter=quarter, h=round((box[3] - box[1]) * k), ranked=len(grade),
               total=sum(off.values()), newTotal=sum(new.values()), hh=sum(hh[c] for c in codes), feeMid=fees[len(fees) // 2],
               gu=gu_paths, d=out)
    OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"동 {len(out)} · 영업 중 {sum(by_l.values())} (위치 없음 {lost}) · 올해 등록 {res['newTotal']} · 세대 {res['hh']:,} · 매매 {sum(n_sale.values()):,} · 신규 전월세 {sum(n_rent.values()):,}"
          f" · 1곳당 월 중간값 {res['feeMid']}만 · {OUT.stat().st_size // 1024}KB")
    print(sorted(months_seen.items()))


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2])
