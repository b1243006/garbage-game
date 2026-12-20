// 問大哥：遊戲裡的聊天面板。後端是放在 Render 上的 garbage-bot（Flask + Groq），
// 它先讀 LLM Wiki 的目錄挑頁面、再根據那幾頁回答，並附上出處。
import { $, el } from "./util.js";
import { renderReply, renderSources, renderTrace } from "./render.js";

const TIMEOUT_MS = 95000; // Render 免費方案睡著時，第一次要等大約一分鐘

export class Chat {
  constructor({ botUrl, data, wikiUrl, photo = true, onOpenChange, onAsk, onWiki = null, offlineNote = "" }) {
    this.onWiki = onWiki;
    this.botUrl = (botUrl || "").replace(/\/+$/, "");
    this.onAsk = onAsk;
    this.offlineNote = offlineNote || "大哥的網址還沒設定好（js/config.js 的 BOT_URL）。";
    this.data = data;
    this.wikiUrl = wikiUrl;
    this.photo = photo;
    this.onOpenChange = onOpenChange;
    this.history = [];
    this.awake = false;
    this.busy = false;
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    $("chat-form").addEventListener("submit", (e) => { e.preventDefault(); this.send($("chat-input").value); });
    $("chat-close").addEventListener("click", () => this.close());
    $("chat-photo").hidden = !photo;
    $("chat-photo").addEventListener("click", () => $("chat-file").click());
    $("chat-file").addEventListener("change", (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) this.sendPhoto(f); });
    for (const b of document.querySelectorAll("#chat-chips button")) b.addEventListener("click", () => this.send(b.textContent));
    this.greet();
  }

  get isOpen() { return !$("chat").hidden; }

  greet() {
    this.addBot("我是清潔隊大哥！手上的東西不知道怎麼丟，直接問我。我只根據垃圾分類小百科和 LLM Wiki 回答，查不到的會老實跟你說。", []);
  }

  open(question) {
    $("chat").hidden = false;
    document.body.classList.add("chat-open");
    this.onOpenChange?.(true);
    this.wake();
    if (question) this.send(question);
    else setTimeout(() => $("chat-input").focus({ preventScroll: true }), 50);
  }

  close() {
    $("chat").hidden = true;
    document.body.classList.remove("chat-open");
    this.onOpenChange?.(false);
  }

  setStatus(text, kind) {
    $("chat-status").textContent = text;
    $("chat-status").className = `chat-status ${kind || ""}`;
  }

  // 先叫醒 Render：打一次 /api/health
  async wake() {
    if (this.awake || this.waking) return;
    if (!this.botUrl) { this.setStatus("問大哥還沒上線", "off"); return; }
    this.waking = true;
    this.setStatus("大哥騎車趕來中…（第一次大約要等一分鐘）", "wait");
    try {
      const r = await fetch(`${this.botUrl}/api/health`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!r.ok) throw new Error(r.status);
      const h = await r.json().catch(() => ({}));
      this.awake = true;
      this.setStatus(h.offline ? "大哥在線上（AI 沒開，照 Wiki 原文回答）" : "大哥在線上", "on");
      if (Array.isArray(h.vision_models) && !h.vision_models.length) $("chat-photo").hidden = true;
    } catch {
      this.setStatus("大哥暫時聯絡不上，可以先查小百科", "off");
    } finally {
      this.waking = false;
    }
  }

  scrollDown() { const log = $("chat-log"); log.scrollTop = log.scrollHeight; }

  addUser(text) {
    $("chat-log").append(el("div", { class: "msg user" }, [el("p", { text })]));
    this.scrollDown();
  }

  addBot(text, sources = [], extra = null, face = "dage-ok.jpg") {
    const body = el("div", { class: "msg bot" }, [el("img", { src: `assets/img/${face}`, alt: "", class: "msg-face" })]);
    const bubble = el("div", { class: "bubble" });
    for (const line of String(text).split(/\n+/)) if (line.trim()) bubble.append(el("p", { text: line }));
    if (sources?.length) {
      bubble.append(el("div", { class: "msg-src" }, [
        el("span", { text: "出處：" }),
        ...sources.map((s, i) => [i ? "、" : "", el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.title })]).flat(),
      ]));
    }
    if (extra) bubble.append(extra);
    body.append(bubble);
    $("chat-log").append(body);
    this.scrollDown();
    return bubble;
  }

  // 後端的回答：條列、[1] 出處小圓點、出處清單、「大哥翻了這幾頁」
  addAnswer(j) {
    const face = j.mode === "canned" ? "dage-tip.jpg" : "dage-ok.jpg";
    const node = el("div", { class: "msg bot" }, [el("img", { src: `assets/img/${face}`, alt: "", class: "msg-face" })]);
    const bubble = el("div", { class: "bubble rich" });
    bubble.append(renderReply(j.reply, j.sources || []));
    const src = renderSources(j.sources || []);
    if (src) bubble.append(src);
    bubble.append(renderTrace(j));
    node.append(bubble);
    $("chat-log").append(node);
    this.scrollDown();
  }

  typing() {
    const start = Date.now();
    const p = el("p", { class: "typing", text: "大哥想一下…" });
    const node = el("div", { class: "msg bot" }, [el("img", { src: "assets/img/dage-think.jpg", alt: "", class: "msg-face" }), el("div", { class: "bubble" }, [p])]);
    $("chat-log").append(node);
    this.scrollDown();
    const timer = setInterval(() => {
      const s = Math.round((Date.now() - start) / 1000);
      if (s >= 6 && !this.awake) p.textContent = `大哥騎車趕來中…已等 ${s} 秒（第一次大約一分鐘）`;
      else if (s >= 3) p.textContent = `大哥查資料中…${s} 秒`;
    }, 1000);
    return () => { clearInterval(timer); node.remove(); };
  }

  fallback(question) {
    return el("p", {}, [el("button", { type: "button", class: "mini", text: "打開小百科找找看", onclick: () => this.onWiki?.(`search:${question.slice(0, 20)}`) })]);
  }

  async send(raw) {
    const text = String(raw || "").trim().slice(0, 200);
    if (!text || this.busy) return;
    $("chat-input").value = "";
    this.addUser(text);
    if (!this.botUrl) { this.addBot(this.offlineNote, [], this.fallback(text), "dage-think.jpg"); return; }
    this.onAsk?.();
    this.busy = true;
    const done = this.typing();
    try {
      const r = await fetch(`${this.botUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history: this.history.slice(-6) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const j = await r.json().catch(() => ({}));
      done();
      if (!r.ok) throw new Error(j.error || r.status);
      this.awake = true;
      this.setStatus("大哥在線上", "on");
      this.addAnswer(j);
      this.history.push({ role: "user", content: text }, { role: "assistant", content: j.reply });
    } catch (e) {
      done();
      const msg = String(e.message || e);
      this.addBot(msg.includes("429") || msg.includes("太多") ? "問得太快了，大哥喘口氣，等幾秒再問。" : "大哥現在聯絡不上，可能網路不穩或服務在休息。", [], this.fallback(text));
    } finally {
      this.busy = false;
    }
  }

  // 拍照問大哥：照片在手機上先縮小，送去辨識「這是小百科裡的哪一樣」，確認後用小百科的資料回答
  async sendPhoto(file) {
    if (this.busy) return;
    if (!this.botUrl) { this.addBot(this.offlineNote, [], null, "dage-think.jpg"); return; }
    this.busy = true;
    let dataUrl;
    try { dataUrl = await shrink(file, 768); } catch { this.busy = false; this.addBot("這張照片讀不出來，換一張試試。"); return; }
    $("chat-log").append(el("div", { class: "msg user" }, [el("img", { src: dataUrl, alt: "你拍的照片", class: "msg-photo" })]));
    this.scrollDown();
    const done = this.typing();
    try {
      const r = await fetch(`${this.botUrl}/api/photo`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: dataUrl }), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const j = await r.json().catch(() => ({}));
      done();
      if (!r.ok) throw new Error(j.error || r.status);
      this.awake = true;
      const item = j.id ? this.data.items[j.id] : null;
      if (!item) { this.addBot("大哥看不出這是小百科裡的哪一樣。換個角度拍清楚一點，或直接打字問我。"); return; }
      const yes = el("button", { class: "mini", text: "對，就是這個" });
      const no = el("button", { class: "mini ghost", text: "不是" });
      const bubble = this.addBot(`你拍的是「${item.emoji} ${item.name}」嗎？`, [], el("div", { class: "msg-actions" }, [yes, no]));
      yes.addEventListener("click", () => { yes.disabled = no.disabled = true; this.showItem(item); });
      no.addEventListener("click", () => { yes.disabled = no.disabled = true; this.addBot("那你直接打字跟大哥說是什麼東西，我幫你查。"); });
      bubble.dataset.item = item.id;
    } catch (e) {
      done();
      this.addBot("拍照辨識暫時不能用，直接打字問大哥也可以。", [], null);
    } finally {
      this.busy = false;
    }
  }

  // 照片確認後：直接用小百科的資料回答，不再請模型判斷
  showItem(item) {
    const lines = item.parts.map((p) => {
      const b = this.bins[p.bin];
      return `${p.part} → ${b.label || b.name}（${b.name}）：${p.how}。`;
    });
    if (item.local_note) lines.push(item.local_note);
    lines.push(item.brother);
    const src = item.parts[0].docs.map((d) => this.data.sources[d]).filter(Boolean).map((s) => ({ title: s.title, url: s.url || this.wikiUrl }));
    this.addBot(lines.join("\n"), src, el("p", {}, [el("button", { type: "button", class: "mini", text: `看小百科的「${item.name}」`, onclick: () => this.onWiki?.(item.id) })]));
  }
}

function shrink(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}
