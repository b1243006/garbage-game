// 進入點：讀題庫、建 3D 場景、切換畫面、把鍵盤滑鼠交給目前的模式。
import { World, TARGET_ORDER } from "./world.js";
import { Play } from "./play.js";
import { Spot } from "./spot.js";
import { Free } from "./free.js";
import { Desk } from "./desk.js";
import { Talk } from "./talk.js";
import { Wiki } from "./wiki.js";
import { rankInfo, getXp, learned, resetProgress, RANKS } from "./rank.js";
import { Chat } from "./chat.js";
import { Audio } from "./audio.js";
import { Coach } from "./coach.js";
import { CONFIG } from "./config.js";
import { THEMES, themeFor } from "./themes.js";
import { twistFor } from "./twists.js";
import { binIconImg, binIconUrl } from "./icons.js";
import { STICKERS, owned, checkAfterGame, grantAsk, grantNow } from "./stickers.js";
import { $, el, makeRng, params, store } from "./util.js";
import { loadEmoji, watchEmoji } from "./emoji.js";
import { addTerms, units, flow } from "./flow.js";

const P = params();
let data, world, audio, chat, coach, talk, wiki;
let ctrl = null;         // 目前的 Play 或 Spot
let lastSummary = null;
let lastStart = null;    // 再玩一次用
let pauseOpen = false;
let current = "";        // 現在顯示的畫面
let tipTimer = null;
let settingsOpen = false;
let wikiHeld = false;    // 開小百科的時候把正在跑的遊戲停住了
let fpsOn = false, fpsNow = 0;
let learnedBefore = new Set();     // 這一局開始前已經丟對過的東西，結算時用來算「新學會幾樣」

const SCREENS = ["screen-title", "screen-levels", "screen-howto", "screen-stickers", "screen-result", "screen-pause"];
const MENUS = ["screen-title", "screen-levels", "screen-howto", "screen-stickers", "desk"];   // 這些畫面放首頁的音樂
const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
const COMPACT = matchMedia("(max-width: 760px) and (min-height: 521px), (max-width: 1100px) and (orientation: portrait)");   // 手機直的版面（直的平板也用這個）；橫的手機是另一套
const STAR = "M12 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.7 6.1 20.8l1.2-6.6L2.5 9.6l6.6-.9z";
const reduced = () => P.manual || matchMedia("(prefers-reduced-motion: reduce)").matches;

// 整組介面等比例縮放，讓每種螢幕都落在版面設計時的那幾個尺寸附近：
//   電腦大螢幕  以 1360×765 為準放大（最多 1.8 倍），不然 1080p 以上字太小
//   直的平板    用手機的版面再放大
//   很窄的手機  照 360 寬的版面縮小（iPhone SE 第一代這種 320 寬的）
//   橫的手機    照 844×390 的版面縮小（667×375、740×360 這些比較小的，還有瀏覽器的網址列佔掉高度的時候）
function fitUi() {
  const w = window.innerWidth, h = window.innerHeight;
  let z = 1;
  if (w > 1080 && w >= h) z = Math.max(1, Math.min(1.8, w / 1360, h / 765));
  else if (h > w && w > 500) z = Math.max(1, Math.min(2.3, w / 430, h / 720));
  else if (h > w && w < 360) z = Math.max(0.8, w / 360);
  else if (w > h && h <= 520) z = Math.max(0.6, Math.min(1, w / 844, h / 390));
  document.documentElement.style.setProperty("--ui-zoom", z.toFixed(3));
}
fitUi();

function showError(text) {
  $("loading").hidden = true;
  $("error").hidden = false;
  $("error-text").textContent = text;
}

function show(name) {
  current = name;
  for (const id of SCREENS) $(id).hidden = id !== name;
  const inGame = name === "game" || name === "spot" || name === "free";
  $("hud").hidden = name !== "game" && name !== "free" && name !== "desk";
  document.body.classList.toggle("free", name === "free");
  document.body.classList.toggle("desk", name === "desk");
  document.querySelector("#chat-fab span").textContent = name === "free" ? "打給大哥" : "問大哥";
  $("spot-hud").hidden = name !== "spot";
  document.body.classList.toggle("in-game", inGame);
  document.body.classList.toggle("in-spot", name === "spot");
  document.body.classList.toggle("on-title", name === "screen-title");
  if (!inGame && name !== "screen-pause") {
    world.setCameraMode("title");
    world.showTargets(false);
    world.hover(null);
    $("scene").style.cursor = "";
    if (name !== "screen-result") { world.applyTheme(P.theme && THEMES[P.theme] ? P.theme : "dusk"); idleScene(); }
  }
  if (name === "screen-title") { renderTip(); renderStickerCount(); renderWikiCount(); renderRankLine(); }
  if (audio.unlocked) { if (MENUS.includes(name)) audio.startMusic("title"); else if (audio.musicStyle === "title") audio.stopMusic(); }
}

// 選單畫面時的巷口：垃圾車停著放音樂，大哥偶爾揮手
function idleScene() {
  world.clearMarkers();
  world.setTrucksX(0);
  world.setBeacon(true);
  world.setHeld(null);
  world.showPlayer(true);
  world.setPlayerPos(-2.7, 3.9);
  world.dageReact("wave");
}

// 換畫面的轉場：兩條色帶掃過去，掃到中間時才真的換
function go(fn) {
  if (reduced()) { fn(); return; }
  const w = $("wipe");
  w.classList.remove("go");
  void w.offsetWidth;
  w.classList.add("go");
  audio.sfx("whoosh");
  setTimeout(fn, 250);
  setTimeout(() => w.classList.remove("go"), 640);
}

function seed() { return P.seed || Math.floor(Math.random() * 1e9); }
const starText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

