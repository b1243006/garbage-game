// 一般關卡的遊戲流程：垃圾車開進來 → 停車倒數 → 開走（可以追）→ 結算。
// 每一題的答案、做法、引句全部讀題庫（小百科），這裡不寫任何分類知識。
import { $, el, shuffle, pick, formatTime, store } from "./util.js";
import { TARGET_ORDER } from "./world.js";
import { THEMES, themeFor } from "./themes.js";
import { twistFor, QUICK_SECONDS, BONUS_POINTS, CREEP_SPEED } from "./twists.js";
import { learn, miss } from "./rank.js";
import { sayBubble, itemOfPart } from "./say.js";
import { flow } from "./flow.js";

const INTRO_SECONDS = 3.2;   // 垃圾車開進來
export const LEAVE_SECONDS = 15;    // 停車時間到後，垃圾車慢慢開走，還追得上
const PRAISE = ["讚啦！", "對啦！", "沒錯！", "很懂喔！", "就是這樣！"];
const OOPS = ["欸欸欸，", "不對喔，", "差一點！"];

export function starsFor(accuracy, allDone) {
  if (accuracy >= 0.9 && allDone) return 3;
  if (accuracy >= 0.7) return 2;
  if (accuracy >= 0.4) return 1;
  return 0;
}

function restart(node, cls) {
  node.classList.remove(cls);
  void node.offsetWidth;      // 讓動畫可以重播
  node.classList.add(cls);
}

export class Play {
  constructor({ world, data, level, rng, audio, speed = 1, onFinish, tutorial = null, talk = null, onAsk = null }) {
    this.talk = talk;
    this.onAsk = onAsk;
    Object.assign(this, { world, data, level, rng, audio, speed, onFinish, tutorial });
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    this.items = shuffle(level.items, rng).map((id) => data.items[id]);
    this.twist = twistFor(level.id);
    this.tw = this.twist?.id || "";
    this.queue = [];
    this.scoredTotal = this.items.reduce((n, it) => n + it.parts.filter((p) => p.bin !== "local").length, 0);
    if (this.tw === "scatter") {
      // 垃圾散在地上：撿到哪一樣，那一樣的部件才排進來
      this.loose = new Map(this.items.map((it) => [it.id, it]));
      this.picked = 0;
    } else {
      for (const it of this.items) it.parts.forEach((p, i) => this.queue.push({ item: it, part: p, i }));
    }
    if (this.tw === "bonus") for (const q of shuffle(this.queue.filter((e) => e.part.bin !== "local"), rng).slice(0, 3)) q.bonus = true;
    this.idx = 0;
    this.phase = "intro";
    this.phaseT = 0;
    this.stopTotal = level.seconds + (this.twist?.extra || 0);
    this.stopLeft = this.stopTotal;
    this.stopX = this.tw === "moving" ? -5 : 0;   // 垃圾車開進來後停（或開始慢慢開）的位置
    this.strikes = 0;
    this.quick = 0;
    this.partAt = 0;         // 現在這個部件是什麼時候到手的
    this.leaveLeft = LEAVE_SECONDS;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.results = [];
    this.pending = null;
    this.paused = false;
    this.localOpen = false;
    this.coachOpen = false;
    this.finished = false;
    this.lastThrow = -1;
    this.clock = 0;
    this.chaseOk = 0;        // 垃圾車開走後還追上去丟對的次數
    this.lastTick = 99;
  }

  get current() { return this.queue[this.idx] || null; }
  get clockHeld() { return this.localOpen || this.coachOpen || !!this.talk?.dialog; }

