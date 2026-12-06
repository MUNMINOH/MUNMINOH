"""등록 자료 목록(카탈로그)과 스마트스토어 대량 등록 엑셀.

카탈로그 = output/listings/*/listing.json (+ 추가 폴더). 상품코드(P0001…)로 주문과 연결된다.
"""

from __future__ import annotations

import html
import json
from pathlib import Path


def load_catalog(*dirs: Path) -> list[dict]:
    """listing.json 들을 읽어 [{dir, code, meta, listing, check}] 로. 상품코드가 같으면 먼저 읽은 것을 쓴다."""
    items, seen = [], set()
    for d in dirs:
        for p in sorted(Path(d).glob("*/listing.json")):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
            except (ValueError, OSError):
                continue
            meta = data.get("meta") or {}
            code = meta.get("code") or p.parent.name
            if code in seen:
                continue
            seen.add(code)
            items.append({"dir": p.parent, "code": code, "meta": meta, "listing": data["listing"],
                          "check": data.get("check")})
    return items


def final_name(item: dict) -> str:
    c = item.get("check")
    return (c or {}).get("safe_product_name") or item["listing"]["product_name"]


def final_tags(item: dict) -> list[str]:
    c = item.get("check")
    return (c or {}).get("safe_tags") or item["listing"]["tags"]


def live_options(item: dict) -> list[dict]:
    """검수에서 '삭제'된 옵션값을 뺀 옵션 그룹."""
    groups = []
    for g in item["listing"]["option_groups"]:
        vals = [v for v in g["values"] if v["clean"].strip() and v["clean"].strip() != "삭제"]
        if vals:
            groups.append({"name": g["name"], "values": vals})
    return groups


def option_map(item: dict) -> dict[str, str]:
    """등록용 옵션값 → 원본(발주용) 옵션값."""
    return {v["clean"]: v["original"] for g in item["listing"]["option_groups"] for v in g["values"]}


def detail_html(item: dict, brand_name: str = "") -> str:
    """상세페이지 기획을 스마트에디터에 붙여 넣을 수 있는 단순 HTML 로. 이미지는 자리만 표시."""
    parts = []
    for s in item["listing"]["detail_sections"]:
        copy = "<br>".join(html.escape(line) for line in s["copy"].splitlines())
        parts.append(
            f'<div style="text-align:center;margin:40px 0">'
            f'<p style="color:#999;font-size:13px">[이미지: {html.escape(s["visual"])}]</p>'
            f'<h3 style="font-size:22px">{html.escape(s["title"])}</h3>'
            f'<p style="font-size:16px;line-height:1.8">{copy}</p></div>')
    return "\n".join(parts)


# ------------------------------------------------------------------ 대량 등록 엑셀

COLUMNS = [
    ("판매자상품코드", 12), ("판매 상태", 10), ("검수 결과", 12), ("카테고리", 34), ("상품명", 46),
    ("판매가", 10), ("재고수량", 8), ("옵션형태", 9), ("옵션명", 14), ("옵션값", 34), ("옵션가", 10),
    ("옵션 재고수량", 12), ("검색태그", 40), ("대표이미지 파일명", 18), ("추가이미지 파일명", 18),
    ("상세설명", 40), ("원산지", 10), ("수입사", 10), ("배송비 유형", 10), ("배송비", 8),
    ("반품배송비", 10), ("교환배송비", 10), ("A/S 안내", 30), ("해외 판매처 링크", 40),
    ("매입가", 12), ("무게(kg)", 8), ("예상 이익(원)", 12), ("예상 마진(%)", 10), ("확인할 것", 40),
]


