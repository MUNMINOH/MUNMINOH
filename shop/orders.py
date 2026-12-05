"""스마트스토어 주문 엑셀 → 발주 시트, 그리고 판매 성과.

    python shop/shop.py orders 스마트스토어_주문.xlsx --password 1234
    python shop/shop.py report

- 발주 시트(output/orders/발주_날짜.xlsx): 주문마다 해외 판매처 링크, 원본(발주용) 옵션, 매입가,
  통관부호 형식 검사, 합산과세 위험을 한 줄로.
- 판매 장부(output/sales/ledger.csv): 개인정보(이름·전화·주소·통관부호)는 빼고 주문번호·상품·금액만 누적.
- 판매 성과(output/sales/report.json): 상품별 30일 주문·매출·추정 이익, 주력/가능성/정리 후보 분류.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
from collections import defaultdict
from pathlib import Path

import catalog as cat
import pricing

# 스마트스토어 엑셀 열 이름 후보 (양식이 바뀌어도 찾도록 여러 개)
FIELDS = {
    "item_no": ["상품주문번호"],
    "order_no": ["주문번호"],
    "date": ["결제일", "주문일시", "결제일시", "발주확인일"],
    "status": ["주문상태", "주문 상태"],
    "claim": ["클레임상태", "클레임 상태"],
    "product_id": ["상품번호"],
    "product": ["상품명"],
    "option": ["옵션정보", "옵션 정보"],
    "qty": ["수량"],
    "seller_code": ["판매자 상품코드", "판매자상품코드"],
    "amount": ["최종 상품별 총 주문금액", "상품별 총 주문금액", "총 주문금액", "총주문금액", "결제금액"],
    "buyer": ["구매자명"],
    "recipient": ["수취인명"],
    "phone": ["수취인연락처1", "수취인 연락처1", "수취인연락처"],
    "zip": ["우편번호"],
    "address": ["통합배송지", "배송지", "기본배송지", "수취인주소"],
    "address2": ["상세배송지"],
    "customs_id": ["개인통관고유부호", "개인통관 고유부호"],
    "message": ["배송메세지", "배송메시지", "배송 메세지"],
}
REQUIRED = ["item_no", "product", "qty"]


def _norm(s) -> str:
    return re.sub(r"\s+", "", str(s or ""))


def read_rows(path: Path, password: str = "") -> list[list]:
    """xlsx(비밀번호 가능) 또는 csv 를 행 목록으로."""
    suffix = path.suffix.lower()
    if suffix == ".csv":
        for enc in ("utf-8-sig", "cp949"):
            try:
                with path.open(encoding=enc, newline="") as f:
                    return list(csv.reader(f))
            except UnicodeDecodeError:
                continue
        raise ValueError("CSV 인코딩을 읽지 못했습니다.")
    from openpyxl import load_workbook

    data = path.read_bytes()
    if data[:8] == bytes.fromhex("D0CF11E0A1B11AE1"):  # 암호가 걸린 엑셀 (OLE 컨테이너)
        if not password:
            raise ValueError("비밀번호가 걸린 엑셀입니다. --password 로 다운로드할 때 정한 비밀번호를 넣어 주세요.")
        try:
            import msoffcrypto
        except ImportError:
            raise ValueError("비밀번호 엑셀을 열려면 pip install msoffcrypto-tool 이 필요합니다.")
        office = msoffcrypto.OfficeFile(io.BytesIO(data))
        try:
            office.load_key(password=password)
            buf = io.BytesIO()
            office.decrypt(buf)
        except Exception:
            raise ValueError("엑셀 비밀번호가 맞지 않습니다.")
        data = buf.getvalue()
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    ws = wb.worksheets[0]
    return [list(r) for r in ws.iter_rows(values_only=True)]


def map_columns(rows: list[list]) -> tuple[int, dict[str, int]]:
    """머리글 줄을 찾고 필드 → 열 번호. 위쪽 안내 줄이 있어도 첫 10줄에서 찾는다."""
    for hi, row in enumerate(rows[:10]):
        names = [_norm(c) for c in row]
        if "상품주문번호" in names or ("상품명" in names and "수량" in names):
            cols = {}
            for field, cands in FIELDS.items():
                for c in cands:
                    if _norm(c) in names:
                        cols[field] = names.index(_norm(c))
                        break
            missing = [f for f in REQUIRED if f not in cols]
            if missing:
                raise ValueError("주문 엑셀에서 필요한 열을 못 찾았습니다: " + ", ".join(FIELDS[m][0] for m in missing))
            return hi, cols
    raise ValueError("주문 엑셀의 머리글(상품주문번호, 상품명, 수량)을 찾지 못했습니다.")


def _num(v) -> float:
    try:
        return float(str(v).replace(",", "").strip() or 0)
    except ValueError:
        return 0.0


def _date(v) -> str:
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%Y-%m-%d")
    m = re.search(r"(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})", str(v or ""))
    return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}" if m else ""


def parse_orders(path: Path, password: str = "") -> list[dict]:
    rows = read_rows(path, password)
    hi, cols = map_columns(rows)
    out = []
    for r in rows[hi + 1:]:
        get = lambda f: (r[cols[f]] if f in cols and cols[f] < len(r) else None)  # noqa: E731
        if not get("item_no") and not get("product"):
            continue
        o = {f: ("" if get(f) is None else str(get(f)).strip()) for f in FIELDS}
        o["qty"] = int(_num(get("qty")) or 1)
        o["amount"] = _num(get("amount"))
        o["date"] = _date(get("date"))
        o["item_no"] = re.sub(r"\.0$", "", o["item_no"])
        out.append(o)
    return out


def parse_option(text: str) -> list[tuple[str, str]]:
    """'색상: 블루 / 구성: 패들 1개' → [('색상','블루'), ('구성','패들 1개')]"""
    pairs = []
    for part in re.split(r"\s*/\s*|\n", text or ""):
        if ":" in part:
            k, v = part.split(":", 1)
            pairs.append((k.strip(), v.strip()))
        elif part.strip():
            pairs.append(("", part.strip()))
    return pairs


def match_item(o: dict, items: list[dict]) -> dict | None:
    code = o.get("seller_code", "").strip()
    if code:
        for it in items:
            if it["code"] == code:
                return it
    name = _norm(o.get("product"))
    for it in items:
        if name and name in (_norm(cat.final_name(it)), _norm(it["listing"]["product_name"])):
            return it
    return None


CUSTOMS_RE = re.compile(r"^P\d{12}$")


def build_po(orders: list[dict], items: list[dict]) -> list[dict]:
    """주문 → 발주 줄. warnings 에 사람이 확인할 것."""
    same_day = defaultdict(int)
    for o in orders:
        same_day[(o["recipient"], o["date"])] += 1
    st = pricing.load_settings()
    po = []
    for o in orders:
        it = match_item(o, items)
        warn = []
        src_opt, url, unit_cost = "", "", ""
        if it:
            omap = cat.option_map(it)
            src_opt = " / ".join(f"{k}: {omap.get(v, v + ' (원본 못 찾음)')}" if k else omap.get(v, v)
                                 for k, v in parse_option(o["option"]))
            url = it["meta"].get("source_url", "")
            if not url:
                warn.append("판매처 링크 없음")
            c = it["meta"].get("cost")
            if c:
                unit_cost = round(pricing.to_krw(c["amount"], c["currency"], st))
        else:
            warn.append("등록 자료와 연결 안 됨 (판매자상품코드 확인)")
        cid = o["customs_id"].upper().replace("-", "").replace(" ", "")
        if not cid:
            warn.append("개인통관고유부호 없음 → 고객에게 요청")
        elif not CUSTOMS_RE.match(cid):
            warn.append("통관부호 형식 이상 (P+숫자 12자리)")
        if o["buyer"] and o["recipient"] and o["buyer"] != o["recipient"]:
            warn.append("구매자와 수취인이 다름 → 통관부호가 수취인 명의인지 확인")
        if same_day[(o["recipient"], o["date"])] > 1:
            warn.append("같은 날 같은 수취인 여러 건 → 합산과세 주의, 나눠 발송 검토")
        if o["claim"]:
            warn.append("클레임: " + o["claim"])
        po.append({
            "상태": "발주대기", "상품주문번호": o["item_no"], "결제일": o["date"],
            "상품코드": it["code"] if it else o.get("seller_code", ""),
            "상품명": o["product"], "주문 옵션": o["option"], "발주 옵션(원본)": src_opt, "수량": o["qty"],
            "해외 판매처": url, "예상 매입가(원)": unit_cost * o["qty"] if unit_cost != "" else "",
            "결제금액": int(o["amount"]) if o["amount"] else "",
            "수취인": o["recipient"], "연락처": o["phone"], "우편번호": o["zip"],
            "주소": " ".join(x for x in (o["address"], o["address2"]) if x), "개인통관고유부호": cid,
            "배송메시지": o["message"], "확인 필요": "\n".join(warn),
            "현지 주문번호": "", "현지 송장": "", "국내 송장": "", "메모": "",
        })
    return po


def write_po_xlsx(po: list[dict], path: Path) -> None:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.worksheet.datavalidation import DataValidation

    wb = Workbook()
    ws = wb.active
    ws.title = "발주"
    head = list(po[0].keys()) if po else ["상태"]
    ws.append(head)
    widths = {"상품명": 34, "주문 옵션": 22, "발주 옵션(원본)": 26, "해외 판매처": 34, "주소": 36, "확인 필요": 40}
    for i, h in enumerate(head, 1):
        c = ws.cell(1, i)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="0B5D63")
        ws.column_dimensions[c.column_letter].width = widths.get(h, 13)
    warn_fill = PatternFill("solid", fgColor="FFF1D6")
    for row in po:
        ws.append([row[h] for h in head])
        r = ws.max_row
        for cell in ws[r]:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
        if row["확인 필요"]:
            ws.cell(r, head.index("확인 필요") + 1).fill = warn_fill
        if row["해외 판매처"]:
            c = ws.cell(r, head.index("해외 판매처") + 1)
            c.hyperlink = row["해외 판매처"]
            c.font = Font(color="0B5D63", underline="single")
    dv = DataValidation(type="list", formula1='"발주대기,발주완료,현지배송중,통관중,국내배송중,배송완료,취소"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"A2:A{max(2, ws.max_row)}")
    ws.freeze_panes = "C2"
    wb.save(path)


# ------------------------------------------------------------------ 판매 장부 (개인정보 없음)

LEDGER_COLS = ["item_no", "order_no", "date", "code", "product", "option", "qty", "amount", "status", "claim"]


def update_ledger(orders: list[dict], items: list[dict], path: Path) -> tuple[int, int]:
    """상품주문번호 기준으로 추가·갱신. (새로 추가, 갱신) 개수."""
    rows = {}
    if path.exists():
        with path.open(encoding="utf-8-sig", newline="") as f:
            rows = {r["item_no"]: r for r in csv.DictReader(f)}
    added = updated = 0
    for o in orders:
        it = match_item(o, items)
        r = {"item_no": o["item_no"], "order_no": o["order_no"], "date": o["date"],
             "code": it["code"] if it else o.get("seller_code", ""), "product": o["product"],
             "option": o["option"], "qty": o["qty"], "amount": int(o["amount"]), "status": o["status"], "claim": o["claim"]}
        if o["item_no"] in rows:
            updated += 1
        else:
            added += 1
        rows[o["item_no"]] = r
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=LEDGER_COLS)
        w.writeheader()
        for r in sorted(rows.values(), key=lambda r: (r["date"], r["item_no"])):
            w.writerow({k: r.get(k, "") for k in LEDGER_COLS})
    return added, updated


CANCELLED = ("취소", "반품", "환불")


def sales_report(ledger: Path, items: list[dict], *, today: dt.date | None = None, days: int = 30,
                 hot_orders: int = 5, stale_days: int = 30) -> dict:
    """상품별 최근 N일 성과와 분류. 취소·반품은 매출에서 뺀다."""
    today = today or dt.date.today()
    start = today - dt.timedelta(days=days - 1)
    rows = []
    if ledger.exists():
        with ledger.open(encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
    st = pricing.load_settings()
    fee_rate = (st["naver_fees"]["sales_fee_pct"] + st["naver_fees"]["payment_fee_pct"]) / 100

    by = {it["code"]: {"code": it["code"], "product": cat.final_name(it), "created": it["meta"].get("created", ""),
                       "price": it["meta"].get("price") or "", "orders": 0, "qty": 0, "revenue": 0, "profit": 0,
                       "cancelled": 0, "last_order": "", "has_cost": bool(it["meta"].get("quote"))} for it in items}
    daily = defaultdict(lambda: {"orders": 0, "revenue": 0})
    for r in rows:
        d = r["date"]
        if not d:
            continue
        code = r["code"] or "(연결 안 됨)"
        p = by.setdefault(code, {"code": code, "product": r["product"], "created": "", "price": "", "orders": 0, "qty": 0,
                                 "revenue": 0, "profit": 0, "cancelled": 0, "last_order": "", "has_cost": False})
        p["last_order"] = max(p["last_order"], d)
        if not (start.isoformat() <= d <= today.isoformat()):
            continue
        if any(x in (r["status"] + r["claim"]) for x in CANCELLED):
            p["cancelled"] += 1
            continue
        qty, amt = int(_num(r["qty"]) or 1), int(_num(r["amount"]))
        p["orders"] += 1
        p["qty"] += qty
        p["revenue"] += amt
        it = next((i for i in items if i["code"] == code), None)
        q = it and it["meta"].get("quote")
        if q:  # 실제 결제금액 기준으로 다시 계산: 금액 - 원가×수량 - 수수료 - 부가세
            landed = q["landed"] * qty
            vat_k = st["vat"]["rate_pct"] / (100 + st["vat"]["rate_pct"])
            mode = st["vat"]["mode"]
            vat = amt * vat_k if mode == "full" else (max(0, amt - landed) * vat_k if mode == "fee" else 0)
            p["profit"] += round(amt - landed - amt * fee_rate - vat)
        daily[d]["orders"] += 1
        daily[d]["revenue"] += amt

    products = []
    for p in by.values():
        age = (today - dt.date.fromisoformat(p["created"])).days if p["created"] else None
        if p["orders"] >= hot_orders:
            p["group"] = "주력"
        elif p["orders"] > 0:
            p["group"] = "가능성"
        elif age is not None and age >= stale_days:
            p["group"] = "정리 후보"
        else:
            p["group"] = "지켜보기"
        p["days_listed"] = age
        products.append(p)
    products.sort(key=lambda p: (-p["revenue"], p["code"]))
    series = [{"date": (start + dt.timedelta(days=i)).isoformat(), **daily.get((start + dt.timedelta(days=i)).isoformat(),
               {"orders": 0, "revenue": 0})} for i in range(days)]
    tot = {k: sum(p[k] for p in products) for k in ("orders", "qty", "revenue", "profit", "cancelled")}
    return {"from": start.isoformat(), "to": today.isoformat(), "days": days, "totals": tot,
            "profit_partial": any(p["orders"] and not p["has_cost"] for p in products),
            "products": products, "daily": series, "ledger_rows": len(rows)}
