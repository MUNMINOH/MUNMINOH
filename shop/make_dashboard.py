"""결과 폴더를 인터넷 없이도 열리는 HTML 현황판 파일 하나로 만든다.

    python shop/shop.py dashboard                       # output/ 전체 → output/dashboard.html
    python shop/make_dashboard.py shop/runs/2026-11-30  # 정리된 실행 기록 폴더 → 그 폴더의 dashboard.html

읽는 것 (없는 건 빈 칸):
    sourcing/<날짜>/candidates.json 또는 candidates.json   소싱 후보 (가장 최근 것)
    listings/*/listing.json                                등록 자료 + 검수 + 판매가
    cs/*.json 또는 dashboard/cs.csv                         CS 답변 초안
    sales/report.json                                      판매 성과 (shop.py report 가 만듦)
    dashboard/todo.csv                                     직접 할 일 (없으면 검수·사실 확인에서 만듦)
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "dashboard_template.html"
sys.path.insert(0, str(HERE))


def read_csv(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def load_candidates(root: Path) -> tuple[list, list, str]:
    files = sorted((root / "sourcing").glob("*/candidates.json"))
    path = files[-1] if files else root / "candidates.json"
    data = _json(path) if path.exists() else None
    if data is None:
        return [], [], ""
    cands, excl = (data, []) if isinstance(data, list) else (data.get("candidates", []), data.get("excluded", []))
    excl = [e if isinstance(e, dict) else {"product": e[0], "reason": e[1], "source": e[2] if len(e) > 2 else ""} for e in excl]
    return cands, excl, path.parent.name


def load_cs(root: Path) -> list[dict]:
    rows = read_csv(root / "dashboard" / "cs.csv")
    if rows:
        return rows
    out = []
    for p in sorted((root / "cs").glob("*.json"))[-5:]:  # 최근 5번 실행분
        for q in _json(p) or []:
            q = dict(q)
            q["urgent"] = "예" if q.get("urgent") is True else q.get("urgent", "")
            out.append(q)
    return out[-12:]


def build(root: Path, dest: Path, extra: list[Path] | None = None, run_name: str = "") -> Path:
    import catalog as cat
    import pricing

    cands, excl, src_date = load_candidates(root)
    items = cat.load_catalog(root / "listings", *(extra or []))
    listings = [{"key": it["dir"].name, "code": it["code"], "meta": {k: v for k, v in it["meta"].items()},
                 "listing": it["listing"], "check": it["check"]} for it in items]

    todo = read_csv(root / "dashboard" / "todo.csv")
    if not todo:
        n = 0
        for it in items:
            for t in (it["check"] or {}).get("manual_checks", []):
                n += 1
                todo.append({"no": str(n), "area": "검수", "product": cat.final_name(it)[:18], "task": t})
            if not it["meta"].get("cost"):
                n += 1
                todo.append({"no": str(n), "area": "가격", "product": cat.final_name(it)[:18],
                             "task": "매입가·무게를 넣어 판매가 계산 (listing --cost --weight 또는 price)"})
            for t in it["listing"].get("facts_to_verify", []):
                n += 1
                todo.append({"no": str(n), "area": "사실 확인", "product": cat.final_name(it)[:18], "task": t})

    data = {
        "run": run_name or src_date or root.name,
        "candidates": cands, "excluded": excl, "listings": listings,
        "cs": load_cs(root), "todo": todo,
        "sales": _json(root / "sales" / "report.json"),
        "settings": pricing.load_settings(),
    }
    blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    html = TEMPLATE.read_text(encoding="utf-8").replace("/*__DATA__*/null", blob)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(html, encoding="utf-8")
    return dest


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("사용법: python shop/make_dashboard.py <결과 폴더>")
    root = Path(sys.argv[1])
    out = build(root, root / "dashboard.html")
    print(f"현황판: {out}")


if __name__ == "__main__":
    main()
