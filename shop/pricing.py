"""판매가·마진 계산. shop/settings.json 의 환율·배송비·수수료·부가세 방식을 쓴다.

    python shop/shop.py price 12.99 --weight 0.3
    python shop/shop.py price "¥45" --weight 0.2 --sell 19900
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

SETTINGS = Path(__file__).resolve().parent / "settings.json"

_CUR_WORDS = [
    (r"\$|usd|달러|불", "USD"),
    (r"¥|cny|rmb|위안|元", "CNY"),
    (r"円|jpy|엔", "JPY"),
    (r"€|eur|유로", "EUR"),
    (r"₩|krw|원", "KRW"),
]


def load_settings(path: Path | None = None) -> dict:
    return json.loads((path or SETTINGS).read_text(encoding="utf-8"))


def parse_money(text, default_currency: str = "USD") -> tuple[float, str] | None:
    """'12.99', '$12.99', '12.99달러', '¥45', '45위안', '23,000원' → (금액, 통화)."""
    if text is None or text == "":
        return None
    if isinstance(text, (int, float)):
        return float(text), default_currency
    s = str(text).strip()
    m = re.search(r"\d[\d,]*(?:\.\d+)?", s)
    if not m:
        return None
    amount = float(m.group(0).replace(",", ""))
    low = s.lower()
    for pat, cur in _CUR_WORDS:
        if re.search(pat, low):
            return amount, cur
    return amount, default_currency


def to_krw(amount: float, currency: str, st: dict) -> float:
    if currency == "KRW":
        return amount
    rate = st["exchange_rates"].get(currency)
    if not rate:
        raise ValueError(f"settings.json 에 {currency} 환율이 없습니다.")
    return amount * rate


def round_price(p: float, st: dict) -> int:
    step, end = st.get("price_round_to", 1000), st.get("price_ending", 900)
    if not step:
        return int(math.ceil(p))
    if end and end < step:
        return int(math.ceil((p - end) / step) * step + end)
    return int(math.ceil(p / step) * step)


def quote(price, currency: str = "USD", *, weight_kg: float = 0.0, qty: int = 1, origin: str = "",
          sell_price: float | None = None, st: dict | None = None, shipping_krw: float | None = None) -> dict:
    """매입가로 원가·추천 판매가·이익을 계산한다. 반환값의 금액은 모두 원.

    shipping_krw 를 주면 settings.json 의 배송비 대신 그 값을 쓴다 (판매처 무료배송이면 0).
    """
    st = st or load_settings()
    warnings: list[str] = []

    item = to_krw(price * qty, currency, st)
    fx_fee = item * st.get("card_fx_fee_pct", 0) / 100 if currency != "KRW" else 0
    sh = st["shipping"]
    if shipping_krw is not None:
        shipping = float(shipping_krw)
    else:
        shipping = sh["base_krw"] + sh["per_kg_krw"] * max(weight_kg or 0, sh.get("min_kg", 0)) if (sh["base_krw"] or sh["per_kg_krw"]) else 0
    if shipping_krw is None and not weight_kg and sh["per_kg_krw"]:
        warnings.append(f"무게를 모르면 최소 {sh.get('min_kg', 0)}kg 로 계산합니다. --weight 를 넣으면 정확해져요.")

    cu = st["customs"]
    usd_value = item / st["exchange_rates"]["USD"]
    limit = cu["duty_free_usd_from_us"] if origin.upper() == "US" else cu["duty_free_usd"]
    customs = 0.0
    if usd_value > limit:
        base = item + shipping
        duty = base * cu["duty_pct"] / 100
        customs = duty + (base + duty) * cu["import_vat_pct"] / 100
        warnings.append(f"물품가 약 ${usd_value:,.0f} 로 면세 한도 ${limit} 를 넘어 관부가세 약 {customs:,.0f}원을 원가에 넣었습니다.")

    landed = item + fx_fee + shipping + customs

    fees = st["naver_fees"]
    f = (fees["sales_fee_pct"] + fees["payment_fee_pct"] + st.get("return_reserve_pct", 0)) / 100
    v = st["vat"]
    k = v["rate_pct"] / (100 + v["rate_pct"])  # 부가세 포함 금액 안의 부가세 비율 (10% → 1/11)
    mode = v.get("mode", "fee")
    if mode == "full":
        a, b = 1 - f - k, 1.0
    elif mode == "none":
        a, b = 1 - f, 1.0
    else:  # fee: 판매가 - 원가(수수료 부분)에만 부가세
        a, b = 1 - f - k, 1 - k

    def profit_at(p: float) -> dict:
        fee_amt = p * f
        if mode == "full":
            vat = p * k
        elif mode == "none":
            vat = 0.0
        else:
            vat = max(0.0, p - landed) * k
        prof = p - landed - fee_amt - vat
        return {"price": round(p), "fees": round(fee_amt), "vat": round(vat), "profit": round(prof),
                "margin_pct": round(prof / p * 100, 1) if p else 0.0}

    m = st.get("target_margin_pct", 0) / 100
    minp = st.get("min_profit_krw", 0)
    if a - m <= 0:
        raise ValueError("목표 마진이 수수료·부가세를 빼고 남는 비율보다 큽니다. settings.json 의 target_margin_pct 를 낮추세요.")
    need = max(landed * b / (a - m), (minp + landed * b) / a)
    rec = round_price(need, st)
    out = {
        "input": {"price": price, "currency": currency, "qty": qty, "weight_kg": weight_kg, "origin": origin},
        "item_krw": round(item), "fx_fee": round(fx_fee), "shipping": round(shipping), "customs": round(customs),
        "landed": round(landed), "fee_pct": round(f * 100, 2), "vat_mode": mode,
        "break_even": round_price(landed * b / a, st),
        "recommended": profit_at(rec),
        "warnings": warnings,
    }
    if sell_price:
        out["at_sell_price"] = profit_at(float(sell_price))
        if out["at_sell_price"]["profit"] < 0:
            warnings.append("입력한 판매가로는 팔수록 손해입니다.")
    return out


def quote_text(q: dict) -> str:
    i = q["input"]
    lines = [
        f"매입가 {i['price']:,} {i['currency']} x {i['qty']}개, 무게 {i['weight_kg'] or '-'}kg",
        f"  물품가(원)      {q['item_krw']:>10,}",
        f"  해외결제 수수료 {q['fx_fee']:>10,}",
        f"  국제 배송비     {q['shipping']:>10,}",
    ]
    if q["customs"]:
        lines.append(f"  관부가세        {q['customs']:>10,}")
    lines += [
        f"  = 원가          {q['landed']:>10,}",
        f"수수료·반품충당 {q['fee_pct']}% / 부가세 방식: {q['vat_mode']}",
        f"손익분기 판매가  {q['break_even']:>10,}원",
    ]
    r = q["recommended"]
    lines.append(f"추천 판매가      {r['price']:>10,}원 → 이익 {r['profit']:,}원 (마진 {r['margin_pct']}%, 수수료 {r['fees']:,} · 부가세 {r['vat']:,})")
    if "at_sell_price" in q:
        s = q["at_sell_price"]
        lines.append(f"입력 판매가      {s['price']:>10,}원 → 이익 {s['profit']:,}원 (마진 {s['margin_pct']}%)")
    lines += [f"  ! {w}" for w in q["warnings"]]
    return "\n".join(lines)
