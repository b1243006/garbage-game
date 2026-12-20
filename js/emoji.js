// 表情符號改用自己帶的圖（assets/img/emoji.png），不靠每台電腦的系統字型。
// 3D 場景裡的貼圖用 drawEmoji 畫；網頁上的文字用 watchEmoji 自動把符號換成小圖。
import { EMOJI } from "./emoji-map.js";

let sheet = null;
const strip = (ch) => ch.replace(/\uFE0F/g, "");

export function loadEmoji(url = "assets/img/emoji.png") {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { sheet = img; resolve(true); };
    img.onerror = () => resolve(false);          // 載不到就退回用系統字型畫
    img.src = url;
  });
}

export const hasEmoji = (ch) => !!EMOJI.map[strip(ch)];

// 在 canvas 上畫一個表情符號，中心在 (cx, cy)，大小 size
export function drawEmoji(ctx, ch, cx, cy, size, fallbackFont = "sans-serif") {
  const p = sheet && EMOJI.map[strip(ch)];
  if (p) {
    ctx.drawImage(sheet, p[0] * EMOJI.cell, p[1] * EMOJI.cell, EMOJI.cell, EMOJI.cell, cx - size / 2, cy - size / 2, size, size);
    return;
  }
  ctx.save();
  ctx.font = `${Math.floor(size * 0.86)}px ${fallbackFont}`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(ch, cx, cy + size * 0.05);
  ctx.restore();
}

// 網頁上的一個表情符號小圖。裡面還是放原本的字（看不到），所以 textContent、複製貼上都跟原本一樣。
export function emojiNode(ch) {
  const p = EMOJI.map[strip(ch)];
  const i = document.createElement("i");
  i.className = "emj";
  i.textContent = ch;
  i.style.backgroundPosition = `${(p[0] / (EMOJI.cols - 1)) * 100}% ${(p[1] / Math.max(1, EMOJI.rows - 1)) * 100}%`;
  return i;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERN = new RegExp(`(?:${Object.keys(EMOJI.map).sort((a, b) => b.length - a.length).map(esc).join("|")})\\uFE0F?`, "gu");
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "TITLE"]);

function swapIn(textNode) {
  const parent = textNode.parentNode;
  if (!parent || SKIP.has(parent.nodeName) || parent.classList?.contains("emj")) return;
  const text = textNode.nodeValue;
  PATTERN.lastIndex = 0;
  if (!PATTERN.test(text)) return;
  PATTERN.lastIndex = 0;
  const frag = document.createDocumentFragment();
  let last = 0, m;
  while ((m = PATTERN.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(emojiNode(m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) frag.append(text.slice(last));
  parent.replaceChild(frag, textNode);
}

function scan(node) {
  if (node.nodeType === 3) { swapIn(node); return; }
  if (node.nodeType !== 1 || SKIP.has(node.nodeName) || node.classList.contains("emj")) return;
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const list = [];
  while (walker.nextNode()) list.push(walker.currentNode);
  list.forEach(swapIn);
}

// 盯著整個網頁：之後只要有文字被放進來，裡面的表情符號就自動換成小圖
export function watchEmoji(root = document.body) {
  if (!sheet) return;                             // 圖沒載到就維持原本的字
  document.documentElement.style.setProperty("--emj-cols", EMOJI.cols);
  document.documentElement.style.setProperty("--emj-rows", EMOJI.rows);
  scan(root);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") swapIn(m.target);
      else m.addedNodes.forEach(scan);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}
