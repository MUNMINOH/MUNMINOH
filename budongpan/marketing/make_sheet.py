"""content.json 의 스레드 원고를 올리기 편한 threads.md 로 뽑아요.

    python3 budongpan/marketing/make_sheet.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
c = json.loads((HERE / "content.json").read_text(encoding="utf-8"))
L = [
    "# 스레드 원고 (올리는 순서대로)", "",
    "`content.json` 에서 뽑은 것입니다. 원고를 고치면 `python3 budongpan/marketing/make_sheet.py` 로 이 파일을 다시 만듭니다. "
    "링크의 `c=` 값은 지우지 마세요(어느 글로 가입했는지 셉니다). 박스 안 글을 그대로 복사해 올리고, 첫 댓글이 있으면 올린 직후 댓글로 답니다.", "",
]
TYPE = {"question": "질문", "intro": "소개", "data": "데이터", "promo": "매물 안내"}
AUD = {"industry": "업계 사람", "owner": "건물주", "tenant": "임차인", "both": "건물주·중개사"}
for t in c["threads"]:
    head = " · ".join(str(t[k]) for k in ("date", "time") if t.get(k))
    if t.get("type"):
        head += " · " + TYPE.get(t["type"], t["type"])
    if t.get("audience"):
        head += " · 대상: " + AUD.get(t["audience"], t["audience"])
    L += [f"## {t['id']} — {head}", "", "```", t["text"].strip(), "```", ""]
    if t.get("replyText"):
        L += ["첫 댓글:", "", "```", t["replyText"].strip(), "```", ""]
(HERE / "threads.md").write_text("\n".join(L), encoding="utf-8")
print("threads.md:", len(c["threads"]), "개")
