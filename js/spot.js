// 找碴模式：鄰居先把垃圾放好了，但有幾樣放錯。在時間內把放錯的找出來。
// 「放錯到哪裡」用最常見的搞混方式產生；說明一律用題庫裡的做法、常見錯誤和原文引句。
import { $, el, shuffle, pick, formatTime, store } from "./util.js";
import { starsFor } from "./play.js";
import { binIconImg } from "./icons.js";
import { flow } from "./flow.js";

// 最常見的搞混：以為能回收 ↔ 以為是垃圾；電池這類特殊回收被丟進一般垃圾
const CONFUSE = { trash: "recycle", recycle: "trash", food: "trash", special: "trash", bulky: "trash" };
const SECONDS = 50;
const CARDS = 8;

export class Spot {
  constructor({ world, data, rng, audio, speed = 1, onFinish }) {
    Object.assign(this, { world, data, rng, audio, speed, onFinish });
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    const pool = shuffle(Object.values(data.items).filter((it) => it.parts.some((p) => p.bin !== "local")), rng).slice(0, CARDS);
    const wrongCount = 3 + Math.floor(rng() * 2); // 3 或 4 個放錯
    this.cards = pool.map((item, k) => {
      const part = pick(item.parts.filter((p) => p.bin !== "local"), rng);
      const wrong = k < wrongCount;
      return { item, part, wrong, placed: wrong ? CONFUSE[part.bin] : part.bin, state: "" };
    });
    this.cards = shuffle(this.cards, rng);
    this.totalWrong = wrongCount;
    this.timeLeft = SECONDS;
    this.score = 0;
    this.found = 0;
    this.falsePositive = 0;
    this.finished = false;
    this.paused = false;
  }

  start() {
    const w = this.world;
    w.applyTheme("morning");
    w.setCameraMode("spot");
    w.showTargets(true);
    w.setTrucksX(0);
    w.setPlayerPos(1.6, 6.6);
    w.showPlayer(false);
    w.setHeld(null);
    w.setBeacon(true);
    w.highlight(null);
    w.clearMarkers();
    const slots = {};
    this.cards.forEach((c, i) => {
      slots[c.placed] = (slots[c.placed] || 0);
      c.marker = w.addMarker(c.placed, c.item.emoji, c.item.parts.length > 1 ? c.part.part : c.item.name, slots[c.placed]++);
      c.index = i;
    });
    this.audio.startMusic();
    this.render();
    this.say(`鄰居先把垃圾放好了，但有 ${this.totalWrong} 樣放錯。點那一樣，或按「放錯了」把它找出來！`, "tip");
  }

  update(dt) {
    if (this.paused || this.finished) return;
    this.timeLeft -= dt * this.speed;
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.finish(); }
    $("spot-time").textContent = formatTime(this.timeLeft);
    $("spot-bar").style.width = `${(this.timeLeft / SECONDS) * 100}%`;
  }

  onKey() { return false; }
  onPick(hit) {
    if (hit?.type === "marker") this.mark(hit.index);
  }

  mark(i) {
    const c = this.cards[i];
    if (!c || c.state || this.finished) return;
    const right = this.bins[c.part.bin];
    if (c.wrong) {
      c.state = "found";
      this.found += 1;
      this.score += 150;
      this.audio.sfx("ok", this.found);
      this.world.dageReact("ok");
      this.say(`抓到了！「${c.part.part}」不是${this.bins[c.placed].label}，要${right.where}：${c.part.how}。`, "ok", c.part);
    } else {
      c.state = "fp";
      this.falsePositive += 1;
      this.score = Math.max(0, this.score - 50);
      this.audio.sfx("bad");
      this.world.dageReact("bad");
      this.say(`這個沒放錯喔，「${c.part.part}」本來就是${right.label}：${c.part.how}。`, "bad", c.part);
    }
    this.world.markMarker(c.marker, c.state);
    this.render();
    if (this.found === this.totalWrong) setTimeout(() => this.finish(), 1200);
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.audio.stopMusic();
    this.world.setBeacon(false);
    const bonus = this.found === this.totalWrong ? Math.ceil(this.timeLeft) * 10 : 0;
    this.score += bonus;
    const accuracy = this.found / this.totalWrong - this.falsePositive * 0.15;
    const stars = starsFor(Math.max(0, accuracy), this.found === this.totalWrong);
    const best = store.get("best", {});
    const prev = best.spot || { stars: 0, score: 0 };
    best.spot = { stars: Math.max(prev.stars, stars), score: Math.max(prev.score, this.score) };
    store.set("best", best);
    if (stars > 0) this.audio.sfx("star");
    this.onFinish({ mode: "spot", score: this.score, bonus, stars, found: this.found, totalWrong: this.totalWrong,
      falsePositive: this.falsePositive, cards: this.cards, newBest: this.score > prev.score });
  }

  say(text, mood, part) {
    const face = { ok: "dage-ok.jpg", bad: "dage-tip.jpg", tip: "dage-tip.jpg" }[mood];
    $("spot-avatar").src = `assets/img/${face}`;
    $("spot-say").className = `panel say ${mood}`;
    flow($("spot-text"), text);
    const s = part ? this.data.sources[part.docs[0]] : null;
    $("spot-quote").textContent = part ? `「${part.quotes[0]}」` : "";
    $("spot-src").textContent = s ? `出處：${s.title}（${s.org}）` : "";
  }

  render() {
    $("spot-found").textContent = `找到 ${this.found} / ${this.totalWrong}`;
    $("spot-list").replaceChildren(...this.cards.map((c, i) => {
      const where = this.bins[c.placed];
      const label = c.item.parts.length > 1 ? `${c.item.name}・${c.part.part}` : c.item.name;
      const btn = el("button", { class: "spot-btn", text: c.state === "found" ? "抓到了 ✓" : c.state === "fp" ? "沒放錯 ✗" : "放錯了！", disabled: !!c.state || this.finished, onclick: () => this.mark(i) });
      return el("li", { class: `spot-card ${c.state}` }, [
        el("span", { class: "spot-emoji", text: c.item.emoji }),
        el("span", { class: "spot-name" }, [el("b", { text: label }), el("small", {}, ["放在", binIconImg(where.id, where.color), where.label])]),
        btn,
      ]);
    }));
  }
}