  // 問大哥：時間先停住，鏡頭轉到大哥旁邊。手上的東西怎麼丟照題庫回答（問過再丟，那個部件的分數少一點）；
  // 其他問題先查題庫，查不到再連線問聊天機器人。
  askDage() {
    const t = this.talk, w = this.world;
    if (!t || this.finished || this.coachOpen || this.localOpen || t.dialog) return;
    const base = { who: "清潔隊大哥", face: "dage-ok.jpg" };
    const open = (d) => {
      this.pending = null;
      this.keys?.clear();
      w.setInput(0, 0);
      w.walkTo(w.playerState.pos);
      w.startTalk(w.playerState.pos, w.dage.position);
      w.playerState.facing = Math.atan2(w.dage.position.x - w.playerState.pos.x, w.dage.position.z - w.playerState.pos.z);
      t.open(d);
    };
    t.onClosed = () => w.endTalk();
    const form = () => open({ ...base, text: "好，你說。", form: (x) => { this.onAsk?.(); t.ask(base, x, open, form); }, choices: [{ label: "算了，沒事" }] });
    const q = this.current;
    const choices = [];
    if (q) choices.push({ label: `手上的「${q.part.part}」要丟哪？`, keep: true, run: () => {
      if (q.part.bin !== "local") q.asked = true;
      this.onAsk?.();
      open({ ...base, ...t.partAnswer(q.item, q.part), choices: [{ label: "懂了，謝謝大哥" }] });
    } });
    choices.push({ label: "我想問別的", keep: true, run: form }, { label: "沒事，謝謝大哥" });
    w.dageReact("wave");
    this.audio.sfx("hi");
    open({ ...base, text: this.phase === "intro" ? "車還沒停好，先問也可以。什麼事？" : "來，什麼事？時間先幫你停著。", choices });
  }

  start() {
    const w = this.world;
    const theme = themeFor(this.level.id);
    w.applyTheme(theme);
    w.setCameraMode("play");
    w.clearMarkers();
    w.clearPickups();
    w.showTargets(true);
    w.showPlayer(true);
    w.setTrucksX(-34);
    w.setPlayerPos(-1.5, 5.4);
    w.setBeacon(true);
    w.highlight(null);
    w.setHeld(this.current?.item.emoji || null);
    this.audio.setTempo(1);
    this.audio.startMusic();
    $("hud-level-num").textContent = this.level.level;
    $("hud-level-name").textContent = this.level.name;
    this.clockText = THEMES[theme].clock;
    this.renderTwist();
    $("hud-timer").classList.remove("urgent");
    if (this.loose) this.spawnLoose();
    this.renderHand();
    this.renderScore();
    this.renderTimer();
    if (this.twist) this.say(`今天的狀況是「${this.twist.name}」：${this.twist.rule}`, null, "tip");
    else this.say("垃圾車來了！車停好後，點投放點或下面的按鈕，你會自己走過去丟。", null, "tip");
  }

  // ---------- 「風吹滿地」：垃圾散在人行道上 ----------
  spawnLoose() {
    const spots = [];
    for (const it of this.items) {
      let x = 0, z = 0;
      for (let tries = 0; tries < 60; tries++) {
        // 只撒在投放點的圈圈和下方按鈕之間那一條，才不會被圈圈或介面擋住
        x = -8.5 + this.rng() * 14; z = 5.75 + this.rng() * 1.35;
        if (Math.hypot(x + 1.5, z - 5.4) > 1.6 && spots.every((s) => Math.hypot(s.x - x, s.z - z) > 1.9)) break;
      }
      spots.push({ x, z });
      it._at = { x, z };
      this.world.addPickup(`L:${it.id}`, it.emoji, x, z);
    }
  }
  nearestLoose(from = this.world.playerState.pos) {
    let best = null, bd = Infinity;
    for (const it of this.loose.values()) {
      const d = Math.hypot(it._at.x - from.x, it._at.z - from.z);
      if (d < bd) { bd = d; best = it; }
    }
    return best && { item: best, dist: bd };
  }
  get needPick() { return !!this.loose && !this.current && this.loose.size > 0; }
  goPick() {
    const n = this.needPick && this.nearestLoose();
    if (!n) return false;
    this.pending = null;
    this.world.walkTo(n.item._at);
    return true;
  }
  take(it) {
    this.loose.delete(it.id);
    this.world.removePickup(`L:${it.id}`);
    it.parts.forEach((p, i) => this.queue.push({ item: it, part: p, i }));
    this.picked += 1;
    this.partAt = this.clock;
    this.world.setHeld(it.emoji);
    this.audio.sfx("pop");
    this.renderHand(true);
    if (this.current.part.bin === "local" && this.phase !== "intro") this.openLocal();
  }

