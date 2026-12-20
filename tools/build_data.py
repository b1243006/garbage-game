"""把第九週「垃圾分類小百科」的資料轉成遊戲題庫 data/game-data.json。

用法：
    python tools/build_data.py ../garbage-wiki

規則（也寫在 AGENTS.md）：
- 題目、答案、做法、引句、來源全部照抄小百科，不在這裡新增或改寫任何分類知識。
- 這支程式只加「遊戲用的呈現資料」：表情符號、投放點的名字和位置。
- 轉完會跑 check()，有任何一項不過就不寫檔，並列出原因。
"""
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "game-data.json"
REPORT = ROOT / "data" / "data-report.md"

WIKI_URL = "https://b1243006.github.io/garbage-wiki/"

# 遊戲裡的投放點。local（依當地規定）不是投放點，遊戲裡改成提醒卡、不計分。
TARGETS = {
    "trash":   {"label": "垃圾車",   "sub": "一般垃圾",     "icon": "🚛"},
    "recycle": {"label": "資源回收車", "sub": "資源回收",     "icon": "♻️"},
    "food":    {"label": "廚餘桶",   "sub": "廚餘",         "icon": "🥬"},
    "special": {"label": "隨車大哥", "sub": "特殊回收・單獨交出", "icon": "🧤"},
    "bulky":   {"label": "預約清運", "sub": "巨大垃圾",     "icon": "📞"},
}

# 只影響畫面的表情符號；名稱一律另外顯示，所以不追求完全貼切。
EMOJI = {
    "bubble-tea": "🧋", "drink-paper-cup": "☕", "tetra-pak": "🧃", "paper-lunchbox": "🍱",
    "disposable-utensils": "🥄", "pet-bottle": "🍶", "shampoo-bottle": "🧴", "plastic-bag": "👝",
    "snack-bag": "🍿", "straw": "🥤", "styrofoam": "🧊", "oil-bottle": "🫒",
    "yakult-bottle": "🥛", "cling-film": "🎞️", "tape": "🩹", "ballpoint-pen": "🖊️",
    "plastic-toy": "🧸", "plastic-rope": "🧶", "pencil-case": "✏️", "laminating-film": "📇",
    "receipt": "🧾", "used-tissue": "🤧", "cardboard-box": "📦", "tissue-roll": "🧻",
    "newspaper": "📰", "magazine-book": "📚", "copy-paper": "📄", "paper-bag": "🛍️",
    "envelope": "✉️", "calendar": "📅", "label-sticker": "🏷️", "carbon-paper": "📑",
    "wrapping-paper": "🎁", "aluminum-can": "🍺", "glass-bottle": "🍾", "ceramic-bowl": "🥣",
    "steel-can": "🥫", "glass-cup": "🥃", "mirror": "🖼️", "broken-glass": "⚠️",
    "blade": "🔪", "dry-battery": "🔋", "power-bank": "🔌", "fluorescent-tube": "💡",
    "mercury-thermometer": "🌡️", "gas-canister": "🧯", "spray-can": "💨", "button-battery": "🔘",
    "leftovers": "🍛", "fruit-peel": "🍌", "eggshell": "🥚", "cooking-oil": "🍳",
    "tea-leaves": "🍵", "seashell": "🐚", "vegetable-scraps": "🥬", "fruit-pit": "🍑",
    "bones": "🍗", "old-clothes": "👕", "old-phone": "📱", "large-appliance": "📺",
    "small-appliance": "⏰", "mattress": "🛏️", "old-furniture": "🪑",
}


def load(wiki: Path, name: str):
    return json.loads((wiki / "data" / name).read_text(encoding="utf-8"))


def wiki_commit(wiki: Path) -> str:
    try:
        return subprocess.check_output(["git", "-C", str(wiki), "log", "-1", "--format=%h %cs"],
                                       text=True).strip()
    except Exception:
        return "unknown"


def build(wiki: Path) -> dict:
    items = load(wiki, "items.json")
    scenes = load(wiki, "scenes.json")
    sources = load(wiki, "sources.json")
    meta = load(wiki, "meta.json")

    bins = []
    for b in meta["bins"]:
        entry = {"id": b["id"], "name": b["name"], "where": b["where"], "color": b["color"]}
        # 遊戲內建的小百科要用：這一類是什麼、怎麼交出去（原文照抄），以及出處
        for k in ("desc", "handover", "docs"):
            if b.get(k):
                entry[k] = b[k]
        if b["id"] in TARGETS:
            entry.update(TARGETS[b["id"]])
        bins.append(entry)

    src = {}
    for s in sources:
        links = s.get("links") or []
        src[s["id"]] = {
            "title": s["title"],
            "org": s.get("org", ""),
            "url": links[0]["url"] if links else "",
            "link_name": links[0]["name"] if links else "",
        }

    out_items = {}
    for it in items:
        out_items[it["id"]] = {
            "id": it["id"],
            "name": it["name"],
            "aliases": it.get("aliases", []),
            "category": it["category"],
            "emoji": EMOJI.get(it["id"], "🗑️"),
            "parts": [
                {"part": p["part"], "bin": p["bin"], "how": p["how"],
                 "docs": p.get("docs", []), "quotes": p.get("quotes", [])}
                for p in it["parts"]
            ],
            "mistake": it.get("mistake", ""),
            "brother": it.get("brother", ""),
            "local_note": it.get("local_note", ""),
            "wiki": f"{WIKI_URL}item.html?id={it['id']}",
        }

    levels = []
    for s in sorted(scenes, key=lambda s: s["level"]):
        levels.append({
            "id": s["id"], "level": s["level"], "name": s["name"],
            "seconds": s["seconds"], "desc": s["desc"], "items": s["items"],
            "wiki": f"{WIKI_URL}scene.html?id={s['id']}",
        })

    return {
        "generated": date.today().isoformat(),
        "source": {"repo": "https://github.com/b1243006/garbage-wiki", "commit": wiki_commit(wiki),
                   "note": "題目、答案、做法、引句、來源全部來自小百科，遊戲沒有另外改寫。"},
        "bins": bins,
        "categories": meta.get("categories", []),
        "levels": levels,
        "items": out_items,
        "sources": src,
    }


