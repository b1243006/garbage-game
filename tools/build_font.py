"""把標題用的字型「Chiron GoRound TC」（昭源環方，SIL OFL 授權）裁成只剩遊戲用到的字。

整套字型有好幾 MB，遊戲只用到一千多個字，裁完剩幾百 KB，放在 assets/fonts/display.woff2。
畫面或題庫的文字有改，就重跑一次：

    npm install @fontsource/chiron-goround-tc
    pip install fonttools brotli
    python tools/build_font.py node_modules/@fontsource/chiron-goround-tc

它會掃 index.html、js/*.js 和 data/game-data.json 裡出現的所有字。
"""
import glob
import io
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
WEIGHT = "800"
DROP = ["GSUB", "GPOS", "GDEF", "BASE", "STAT", "vhea", "vmtx", "DSIG", "prep", "gasp"]


def needed_chars():
    text = (ROOT / "index.html").read_text(encoding="utf-8")
    for f in sorted((ROOT / "js").glob("*.js")):
        text += f.read_text(encoding="utf-8")
    text += json.dumps(json.loads((ROOT / "data" / "game-data.json").read_text(encoding="utf-8")), ensure_ascii=False)
    chars = {c for c in text if ord(c) > 0x20}
    chars |= {chr(c) for c in range(0x21, 0x7F)}
    chars |= set("０１２３４５６７８９，。、；：？！「」（）《》・…—～％＋－×÷↑↓←→")
    return {c for c in chars if not (0xE000 <= ord(c) <= 0xF8FF)}


def cut(path, chars):
    """從一個字型檔裁出需要的字，拿掉排版用不到的表，回傳 TTFont（沒有需要的字就回傳 None）。"""
    font = TTFont(path)
    have = set(font.getBestCmap().keys()) & {ord(c) for c in chars}
    if not have:
        return None, set()
    opt = subset.Options()
    opt.layout_features = []
    opt.name_IDs = [1, 2, 3, 4, 6]
    opt.notdef_outline = True
    opt.hinting = False
    opt.drop_tables += DROP
    sub = subset.Subsetter(opt)
    sub.populate(unicodes=sorted(have))
    sub.subset(font)
    for t in DROP:
        if t in font:
            del font[t]
    buf = io.BytesIO()
    font.flavor = None
    font.save(buf)
    buf.seek(0)
    return buf, have


def main():
    pkg = Path(sys.argv[1] if len(sys.argv) > 1 else "node_modules/@fontsource/chiron-goround-tc")
    files = pkg / "files"
    chars = needed_chars()
    want = {ord(c) for c in chars}
    parts, got = [], set()
    # 先從整包繁體中文的檔案拿，缺的（全形標點、符號）再到分片的檔案裡找
    order = [files / f"chiron-goround-tc-chinese-traditional-{WEIGHT}-normal.woff2"]
    order += sorted(Path(p) for p in glob.glob(str(files / f"chiron-goround-tc-*-{WEIGHT}-normal.woff2")) if "chinese-traditional" not in p)
    for path in order:
        missing = {chr(c) for c in want - got}
        if not missing:
            break
        buf, have = cut(path, missing)
        if buf:
            parts.append(buf)
            got |= have
    if len(parts) == 1:
        font = TTFont(parts[0])
    else:
        tmp = []
        for i, b in enumerate(parts):
            p = Path(f"/tmp/_font_part_{i}.ttf")
            p.write_bytes(b.getvalue())
            tmp.append(str(p))
        font = Merger().merge(tmp)
    out = ROOT / "assets" / "fonts" / "display.woff2"
    out.parent.mkdir(parents=True, exist_ok=True)
    font.flavor = "woff2"
    font.save(out)
    lic = pkg / "LICENSE"
    if lic.exists():
        (out.parent / "OFL.txt").write_text(lic.read_text(encoding="utf-8"), encoding="utf-8")
    lost = sorted(chr(c) for c in want - got)
    print(f"OK：{len(got)} 個字，{out.stat().st_size // 1024} KB → {out.relative_to(ROOT)}")
    print("字型裡沒有、會用系統字型顯示的字：", "".join(lost) or "（沒有）")


if __name__ == "__main__":
    main()
