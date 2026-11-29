"""한국부동산원 R-ONE 임대동향 수집 점검: fetch_live.fetch_rent를 그대로 돌려 결과 일부를 출력한다 (키는 출력하지 않음)."""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_live  # noqa: E402

key = os.environ.get("REB_KEY", "").strip()
print("key set:", bool(key))
out = fetch_live.fetch_rent(key, None) if key else None
if not out:
    print("결과 없음")
    sys.exit(0)
print(out["label"], out["units"], "areas", len(out["areas"]))
for a in out["areas"][:60]:
    print(json.dumps(a, ensure_ascii=False))
