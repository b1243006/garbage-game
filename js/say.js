// 大哥的那句話（電腦在右下角、手機在上面）。關卡挑戰和自由模式共用同一塊。
// 這句話如果在講某一樣東西，整塊可以點（電腦也可以按 B），直接翻開小百科的那一頁。
import { $ } from "./util.js";
import { flow } from "./flow.js";

const FACE = { ok: "dage-ok.jpg", bad: "dage-tip.jpg", tip: "dage-tip.jpg", think: "dage-think.jpg" };

// 這個部件是哪一樣東西的（題庫裡每個部件只屬於一樣東西）
export const itemOfPart = (data, part) => (part ? Object.values(data.items).find((it) => it.parts.includes(part)) || null : null);

export function sayBubble({ text, part = null, mood = "ok", src = "", item = null }) {
  const box = $("say");
  $("say-avatar").src = `assets/img/${FACE[mood] || "dage-ok.jpg"}`;
  box.className = `panel say ${mood}${item ? " more" : ""}`;
  box.dataset.item = item ? item.id : "";
  flow($("say-text"), text);          // 換行只斷在詞和詞中間（js/flow.js）
  flow($("say-quote"), part ? `「${part.quotes[0]}」` : "");
  $("say-quote").hidden = !part;
  flow($("say-src"), part ? src : "");
  $("say-foot").hidden = !part;
  $("say-more").hidden = !item;
  box.classList.remove("pop"); void box.offsetWidth; box.classList.add("pop");
}
