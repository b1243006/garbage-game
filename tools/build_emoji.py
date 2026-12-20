#!/usr/bin/env python3
"""把遊戲用到的表情符號做成一張圖（assets/img/emoji.png）和對照表（js/emoji-map.js）。

為什麼要自己帶圖：表情符號原本靠每台電腦的系統字型畫，舊一點的 Windows 沒有比較新的符號
（例如珍奶 🧋），而且只要一排裡有一個畫不出來，整排都會變成方框。改成用圖就每台都一樣。

圖來自 Twemoji（https://github.com/jdecked/twemoji），圖檔授權 CC-BY 4.0。
用法：python3 tools/build_emoji.py <@twemoji/svg 資料夾>     （需要 rsvg-convert 和 Pillow）
有改到題庫或畫面上的表情符號時要重跑。
"""
import json, re, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SVG = Path(sys.argv[1])
CELL, COLS = 96, 12
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2300-\u23FF\u2B00-\u2BFF\u2190-\u21FF]\uFE0F?")
KEEP_TEXT = set("✓✗✔✕★☆♪♫●▲▼←→↑↓─│✦")        # 這些是一般符號，用字型畫就好

text = "".join(p.read_text(encoding="utf-8") for p in [ROOT / "index.html", ROOT / "data/game-data.json", *sorted((ROOT / "js").glob("*.js"))] if p.name != "emoji-map.js")
found = []
for m in EMOJI.finditer(text):
    ch = m.group(0).replace("\uFE0F", "")
    if ch not in KEEP_TEXT and ch not in found:
        found.append(ch)

tmp = Path(tempfile.mkdtemp(prefix="emoji-"))
cells, missing = [], []
for ch in found:
    src = SVG / ("-".join(f"{ord(c):x}" for c in ch) + ".svg")
    if not src.exists():
        missing.append(ch)
        continue
    out = tmp / (src.stem + ".png")
    subprocess.run(["rsvg-convert", "-w", str(CELL - 8), "-h", str(CELL - 8), str(src), "-o", str(out)], check=True)
    cells.append((ch, out))

rows = (len(cells) + COLS - 1) // COLS
sheet = Image.new("RGBA", (COLS * CELL, rows * CELL), (0, 0, 0, 0))
mapping = {}
for i, (ch, png) in enumerate(cells):
    c, r = i % COLS, i // COLS
    sheet.alpha_composite(Image.open(png).convert("RGBA"), (c * CELL + 4, r * CELL + 4))   # 四邊留 4px，縮小時不會吃到隔壁
    mapping[ch] = [c, r]
(ROOT / "assets/img").mkdir(parents=True, exist_ok=True)
sheet.save(ROOT / "assets/img/emoji.png")
(ROOT / "js/emoji-map.js").write_text(
    "// 由 tools/build_emoji.py 自動產生，不要手改。圖：Twemoji（CC-BY 4.0）\n"
    f"export const EMOJI = {json.dumps({'cell': CELL, 'cols': COLS, 'rows': rows, 'map': mapping}, ensure_ascii=False)};\n", encoding="utf-8")
print(f"OK：{len(cells)} 個表情符號，{COLS}×{rows} 格，{(ROOT / 'assets/img/emoji.png').stat().st_size // 1024} KB")
if missing:
    print("Twemoji 沒有這幾個（會用系統字型畫）：", " ".join(missing))