// ---------- 開始畫面 ----------
function renderTip() {
  const pool = [];
  for (const it of Object.values(data.items)) for (const p of it.parts) if (p.bin !== "local") pool.push([it, p]);
  const [it, p] = pool[Math.floor(Math.random() * pool.length)];
  const what = it.parts.length > 1 ? `${it.name}的${p.part}` : it.name;
  const s = data.sources[p.docs[0]];
  $("tip-text").textContent = `${it.emoji} ${what}：${p.how}。`;
  $("tip-src").textContent = s ? `出處：${s.title}（${s.org}）` : "";
  clearInterval(tipTimer);
  tipTimer = setInterval(() => { if (current === "screen-title" && !P.manual) renderTip(); }, 9000);
}
function renderStickerCount() { $("sticker-count").textContent = `${owned().length}/${STICKERS.length}`; }
function renderWikiCount() { $("wiki-count").textContent = `${[...learned()].filter((id) => data.items[id]).length}/${Object.keys(data.items).length}`; }
// 首頁「自由模式」按鈕下面那一行：玩過才顯示現在的志工等級
function renderRankLine() {
  const r = rankInfo();
  $("free-rank").hidden = getXp() <= 0;
  $("free-rank").textContent = `志工等級 Lv.${r.level} ${r.name}・袋子 ${r.bag} 格`;
}
// 首頁畫面上的大哥頭上有一顆「問我！」，跟著他在畫面上的位置
function placeTitleHot() {
  const d = world.dage.position, p = world.screenPos(d.x, d.y + 2.55, d.z);
  const z = Number(getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom")) || 1;
  const hot = $("title-dage"), col = document.querySelector("#screen-title .menu").getBoundingClientRect();
  hot.style.transform = `translate(${(p.x / z).toFixed(1)}px, ${(p.y / z).toFixed(1)}px)`;
  hot.style.visibility = p.x < col.right + 70 * z || p.x > window.innerWidth - 60 ? "hidden" : "";     // 大哥被選單擋住的時候不顯示
}

function renderStickers() {
  const have = new Set(owned());
  $("sticker-grid").replaceChildren(...STICKERS.map((s, i) => el("li", { class: `sticker ${have.has(s.id) ? "" : "locked"}` }, [
    el("div", { class: "badge", style: `--c:${s.color};--r:${i % 2 ? 5 : -6}deg`, text: have.has(s.id) ? s.icon : "？" }),
    el("div", {}, [el("b", { text: s.name }), el("span", { text: s.how })]),
  ])));
}

// ---------- 選關 ----------
function levelCard({ num, name, desc, secs, emojis, best, theme, onclick, cls = "", twist = null }) {
  const T = THEMES[theme];
  return el("li", {}, [el("button", { class: `level-card ${cls}`, onclick }, [
    el("div", { class: "lv-sky", "data-icon": T.icon, style: `--c1:${T.card[0]};--c2:${T.card[1]};--c3:${T.card[2]}` }, [
      el("span", { class: "lv-num display", text: num }), el("span", { class: "lv-clock", text: T.clock }),
      twist ? el("span", { class: "lv-twist", text: `${twist.icon} ${twist.name}` }) : null,
    ].filter(Boolean)),
    el("div", { class: "lv-body" }, [
      el("div", { class: "name display", text: name }),
      twist ? el("div", { class: "rule", text: twist.rule }) : null,
      el("div", { class: "desc", text: desc }),
      el("div", { class: "emo", text: emojis }),
      el("div", { class: "lv-foot" }, [
        el("span", { class: "best" }, best ? [el("span", { class: "st", text: starText(best.stars) }), ` ${best.score.toLocaleString()} 分`] : ["還沒玩過"]),
        el("span", { class: "secs", text: secs }),
      ]),
    ].filter(Boolean)),
  ])]);
}

function renderLevels() {
  const best = store.get("best", {});
  const cards = data.levels.map((lv) => levelCard({
    num: lv.level, name: lv.name, desc: lv.desc, twist: twistFor(lv.id), best: best[lv.id], theme: themeFor(lv.id),
    secs: twistFor(lv.id)?.id === "moving" ? `邊開邊收 ${lv.seconds} 秒` : `停 ${lv.seconds + (twistFor(lv.id)?.extra || 0)} 秒`,
    emojis: lv.items.slice(0, 9).map((id) => data.items[id].emoji).join(""), onclick: () => startLevel(lv.id),
  }));
  cards.push(levelCard({
    num: "?", name: "找碴模式", desc: "鄰居先把垃圾放好了，但有幾樣放錯。把放錯的找出來。", secs: "50 秒", best: best.spot, theme: "morning",
    emojis: "🔍🧐", onclick: () => startSpot(), cls: "spot",
  }));
  $("level-grid").replaceChildren(...cards);
  renderWeak();
}

function renderWeak() {
  const weak = store.get("weak", {});
  const rows = Object.entries(weak)
    .filter(([, w]) => w.wrong > 0)
    .sort((a, b) => (b[1].wrong - b[1].right * 0.5) - (a[1].wrong - a[1].right * 0.5))
    .slice(0, 5)
    .map(([key, w]) => {
      const [id, i] = key.split("#");
      const it = data.items[id];
      if (!it) return null;
      const p = it.parts[Number(i)];
      const label = it.parts.length > 1 ? `${it.name}・${p.part}` : it.name;
      return el("li", {}, [`${it.emoji} ${label}：錯 ${w.wrong} 次、對 ${w.right} 次　`, el("button", { type: "button", class: "mini", text: "看小百科", onclick: () => openWiki(it.id) })]);
    })
    .filter(Boolean);
  $("weak-box").hidden = rows.length === 0;
  $("weak-list").replaceChildren(...rows);
}

function renderHowtoBins() {
  $("howto-bins").replaceChildren(...data.bins.filter((b) => TARGET_ORDER.includes(b.id)).map((b) =>
    el("span", { class: "bin-pill" }, [binIconImg(b.id, b.color), el("span", {}, [b.label, " ", el("small", { text: b.sub })])])));
  $("repo-link").href = CONFIG.REPO_URL;
}

function buildTargetButtons() {
  const bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
  $("targets").replaceChildren(...TARGET_ORDER.map((id, i) => el("button", {
    class: "tbtn", "data-bin": id, style: `--c:${bins[id].color}`, title: `${bins[id].label}（${bins[id].sub}）`,
    onclick: () => ctrl instanceof Play && ctrl.throwTo(id),
  }, [el("kbd", { text: String(i + 1) }), binIconImg(id, bins[id].color), el("span", { text: bins[id].label }), el("small", { text: bins[id].sub })])));
  document.documentElement.style.setProperty("--truck-ico", `url(${binIconUrl("trash", bins.trash.color)})`);
}

// ---------- 開始一局 ----------
function wantTutorial(level) {
  if (P.tutorial === "1") return true;
  if (P.tutorial === "0" || P.manual || P.record) return false;
  return level.level === 1 && !store.get("tutorialDone", false);
}
function tutorialSteps() {
  const narrow = COMPACT.matches;
  return [
    { target: "#hand", text: "這是你手上的垃圾。有些東西要拆成好幾個部分，黃色的那個就是現在要丟的。" },
    { target: "#targets", text: `決定丟哪裡：點這五個按鈕，或直接點畫面上的垃圾車、回收車…，你會自己走過去丟。${narrow ? "" : "按數字鍵 1～5 也可以。"}` },
    { target: "#say", text: "丟完大哥會告訴你對不對，還附上官方的原文和出處。倒數結束垃圾車就會開走，加油！" },
  ];
}

function startLevel(id, opts = {}) {
  learnedBefore = learned();
  const level = data.levels.find((l) => l.id === id) || data.levels[0];
  lastStart = { kind: "play", id: level.id };
  closePause();
  chat.close();
  go(() => {
    show("game");
    const tutorial = wantTutorial(level) ? (done) => coach.run(tutorialSteps(), () => { store.set("tutorialDone", true); done(); }) : null;
    ctrl = new Play({ world, data, level, audio, rng: makeRng(opts.seed ?? seed()), speed: opts.speed ?? P.speed, onFinish: (s) => finish(s), tutorial, talk, onAsk: () => { grantAsk(); } });
    ctrl.start();
  });
}

function startSpot(opts = {}) {
  learnedBefore = learned();
  lastStart = { kind: "spot" };
  closePause();
  chat.close();
  go(() => {
    show("spot");
    ctrl = new Spot({ world, data, audio, rng: makeRng(opts.seed ?? seed()), speed: opts.speed ?? P.speed, onFinish: (s) => finish(s) });
    ctrl.start();
  });
}

// 自由模式：整條巷子自由走
function startFree(opts = {}) {
  learnedBefore = learned();
  lastStart = { kind: "free" };
  closePause();
  chat.close();
  go(() => {
    if (ctrl instanceof Free && !ctrl.finished) ctrl.stop();
    show("free");
    ctrl = new Free({
      world, data, audio, rng: makeRng(opts.seed ?? seed()), talk, wikiUrl: CONFIG.WIKI_URL, manual: !!P.manual, speed: opts.speed ?? P.speed,
      onFinish: (s) => finish(s),
      onAsk: () => { grantAsk(); },
      onSticker: (ids) => {
        const fresh = grantNow(ids);
        if (!fresh.length) return;
        audio.sfx("sticker");
        setTimeout(() => ctrl instanceof Free && ctrl.toast(`拿到新貼紙：${fresh.map((f) => f.name).join("、")}`), 1500);
      },
    });
    ctrl.start();
    lockPointer();
  });
}

// 首頁的問大哥：鏡頭拉到大哥面前，用對話問他
function startDesk() {
  closePause();
  chat.close();
  go(() => {
    if (ctrl instanceof Free && !ctrl.finished) ctrl.stop();
    if (ctrl instanceof Desk) ctrl.stop();
    show("desk");
    world.setCameraMode("desk");
    ctrl = new Desk({
      world, data, audio, talk, chat, rng: makeRng(seed()),
      onExit: () => exitDesk(),
      onAsk: () => { grantAsk(); },
      onSticker: (ids) => { if (grantNow(ids).length) audio.sfx("sticker"); },
    });
    ctrl.start();
    audio.sfx("hi");
  });
}
function exitDesk() {
  const d = ctrl;
  if (!(d instanceof Desk)) return;
  audio.sfx("back");
  go(() => { d.stop(); if (ctrl === d) ctrl = null; show("screen-title"); });
}

function finish(summary) {
  unlockPointer();
  talk.onClosed = null;
  talk.close();
  summary.newStickers = checkAfterGame(summary, data);
  summary.newLearned = [...learned()].filter((id) => !learnedBefore.has(id) && data.items[id]);
  lastSummary = summary;
  setTimeout(() => {
    if (ctrl && !ctrl.finished) return;
    renderResult(summary);
    show("screen-result");
    playResult(summary);
  }, summary.mode === "play" ? 1200 : summary.mode === "free" ? 250 : 900);
}

function backToLevels() {
  pauseOpen = false;
  unlockPointer();
  talk.onClosed = null;
  talk.close();
  world.endTalk();
  const wasFree = ctrl instanceof Free || lastStart?.kind === "free";
  if (ctrl instanceof Free && !ctrl.finished) ctrl.stop();
  ctrl = null;
  audio.stopMusic();
  coach.finish();
  go(() => { if (wasFree) show("screen-title"); else { renderLevels(); show("screen-levels"); } });
}

// ---------- 結算畫面 ----------
function grade(s) {
  if (s.mode === "free") return s.cleaned === 0 ? "今天還沒丟到東西。垃圾車來的時候，走到地上的圈圈旁邊按 E 就能丟。" : s.stars === 3 ? `清掉 ${s.cleaned} 樣、完成 ${s.questsDone} 個委託，巷子乾淨多了！` : s.wrong ? "丟錯的那幾樣看一下，下次走到大哥旁邊先問他。" : "不錯喔！店家還有委託在等你。";
  if (s.mode === "spot") return s.found === s.totalWrong ? (s.falsePositive ? "都抓到了，不過有點錯的，下次看仔細一點。" : "眼睛很利喔，放錯的全部抓出來了！") : "還有漏掉的，看看下面哪幾樣。";
  if (s.stars === 3) return s.wrong === 0 && s.missed === 0 ? "全對！大哥說你可以來清潔隊上班了。" : "三顆星！只差一點點就全對，錯題本看一下。";
  if (s.stars === 2) return "很不錯！錯的那幾樣看一下，下次就三顆星。";
  if (s.reason === "left" && s.missed > 0) return "垃圾車開走了…下次動作快一點，不確定的先問大哥。";
  return "沒關係，錯題本看一看，再來一次！";
}

function renderResult(s) {
  const bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
  // 這一局第一次丟對的東西：算進小百科，點名字可以直接翻到那一頁
  const gained = (s.newLearned || []).map((id) => data.items[id]);
  $("res-learn").hidden = !gained.length;
  if (gained.length) {
    const total = [...learned()].filter((id) => data.items[id]).length;
    $("res-learn").replaceChildren(...[el("b", { text: `新學會 ${gained.length} 樣` }),
      el("span", { class: "names" }, gained.slice(0, 8).map((it) => el("button", { type: "button", class: "wk-part", onclick: () => openWiki(it.id) }, [el("span", { class: "pe", text: it.emoji }), it.name]))),
      gained.length > 8 ? el("span", { text: `…還有 ${gained.length - 8} 樣` }) : null,
      el("button", { type: "button", class: "mini", text: `小百科 ${total}/${Object.keys(data.items).length}`, onclick: () => openWiki() })].filter(Boolean));
  }
  $("res-stars").replaceChildren(...[0, 1, 2].map((i) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", STAR);
    svg.append(path);
    if (i < s.stars) { svg.classList.add("on"); svg.style.setProperty("--d", `${0.25 + i * 0.28}s`); }
    return svg;
  }));
  $("res-score").textContent = `${s.score.toLocaleString()} 分`;
  flow($("res-sub"), s.mode === "free"
    ? `${s.newBest ? "新紀錄！・" : ""}志工等級 Lv.${s.rank.level} ${s.rank.name}${s.xpGained ? `（經驗 +${s.xpGained}）` : ""}`
    : `${s.bonus ? `含提早完成加分 ${s.bonus}` : ""}${s.newBest ? `${s.bonus ? "・" : ""}新紀錄！` : ""}`);
  flow($("res-say"), grade(s));
  $("res-face").src = `assets/img/${s.stars >= 2 ? "dage-ok" : s.stars === 1 ? "dage-tip" : "dage-think"}.jpg`;
  const tile = (label, value, cls = "") => el("div", { class: cls }, [el("dt", { text: label }), el("dd", { text: String(value) })]);
  const src = (part) => { const x = data.sources[part.docs[0]]; return x ? `出處：${x.title}（${x.org}）` : ""; };
  const label = (it, p) => (it.parts.length > 1 ? `${it.name}・${p.part}` : it.name);
  const actions = (it, p, q) => el("div", { class: "actions" }, [
    el("button", { type: "button", class: "mini", text: "看小百科", onclick: () => openWiki(it.id) }),
    el("button", { class: "mini", text: "問大哥", onclick: () => chat.open(q) }),
  ]);

  let rows = [];
  if (s.mode === "play" || s.mode === "free") {
    if (s.mode === "free") {
      $("res-title").textContent = "今天的巷口";
      $("res-tiles").replaceChildren(tile("清掉", `${s.cleaned} 樣`, "good"), tile("委託", `${s.questsDone}/${s.questsTotal}`, s.questsDone ? "good" : ""), tile("丟錯", s.wrong, s.wrong ? "bad" : ""), tile("最高連擊", s.maxCombo));
      $("res-stats").textContent = `清掉 ${s.cleaned} 樣　完成委託 ${s.questsDone} / ${s.questsTotal}　丟錯 ${s.wrong}　最高連擊 ${s.maxCombo}`;
    } else {
      $("res-title").textContent = s.reason === "done" ? "全部丟完了！" : "垃圾車開走了！";
      $("res-tiles").replaceChildren(tile("答對", `${s.correct}/${s.scoredTotal}`, "good"), tile("丟錯", s.wrong, s.wrong ? "bad" : ""), tile("沒丟到", s.missed, s.missed ? "bad" : ""), tile("最高連擊", s.maxCombo));
      $("res-stats").textContent = `答對 ${s.correct} / ${s.scoredTotal}　丟錯 ${s.wrong}　沒丟到 ${s.missed}　最高連擊 ${s.maxCombo}`;
    }
    $("res-list-title").textContent = "錯題本";
    rows = s.results.filter((r) => r.kind === "wrong" || r.kind === "missed").map((r) => {
      const right = bins[r.part.bin];
      return el("li", { class: `mistake ${r.kind}` }, [
        el("h4", { text: `${r.item.emoji} ${label(r.item, r.part)}` }),
        flow(el("p"), r.kind === "wrong" ? `你丟到：${bins[r.chosen].label} → 應該：${right.label}（${right.name}）` : `沒來得及丟 → 應該：${right.label}（${right.name}）`),
        flow(el("p"), `做法：${r.part.how}。`),
        flow(el("p", { class: "quote" }), `「${r.part.quotes[0]}」`),
        el("p", { class: "src", text: src(r.part) }),
        actions(r.item, r.part, `為什麼「${label(r.item, r.part)}」要${right.where}？`),
      ]);
    });
    if (!rows.length) rows = [el("li", { class: "allright", text: s.mode === "free" ? "今天沒有丟錯的東西。" : "這一關沒有錯題，每一樣都丟對了。" })];
    const locals = s.results.filter((r) => r.kind === "local");
    $("res-local").hidden = !locals.length;
    $("res-local").replaceChildren(el("b", { text: "依當地規定（不計分）：" }), ...locals.map((r, i) => [i ? "、" : "", el("button", { type: "button", class: "linkish dark", text: `${r.item.emoji} ${r.item.name}`, onclick: () => openWiki(r.item.id) })]).flat(), "　出門前查一下你家清潔隊的公告。");
    const idx = s.mode === "free" ? data.levels.length : data.levels.findIndex((l) => l.id === s.level.id);
    $("res-next").hidden = idx >= data.levels.length - 1;
    $("res-next").onclick = () => startLevel(data.levels[idx + 1].id);
  } else {
    $("res-title").textContent = s.found === s.totalWrong ? "放錯的全部抓到了！" : "找碴結束";
    $("res-tiles").replaceChildren(tile("找到", `${s.found}/${s.totalWrong}`, "good"), tile("點錯", s.falsePositive, s.falsePositive ? "bad" : ""));
    $("res-stats").textContent = `找到 ${s.found} / ${s.totalWrong}　誤判 ${s.falsePositive}`;
    $("res-list-title").textContent = "這一局放錯的東西";
    rows = s.cards.filter((c) => c.wrong || c.state === "fp").map((c) => {
      const right = bins[c.part.bin];
      return el("li", { class: `mistake ${c.wrong ? (c.state === "found" ? "" : "missed") : "fp"}` }, [
        el("h4", { text: `${c.item.emoji} ${label(c.item, c.part)}　${c.wrong ? (c.state === "found" ? "✓ 抓到了" : "✗ 沒抓到") : "（其實沒放錯）"}` }),
        el("p", { text: c.wrong ? `被放在：${bins[c.placed].label} → 應該：${right.label}（${right.name}）` : `本來就該放：${right.label}（${right.name}）` }),
        c.wrong && c.item.mistake ? el("p", { text: `常見錯誤：${c.item.mistake}` }) : null,
        flow(el("p"), `做法：${c.part.how}。`),
        flow(el("p", { class: "quote" }), `「${c.part.quotes[0]}」`),
        el("p", { class: "src", text: src(c.part) }),
        actions(c.item, c.part, `「${label(c.item, c.part)}」為什麼要${right.where}？`),
      ]);
    });
    $("res-local").hidden = true;
    $("res-next").hidden = true;
  }
  $("res-list").replaceChildren(...rows);
  const fresh = s.newStickers || [];
  $("res-new").hidden = !fresh.length;
  $("res-new").replaceChildren(el("b", { text: "拿到新貼紙" }), ...fresh.map((st) => el("span", { class: "new-stk" }, [el("span", { class: "badge", style: `--c:${st.color}`, text: st.icon }), st.name])));
  document.querySelector("#screen-result .sheet").scrollTop = 0;
}