  // ---------- 每一格畫面 ----------
  update(dt) {
    if (this.paused || this.finished) return;
    dt *= this.speed;
    this.clock += dt;
    const w = this.world;
    if (this.finishAt && this.clock >= this.finishAt) { this.finish("done"); return; }

    if (this.phase === "intro") {
      this.phaseT += dt;
      const k = Math.min(this.phaseT / INTRO_SECONDS, 1);
      w.setTrucksX(-34 + (34 + this.stopX) * (1 - (1 - k) ** 3));
      if (k >= 1) {
        this.phase = "stop";
        this.partAt = this.clock;
        this.audio.sfx(this.tw === "moving" ? "horn" : "brake");
        if (this.twist) this.say(`「${this.twist.name}」：${this.twist.rule}`, null, "tip");
        else this.say("車停好了！拆開來，一個部件只能丟一次，想清楚再丟。", null, "tip");
        if (this.tutorial) {
          this.coachOpen = true;
          this.tutorial(() => { this.coachOpen = false; if (this.current?.part.bin === "local") this.openLocal(); });
        } else if (this.current?.part.bin === "local") this.openLocal();
      }
    } else if (this.phase === "stop") {
      if (!this.clockHeld) {
        this.stopLeft -= dt;
        if (this.tw === "moving") w.setTrucksX(w.truckX + CREEP_SPEED * dt);
      }
      const sec = Math.ceil(this.stopLeft);
      if (sec <= 10 && sec < this.lastTick && sec > 0) { this.lastTick = sec; this.audio.sfx("tick"); this.audio.setTempo(1.12); }
      if (this.stopLeft <= 0) {
        this.stopLeft = 0;
        this.phase = "leave";
        this.audio.sfx("horn");
        if (this.struckOut) this.toast("丟錯三次，垃圾車先開走了！快追！");   // 大哥講解錯在哪的那句話要留著，不蓋掉
        else {
          this.toast(this.tw === "moving" ? "垃圾車加速了！快追上去！" : "垃圾車要開走了！快追上去！");
          this.say("車要開了！還沒丟完的快追上來！", null, "tip");
        }
      }
    } else if (this.phase === "leave") {
      if (!this.clockHeld) {
        this.leaveLeft -= dt;
        const v = 0.55 + (LEAVE_SECONDS - this.leaveLeft) * 0.075;
        w.setTrucksX(w.truckX + v * dt);
      }
      if (this.leaveLeft <= 0) { this.leaveLeft = 0; this.finish("left"); return; }
    }

    // 手上空了、地上還有：走到旁邊就撿起來
    if (this.needPick && !this.clockHeld) {
      const n = this.nearestLoose();
      if (n && n.dist < 0.95) this.take(n.item);
    }
    // 點了投放點：一路走過去，到旁邊就丟（垃圾車在動時會一直追）
    if (this.pending) {
      if (w.inReach(this.pending)) this.doThrow(this.pending);
      else w.walkTo(w.standPoint(this.pending));
    }
    w.highlight(this.pending || w.nearestTarget());
    this.renderTimer();
  }

  // ---------- 操作 ----------
  onKey(e, down) {
    if (this.finished) return false;
    const k = e.key.toLowerCase();
    const dirKeys = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
    if (dirKeys[k] && !(down && this.talk?.dialog)) {
      this.keys = this.keys || new Set();
      if (down) this.keys.add(k); else this.keys.delete(k);
      let x = 0, z = 0;
      for (const kk of this.keys) { x += dirKeys[kk][0]; z += dirKeys[kk][1]; }
      if (x || z) this.pending = null;
      this.world.setInput(x, z);
      return true;
    }
    if (!down) return false;
    if (this.talk?.dialog) return this.talk.key(k);
    if (k === "t") { this.askDage(); return true; }
    if (this.localOpen && (k === "enter" || k === " " || k === "e")) { this.closeLocal(); return true; }
    if (k === " " || k === "e" || k === "enter") {
      if (this.goPick()) return true;
      const near = this.world.nearestTarget();
      if (near) this.throwTo(near);
      else this.toast("走到投放點旁邊再丟，或直接點投放點");
      return true;
    }
    if (/^[1-5]$/.test(k)) { this.throwTo(TARGET_ORDER[Number(k) - 1]); return true; }
    return false;
  }

  onPick(hit) {
    if (this.finished || !hit || this.coachOpen) return;
    if (hit.type === "target") this.throwTo(hit.bin);
    else if (hit.type === "ground") {
      this.pending = null;
      const n = this.needPick && this.nearestLoose(hit.point);   // 點在垃圾附近就當作要去撿它
      this.world.walkTo(n && n.dist < 1.5 ? n.item._at : hit.point);
    }
  }

