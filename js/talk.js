// 對話框：自由模式跟人講話、首頁的「問大哥」都用這一個。
// 負責打字機效果、選項（滑鼠、數字鍵、上下鍵都能選）、語音，還有「大哥怎麼回答」：
// 題庫裡找得到的東西直接照題庫回答並附原文出處，找不到才連線問聊天機器人。
// 這裡不寫任何分類知識，答案全部從題庫（小百科）讀。
import { $, el, store } from "./util.js";
import { renderReply, renderSources } from "./render.js";
import { flow, typer } from "./flow.js";

function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

export class Talk {
  constructor({ data, audio, botUrl = "", wikiUrl = "", manual = false, onWiki = null }) {
    Object.assign(this, { data, audio, botUrl, wikiUrl, manual, onWiki });
    $("dlg-link").addEventListener("click", (e) => {
      const to = this.linkTo || "";
      if (!to.startsWith("wiki:")) return;
      e.preventDefault();
      this.onWiki?.(to.slice(5));
    });
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    this.dialog = null;
    this.hi = 0;              // 現在亮著的是第幾個選項
    this.acc = 0;
    this.voice = store.get("voice", true);
    // 有些瀏覽器第一次問「有哪些語音」會回空的，要先問一次、等它載好
    try { window.speechSynthesis?.getVoices(); window.speechSynthesis?.addEventListener?.("voiceschanged", () => window.speechSynthesis.getVoices()); } catch { /* 沒有語音就算了 */ }
    this.onClosed = null;     // 對話框關掉時要順便做的事（例如把鏡頭還回去）
    $("dlg-voice").textContent = `語音：${this.voice ? "開" : "關"}`;
  }

  get isOpen() { return !!this.dialog; }

  // d = { who, face 或 mark+color, text, quote, src, link, form, choices:[{label, run, keep}], rich, grid }
  open(d) {
    this.dialog = d;
    this.hi = d.noDefault ? -1 : 0;     // 考題不要預先亮著哪一個答案
    this.acc = 0;
    $("dialog").hidden = false;
    document.body.classList.add("talking");
    const face = $("dlg-face");
    face.replaceChildren(d.face ? el("img", { src: `assets/img/${d.face}`, alt: "" }) : el("span", { text: d.mark || d.who[0], style: `background:${d.color || "#F2C230"}` }));
    $("dlg-name").textContent = d.who;
    $("dlg-quote").hidden = !d.quote; flow($("dlg-quote"), d.quote || "");
    $("dlg-src").hidden = !d.src; $("dlg-src").textContent = d.src || "";
    $("dlg-link").hidden = !d.link;
    this.linkTo = d.link ? d.link[0] : "";
    if (d.link) {
      const inGame = this.linkTo.startsWith("wiki:");
      $("dlg-link").href = inGame ? "#" : this.linkTo;
      // 滑鼠鎖在畫面裡的時候點不到連結，所以給它一個按鍵
      $("dlg-link").replaceChildren(...(inGame && matchMedia("(hover: hover) and (pointer: fine)").matches ? [el("kbd", { text: "B" })] : []), d.link[1]);
    }
    $("dlg-form").hidden = !d.form;
    $("dlg-choices").className = `dlg-choices ${d.grid ? "grid" : ""}`;
    $("dlg-choices").replaceChildren(...(d.choices || []).map((c, i) => el("button", {
      class: `btn small ${i === this.hi ? "primary" : "quiet"}`, type: "button", style: c.color ? `--c:${c.color}` : null,
      onclick: () => this.choose(i), onpointerenter: (e) => { if (e.pointerType === "mouse") this.highlight(i); },
    }, [el("kbd", { text: String(i + 1) }), c.icon || null, c.label])));
    const body = $("dlg-text");
    clearInterval(this.typer);
    this.typing = null;
    const spoken = this.speak(d.text, !!d.face);      // 有語音在念的時候，就不要再加打字的聲音
    if (d.rich) { body.replaceChildren(renderReply(d.rich.reply, d.rich.sources || [])); const s = renderSources(d.rich.sources || []); if (s) body.append(s); }
    else if (this.manual) flow(body, d.text);
    else {
      // 打字機：整段先排好、還沒打到的字先藏著（js/flow.js），所以打字的時候行不會跳、框也不會越打越高
      let n = 0, beat = 0;
      const t = this.typing = typer(body, d.text);
      this.typer = setInterval(() => {
        n += 2; t.show(n);
        if (!spoken && beat++ % 3 === 0) this.audio.sfx("blip");
        if (t.done) { clearInterval(this.typer); this.typing = null; }
      }, 24);
    }
    if (d.form) setTimeout(() => $("dlg-input").focus(), 60);
    restart($("dialog"), "pop");
  }