// 結算的小演出：星星一顆一顆蓋上去、分數跳上去、彩紙
function playResult(s) {
  if (reduced()) return;
  for (let i = 0; i < s.stars; i++) setTimeout(() => current === "screen-result" && audio.sfx("starpop", i + 1), 250 + i * 280);
  if ((s.newStickers || []).length) setTimeout(() => current === "screen-result" && audio.sfx("sticker"), 1300);
  const node = $("res-score"), t0 = performance.now(), dur = 900;
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    node.textContent = `${Math.round(s.score * (1 - (1 - k) ** 3)).toLocaleString()} 分`;
    if (k < 1 && current === "screen-result") requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (s.stars >= 2) confettiRain();
}
function confettiRain() {
  const c = $("confetti"), ctx = c.getContext("2d");
  const W = (c.width = c.clientWidth), H = (c.height = c.clientHeight);
  const colors = ["#F2C230", "#3ad07a", "#ffffff", "#EC6E50", "#5aa0e0"];
  const bits = Array.from({ length: 90 }, (_, i) => ({ x: Math.random() * W, y: -20 - Math.random() * H * 0.6, vx: (Math.random() - 0.5) * 80, vy: 160 + Math.random() * 220, r: Math.random() * 6, w: 6 + Math.random() * 7, c: colors[i % colors.length] }));
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.clearRect(0, 0, W, H);
    let alive = false;
    for (const b of bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.r += dt * 5;
      if (b.y < H + 20) alive = true;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.w * 0.3, b.w, b.w * 0.6); ctx.restore();
    }
    if (alive && current === "screen-result") requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(frame);
}