def check(data: dict) -> list:
    """回傳錯誤清單；空清單代表全部通過。"""
    errors = []
    bin_ids = {b["id"] for b in data["bins"]}
    for iid, it in data["items"].items():
        if not it["parts"]:
            errors.append(f"{iid}：沒有任何部件")
        for p in it["parts"]:
            where = f"{iid}・{p['part']}"
            if p["bin"] not in bin_ids:
                errors.append(f"{where}：分類 {p['bin']} 不存在")
            if not p["how"].strip():
                errors.append(f"{where}：沒有做法說明")
            if not p["quotes"]:
                errors.append(f"{where}：沒有原文引句")
            if not p["docs"]:
                errors.append(f"{where}：沒有來源")
            for d in p["docs"]:
                if d not in data["sources"]:
                    errors.append(f"{where}：來源 {d} 不在來源清單")
        if it["id"] not in EMOJI:
            errors.append(f"{iid}：沒有設定表情符號")
    for lv in data["levels"]:
        missing = [i for i in lv["items"] if i not in data["items"]]
        if missing:
            errors.append(f"第 {lv['level']} 關：找不到物品 {missing}")
            continue
        scored = [p for i in lv["items"] for p in data["items"][i]["parts"] if p["bin"] != "local"]
        if len(scored) < 6:
            errors.append(f"第 {lv['level']} 關：計分的部件只有 {len(scored)} 個，少於 6 個")
        if lv["seconds"] <= 0:
            errors.append(f"第 {lv['level']} 關：時間設定錯誤")
    return errors


def report(data: dict, errors: list) -> str:
    lines = ["# 題庫檢查報告", "",
             f"- 產生日期：{data['generated']}",
             f"- 資料來源：{data['source']['repo']}（{data['source']['commit']}）",
             f"- 物品 {len(data['items'])} 樣、部件 {sum(len(i['parts']) for i in data['items'].values())} 個、"
             f"引句 {sum(len(p['quotes']) for i in data['items'].values() for p in i['parts'])} 句、"
             f"來源 {len(data['sources'])} 份", "",
             "## 每一關", "", "| 關卡 | 名稱 | 垃圾車停留 | 物品 | 計分部件 | 依當地規定（不計分） | 用到的投放點 |",
             "|---|---|---|---|---|---|---|"]
    for lv in data["levels"]:
        parts = [(i, p) for i in lv["items"] for p in data["items"][i]["parts"]]
        scored = [p for _, p in parts if p["bin"] != "local"]
        local = [data["items"][i]["name"] for i, p in parts if p["bin"] == "local"]
        used = sorted({p["bin"] for p in scored})
        lines.append(f"| {lv['level']} | {lv['name']} | {lv['seconds']} 秒 | {len(lv['items'])} | {len(scored)} | "
                     f"{'、'.join(local) or '無'} | {'、'.join(used)} |")
    lines += ["", "## 檢查項目", "",
              "1. 每個部件的分類都存在",
              "2. 每個部件都有做法說明、至少一句原文引句、至少一份來源，而且來源在來源清單裡",
              "3. 依當地規定的部件不計分，遊戲改用它的做法說明當提醒卡（已含在第 2 項）",
              "4. 每一關的物品都找得到，計分部件至少 6 個",
              "5. 每樣物品都有設定表情符號（只影響畫面）", "",
              "## 結果", ""]
    lines += [f"- ❌ {e}" for e in errors] if errors else ["全部通過，0 個錯誤。"]
    return "\n".join(lines) + "\n"


def main():
    wiki = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT.parent / "garbage-wiki").resolve()
    data = build(wiki)
    errors = check(data)
    REPORT.write_text(report(data, errors), encoding="utf-8")
    if errors:
        print("檢查沒有通過，沒有寫出題庫：")
        for e in errors:
            print(" -", e)
        sys.exit(1)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    n_parts = sum(len(i["parts"]) for i in data["items"].values())
    print(f"OK：{len(data['items'])} 樣物品、{n_parts} 個部件、{len(data['levels'])} 關 → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
