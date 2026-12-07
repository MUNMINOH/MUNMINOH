# 글꼴을 쪼개서 화면에 나온 글자 조각만 받게 만들어요 (자주 쓰는 한글 2,350자 + 영문·기호가 첫 조각)
# usage: python3 -I scripts/split-font.py <src.woff2> <out_dir> <prefix> <family> <weight> [variable]
#   지금 쓰는 글씨체 (LINE Seed Sans KR, SIL OFL 1.1 · 원본은 seed.line.me 또는 눈누 CDN의 LINESeedKR-Rg/Bd.woff2):
#   python3 -I scripts/split-font.py LINESeedKR-Rg.woff2 public/fonts ls4 "LINE Seed Sans KR" 400
#   python3 -I scripts/split-font.py LINESeedKR-Bd.woff2 public/fonts ls7 "LINE Seed Sans KR" 700
import sys, os
from fontTools.ttLib import TTFont
from fontTools import subset

src, out, prefix, family, weight = sys.argv[1:6]
variable = len(sys.argv) > 6
os.makedirs(out, exist_ok=True)
cmap = TTFont(src).getBestCmap()
cps = set(cmap)

# KS X 1001 완성형 2350자 (자주 쓰는 한글)
common = set()
for hi in range(0xB0, 0xC9):
    for lo in range(0xA1, 0xFF):
        try:
            ch = bytes([hi, lo]).decode("euc-kr")
            if len(ch) == 1 and 0xAC00 <= ord(ch) <= 0xD7A3:
                common.add(ord(ch))
        except UnicodeDecodeError:
            pass
base = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | set(range(0x2000, 0x2070)) | set(range(0x2190, 0x2200)) \
    | set(range(0x2460, 0x2500)) | set(range(0x25A0, 0x2700)) | set(range(0x3000, 0x3040)) | set(range(0x3131, 0x318F)) | {0x20A9, 0x2116, 0x2122, 0x2103}
core = (common | base) & cps
rest_h = sorted(c for c in cps if 0xAC00 <= c <= 0xD7A3 and c not in core)
other = sorted(c for c in cps if c not in core and not (0xAC00 <= c <= 0xD7A3) and c > 0x20)

chunks = [("0", sorted(core))]
N = 8
size = -(-len(rest_h) // N)
for i in range(N):
    part = rest_h[i * size:(i + 1) * size]
    if part:
        chunks.append((str(i + 1), part))
if other:
    chunks.append(("x", other))

def ranges(cs):
    out, s, p = [], None, None
    for c in cs:
        if s is None:
            s = p = c
        elif c == p + 1:
            p = c
        else:
            out.append((s, p)); s = p = c
    if s is not None:
        out.append((s, p))
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in out)

css = [f"/* {family} {weight} (SIL OFL 1.1) — 쓰는 글자 조각만 받아요. scripts/split-font.py 로 만든 파일 */"]
for name, cs in chunks:
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    f = TTFont(src)
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=cs)
    sub.subset(f)
    fn = f"{prefix}-{name}.woff2"
    f.flavor = "woff2"
    f.save(os.path.join(out, fn))
    print(fn, len(cs), os.path.getsize(os.path.join(out, fn)))
    fmt = f"url(/fonts/{fn}) format(\"woff2-variations\")," if variable else ""
    css.append(
        f"@font-face{{font-family:\"{family}\";font-style:normal;font-weight:{weight};font-display:swap;"
        f"src:{fmt}url(/fonts/{fn}) format(\"woff2\");unicode-range:{ranges(cs)}}}"
    )
open(os.path.join(out, f"{prefix}.css"), "w").write("\n".join(css) + "\n")