// ---------- 暫停 ----------
function openPause() {
  if (!ctrl || ctrl.finished || pauseOpen || coach.isOpen || ctrl instanceof Desk) return;
  pauseOpen = true;
  ctrl.paused = true;
  unlockPointer();
  renderLookButtons();
  $("btn-quit").textContent = ctrl instanceof Free ? "結束今天（看成績）" : "離開這一關";
  audio.stopMusic();
  $("screen-pause").hidden = false;
}
function closePause() {
  if (!pauseOpen) return;
  pauseOpen = false;
  $("screen-pause").hidden = true;
  if (ctrl && !ctrl.finished) { ctrl.paused = chat.isOpen; if (!chat.isOpen) resumeMusic(); }
  lockPointer();
}
// 回到遊戲時把垃圾車的音樂接回來（自由模式裡車還沒來的時候本來就沒有音樂）
function resumeMusic() {
  if (!ctrl || ctrl.finished || ctrl instanceof Desk) return;
  if (ctrl instanceof Free && ctrl.truck.state === "away" && !ctrl.truck.warned) return;
  audio.startMusic();
}

// ---------- 遊戲裡的小百科 ----------
function openWiki(target) { wiki.open(target || "home"); }
// 大哥剛剛講的那樣東西：翻開它的小百科（關卡和自由模式，遊戲進行中才有）
function openSaid() {
  const id = $("say").dataset.item;
  if (!id || !(ctrl instanceof Play || ctrl instanceof Free) || ctrl.finished || ctrl.paused || pauseOpen || $("hud").hidden) return false;
  openWiki(id);
  return true;
}
function onWikiOpen() {
  try { window.speechSynthesis?.cancel(); } catch { /* 沒有語音就算了 */ }
  wikiHeld = !!ctrl && !ctrl.finished && !(ctrl instanceof Desk);
  if (!wikiHeld) return;
  ctrl.paused = true;
  if (ctrl instanceof Free) ctrl.keys.clear();
  unlockPointer();
  if (!pauseOpen && !chat.isOpen) audio.stopMusic();
}
function onWikiClose() {
  if (wikiHeld && ctrl && !ctrl.finished) {
    ctrl.paused = pauseOpen || chat.isOpen;
    if (!ctrl.paused) { resumeMusic(); lockPointer(); }
  }
  wikiHeld = false;
  if (current === "screen-title") renderWikiCount();
}