  highlight(i) {
    const btns = [...$("dlg-choices").children];
    if (!btns.length) return;
    this.hi = ((i < -1 ? btns.length - 1 : i) + btns.length) % btns.length;
    btns.forEach((b, k) => { b.classList.toggle("primary", k === this.hi); b.classList.toggle("quiet", k !== this.hi); });
  }
  move(step) { if (this.dialog?.choices?.length > 1) { this.highlight(this.hi < 0 && step < 0 ? -2 : this.hi + step); this.audio.sfx("hover"); } }
  // 滑鼠被鎖在畫面裡（看不到游標）的時候：左右移動滑鼠就換選項
  nudge(dx) {
    this.acc += dx;
    if (Math.abs(this.acc) > 90) { this.move(this.acc > 0 ? 1 : -1); this.acc = 0; }
  }

  choose(i = this.hi) {
    const d = this.dialog;
    if (!d) return;
    const c = (d.choices || [])[i];
    if (!c) return;
    this.audio.sfx("click");
    if (!c.keep) this.close();
    c.run?.();
  }
  // E、Enter、滑鼠左鍵：字還沒打完就先打完；打完了就選亮著的那一個
  next() {
    const d = this.dialog;
    if (!d) return;
    if (this.typing && !this.typing.done) { clearInterval(this.typer); this.typing.finish(); this.typing = null; return; }
    if (d.form && document.activeElement === $("dlg-input")) return;
    if (this.hi >= 0) this.choose(this.hi);
  }
  close() {
    if (!this.dialog) return;
    clearInterval(this.typer);
    this.typing = null;
    this.dialog = null;
    $("dialog").hidden = true;
    document.body.classList.remove("talking");
    try { window.speechSynthesis?.cancel(); } catch { /* 沒有語音就算了 */ }
    this.onClosed?.();
  }
  submitForm() {
    const q = $("dlg-input").value.trim().slice(0, 120);
    const d = this.dialog;
    if (!q || !d?.form) return;
    $("dlg-input").value = "";
    d.form(q);
  }
  // 對話框開著的時候按的鍵。有處理就回傳 true。
  key(k) {
    if (!this.dialog) return false;
    if (/^[1-9]$/.test(k)) { if ((this.dialog.choices || [])[Number(k) - 1]) this.choose(Number(k) - 1); return true; }
    if (k === "e" || k === "enter" || k === " ") { this.next(); return true; }
    if (["w", "a", "arrowup", "arrowleft"].includes(k)) { this.move(-1); return true; }
    if (["s", "d", "arrowdown", "arrowright", "tab"].includes(k)) { this.move(1); return true; }
    if (k === "v") { this.toggleVoice(); return true; }
    if (k === "b" && (this.linkTo || "").startsWith("wiki:")) { this.onWiki?.(this.linkTo.slice(5)); return true; }
    return false;
  }

