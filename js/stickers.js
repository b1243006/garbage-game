// 貼紙簿：玩出某些事就得到一張貼紙，存在自己的瀏覽器裡。只是鼓勵多玩幾次，跟分類知識無關。
import { store } from "./util.js";
import { learned } from "./rank.js";

export const STICKERS = [
  { id: "first", icon: "🚛", color: "#F2C230", name: "第一次倒垃圾", how: "玩完任何一關" },
  { id: "perfect", icon: "⭐", color: "#ffdc6b", name: "三顆星", how: "任何一關拿到三顆星" },
  { id: "combo", icon: "🔥", color: "#ff9d5c", name: "連擊高手", how: "同一關連續丟對 8 個" },
  { id: "chase", icon: "🏃", color: "#8fd0f0", name: "追車成功", how: "垃圾車開走後，追上去丟對一個" },
  { id: "spot", icon: "🔍", color: "#b9e6a8", name: "火眼金睛", how: "找碴模式全部找到，而且沒有點錯" },
  { id: "local", icon: "📍", color: "#f6d98a", name: "入境隨俗", how: "看過 3 種「依當地規定」的東西" },
  { id: "ask", icon: "💬", color: "#c9b8f2", name: "不懂就問", how: "問過清潔隊大哥一個問題" },
  { id: "master", icon: "🏆", color: "#F2C230", name: "巷口達人", how: "七個情境都拿到兩顆星以上" },
  { id: "helper", icon: "🤝", color: "#a8e0c0", name: "好鄰居", how: "自由模式完成一個委託" },
  { id: "cat", icon: "🐈", color: "#ffd0dc", name: "愛貓人士", how: "自由模式到小公園摸摸貓" },
  { id: "town", icon: "🏘️", color: "#F2C230", name: "巷口里長", how: "自由模式完成全部九個委託" },
  { id: "quiz", icon: "🎓", color: "#c9e4ff", name: "大哥的徒弟", how: "首頁問大哥「考考我」，五題全對" },
  { id: "scholar", icon: "📚", color: "#ffe2a8", name: "小百科通", how: "丟對過 30 樣不同的東西" },
];

export const owned = () => store.get("stickers", []);

function grant(ids) {
  const have = new Set(owned());
  const fresh = ids.filter((id) => !have.has(id));
  if (fresh.length) store.set("stickers", [...have, ...fresh]);
  return fresh.map((id) => STICKERS.find((s) => s.id === id));
}

// 一局結束後看看有沒有新貼紙。回傳這次新拿到的。
export function checkAfterGame(summary, data) {
  const ids = [];
  if (summary.mode === "free") {
    if (summary.cleaned > 0) ids.push("first");
    if (summary.maxCombo >= 8) ids.push("combo");
    if (summary.chaseOk > 0) ids.push("chase");
  } else if (summary.mode === "play") {
    ids.push("first");
    if (summary.stars === 3) ids.push("perfect");
    if (summary.maxCombo >= 8) ids.push("combo");
    if (summary.chaseOk > 0) ids.push("chase");
    const best = store.get("best", {});
    if (data.levels.every((l) => (best[l.id]?.stars || 0) >= 2)) ids.push("master");
  } else if (summary.found === summary.totalWrong && summary.falsePositive === 0) ids.push("spot");
  if (store.get("localSeen", []).length >= 3) ids.push("local");
  if (learned().size >= 30) ids.push("scholar");
  return grant(ids);
}

export const grantAsk = () => grant(["ask"]);
export const grantNow = (ids) => grant(ids);       // 自由模式玩到一半就發的貼紙
