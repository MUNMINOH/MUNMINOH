"""실행 결과 폴더 하나를 인터넷 없이도 열리는 HTML 현황판 파일 하나로 만든다.

사용 예:
    python shop/make_dashboard.py shop/runs/2026-11-30
    → shop/runs/2026-11-30/dashboard.html  (더블클릭해서 브라우저로 열기)

폴더에서 읽는 것 (없는 건 빈 칸으로 둠):
    candidates.json              소싱 후보 (목록, 또는 {"candidates": [...], "excluded": [...]})
    listings/*/listing.json      상품별 등록 자료 + 검수 결과
    dashboard/cs.csv             CS 답변 초안
    dashboard/todo.csv           직접 할 일
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent / "dashboard_template.html"


def read_csv(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def load_run(run: Path) -> dict:
    cand_file = run / "candidates.json"
    cands, excluded = [], []
    if cand_file.exists():
        data = json.loads(cand_file.read_text(encoding="utf-8"))
        if isinstance(data, list):
            cands = data
        else:
            cands, excluded = data.get("candidates", []), data.get("excluded", [])
    excluded = [e if isinstance(e, dict) else {"product": e[0], "reason": e[1], "source": e[2]} for e in excluded]

    listings = []
    for p in sorted((run / "listings").glob("*/listing.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        listings.append({"key": p.parent.name, "listing": d["listing"], "check": d.get("check")})

    return {
        "run": run.name,
        "candidates": cands,
        "excluded": excluded,
        "listings": listings,
        "cs": read_csv(run / "dashboard" / "cs.csv"),
        "todo": read_csv(run / "dashboard" / "todo.csv"),
    }


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("사용법: python shop/make_dashboard.py <실행 결과 폴더>")
    run = Path(sys.argv[1])
    data = load_run(run)
    blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    html = TEMPLATE.read_text(encoding="utf-8").replace("/*__DATA__*/null", blob)
    out = run / "dashboard.html"
    out.write_text(html, encoding="utf-8")
    print(f"현황판: {out}  (후보 {len(data['candidates'])}, 등록 자료 {len(data['listings'])}, CS {len(data['cs'])})")


if __name__ == "__main__":
    main()