  // 講話的聲音：用瀏覽器內建的中文語音（有才念，可以在對話框關掉）
  speak(text, isDage) {
    if (!this.voice || this.manual || this.audio.muted || this.audio.vol.sfx <= 0 || !window.speechSynthesis || !text) return false;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const voices = synth.getVoices();
      const v = voices.find((x) => /zh[-_]TW/i.test(x.lang)) || voices.find((x) => /^zh/i.test(x.lang));
      if (!v) return false;
      const u = new SpeechSynthesisUtterance(text.replace(/\[\d+\]/g, "").slice(0, 160));
      u.voice = v; u.lang = v.lang; u.rate = 1.08; u.pitch = isDage ? 0.8 : 1.15; u.volume = 0.9 * this.audio.vol.sfx;
      synth.speak(u);
      return true;
    } catch { return false; }
  }
  toggleVoice() {
    this.voice = !this.voice;
    store.set("voice", this.voice);
    $("dlg-voice").textContent = `語音：${this.voice ? "開" : "關"}`;
    if (!this.voice) { try { window.speechSynthesis?.cancel(); } catch { /* 沒有語音就算了 */ } }
  }

  // ---------- 大哥怎麼回答（全部讀題庫） ----------
  sourceText(part) { const s = this.data.sources[part.docs[0]]; return s ? `出處：${s.title}（${s.org}）` : ""; }
  partLabel(item, part) { return item.parts.length > 1 ? `${item.name}的${part.part}` : item.name; }

  // 一個部件怎麼丟
  partAnswer(item, part) {
    const b = this.bins[part.bin];
    const text = part.bin === "local"
      ? `「${part.part}」各縣市規定不一樣。${item.brother}`
      : `「${part.part}」要${b.where}${b.where.includes(b.label) ? "" : `（${b.label}）`}。${part.how}。${item.brother && item.parts.length === 1 ? item.brother : ""}`;
    return { text, quote: `「${part.quotes[0]}」`, src: this.sourceText(part), face: part.bin === "local" ? "dage-think.jpg" : "dage-tip.jpg" };
  }
  // 一整樣東西怎麼丟（每個部件各一句）
  itemAnswer(item) {
    const lines = item.parts.map((p) => `「${p.part}」→ ${p.bin === "local" ? "依當地規定" : this.bins[p.bin].label}：${p.how}`);
    return { text: `${item.emoji} ${item.name}${item.parts.length > 1 ? `要拆成 ${item.parts.length} 個部分` : ""}。${lines.join("；")}。${item.brother || ""}`,
      quote: `「${item.parts[0].quotes[0]}」`, src: this.sourceText(item.parts[0]), link: [`wiki:${item.id}`, `看小百科的「${item.name}」`], face: "dage-tip.jpg" };
  }
  // 從一句話裡找出在問哪一樣東西：跟名稱、別名、部件名比對，取共同片段最長的
  findItem(question) {
    const common = (a, b) => {
      let best = 0;
      for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) { let k = 0; while (a[i + k] && a[i + k] === b[j + k]) k += 1; if (k > best) best = k; }
      return best;
    };
    let hit = null, score = 1;
    for (const it of Object.values(this.data.items)) {
      for (const n of [it.name, ...(it.aliases || []), ...it.parts.map((p) => p.part)]) {
        const c = n ? common(question, n) : 0;
        if (c > score || (c === score && c >= 2 && hit && n.length < hit.n.length)) { hit = { it, n }; score = c; }
      }
    }
    return hit && score >= 2 ? hit.it : null;
  }
  localAnswer(question) { const it = this.findItem(question); return it ? this.itemAnswer(it) : null; }

  // 打字問：題庫有的先直接回答；想問更細、或題庫找不到，再連線問聊天機器人。
  // show(d) 由呼叫的人決定對話框怎麼開（自由模式要順便轉鏡頭）；again() 是「再問一題」。
  ask(base, question, show, again) {
    const local = this.localAnswer(question);
    const more = { label: "再問一題", keep: true, run: again };
    if (local) {
      show({ ...base, ...local, choices: [{ label: "懂了，謝謝大哥" }, more, this.botUrl ? { label: "想知道更多（連線查資料）", keep: true, run: () => this.askRemote(base, question, show, again) } : null].filter(Boolean) });
    } else if (this.botUrl) this.askRemote(base, question, show, again);
    else {
      show({ ...base, face: "dage-think.jpg", text: "這個我要回隊部查資料才知道（聊天機器人還沒連上）。常見的垃圾我都可以直接回答，換個問法、講出東西的名字試試？",
        link: [`wiki:search:${question.slice(0, 20)}`, "打開小百科找找看"], choices: [more, { label: "好" }] });
    }
  }
  async askRemote(base, question, show, again) {
    const more = { label: "再問一題", keep: true, run: again };
    show({ ...base, face: "dage-think.jpg", text: "我查一下資料…（第一次要等久一點，大概一分鐘）", choices: [{ label: "不等了" }] });
    const ticket = this.dialog;
    try {
      const r = await fetch(`${this.botUrl}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: question, history: [] }), signal: AbortSignal.timeout(95000) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      if (this.dialog !== ticket) return;
      show({ ...base, face: j.mode === "canned" ? "dage-tip.jpg" : "dage-ok.jpg", text: j.reply, rich: j, choices: [{ label: "懂了，謝謝大哥" }, more] });
    } catch {
      if (this.dialog !== ticket) return;
      show({ ...base, face: "dage-think.jpg", text: "隊部的電話現在打不通，可能網路不穩或服務在休息。等一下再問我一次。", choices: [{ label: "好" }, more] });
    }
  }
}