  throwTo(bin) {
    if (this.finished || this.paused || this.coachOpen) return;
    if (this.localOpen) { this.toast("先看完大哥的提醒"); return; }
    if (this.needPick) { this.toast("手上沒東西，先把地上的垃圾撿起來"); this.goPick(); return; }
    if (this.phase === "intro") { this.toast("等垃圾車開過來再丟"); return; }
    if (!this.current) return;
    if (this.world.inReach(bin)) this.doThrow(bin);
    else { this.pending = bin; this.world.walkTo(this.world.standPoint(bin)); }
  }

  doThrow(bin) {
    const q = this.current;
    if (!q || q.part.bin === "local" || this.clock - this.lastThrow < 0.15) return;
    this.lastThrow = this.clock;
    this.pending = null;
    this.world.stopWalk();
    const ok = bin === q.part.bin;
    let gain = 0, extra = "";
    if (ok) {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      gain = (q.asked ? 70 : 100) + (this.tw === "combo2" ? 40 : 20) * (this.combo - 1);
      if (q.bonus) { gain += BONUS_POINTS; extra = `紅包 +${BONUS_POINTS}`; }
      if (this.tw === "quick" && this.clock - this.partAt <= QUICK_SECONDS) { gain += 50; extra = "快手 +50"; this.quick += 1; }
      this.score += gain;
      learn(q.item.id);
      if (this.phase === "leave") this.chaseOk += 1;
    } else {
      this.combo = 0;
      miss(q.item.id);
      if (this.tw === "strikes") {
        this.strikes += 1;
        if (this.strikes >= 3 && this.phase === "stop") { this.struckOut = true; this.stopLeft = 0; }
        else if (this.strikes < 3) this.toast(`丟錯第 ${this.strikes} 次（第三次車就開走）`);
        this.renderTwist();
      }
    }
    const combo = this.combo;
    this.results.push({ kind: ok ? "ok" : "wrong", item: q.item, part: q.part, chosen: bin });
    this.recordWeak(q, ok);
    this.audio.sfx("throw");
    this.world.throwFx(bin, q.item.emoji, ok, ok ? `+${gain}` : "").then(() => {
      this.audio.sfx(ok ? "ok" : "bad", combo);
      this.world.dageReact(ok ? "ok" : "bad");
      if (extra) { this.world.popAtPlayer(extra, "#F2C230"); this.audio.sfx("combo"); }
      else if (ok && combo >= 3) { this.world.popAtPlayer(`連擊 ×${combo}`, "#ffffff"); if (combo % 3 === 0) this.audio.sfx("combo"); }
    });
    const b = this.bins[q.part.bin];
    if (ok) this.say(`${pick(PRAISE, this.rng)}${q.part.how}。`, q.part, "ok");
    else this.say(`${pick(OOPS, this.rng)}「${q.part.part}」不是${this.bins[bin].label}，要${b.where}：${q.part.how}。`, q.part, "bad");
    this.advance();
    this.renderScore(ok);
  }

  advance() {
    this.idx += 1;
    const q = this.current;
    this.partAt = this.clock;
    this.renderHand(true);
    if (!q && this.needPick) return;           // 手上空了，地上還有
    if (!q) { this.finishAt = this.clock + 0.9; return; }
    this.world.setHeld(q.item.emoji);
    if (q.part.bin === "local" && this.phase !== "intro") this.openLocal();
  }

  // 依當地規定的東西：不計分，跳出大哥的提醒卡，計時暫停
  openLocal() {
    const q = this.current;
    this.localOpen = true;
    this.pending = null;
    this.world.stopWalk();
    $("local-title").textContent = `${q.item.emoji} ${q.item.name}：要看你住哪裡`;
    flow($("local-how"), q.part.how + "。");
    flow($("local-brother"), q.item.brother);
    flow($("local-note"), q.item.local_note || "");
    $("local-note").hidden = !q.item.local_note;
    $("local-quote").textContent = `「${q.part.quotes[0]}」`;
    $("local-src").textContent = this.sourceText(q.part);
    $("local-card").hidden = false;
    this.world.dageReact("wave");
    this.audio.sfx("pop");
    this.say("這題沒有全國統一的答案，大哥提醒你一下。", null, "think");
    const seen = new Set(store.get("localSeen", []));
    seen.add(q.item.id);
    store.set("localSeen", [...seen]);
  }

