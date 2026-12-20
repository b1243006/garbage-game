// 志工等級：在自由模式丟對東西、完成委託會拿到經驗，升級之後袋子變大。
// 經驗存在自己的瀏覽器裡，下次再玩還在。這只是鼓勵多玩，跟分類知識無關。
import { store } from "./util.js";

export const RANKS = [
  { name: "新手志工", xp: 0, bag: 5 },
  { name: "巷口幫手", xp: 60, bag: 6, perk: "袋子多 1 格" },
  { name: "分類好手", xp: 170, bag: 8, run: 1.12, perk: "袋子多 2 格，跑得更快" },
  { name: "環保小隊長", xp: 340, bag: 10, run: 1.12, stay: 15, perk: "袋子多 2 格，垃圾車多停 15 秒" },
  { name: "清潔隊之友", xp: 600, bag: 12, run: 1.2, stay: 15, combo: 2, perk: "袋子多 2 格，連擊加分加倍" },
];
// 丟對一次、完成一個委託各拿多少經驗
export const XP = { first: 10, asked: 7, retry: 4, quest: 40, quiz: 5, guide: 5 };

export const getXp = () => Math.max(0, Number(store.get("xp", 0)) || 0);
export function rankIndex(xp = getXp()) {
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (xp >= RANKS[k].xp) i = k;
  return i;
}
// 現在的等級、到下一級還差多少
export function rankInfo(xp = getXp()) {
  const i = rankIndex(xp), cur = RANKS[i], next = RANKS[i + 1] || null;
  return { index: i, level: i + 1, ...cur, next, xp, into: xp - cur.xp, span: next ? next.xp - cur.xp : 0, ratio: next ? (xp - cur.xp) / (next.xp - cur.xp) : 1 };
}
// 加經驗。回傳 { before, after }，等級有變就是升級了。
export function addXp(n) {
  const before = rankInfo();
  const xp = before.xp + Math.max(0, Math.round(n));
  store.set("xp", xp);
  return { before, after: rankInfo(xp) };
}

// 已經丟對過的東西（首頁問大哥的圖鑑會打勾）
export const learned = () => new Set(store.get("learned", []));
export function learn(itemId, clean = true) {
  if (clean) reviewed(itemId);          // 一次就丟對：從複習清單拿掉
  const s = learned();
  if (s.has(itemId)) return false;
  s.add(itemId);
  store.set("learned", [...s]);
  return true;
}

// 丟錯過的東西：次數記下來給小百科顯示；另外放進「複習清單」，首頁問大哥的考考我會優先出這些，
// 之後一次就丟對（或考試答對）才從清單拿掉。
export const missed = () => store.get("missed", {});
export const review = () => new Set(store.get("review", []));
export function miss(itemId) {
  const m = missed();
  m[itemId] = (m[itemId] || 0) + 1;
  store.set("missed", m);
  const r = review();
  r.add(itemId);
  store.set("review", [...r]);
}
export function reviewed(itemId) {
  const r = review();
  if (r.delete(itemId)) store.set("review", [...r]);
}

// 重設進度：等級、貼紙、紀錄、丟對丟錯的紀錄、教學看過沒有。音量、畫質這些設定留著。
const KEEP = ["voice", "look", "sens", "quality", "muted", "volMusic", "volSfx", "fps"];
export function resetProgress() {
  try {
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("gg:") && !KEEP.includes(k.slice(3))) drop.push(k); }
    for (const k of drop) localStorage.removeItem(k);
    return drop.length;
  } catch { return 0; }
}
