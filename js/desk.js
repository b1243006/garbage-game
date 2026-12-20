// 首頁的「問大哥」：鏡頭拉到大哥面前，用對話的方式問他。
// 可以挑一樣東西問怎麼丟、讓大哥出題考你、聽大家最常丟錯什麼、或自己打字問。
// 每一句回答、每一題的答案都是從題庫（小百科）讀出來的，這個檔不寫任何分類知識。
import { $, el, shuffle, pick } from "./util.js";
import { TARGET_ORDER } from "./world.js";
import { binIconImg } from "./icons.js";
import { learned, learn, miss, review, addXp, XP } from "./rank.js";

const WHO = { who: "清潔隊大哥", face: "dage-ok.jpg" };
const QUIZ_LEN = 5;
const PRAISE = ["讚啦！", "對啦！", "沒錯！", "很懂喔！", "就是這樣！"];
const OOPS = ["不對喔，", "差一點！", "欸欸欸，"];

export class Desk {
  constructor({ world, data, audio, talk, chat, rng, onExit, onAsk, onSticker }) {
    Object.assign(this, { world, data, audio, talk, chat, rng, onExit, onAsk, onSticker });
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    this.items = Object.values(data.items);
    this.paused = false;
    this.finished = false;
    this.quiz = null;
    this.pickerOpen = false;
  }

  start() {
    const w = this.world, d = w.dage.position;
    w.setCameraMode("desk");
    w.showPlayer(false);
    w.setPlayerPos(d.x + 2.2, d.z + 4.4);       // 大哥會看著玩家的位置：放在鏡頭這邊，他就面對畫面
    w.dageReact("wave");
    $("desk-bar").hidden = false;
    $("desk-score").hidden = true;
    $("picker-search").oninput = () => this.renderPicker();
    // 選了沒有後續動作的選項（例如「懂了」）對話框會關掉，這時回到主選單
    this.talk.onClosed = () => setTimeout(() => { if (!this.finished && !this.talk.dialog) this.menu(); }, 0);
    this.menu(true);
  }

  show(d) { this.atMenu = false; this.talk.open(d); }
  back(label = "回選單") { return { label, keep: true, run: () => this.menu() }; }

  menu(first = false) {
    this.closePicker();
    this.quiz = null;
    $("desk-score").hidden = true;
    this.show({
      ...WHO, text: first ? "來，找大哥什麼事？垃圾怎麼分，問我就對了。" : "還想知道什麼？",
      choices: [
        { label: "這個怎麼丟？", keep: true, run: () => this.openPicker() },
        { label: review().size ? `考考我（複習 ${review().size} 樣）` : "考考我", keep: true, run: () => this.quizStart() },
        { label: "大家最常丟錯什麼？", keep: true, run: () => this.mistake() },
        { label: "我想打字問", keep: true, run: () => this.askForm() },
        this.chat?.botUrl ? { label: "拍照問（開聊天視窗）", keep: true, run: () => this.chat.open() } : null,
        { label: "沒事了，回首頁", keep: true, run: () => this.exit() },
      ].filter(Boolean),
    });
    this.atMenu = true;
  }