  closeLocal() {
    if (!this.localOpen) return;
    const q = this.current;
    this.localOpen = false;
    $("local-card").hidden = true;
    this.results.push({ kind: "local", item: q.item, part: q.part });
    this.audio.sfx("click");
    this.advance();
  }

  // ---------- 結算 ----------
  finish(reason) {
    if (this.finished) return;
    this.finished = true;
    this.pending = null;
    this.world.stopWalk();
    this.world.setInput(0, 0);
    this.world.setBeacon(false);
    this.audio.stopMusic();
    this.audio.setTempo(1);
    $("local-card").hidden = true;
    $("hud-timer").classList.remove("urgent");
    for (let i = this.idx; i < this.queue.length; i++) {
      const q = this.queue[i];
      if (q.part.bin !== "local") this.results.push({ kind: "missed", item: q.item, part: q.part });
    }
    if (this.loose) {   // 還在地上沒撿的也算沒丟到
      for (const it of this.loose.values()) for (const p of it.parts) if (p.bin !== "local") this.results.push({ kind: "missed", item: it, part: p });
      this.world.clearPickups();
    }
    const correct = this.results.filter((r) => r.kind === "ok").length;
    const wrong = this.results.filter((r) => r.kind === "wrong").length;
    const missed = this.results.filter((r) => r.kind === "missed").length;
    const accuracy = this.scoredTotal ? correct / this.scoredTotal : 0;
    const remaining = this.phase === "stop" ? this.stopLeft + LEAVE_SECONDS : this.phase === "leave" ? this.leaveLeft : 0;
    // 提早丟完的加分要乘上答對率：全部亂丟、很快丟完，不該拿到加分
    const bonus = reason === "done" ? Math.round(Math.ceil(remaining) * 10 * accuracy) : 0;
    this.score += bonus;
    const stars = starsFor(accuracy, missed === 0);
    const best = store.get("best", {});
    const prev = best[this.level.id] || { stars: 0, score: 0 };
    best[this.level.id] = { stars: Math.max(prev.stars, stars), score: Math.max(prev.score, this.score) };
    store.set("best", best);
    if (stars >= 2) { this.world.confetti(this.world.playerState.pos.clone().setY(2.4), 22); this.world.playerReact("ok"); this.world.dageReact("ok"); }
    this.onFinish({
      mode: "play", level: this.level, reason, score: this.score, bonus, stars, correct, wrong, missed,
      scoredTotal: this.scoredTotal, accuracy, maxCombo: this.maxCombo, results: this.results,
      newBest: this.score > prev.score, chaseOk: this.chaseOk, twist: this.twist, quick: this.quick, strikes: this.strikes,
    });
  }

  recordWeak(q, ok) {
    const weak = store.get("weak", {});
    const key = `${q.item.id}#${q.i}`;
    const w = weak[key] || { wrong: 0, right: 0 };
    if (ok) w.right += 1; else w.wrong += 1;
    weak[key] = w;
    store.set("weak", weak);
  }

  // ---------- 畫面 ----------
  sourceText(part) {
    const s = this.data.sources[part.docs[0]];
    return s ? `出處：${s.title}（${s.org}）` : "";
  }

  say(text, part, mood) {
    sayBubble({ text, part, mood, src: part ? this.sourceText(part) : "", item: itemOfPart(this.data, part) });
  }

  toast(text) {
    const t = $("toast");
    flow(t, text);
    t.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }

  // 左上角時間旁邊寫今天的狀況（三次機會那關順便畫出還剩幾次）
  renderTwist() {
    const marks = this.tw === "strikes" ? ` ${"✗".repeat(Math.min(3, this.strikes))}${"○".repeat(Math.max(0, 3 - this.strikes))}` : "";
    $("hud-theme").textContent = this.twist ? `${this.clockText}｜${this.twist.name}${marks}` : this.clockText;
  }

