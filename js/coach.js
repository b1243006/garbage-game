// 新手教學：把要看的地方框起來，大哥在旁邊說一句話。第一次玩第一關時出現，看過就不再出現。
import { $ } from "./util.js";
import { flow } from "./flow.js";

export class Coach {
  constructor() {
    this.steps = [];
    this.i = 0;
    this.onDone = null;
    $("coach-next").addEventListener("click", () => this.next());
    $("coach-skip").addEventListener("click", () => this.finish());
    window.addEventListener("resize", () => this.isOpen && this.place());
  }

  get isOpen() { return !$("coach").hidden; }

  // steps：[{ target: "#元素", text: "說明" }]
  run(steps, onDone) {
    this.steps = steps;
    this.i = 0;
    this.onDone = onDone;
    $("coach").hidden = false;
    document.body.classList.add("coach-open");
    this.place();
  }

  next() {
    if (!this.isOpen) return;
    this.i += 1;
    if (this.i >= this.steps.length) this.finish(); else this.place();
  }

  finish() {
    if (!this.isOpen) return;
    $("coach").hidden = true;
    document.body.classList.remove("coach-open");
    const done = this.onDone;
    this.onDone = null;
    done?.();
  }

  place() {
    const step = this.steps[this.i];
    const hole = $("coach-hole"), card = $("coach-card");
    flow($("coach-text"), step.text);
    $("coach-step").textContent = `${this.i + 1} / ${this.steps.length}`;
    $("coach-next").textContent = this.i === this.steps.length - 1 ? "開始丟！" : "下一步";
    // 大螢幕時介面會整組放大（CSS zoom）。先量出放大倍率 k，把螢幕上量到的位置換回這一層自己的座標。
    const k = $("coach-probe").getBoundingClientRect().width / 100 || 1;
    const W = window.innerWidth / k, H = window.innerHeight / k;
    const t = step.target && document.querySelector(step.target);
    const b = t && t.getBoundingClientRect();
    const r = b ? { left: b.left / k, top: b.top / k, width: b.width / k, height: b.height / k } : { left: W / 2 - 10, top: H / 2 - 10, width: 20, height: 20 };
    const pad = 8;
    Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`, opacity: t ? 1 : 0 });
    const cb = card.getBoundingClientRect();
    const cw = cb.width / k || 380, ch = cb.height / k || 130;
    let left = Math.max(14, Math.min(W - cw - 14, r.left + r.width / 2 - cw / 2));
    let top = r.top - ch - 26;                      // 預設放在上面
    if (top < 14) top = Math.min(H - ch - 14, r.top + r.height + 26);
    if (!t) { top = H / 2 - ch / 2; left = W / 2 - cw / 2; }
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
  }
}