// ---------- 設定 ----------
const qualityPref = () => { const q = store.get("quality", "auto"); return q === "high" || q === "low" ? q : "auto"; };
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let qualityAsk = null, resetAsk = 0;
function seg(id, options, value, onPick) {
  $(id).replaceChildren(...options.map(([v, label]) => el("button", { type: "button", class: v === value ? "on" : "", "aria-pressed": String(v === value), "data-v": String(v), text: label, onclick: () => { onPick(v); renderSettings(); } })));
}
function renderSettings() {
  for (const kind of ["music", "sfx"]) { const v = Math.round(audio.vol[kind] * 100); $(`set-${kind}`).value = v; $(`set-${kind}-v`).textContent = v; }
  seg("set-sound", [[false, "開"], [true, "關"]], audio.muted, (m) => setMuted(m));
  seg("set-voice", [[true, "開"], [false, "關"]], talk.voice, (v) => { if (talk.voice !== v) talk.toggleVoice(); });
  seg("set-quality", [["auto", "自動"], ["high", "高"], ["low", "省電"]], qualityPref(), setQuality);
  seg("set-fps", [[true, "顯示"], [false, "不顯示"]], fpsOn, setFps);
  $("row-full").hidden = !canFullscreen();
  seg("set-full", [[true, "開"], [false, "關"]], !!(document.fullscreenElement || document.webkitFullscreenElement), setFullscreen);
  seg("set-look", [["lock", "跟著滑鼠"], ["drag", "按住拖曳"]], store.get("look", "lock"), (v) => { store.set("look", v); lockFails = 0; renderLookButtons(); });
  seg("set-sens", SENS, store.get("sens", 1), (v) => { store.set("sens", v); if (ctrl instanceof Free) ctrl.sens = v; });
  $("set-reset").textContent = performance.now() < resetAsk ? "再按一次就清除" : "清除等級、貼紙和紀錄";
  const inGame = !!ctrl && !ctrl.finished;
  $("set-note").textContent = qualityAsk ? "換畫質要重新載入，這一局不會保留。確定的話再按一次。"
    : world.autoLowered ? "這台裝置跑起來比較吃力，已經自動調低解析度。"
    : isIOS() ? "iPhone 側邊的靜音鍵打開時，遊戲不會出聲。"
    : !finePointer() && qualityPref() === "auto" ? "手機預設從省電畫質開始。手機夠力的話可以改成「高」，會多出影子。"
    : "畫質選「自動」的話，畫面卡的時候會自己調低解析度。";
}
function openSettings(quiet = false) {
  if (settingsOpen) return;
  settingsOpen = true; qualityAsk = null; resetAsk = 0;
  renderSettings();
  $("screen-settings").hidden = false;
  if (!quiet) audio.sfx("open");
}
function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  $("screen-settings").hidden = true;
  audio.sfx("back");
}
function setQuality(q) {
  if (q === qualityPref()) { qualityAsk = null; return; }
  const inGame = !!ctrl && !ctrl.finished;
  if (inGame && qualityAsk !== q) { qualityAsk = q; return; }     // 遊戲中：先問一次
  store.set("quality", q);
  store.set("reopen", "settings");
  location.reload();
}
// 全螢幕：電腦和 Android 可以；iPhone 的瀏覽器不支援（那邊用「加入主畫面」）
const canFullscreen = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) && document.fullscreenEnabled !== false && !(isIOS() && !document.fullscreenEnabled);
function setFullscreen(on) {
  const root = document.documentElement;
  try {
    if (on) (root.requestFullscreen || root.webkitRequestFullscreen).call(root)?.catch?.(() => {});
    else (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {});
  } catch { /* 這個瀏覽器不給全螢幕就算了 */ }
}
function setFps(on) {
  fpsOn = !!on;
  store.set("fps", fpsOn);
  $("fps").hidden = !fpsOn;
  if (fpsOn) renderFps();
}
function renderFps() {
  const node = $("fps");
  node.textContent = fpsNow ? `每秒 ${fpsNow} 張${world.autoLowered ? "・已自動調低畫質" : ""}` : "每秒 -- 張";
  node.classList.toggle("slow", fpsNow > 0 && fpsNow < 25);
}

// ---------- 自由模式：滑鼠直接轉視角（把滑鼠鎖在畫面裡） ----------
let selfUnlock = false, unlockAt = 0, lockAt = 0, lockFails = 0, lockFailAt = -9999, lockHintOn = false;
const SENS = [[0.6, "低"], [1, "中"], [1.6, "高"]];
const lockedNow = () => document.pointerLockElement === $("scene");
const wantLock = () => ctrl instanceof Free && !ctrl.finished && lockFails < 2 && !P.manual && !P.record && finePointer() && store.get("look", "lock") === "lock";
function lockPointer() {
  if (!wantLock() || lockedNow() || pauseOpen) return;
  try { const r = $("scene").requestPointerLock(); r?.catch?.(() => lockFailed()); } catch { lockFailed(); }
}
function lockFailed() {
  if (performance.now() - lockFailAt < 600) return;      // 同一次失敗瀏覽器會通知兩次，只算一次
  lockFailAt = performance.now();
  lockFails += 1;
  if (lockFails === 2 && ctrl instanceof Free) ctrl.toast("這裡不能鎖定滑鼠，改成按住滑鼠拖曳轉視角");
}
function unlockPointer() { if (lockedNow()) { selfUnlock = true; document.exitPointerLock(); } }
function renderLookButtons() {
  $("help-look").textContent = wantLock() ? "移動滑鼠 轉視角" : "按住滑鼠拖曳 轉視角";
}