  renderHand(pop = false) {
    const q = this.current;
    if (!q && this.needPick) {
      $("hand-emoji").textContent = "🌀";
      $("hand-name").textContent = "去撿地上的垃圾";
      $("hand-count").textContent = `撿了 ${this.picked} / ${this.items.length} 樣`;
      $("hand-parts").replaceChildren();
      $("hand-tip").textContent = "走到發亮的東西旁邊就會撿起來";
      $("hand-next").textContent = `地上還有：${[...this.loose.values()].slice(0, 7).map((r) => r.emoji).join(" ")}${this.loose.size > 7 ? " …" : ""}`;
      this.world.setHeld(null);
      return;
    }
    if (!q) {
      $("hand-emoji").textContent = "🎉";
      $("hand-name").textContent = "丟完了！";
      $("hand-count").textContent = "";
      $("hand-parts").replaceChildren();
      $("hand-tip").textContent = "";
      $("hand-next").textContent = "";
      this.world.setHeld(null);
      return;
    }
    const n = this.items.indexOf(q.item);
    if ($("hand-emoji").textContent !== q.item.emoji && pop) { restart($("hand-emoji"), "pop"); this.audio.sfx("pop"); }
    $("hand-emoji").textContent = q.item.emoji;
    $("hand-name").textContent = q.item.name;
    $("hand-count").textContent = `第 ${this.loose ? this.picked : n + 1} / ${this.items.length} 樣`;
    const done = this.results.filter((r) => r.item === q.item);
    $("hand-parts").replaceChildren(...q.item.parts.map((p, i) => {
      const r = done.find((d) => d.part === p);
      const cls = r ? (r.kind === "ok" ? "done" : r.kind === "local" ? "local" : "miss") : i === q.i ? "now" : "";
      const red = this.queue.some((e) => e.part === p && e.bonus) ? "🧧 " : "";
      return el("span", { class: `chip ${cls}`, text: red + p.part + (r ? (r.kind === "ok" ? " ✓" : r.kind === "local" ? " ？" : " ✗") : "") });
    }));
    $("hand-tip").textContent = q.bonus ? `紅包題：這個丟對多拿 ${BONUS_POINTS} 分` : q.item.parts.length > 1 ? `拆成 ${q.item.parts.length} 個部分，一個一個丟` : "";
    const rest = this.loose ? [...this.loose.values()] : this.items.slice(n + 1);
    $("hand-next").textContent = rest.length ? `${this.loose ? "地上" : "袋子裡"}還有：${rest.slice(0, 7).map((r) => r.emoji).join(" ")}${rest.length > 7 ? " …" : ""}` : "這是最後一樣！";
  }

  renderScore(bump = false) {
    $("hud-score").textContent = this.score.toLocaleString();
    if (bump) restart($("hud-score"), "bump");
    $("hud-combo").textContent = this.combo > 1 ? `連擊 ×${this.combo}` : `答對 ${this.results.filter((r) => r.kind === "ok").length} / ${this.scoredTotal}`;
    $("hud-combo").classList.toggle("hot", this.combo > 1);
  }

  renderTimer() {
    const bar = $("hud-bar");
    if (this.phase === "intro") {
      $("hud-phase").textContent = "垃圾車來了…";
      $("hud-time").textContent = formatTime(this.stopTotal);
      bar.style.width = "100%";
      bar.className = "";
    } else if (this.phase === "stop") {
      $("hud-phase").textContent = this.coachOpen ? "新手教學・暫停" : this.localOpen ? "大哥提醒・暫停" : this.tw === "moving" ? "垃圾車不停車" : "垃圾車停車中";
      $("hud-time").textContent = formatTime(this.stopLeft);
      bar.style.width = `${(this.stopLeft / this.stopTotal) * 100}%`;
      bar.className = this.stopLeft < 10 ? "warn" : "";
      $("hud-timer").classList.toggle("urgent", this.stopLeft < 10 && !this.clockHeld);
    } else {
      $("hud-phase").textContent = "車開走了，快追！";
      $("hud-time").textContent = formatTime(this.leaveLeft);
      bar.style.width = `${(this.leaveLeft / LEAVE_SECONDS) * 100}%`;
      bar.className = "leave";
      $("hud-timer").classList.add("urgent");
    }
  }

  // 測試與錄影用
  answer() { return this.current?.part.bin || null; }
  skip(seconds) { const step = 1 / 30; for (let t = 0; t < seconds && !this.finished; t += step) this.update(step / this.speed); }
}