  // ---------- 挑一樣東西問 ----------
  openPicker() {
    this.pickerOpen = true;
    $("picker").hidden = false;
    document.body.classList.add("picking");
    $("picker-search").value = "";
    this.renderPicker();
    this.world.dageReact("think");
    this.show({ ...WHO, face: "dage-think.jpg", text: "想問哪一樣？點旁邊的東西，或在上面打字找。打過勾的是你在遊戲裡丟對過的。", choices: [this.back()] });
  }
  closePicker() {
    this.pickerOpen = false;
    $("picker").hidden = true;
    document.body.classList.remove("picking");
  }
  renderPicker() {
    const have = learned();
    const q = $("picker-search").value.trim();
    const list = q ? this.items.filter((it) => [it.name, ...(it.aliases || []), ...it.parts.map((p) => p.part)].some((n) => n && (n.includes(q) || q.includes(n)))) : this.items;
    $("picker-count").textContent = `丟對過 ${this.items.filter((it) => have.has(it.id)).length} / ${this.items.length}`;
    $("picker-grid").replaceChildren(...(list.length ? list.map((it) => el("li", {}, [el("button", {
      type: "button", class: `pick ${have.has(it.id) ? "known" : ""}`, title: it.name, onclick: () => this.answerItem(it, 0), "data-id": it.id,
    }, [el("span", { class: "pe", text: it.emoji }), el("span", { class: it.name.length > 5 ? "pn long" : "pn", text: it.name })])])) : [el("li", { class: "empty", text: "題庫裡沒有這個名字。換個說法，或回選單用「我想打字問」。" })]));
  }
  // 一個部件一個部件講；多個部件的東西可以接著問下一個
  answerItem(item, i) {
    const part = item.parts[i], next = item.parts[i + 1];
    if (matchMedia("(max-width: 760px), (max-width: 1100px) and (orientation: portrait), (max-height: 520px)").matches) this.closePicker();   // 小螢幕放不下清單和回答，先收起來
    this.onAsk?.();
    this.audio.sfx("pop");
    this.world.dageReact("ok");
    const a = this.talk.partAnswer(item, part);
    this.show({
      ...WHO, ...a,
      text: `${i === 0 ? `${item.emoji} ${item.name}${item.parts.length > 1 ? `要拆成 ${item.parts.length} 個部分。` : "："}` : ""}${a.text}`,
      link: [`wiki:${item.id}`, `看小百科的「${item.name}」`],
      choices: [
        next ? { label: `那「${next.part}」呢？`, keep: true, run: () => this.answerItem(item, i + 1) } : null,
        this.pickerOpen ? null : { label: "再問一樣", keep: true, run: () => this.openPicker() },
        this.back(),
      ].filter(Boolean),
    });
  }

  // ---------- 考考我 ----------
  quizStart() {
    this.closePicker();
    const pool = [];
    for (const it of this.items) it.parts.forEach((p, i) => { if (p.bin !== "local" && TARGET_ORDER.includes(p.bin)) pool.push({ item: it, part: p, i }); });
    // 同一樣東西只出一題，這樣五題會是五樣不同的東西
    // 之前丟錯、還沒補對的東西先出（最多三題），其餘隨機
    const todo = review(), mixed = shuffle(pool, this.rng);
    const first = mixed.filter((q) => todo.has(q.item.id)), rest = mixed.filter((q) => !todo.has(q.item.id));
    const seen = new Set(), qs = [];
    const add = (list, max) => { for (const q of list) { if (qs.length >= max) break; if (!seen.has(q.item.id)) { seen.add(q.item.id); qs.push(q); } } };
    add(first, 3); add(rest, QUIZ_LEN); add(first, QUIZ_LEN);
    const again = qs.filter((q) => todo.has(q.item.id)).length;
    this.quiz = { qs: shuffle(qs, this.rng), n: 0, right: 0, streak: 0, again };
    this.world.dageReact("wave");
    this.quizAsk(true);
  }
  quizScore() {
    const z = this.quiz;
    $("desk-score").hidden = false;
    $("desk-score").textContent = `第 ${Math.min(z.n + 1, z.qs.length)} / ${z.qs.length} 題　答對 ${z.right}`;
  }
  quizAsk(first = false) {
    const z = this.quiz, q = z.qs[z.n];
    this.quizScore();
    this.show({
      ...WHO, face: "dage-tip.jpg", grid: true, noDefault: true,
      text: `${first ? (z.again ? `好，大哥出五題，裡面有 ${z.again} 題是你之前丟錯的。` : "好，大哥出五題。") : ""}第 ${z.n + 1} 題：${q.item.emoji}「${this.talk.partLabel(q.item, q.part)}」要丟哪裡？`,
      choices: TARGET_ORDER.map((id) => ({ label: this.bins[id].label, icon: binIconImg(id, this.bins[id].color), color: this.bins[id].color, keep: true, run: () => this.quizAnswer(id) })),
    });
  }
  quizAnswer(bin) {
    const z = this.quiz, q = z.qs[z.n], right = this.bins[q.part.bin], ok = bin === q.part.bin;
    if (ok) { z.right += 1; z.streak += 1; learn(q.item.id); addXp(XP.quiz); } else { z.streak = 0; miss(q.item.id); }
    this.audio.sfx(ok ? "ok" : "bad", z.streak);
    this.world.dageReact(ok ? "ok" : "bad");
    if (ok) this.world.confetti(this.world.dage.position.clone().setY(2.6), 10);
    z.n += 1;
    this.quizScore();
    const last = z.n >= z.qs.length;
    this.show({
      ...WHO, face: ok ? "dage-ok.jpg" : "dage-tip.jpg",
      text: ok ? `${pick(PRAISE, this.rng)}「${q.part.part}」要${right.where}。${q.part.how}。` : `${pick(OOPS, this.rng)}「${q.part.part}」不是${this.bins[bin].label}，要${right.where}：${q.part.how}。`,
      quote: `「${q.part.quotes[0]}」`, src: this.talk.sourceText(q.part),
      choices: [{ label: last ? "看成績" : "下一題", keep: true, run: () => (last ? this.quizEnd() : this.quizAsk()) }],
    });
  }
  quizEnd() {
    const z = this.quiz, all = z.right === z.qs.length;
    $("desk-score").textContent = `${z.qs.length} 題答對 ${z.right} 題`;
    this.audio.sfx(all ? "levelup" : z.right >= 3 ? "star" : "pop");
    this.world.dageReact(z.right >= 3 ? "ok" : "think");
    if (all) { this.world.confetti(this.world.dage.position.clone().setY(2.8), 30); this.onSticker?.(["quiz"]); }
    this.show({
      ...WHO, face: all ? "dage-ok.jpg" : z.right >= 3 ? "dage-tip.jpg" : "dage-think.jpg",
      text: all ? `${z.qs.length} 題全對！可以來清潔隊上班了。這張「大哥的徒弟」貼紙送你。` : z.right >= 3 ? `${z.qs.length} 題對 ${z.right} 題，不錯喔。錯的那幾樣記起來，再考一次就全對了。` : `${z.qs.length} 題對 ${z.right} 題。沒關係，先用「這個怎麼丟？」多看幾樣再來。`,
      choices: [{ label: "再考一次", keep: true, run: () => this.quizStart() }, this.back()],
    });
  }