function setMuted(m) {
  audio.setMuted(m);
  if (!m && audio.unlocked && MENUS.includes(current)) audio.startMusic("title");
  store.set("muted", m);
}

// ---------- 輸入 ----------
function wireInput() {
  window.addEventListener("keydown", (e) => {
    if (wiki.isOpen || settingsOpen) {
      if (e.key === "Escape") { e.preventDefault(); if (wiki.isOpen) wiki.back(); else closeSettings(); }
      else if (e.key === "Backspace" && wiki.isOpen && e.target.tagName !== "INPUT") { e.preventDefault(); wiki.back(); }
      return;
    }
    if (e.target.tagName === "INPUT") return;
    if (e.key === "Escape") {
      if (performance.now() - unlockAt < 350) return;      // 這一下 Esc 已經用來放開滑鼠了
      if (chat.isOpen) chat.close(); else if (pauseOpen) closePause(); else if ((ctrl instanceof Free || ctrl instanceof Play) && talk.dialog) talk.close();
      else if (ctrl instanceof Desk) { if (ctrl.atMenu) ctrl.exit(); else ctrl.menu(); } else openPause();
      return;
    }
    if (coach.isOpen) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); coach.next(); } return; }
    if (e.key.toLowerCase() === "b" && !talk.dialog && openSaid()) { e.preventDefault(); return; }
    if (ctrl && !ctrl.finished && !ctrl.paused && ctrl.onKey(e, true)) e.preventDefault();
  });
  window.addEventListener("blur", () => { if (ctrl instanceof Free) ctrl.keys.clear(); });
  window.addEventListener("keyup", (e) => { if (ctrl && e.target.tagName !== "INPUT" && !wiki.isOpen && !settingsOpen) ctrl.onKey(e, false); });
  const scene = $("scene");
  scene.addEventListener("pointerdown", (e) => {
    audio.ensure();
    if (!ctrl || ctrl.finished || ctrl.paused) return;
    if (ctrl instanceof Free) {
      if (e.pointerType === "mouse" && wantLock()) {
        if (lockedNow()) ctrl.lockedClick(e.button);     // 滑鼠鎖住時：左鍵＝E，右鍵＝換手上的東西
        else lockPointer();                               // 第一下只是把滑鼠鎖進來
        return;
      }
      try { scene.setPointerCapture(e.pointerId); } catch { /* 沒關係 */ }
      ctrl.pointer("down", e);
      return;
    }
    ctrl.onPick(world.pick(e.clientX, e.clientY));
  });
  scene.addEventListener("contextmenu", (e) => { if (ctrl instanceof Free) e.preventDefault(); });
  document.addEventListener("mousemove", (e) => {
    if (!lockedNow() || !(ctrl instanceof Free) || ctrl.finished || ctrl.paused) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    // 剛鎖住的那一瞬間、或瀏覽器偶爾回報的超大位移不算，不然視角會突然甩一大圈
    if (performance.now() - lockAt < 120 || Math.abs(dx) > 260 || Math.abs(dy) > 260) return;
    ctrl.lockedMove(dx, dy);
  });
  document.addEventListener("pointerlockchange", () => {
    const on = lockedNow();
    document.body.classList.toggle("locked", on);
    if (on) { lockFails = 0; lockAt = performance.now(); return; }
    unlockAt = performance.now();
    const mine = selfUnlock;
    selfUnlock = false;
    // 玩家自己按 Esc 放開滑鼠：順便暫停（講話中就只放開滑鼠，讓他可以點選項）
    if (!mine && ctrl instanceof Free && !ctrl.finished && !ctrl.paused && !ctrl.dialog && !pauseOpen) openPause();
  });
  document.addEventListener("pointerlockerror", () => lockFailed());
  // 第一次碰到畫面才能出聲音：這時把首頁的音樂打開
  const unlockAudio = () => {
    if (audio.unlocked) return;
    audio.unlocked = true;
    audio.ensure();
    if (MENUS.includes(current)) audio.startMusic("title");
  };
  // iPhone 要在「放開手指」的那一下才肯開聲音，所以點、放開、按鍵都試一次
  for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) window.addEventListener(type, () => { unlockAudio(); audio.wake(); }, { capture: true, passive: true });
  // 手機：不讓兩指縮放、長按跳選單把畫面弄亂
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  for (const type of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(type, () => { fitUi(); world.resize(); if (settingsOpen) renderSettings(); });
  document.addEventListener("contextmenu", (e) => { if (!finePointer() && !e.target.closest("input, a[href^='http']")) e.preventDefault(); });
  // 切到別的 App 或分頁：遊戲自動暫停、音樂停掉；回來再接上
  document.addEventListener("visibilitychange", () => {
    if (P.manual) return;
    if (document.hidden) {
      try { window.speechSynthesis?.cancel(); } catch { /* 沒有語音就算了 */ }
      openPause();
      audio.stopMusic();
    } else {
      audio.wake();
      if (audio.unlocked && MENUS.includes(current)) audio.startMusic("title");
    }
  });
  // 滑鼠滑過按鈕的聲音
  let lastHover = null;
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || !audio.unlocked) return;
    const b = e.target.closest?.("button, .btn, a.mini");
    if (b === lastHover) return;
    lastHover = b;
    if (b && !b.disabled && !b.classList.contains("slot")) audio.sfx("hover");
  });
  for (const [type, kind] of [["pointermove", "move"], ["pointerup", "up"], ["pointercancel", "cancel"]]) {
    scene.addEventListener(type, (e) => { if (ctrl instanceof Free && !ctrl.finished && !ctrl.paused) ctrl.pointer(kind, e); });
  }
  scene.addEventListener("wheel", (e) => { if (ctrl instanceof Free && !ctrl.finished && !ctrl.paused) { e.preventDefault(); ctrl.wheel(e); } }, { passive: false });
  // 滑鼠移到可以點的東西上：手指游標＋投放點變亮
  scene.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || !ctrl || ctrl.finished || ctrl.paused || ctrl instanceof Free) return;
    const hit = world.pick(e.clientX, e.clientY);
    const hot = hit && (hit.type === "target" || hit.type === "marker");
    scene.style.cursor = hot ? "pointer" : "";
    world.hover(hit?.type === "target" ? hit.bin : null);
  });
  window.addEventListener("resize", () => { fitUi(); world.resize(); if (coach.isOpen) coach.place(); });
  document.addEventListener("click", (e) => { if (e.target.closest("button, .btn") && !e.target.closest("#targets, #chat")) audio.sfx("click"); });
}