def export_xlsx(items: list[dict], path: Path, *, return_fee: int = 30000, as_info: str = "") -> dict:
    """스마트스토어 '상품 일괄등록' 양식에 옮겨 붙이기 좋게 한 상품 한 줄로 정리한 엑셀."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    ws = wb.active
    ws.title = "등록준비"
    ws.append([c for c, _ in COLUMNS])
    for i, (_, w) in enumerate(COLUMNS, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = w
        ws.cell(1, i).font = Font(bold=True, color="FFFFFF")
        ws.cell(1, i).fill = PatternFill("solid", fgColor="0B5D63")
    ws.freeze_panes = "F2"

    stats = {"rows": 0, "no_price": 0, "held": 0}
    warn_fill = PatternFill("solid", fgColor="FFF1D6")
    for it in items:
        meta, L, C = it["meta"], it["listing"], it.get("check")
        verdict = (C or {}).get("verdict", "검수 안 함")
        groups = live_options(it)
        q = meta.get("quote")
        chosen = (q.get("at_sell_price") or q["recommended"]) if q else {}
        price = meta.get("price") or ""
        todo = list((C or {}).get("manual_checks", [])) + list(L.get("facts_to_verify", []))
        if meta.get("cost_estimated"):
            todo.insert(0, "매입가는 추정값 → 판매처를 정하고 실제 가격으로 바꾼 뒤 reprice")
        if not price:
            stats["no_price"] += 1
            todo.insert(0, "매입가를 넣어 판매가 계산 필요")
        status = "판매중" if verdict == "등록 가능" and price and not meta.get("cost_estimated") else "판매대기"
        if verdict == "등록 보류":
            stats["held"] += 1
            status = "등록 보류"
        cost = meta.get("cost")
        ws.append([
            it["code"], status, verdict, L["category"], final_name(it),
            price, 999 if not groups else "", "조합형" if len(groups) > 1 else ("단독형" if groups else ""),
            "\n".join(g["name"] for g in groups),
            "\n".join(",".join(v["clean"] for v in g["values"]) for g in groups),
            "\n".join(",".join("0" for _ in g["values"]) for g in groups) if groups else "",
            999 if groups else "",
            ",".join(final_tags(it)[:10]), "", "", detail_html(it),
            "해외/수입", "구매대행", "무료", 0, return_fee, return_fee * 2,
            as_info or "해외 구매대행 상품으로 국내 A/S가 어렵습니다. 초기 불량은 수령 후 7일 이내 문의 주세요.",
            meta.get("source_url", ""),
            (f"{cost['amount']} {cost['currency']}" + (" (추정)" if meta.get("cost_estimated") else "")) if cost else "", meta.get("weight_kg") or "",
            chosen.get("profit", ""), chosen.get("margin_pct", ""),
            "\n".join(f"- {t}" for t in todo),
        ])
        r = ws.max_row
        for cell in ws[r]:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
        if status != "판매중":
            for col in (2, 3):
                ws.cell(r, col).fill = warn_fill
        stats["rows"] += 1

    guide = wb.create_sheet("사용법")
    for line in [
        "스마트스토어 상품 일괄등록 준비 파일",
        "",
        "1. 스마트스토어센터 > 상품관리 > 상품 일괄등록 에서 최신 양식(엑셀)을 내려받습니다.",
        "2. '등록준비' 시트의 열을 양식의 같은 이름 열에 복사해 붙입니다. (양식이 자주 바뀌어 직접 채우지 않았습니다)",
        "3. 대표이미지 파일명은 비워 두었습니다. 이미지를 만든 뒤 파일명을 적고, 이미지 파일을 함께 올리세요.",
        "4. 카테고리는 이름으로 적혀 있습니다. 양식은 카테고리 번호를 받으니 양식 안의 카테고리 목록에서 찾아 바꾸세요.",
        "5. '판매대기'·'등록 보류'(노란 칸)는 '확인할 것'을 처리한 뒤 올리세요.",
        "6. 상품정보제공고시, 수입사 정보는 상품군마다 달라 양식에서 직접 고르세요.",
        "7. 판매자상품코드(P0001…)는 꼭 그대로 넣으세요. 주문이 들어오면 이 코드로 해외 판매처·원본 옵션을 찾습니다.",
        "",
        "옵션: 옵션명·옵션값은 줄바꿈으로 그룹을 나누고 쉼표로 값을 나눴습니다. 옵션가는 모두 0원(가격 차이가 있으면 수정).",
        "판매가: shop/settings.json 의 환율·배송비·수수료·부가세 방식으로 계산한 추천가입니다.",
    ]:
        guide.append([line])
    guide.column_dimensions["A"].width = 110
    wb.save(path)
    return stats
