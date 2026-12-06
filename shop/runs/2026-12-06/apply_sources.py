"""판매처_확인표.csv 에 적은 실제 판매처 값을 등록 자료에 넣고, 판매가·엑셀·현황판을 다시 만든다.

build_run.py 는 등록 자료를 처음부터 다시 만들어 고친 값을 지우므로 다시 돌리지 말고 이걸 쓴다.

    python shop/runs/2026-12-06/apply_sources.py            # 적용
    python shop/runs/2026-12-06/apply_sources.py --dry-run  # 파일은 안 고치고 결과만 보기

확인표에서 '판매처 링크'와 '정상가'가 둘 다 있는 줄만 적용한다. 빈 줄의 상품은 추정값 그대로 둔다.
- 한국 배송비(0=무료): 판매처가 한국으로 보내는 배송비 (정상가와 같은 통화). 0 이면 국제 배송비 0 으로 계산.
  비워 두면 settings.json 의 shipping 추정값을 쓴다.
- 판매처 옵션명(원문): 기록만 한다. 옵션 정리(listing.option_groups)는 사용자 확인 후 따로 고친다.
- 네이버 최저가(원): 적으면 추천 판매가와 비교해 10% 넘게 비싸면 '비쌈'으로 표시한다.
"""
import argparse
import csv
import datetime as dt
import json
import sys
from pathlib import Path

RUN = Path(__file__).resolve().parent
REPO = RUN.parents[2]
sys.path.insert(0, str(REPO / "shop"))
import catalog as cat  # noqa: E402
import make_dashboard as mdb  # noqa: E402
import pricing  # noqa: E402
import shop  # noqa: E402

SHEET = RUN / "판매처_확인표.csv"
XLSX = RUN / "스마트스토어_등록준비_20261206.xlsx"
RESULT = RUN / "판매처_확정결과.md"
PRICY = 1.10  # 네이버 최저가보다 이만큼 넘게 비싸면 경고


def num(text):
    m = pricing.parse_money(text)
    return m[0] if m else None


def read_sheet() -> dict[str, dict]:
    with SHEET.open(encoding="utf-8-sig", newline="") as f:
        return {r["상품코드"].strip(): r for r in csv.DictReader(f) if r.get("상품코드")}


def apply_row(meta: dict, r: dict, st: dict) -> bool:
    url, price = r.get("판매처 링크", "").strip(), num(r.get("정상가"))
    if not (url and price):
        return False
    cur = (r.get("통화") or "USD").strip().upper()
    meta["source_url"] = url
    meta["cost"] = {"amount": price, "currency": cur}
    meta["cost_estimated"] = False
    w = num(r.get("무게kg"))
    if w:
        meta["weight_kg"] = w
    ship = r.get("한국 배송비(0=무료)", "").strip()
    if ship != "":
        amt = num(ship) or 0.0
        krw = pricing.to_krw(amt, cur, st)
        if cur != "KRW":
            krw *= 1 + st.get("card_fx_fee_pct", 0) / 100
        meta["shipping_krw"] = round(krw)
    else:
        meta.pop("shipping_krw", None)
    meta["source_info"] = {k: r.get(k, "").strip() for k in ("배송 기간", "평점", "판매 수", "판매처 옵션명(원문)", "메모")}
    meta["source_info"]["확인일"] = dt.date.today().isoformat()
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    st = pricing.load_settings()
    sheet = read_sheet() if SHEET.exists() else {}
    rows = []
    for it in cat.load_catalog(RUN / "listings"):
        meta, r = it["meta"], sheet.get(it["code"], {})
        changed = apply_row(meta, r, st) if r else False
        q = pricing.quote(meta["cost"]["amount"], meta["cost"]["currency"], weight_kg=meta.get("weight_kg", 0),
                          origin=meta.get("origin", ""), shipping_krw=meta.get("shipping_krw"), st=st)
        meta["quote"], meta["price"] = q, q["recommended"]["price"]
        naver = num(r.get("네이버 최저가(원)")) if r else None
        verdict = "-" if not naver else ("비쌈" if q["recommended"]["price"] > naver * PRICY else "괜찮음")
        rows.append((it, changed, q, naver, verdict))
        if args.dry_run:
            continue
        path = it["dir"] / "listing.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data["meta"] = meta
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        shop.write_options_csv(it["listing"], it["dir"] / "options.csv")
        (it["dir"] / "listing.md").write_text(shop.listing_md(it["listing"], it["check"], meta), encoding="utf-8")

    md = ["# 판매처 확정 결과", "", f"> {dt.date.today()} 기준. '추정'은 아직 판매처를 정하지 않아 추정 매입가로 계산한 값입니다.", "",
          "| 코드 | 상품 | 판매처 | 매입가 | 배송비 | 원가 | 추천 판매가 | 남는 돈 | 네이버 최저가 | 판정 |",
          "|---|---|---|---|---|---|---|---|---|---|"]
    for it, changed, q, naver, verdict in rows:
        m, rec = it["meta"], q["recommended"]
        src = f"[링크]({m['source_url']})" if m.get("source_url") else "미정"
        est = " (추정)" if m.get("cost_estimated") else ""
        md.append(f"| {it['code']} | {it['dir'].name} | {src} | {m['cost']['amount']} {m['cost']['currency']}{est} | {q['shipping']:,} | "
                  f"{q['landed']:,} | **{rec['price']:,}** | {rec['profit']:,} | {f'{naver:,.0f}' if naver else '-'} | {verdict} |")
    text = "\n".join(md) + "\n"
    print(text)
    if args.dry_run:
        print("(--dry-run: 파일은 고치지 않았습니다)")
        return
    RESULT.write_text(text, encoding="utf-8")
    items = cat.load_catalog(RUN / "listings")
    stats = cat.export_xlsx(items, XLSX)
    mdb.build(RUN, RUN / "dashboard.html", run_name="2026-12-06 첫 등록 30개")
    n = sum(1 for _, c, *_ in rows if c)
    print(f"판매처 적용 {n}개 · 엑셀 {XLSX.name} {stats} · 현황판 dashboard.html · 결과표 {RESULT.name}")


if __name__ == "__main__":
    main()