function wireButtons() {
  $("btn-start").onclick = () => { audio.ensure(); go(() => { renderLevels(); show("screen-levels"); }); };
  $("btn-free").onclick = () => { audio.ensure(); startFree(); };
  $("btn-act").addEventListener("pointerdown", (e) => { e.preventDefault(); audio.ensure(); if (ctrl instanceof Free && !ctrl.paused) ctrl.use(); });
  $("btn-swap").addEventListener("pointerdown", (e) => { e.preventDefault(); if (ctrl instanceof Free && !ctrl.paused) ctrl.cycle(1); });
  $("prompt").onclick = () => ctrl instanceof Free && ctrl.use();
  $("dlg-form").addEventListener("submit", (e) => { e.preventDefault(); talk.submitForm(); });
  $("dlg-voice").onclick = () => talk.toggleVoice();
  $("btn-spot").onclick = () => { audio.ensure(); startSpot(); };
  $("btn-ask").onclick = () => { audio.ensure(); startDesk(); };
  $("title-dage").onclick = () => { audio.ensure(); world.dageReact("wave"); startDesk(); };
  $("btn-desk-back").onclick = () => ctrl instanceof Desk && ctrl.exit();
  for (const id of ["btn-wiki", "foot-wiki", "btn-howto-wiki", "btn-pause-wiki"]) $(id).onclick = () => { audio.ensure(); openWiki(); };
  for (const id of ["btn-settings", "btn-pause-settings"]) $(id).onclick = () => { audio.ensure(); openSettings(); };
  $("say").addEventListener("click", () => openSaid());
  $("set-close").onclick = closeSettings;
  $("screen-settings").addEventListener("pointerdown", (e) => { if (e.target === $("screen-settings")) closeSettings(); });
  $("screen-wiki").addEventListener("pointerdown", (e) => { if (e.target === $("screen-wiki")) wiki.close(); });
  for (const kind of ["music", "sfx"]) {
    $(`set-${kind}`).addEventListener("input", (e) => {
      const v = Number(e.target.value) / 100;
      audio.setVolume(kind, v);
      store.set(kind === "music" ? "volMusic" : "volSfx", v);
      $(`set-${kind}-v`).textContent = Math.round(v * 100);
    });
    $(`set-${kind}`).addEventListener("change", () => { if (kind === "sfx") audio.sfx("ok", 1); });
  }
  $("set-reset").onclick = () => {
    if (performance.now() < resetAsk) { resetProgress(); location.reload(); return; }
    resetAsk = performance.now() + 4000;
    renderSettings();
    setTimeout(() => settingsOpen && renderSettings(), 4100);
  };
  $("btn-howto").onclick = () => go(() => show("screen-howto"));
  $("btn-stickers").onclick = () => go(() => { renderStickers(); show("screen-stickers"); });
  for (const id of ["btn-levels-back", "btn-howto-back", "btn-stickers-back"]) $(id).onclick = () => { audio.sfx("back"); go(() => show("screen-title")); };
  $("btn-weak-clear").onclick = () => { store.set("weak", {}); renderWeak(); };
  $("btn-pause").onclick = openPause;
  $("btn-pause2").onclick = openPause;
  $("btn-resume").onclick = closePause;
  $("btn-quit").onclick = () => {
    $("screen-pause").hidden = true;
    if (ctrl instanceof Free && !ctrl.finished) { pauseOpen = false; ctrl.paused = false; ctrl.finish(); } else backToLevels();
  };
  $("local-ok").onclick = () => ctrl?.closeLocal?.();
  $("spot-done").onclick = () => ctrl instanceof Spot && ctrl.finish();
  $("res-retry").onclick = () => (lastStart?.kind === "free" ? startFree() : lastStart?.kind === "spot" ? startSpot() : startLevel(lastStart.id));
  $("res-menu").onclick = backToLevels;
  // 遊戲中的「問大哥」：關卡和自由模式都是在場景裡跟他講話；其他畫面（找碴、結算）開聊天視窗
  $("chat-fab").onclick = () => {
    if (ctrl instanceof Free && !ctrl.finished) ctrl.callDage();
    else if (ctrl instanceof Play && !ctrl.finished && !ctrl.paused) ctrl.askDage();
    else chat.open();
  };
  $("btn-replay-tutorial").onclick = () => { store.set("tutorialDone", false); startLevel(data.levels[0].id); };
}

// 手機直的版面，大哥的話、新手任務、手上的東西這幾塊是上下疊著的，高度又會變（話有長有短、袋子有一排或兩排）。
// 把它們實際的高度寫成 CSS 變數，下面那一塊就照著往下排，不會互相蓋到。
function trackHeights() {
  if (!window.ResizeObserver) return;
  const root = document.documentElement.style;
  // --top-h：上面那塊倒數計時的底在哪裡（8 是它離上緣的距離、5 是硬陰影、5 是留白），下面整疊從這裡開始排
  for (const [id, name, gap] of [["hud-timer", "--top-h", 18], ["say", "--say-h", 0], ["guide", "--guide-h", 6], ["hand", "--hand-h", 0], ["quests", "--side-h", 8]]) {
    const node = $(id);
    const set = () => { if (node.offsetHeight || name !== "--top-h") root.setProperty(name, `${node.offsetHeight ? node.offsetHeight + gap : 0}px`); };
    new ResizeObserver(set).observe(node);
    set();
  }
}

// ---------- 主迴圈 ----------
function step(dt) {
  const speed = ctrl?.speed || 1;
  if (ctrl && !ctrl.paused && !ctrl.finished) ctrl.update(dt);
  world.update(ctrl && !ctrl.paused ? dt * speed : dt);
  if (ctrl instanceof Play && !ctrl.finished) {
    const near = ctrl.pending || world.nearestTarget();
    for (const b of document.querySelectorAll(".tbtn")) b.classList.toggle("near", b.dataset.bin === near);
  }
  if (current === "screen-title") placeTitleHot();
  const hint = current === "free" && wantLock() && !lockedNow() && !pauseOpen && !ctrl.dialog && !P.manual && !P.record;
  if (hint !== lockHintOn) { lockHintOn = hint; $("lock-hint").hidden = !hint; }
}

