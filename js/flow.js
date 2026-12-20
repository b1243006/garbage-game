// 斷行：讓短短一句中文換行時，只斷在「詞和詞中間」。
//
// 中文在任何兩個字中間都可以換行，所以一句話常常被切成「沒有油／漬」「等垃圾車／來」「垃圾／車」，
// 看起來像排版壞掉。這裡把一句話切成一個一個詞，每個詞包成不能拆的一小段（.nb），瀏覽器換行時就只會落在詞的邊界。
//
// ・切詞用瀏覽器內建的 Intl.Segmenter，不用另外載字典。很舊的瀏覽器沒有這個功能，就照原本的方式排（跟以前一樣，不會壞）。
// ・投放點的名稱、東西的名稱、短的「」〈〉（）整個當成一個詞，這些名稱從題庫讀，不寫死在這裡。
// ・字一個都不會少也不會多：把切出來的每一段接回去，一定等於原本那句話（tests/e2e.cjs 會拿題庫每一句來驗）。
// ・某個詞比那一格還寬（很窄的螢幕遇到很長的名稱）時，整句退回一般排法，寧可斷在詞中間也不要凸出去。
import { el } from "./util.js";

let seg = null;
try { seg = new Intl.Segmenter("zh-Hant", { granularity: "word" }); } catch { /* 沒有就照原本的方式排 */ }

const OPEN = "「『（〈《【〔［“‘";
const CLOSE = "」』）〉》】〕］”’";
const STOP = "，。！？、：；…—～";                      // 一句話裡的停頓：後面可以換行
const BACK = "的了嗎吧呢喔啦啊呀著過們裡";                // 單獨一個字時，黏在前一個詞後面
const FRONT = "不要再先就照依把等和跟在被給用從向往很太最更也都還才又別沒會能可想去";   // 單獨一個字時，黏在後一個詞前面
const BRACKETS = "「[^「」]{1,10}」|〈[^〈〉]{1,10}〉|《[^《》]{1,10}》|（[^（）]{1,8}）";
const len = (s) => [...s].length;
const plain = (c) => c > " " && c < "\x7f";              // 英文、數字、半形符號
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let words = new Set();
let termRe = new RegExp(`(${BRACKETS})`);

// 告訴這裡哪些名稱不能拆（主程式讀完題庫後呼叫一次，之後還可以再加）
export function addTerms(list) {
  for (const w of list) if (w && len(w) >= 2 && len(w) <= 12) words.add(w);
  const sorted = [...words].sort((a, b) => b.length - a.length).map(reEscape);
  termRe = new RegExp(`(${BRACKETS}${sorted.length ? "|" + sorted.join("|") : ""})`);
}

function kindOf(s, wordLike) {
  if (/^[ \u3000]+$/.test(s)) return "space";
  if (/^\s+$/.test(s)) return "break";                   // 換行之類的，照原樣放著
  if (wordLike) return /^[\u3400-\u9fff]$/.test(s) ? "one" : "word";
  const c = s[0];
  if (OPEN.includes(c)) return "open";
  if (CLOSE.includes(c)) return "close";
  if (STOP.includes(c)) return "stop";
  return "sym";
}

function tokens(text) {
  const out = [];
  text.split(termRe).forEach((piece, i) => {
    if (!piece) return;
    if (i % 2) { out.push({ s: piece, kind: "term" }); return; }     // 奇數格是不能拆的名稱
    for (const { segment, isWordLike } of seg.segment(piece)) out.push({ s: segment, kind: kindOf(segment, isWordLike) });
  });
  return out;
}