  // ---------- 常見錯誤 ----------
  mistake() {
    this.closePicker();
    const pool = this.items.filter((it) => it.mistake && it.id !== this.lastMistake);
    const it = pick(pool, this.rng);
    this.lastMistake = it.id;
    this.world.dageReact("bad");
    this.audio.sfx("pop");
    this.show({
      ...WHO, face: "dage-tip.jpg", text: `${it.emoji} ${it.name}：${it.mistake}${/[。！？]$/.test(it.mistake) ? "" : "。"}${it.brother || ""}`,
      quote: `「${it.parts[0].quotes[0]}」`, src: this.talk.sourceText(it.parts[0]),
      choices: [{ label: "再講一個", keep: true, run: () => this.mistake() }, { label: "那要怎麼丟才對？", keep: true, run: () => this.answerItem(it, 0) }, this.back()],
    });
  }

  // ---------- 打字問 ----------
  askForm() {
    this.closePicker();
    this.world.dageReact("think");
    this.show({ ...WHO, text: "好，你說。講出東西的名字我最快，例如「珍奶」「行動電源」。", form: (q) => { this.onAsk?.(); this.world.dageReact("ok"); this.talk.ask(WHO, q, (d) => this.show(d), () => this.askForm()); }, choices: [this.back()] });
  }

  // ---------- 給 main.js 用的 ----------
  update() {}
  onPick() {}
  onKey(e, down) {
    if (!down) return false;
    const k = e.key.toLowerCase();
    return this.talk.key(k);
  }
  exit() { if (!this.finished) this.onExit?.(); }
  stop() {
    this.finished = true;
    this.closePicker();
    this.talk.onClosed = null;
    this.talk.close();
    $("desk-bar").hidden = true;
    $("picker-search").oninput = null;
    this.world.showPlayer(true);
  }
  state() {
    const d = this.talk.dialog;
    return { mode: "desk", picker: this.pickerOpen, quiz: this.quiz && { n: this.quiz.n, right: this.quiz.right, total: this.quiz.qs.length, answer: this.quiz.qs[this.quiz.n]?.part.bin || null },
      dialog: d && { who: d.who, text: d.text, quote: d.quote || "", src: d.src || "", choices: (d.choices || []).map((c) => c.label) }, finished: this.finished };
  }
}