// 蓋著半透明底的畫面（選關、怎麼玩、貼紙簿、結算、暫停、小百科、設定）：後面的 3D 場景被模糊掉了，不用每一格都重畫
const DIM = ["screen-levels", "screen-howto", "screen-stickers", "screen-result"];
const dimmed = () => pauseOpen || settingsOpen || wiki.isOpen || DIM.includes(current);
function loop() {
  let last = performance.now(), n = 0, since = last, skip = 0;
  const frame = (now) => {
    const raw = now - last;
    const dt = Math.min(0.05, raw / 1000);
    last = now;
    if (!P.manual) {
      step(dt);
      const dim = dimmed();
      skip = (skip + 1) % 4;
      // 被蓋住的時候四格才畫一次：省電，上面的清單捲起來也比較順
      if (!dim || skip === 0) world.render();
      // 每一格花多久交給自動調畫質去看。被蓋住的時候不算（那時候慢不一定是 3D 場景造成的）
      if (!document.hidden && !dim) world.reportFrame(raw);
      n += 1;
      if (now - since >= 500) { const f = (n * 1000) / (now - since); fpsNow = f >= 10 ? Math.round(f) : Math.round(f * 10) / 10; n = 0; since = now; if (fpsOn) renderFps(); }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// 測試、錄影用的介面（不影響一般遊玩）
function exposeApi() {
  window.__game = {
    data, world, audio, units,
    get wiki() { return wiki; },
    openWiki: (t) => openWiki(t),
    openSettings: () => openSettings(true),
    closeSettings: () => closeSettings(),
    get settingsOpen() { return settingsOpen; },
    get fps() { return fpsNow; },
    get ctrl() { return ctrl; },
    get summary() { return lastSummary; },
    get screen() { return current; },
    startLevel: (id, o) => startLevel(id, o),
    startSpot: (o) => startSpot(o),
    startFree: (o) => startFree(o),
    startDesk: () => startDesk(),
    get free() { return ctrl instanceof Free ? ctrl : null; },
    get desk() { return ctrl instanceof Desk ? ctrl : null; },
    get talk() { return talk; },
    pointer: { locked: () => lockedNow(), want: () => wantLock(), fails: () => lockFails },
    showScreen: (n) => { if (n === "levels") renderLevels(); if (n === "stickers") renderStickers(); show({ levels: "screen-levels", howto: "screen-howto", stickers: "screen-stickers" }[n] || "screen-title"); },
    theme: (id) => world.applyTheme(id),
    answer: () => ctrl?.answer?.(),
    throwTo: (bin) => ctrl?.throwTo?.(bin),
    walkTo: (x, z) => world.walkTo({ x, z }),
    mark: (i) => ctrl?.mark?.(i),
    closeLocal: () => ctrl?.closeLocal?.(),
    goPick: () => ctrl?.goPick?.(),
    coachNext: () => coach.next(),
    coachOpen: () => coach.isOpen,
    finishNow: () => ctrl?.finish?.("left"),
    step: (seconds, fps = 30) => { const n = Math.max(1, Math.round(seconds * fps)); for (let i = 0; i < n; i++) step(1 / fps); world.render(); },
    render: () => world.render(),
    openChat: (q) => chat.open(q),
    state: () => (ctrl instanceof Free || ctrl instanceof Desk ? ctrl.state() : ctrl && {
      mode: ctrl instanceof Play ? "play" : "spot", phase: ctrl.phase, idx: ctrl.idx, score: ctrl.score, combo: ctrl.combo,
      stopLeft: ctrl.stopLeft, leaveLeft: ctrl.leaveLeft, localOpen: ctrl.localOpen, coachOpen: ctrl.coachOpen, finished: ctrl.finished,
      current: ctrl.current ? { item: ctrl.current.item.id, part: ctrl.current.part.part, bin: ctrl.current.part.bin, bonus: !!ctrl.current.bonus } : null,
      needPick: !!ctrl.needPick, picked: ctrl.picked || 0, twist: ctrl.tw || "", strikes: ctrl.strikes || 0,
      truckX: world.truckX, player: { x: world.playerState.pos.x, z: world.playerState.pos.z }, theme: world.theme,
    }),
  };
}

// 等標題用的字型載好再建場景（招牌、名牌都是畫在貼圖上的字）。最多等 2.5 秒，等不到就用系統字型。
async function loadFonts() {
  if (!document.fonts?.load) return;
  const wait = new Promise((r) => setTimeout(r, 2500));
  try { await Promise.race([document.fonts.load("800 40px 'Chiron GoRound TC'", "清潔隊大哥的分類挑戰"), wait]); } catch { /* 用系統字型 */ }
}

async function boot() {
  try {
    const r = await fetch("data/game-data.json");
    data = await r.json();
  } catch {
    showError("題庫讀取失敗，請重新整理。");
    return;
  }
  await Promise.all([loadFonts(), loadEmoji()]);
  watchEmoji();
  // 換行時不能拆開的名稱：投放點、東西的名稱（讀題庫），再加上等級名稱和幾個畫面上的固定用語
  addTerms([...data.bins.flatMap((b) => [b.label, b.name]), ...Object.values(data.items).map((it) => it.name), ...RANKS.map((r) => r.name), "新手任務", "小百科", "投放點", "清潔隊"]);
  // 畫質：自動（預設）＝手機從省電開始、電腦從高開始，跑不動再自己調低解析度；也可以在設定裡固定成高或省電
  const pref = P.quality || qualityPref();
  const quality = pref === "auto" ? (matchMedia("(pointer: coarse)").matches ? "low" : "high") : pref;
  try {
    world = new World($("scene"), { quality, preserve: P.record, adaptive: !P.quality && pref !== "high" });
  } catch (e) {
    console.error(e);
    showError("這台裝置的瀏覽器不支援 3D（WebGL），換一個瀏覽器或電腦試試。");
    return;
  }
  world.setTargetLabels(data.bins);
  audio = new Audio(P.mute || store.get("muted", false), { music: store.get("volMusic", 1), sfx: store.get("volSfx", 1) });
  coach = new Coach();
  chat = new Chat({
    // ?bot= 只接受本機測試或 Render 的網址，避免有人做連結把聊天導到別的伺服器
    botUrl: /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?|https:\/\/[\w-]+\.onrender\.com)$/.test(P.bot) ? P.bot : CONFIG.BOT_URL, data, wikiUrl: CONFIG.WIKI_URL, photo: CONFIG.PHOTO,
    offlineNote: CONFIG.OFFLINE_NOTE,
    onAsk: () => { grantAsk(); renderStickerCount(); },
    onWiki: (t) => openWiki(t),
    onOpenChange: (open) => {
      if (!ctrl || ctrl.finished || ctrl instanceof Desk) return;
      ctrl.paused = open || pauseOpen;
      if (open) { unlockPointer(); audio.stopMusic(); } else if (!pauseOpen) audio.startMusic();
    },
  });
  talk = new Talk({ data, audio, botUrl: chat.botUrl, wikiUrl: CONFIG.WIKI_URL, manual: !!P.manual, onWiki: (t) => openWiki(t) });
  wiki = new Wiki({ data, audio, siteUrl: CONFIG.WIKI_URL, onOpen: onWikiOpen, onClose: onWikiClose });
  buildTargetButtons();
  renderHowtoBins();
  wireInput();
  wireButtons();
  trackHeights();
  setFps(P.fps ? true : store.get("fps", false));
  if (P.record) $("chat-fab").hidden = true;
  exposeApi();
  show("screen-title");
  world.update(0.016);
  world.render();
  $("loading").hidden = true;
  $("error").hidden = true;     // 載入很慢、已經跳出「載入太久」的話，載好就收起來
  if (P.level) startLevel(P.level);
  else if (P.mode === "spot") startSpot();
  else if (P.mode === "free") startFree();
  else if (P.mode === "desk") startDesk();
  else if (P.mode === "levels") { renderLevels(); show("screen-levels"); }
  else if (P.mode === "howto") show("screen-howto");
  else if (P.mode === "stickers") { renderStickers(); show("screen-stickers"); }
  if (store.get("reopen", "") === "settings") { store.set("reopen", ""); openSettings(true); }     // 剛在設定裡換了畫質：回到設定
  loop();
  window.__ready = true;
}

boot();