// 把一句話切成「換行時不能拆開」的一段一段。全部接回去一定等於原本的字。
export function units(text) {
  text = String(text ?? "");
  if (!text) return [];
  if (!seg) return text.split(termRe).filter(Boolean);
  const toks = tokens(text);
  const out = [];                 // { s 文字, stop 以停頓標點（或空白）結尾, shut 以右括號結尾 }
  let hold = false;               // 下一個詞要黏在現在這一段後面
  const push = (s) => { out.push({ s, stop: false, shut: false }); return out[out.length - 1]; };
  toks.forEach((t, i) => {
    const p = out[out.length - 1], s = t.s;
    switch (t.kind) {
      case "break": push(s).stop = true; hold = false; break;
      case "space": {
        // 空白兩邊都很短（「按 E」「丟對 1 樣」「交給 隨車大哥」）就當成同一個詞，不在空白那裡斷
        const nx = toks[i + 1];
        if (p && !p.stop && len(p.s) <= 6 && nx && nx.kind !== "space" && nx.kind !== "break" && len(nx.s) <= 6) { p.s += s; hold = true; }
        else { push(s).stop = true; hold = false; }
        break;
      }
      case "stop": if (p) { p.s += s; p.stop = true; } else push(s).stop = true; hold = false; break;
      case "close": if (p) { p.s += s; p.stop = false; p.shut = true; } else push(s).shut = true; hold = false; break;
      case "open": if (hold && p) p.s += s; else push(s); hold = true; break;
      case "sym": if (p && (hold || !p.stop)) p.s += s; else { push(s); hold = true; } break;
      case "term": if (hold && p) { p.s += s; p.stop = false; p.shut = false; } else push(s); hold = false; break;
      case "word":
        if (hold && p) p.s += s;
        else if (p && !p.stop && plain(p.s[p.s.length - 1]) && plain(s[0])) p.s += s;      // Lv.2、6:30、+300 這種不拆
        else push(s);
        hold = false;
        break;
      default:                                                                              // 單獨一個中文字：不要讓它自己落單
        if (hold && p) { p.s += s; hold = FRONT.includes(s) && len(p.s) < 6; }
        else if (BACK.includes(s) && p && !p.stop) p.s += s;
        else if (FRONT.includes(s)) { push(s); hold = true; }
        else if (p && !p.stop && !p.shut && len(p.s) <= 5) p.s += s;
        else { push(s); hold = true; }
    }
  });
  // 最後剩一個落單的字（前面是標點）：跟前一段併在一起，不要讓它自己掉到下一行
  const n = out.length;
  if (n >= 2 && len(out[n - 1].s) === 1 && out[n - 2].s.trim()) { out[n - 2].s += out[n - 1].s; out.pop(); }
  return out.map((u) => u.s);
}

const spills = (n) => !!n && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1;
const kept = new Map();           // 用這裡排過的元素 → 原本那句話（視窗大小變了要重排一次）

// 每一段要不要包成不能拆的。沒有切詞功能的舊瀏覽器只保護名稱，其他字照原本的方式排。
function parts(text) {
  if (!seg) return text.split(termRe).map((s, i) => ({ s, nb: i % 2 === 1 })).filter((x) => x.s);
  return units(text).map((s) => ({ s, nb: !!s.trim() }));
}

function lay(node, text, box) {
  const ps = parts(text);
  if (ps.length < 2) { node.textContent = text; return; }
  node.replaceChildren(...ps.map((u) => (u.nb ? el("span", { class: "nb", text: u.s }) : u.s)));
  const target = box || node;
  if (target.clientWidth > 0) { if (spills(target)) node.textContent = text; }
  // 現在還沒顯示在畫面上（還沒放進頁面、或那一塊先藏著）：等下一格畫面再量一次
  else if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => { if (node.isConnected && node.textContent === text && node.firstElementChild && spills(target)) node.textContent = text; });
}

// 把一句話放進元素裡。box 是「會被撐爆的那一格」，通常就是元素自己；元素是一行字裡的一小段時要另外給。
export function flow(node, text, box = null) {
  text = String(text ?? "");
  if (kept.size > 300) for (const n of kept.keys()) if (!n.isConnected) kept.delete(n);     // 已經不在頁面上的就不用記了
  kept.set(node, { text, box });
  lay(node, text, box);
  return node;
}

// 打字機：先把整段排好（還沒打到的字先藏起來），再一個一個露出來。
// 這樣版面從第一個字就固定了：不會打到一半整行跳來跳去，框也不會越打越高。
export function typer(node, text, box = null) {
  text = String(text ?? "");
  kept.delete(node);
  let ps = parts(text);
  const build = () => ps.map((u) => el("span", { class: u.nb ? "nb ghost" : "ghost", text: u.s }));
  let els = build();
  node.replaceChildren(...els);
  if (spills(box || node)) { ps = text ? [{ s: text, nb: false }] : []; els = build(); node.replaceChildren(...els); }
  let k = 0, at = 0;              // 第 k 段還沒露完；at = 這一段前面總共有幾個字
  return {
    get done() { return k >= ps.length; },
    show(n) {                     // 露出前 n 個字
      while (k < ps.length && n >= at + ps[k].s.length) { els[k].classList.remove("ghost"); els[k].textContent = ps[k].s; at += ps[k].s.length; k++; }
      if (k < ps.length && n > at) { els[k].classList.remove("ghost"); els[k].replaceChildren(ps[k].s.slice(0, n - at), el("span", { class: "ghost", text: ps[k].s.slice(n - at) })); }
      if (k >= ps.length) kept.set(node, { text, box });
    },
    finish() { this.show(Infinity); },
  };
}

// 視窗大小變了（轉手機、拉視窗）：還留著原本那句話的元素重排一次
let again = 0;
if (typeof addEventListener === "function") {
  addEventListener("resize", () => {
    clearTimeout(again);
    again = setTimeout(() => {
      for (const [node, { text, box }] of kept) {
        if (!node.isConnected) kept.delete(node);
        else if (node.textContent === text && !node.querySelector(".ghost")) lay(node, text, box);
      }
    }, 160);
  });
}
