"""홍보 원고(content.json)의 쇼츠를 영상으로 만들어요.

먼저 `node budongpan/marketing/render.mjs` 로 장면 배경(out/<id>/scenes)과 대본(out/<id>/script.txt)을 만든 뒤 실행합니다.

    python budongpan/marketing/make_shorts.py            # 전부
    python budongpan/marketing/make_shorts.py s01 s03    # 골라서

영상은 저장소의 쇼츠 생성기(shorts/make_short.py)로 만들어요: 목소리(edge-tts) + 자막 + 배경.
회사 프록시처럼 자체 인증서를 쓰는 곳에서는 CA_BUNDLE=인증서파일 을 주면 그 인증서로 접속해요.
"""
from __future__ import annotations

import json
import os
import runpy
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = Path(os.environ.get("MK_OUT") or HERE / "out")  # 다른 결과 폴더를 쓸 때 MK_OUT


def ttf(name: str) -> Path:
    """자막용 TTF (Pillow 는 woff2 를 못 읽어서 한 번 바꿔 둠)"""
    dest = OUT / f"{name}.ttf"
    if not dest.exists():
        from fontTools.ttLib import TTFont  # pip install fonttools brotli

        f = TTFont(HERE / "fonts" / f"{name}.woff2")
        f.flavor = None
        OUT.mkdir(parents=True, exist_ok=True)
        f.save(dest)
    return dest


def asset_name(item: dict, seconds: float | None = None) -> str:
    """소재 파일명 (CLAUDE.md '마케팅 소재·실험 이름'): 실험번호_처음 쓴 날짜(YYMMDD)_원고ID_바꾼 것_길이_v차수.
    원고에 exp·variant·v 가 없으면 프로젝트 코드 BP 와 v1 을 써요. render.mjs 의 assetName 과 같아야 해요."""
    import re

    day = str(item.get("date", "")).replace("-", "")[2:8]
    word = re.sub(r'[\\/:*?"<>|\s]+', "", str(item.get("variant", "")))
    length = f"{round(seconds)}s" if seconds else ""
    parts = [item.get("exp") or "BP", day, item["id"], word, length, f"v{item.get('v', 1)}"]
    return "_".join(p for p in parts if p)


def main() -> None:
    content = json.loads(Path(os.environ.get("MK_CONTENT") or HERE / "content.json").read_text(encoding="utf-8"))
    want = set(sys.argv[1:])
    font = ttf("LINESeedKR-Bd")
    ca = os.environ.get("CA_BUNDLE")
    if ca:
        import certifi

        certifi.where = lambda: ca  # edge-tts 가 쓰는 인증서 묶음
    # 생성기는 사진 배경 위 자막이 잘 보이게 배경을 35% 어둡게 덮어요.
    # 여기 장면 배경은 처음부터 어두운 데이터 화면이라, 그 덮개를 빼서 숫자가 또렷하게 보이게 해요.
    from PIL import Image

    blend = Image.blend
    Image.blend = lambda a, b, alpha: a if alpha == 0.35 else blend(a, b, alpha)
    for s in content.get("shorts", []):
        if want and s["id"] not in want:
            continue
        d = OUT / s["id"]
        if not (d / "script.txt").exists():
            sys.exit(f"{d}/script.txt 가 없어요. 먼저 node budongpan/marketing/render.mjs 를 실행하세요.")
        video_dir = d / "video"
        shutil.rmtree(video_dir, ignore_errors=True)
        sys.argv = [
            "make_short.py", "--script", str(d / "script.txt"), "--images", str(d / "scenes"),
            "--font", str(font), "--voice", "ko-KR-InJoonNeural", "--rate", "+8%", "--out", str(video_dir),
        ]
        print(f"== {s['id']} {s['title']}")
        runpy.run_path(str(ROOT / "shorts" / "make_short.py"), run_name="__main__")
        made = next(video_dir.glob("*/short.mp4"), None)
        if made:
            try:
                from imageio_ffmpeg import count_frames_and_secs

                secs = count_frames_and_secs(str(made))[1]
            except Exception:
                secs = None
            for old in d.glob("*.mp4"):
                old.unlink()
            final = d / f"{asset_name(s, secs)}.mp4"
            shutil.copy(made, final)
            yt = s.get("youtube", {})
            (d / "upload.txt").write_text(
                "[유튜브 쇼츠]\n제목: {}\n\n설명:\n{}\n\n태그: {}\n\n[인스타 릴스 본문]\n{}\n".format(
                    yt.get("title", ""), yt.get("description", ""), ", ".join(yt.get("tags", [])), s.get("reelsCaption", "")
                ),
                encoding="utf-8",
            )
            print(f"   → {final}")


if __name__ == "__main__":
    main()
