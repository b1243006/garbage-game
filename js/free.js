// 自由模式「巷口的一天」：在整條巷子裡自由走動，撿地上的垃圾、進店幫店長分垃圾、
// 垃圾車定時開進來，走到你覺得對的投放點旁邊丟。時間會一直走，天色跟著變。
//
// 每樣東西該丟哪裡、做法、引句，全部讀題庫（小百科）。這個檔只決定「哪家店有哪些東西」
// 這種遊戲安排，不寫任何分類知識。
import * as THREE from "three";
import { $, el, shuffle, pick, formatTime, store } from "./util.js";
import { THEMES, mixThemes } from "./themes.js";
import { INTERIOR_THEME } from "./town.js";
import { makeKeeper } from "./actors.js";
import { COLOR, FONT, G, mesh, toon, rbox, canvasTexture } from "./gfx.js";
import { SIDEWALK_Y } from "./scenery.js";
import { rankInfo, getXp, addXp, learn, miss, XP } from "./rank.js";
import { sayBubble, itemOfPart } from "./say.js";
import { flow, addTerms } from "./flow.js";

// 第一次玩自由模式的四個小目標：照著做一輪就學會整套玩法。做完一個給一點經驗，全部做完就不再出現。
// key 是用鍵盤滑鼠時的做法，touch 是手機的做法。
const GUIDE = [
  { id: "pick", text: "撿起 3 樣垃圾", need: 3, key: "走到發亮的東西旁按 E", touch: "走到發亮的東西旁按大圓鈕" },
  { id: "throw", text: "等垃圾車來，丟對 1 樣", key: "車停好，走到投放點按 E", touch: "車停好，走到投放點按大圓鈕" },
  { id: "shop", text: "走進門口有驚嘆號的店", key: "站上門口的腳踏墊按 E", touch: "站上門口的腳踏墊按大圓鈕" },
  { id: "ask", text: "問大哥一次怎麼丟", key: "按 T，或走到他面前按 E", touch: "按右上角的「問」" },
];

const T_FIRST = 32, T_AWAY = 70, T_COME = 9, T_STOP = 55, T_LEAVE = 12;
const WALK = 4.7, RUN = 7.8;
const PERIODS = ["dusk", "bluehour", "night", "morning", "noon", "overcast", "rain", "festive"];
const PERIOD_CHAR = { dusk: "夕", bluehour: "夜", night: "深", morning: "晨", noon: "午", overcast: "陰", rain: "雨", festive: "春" };
// 每個時段地上會出現哪一關的東西（早上沒有對應的關卡，就全部都有可能）
const PERIOD_LEVEL = { dusk: "weekday", bluehour: "drink-party", night: "finals-week", noon: "moving-out", overcast: "after-typhoon", rain: "hotpot-night", festive: "new-year-cleaning" };
const PRAISE = ["讚啦！", "對啦！", "沒錯！", "很懂喔！", "就是這樣！"];
const OOPS = ["欸欸欸，", "不對喔，", "差一點！"];

// 可以進去的店：x 是店門口的位置（對應 scenery.js 那一排的招牌）
const SHOPS = [
  { id: "hardware", name: "阿明五金", who: "阿明", x: -24.0, color: "#2a5fa8", style: "shelves", keeper: { top: "#8fa3b8", bottom: "#3d4a5c", hair: "#6b665f", apron: "#2a5fa8" },
    items: ["fluorescent-tube", "spray-can", "button-battery", "tape"], ask: "店裡換下來的燈管、用完的噴漆罐、電池…我每次都搞不清楚能不能直接丟垃圾車。幫我拿去丟好嗎？" },
  { id: "mart", name: "巷口超商", who: "店員小安", x: -14.4, color: "#1c6a4c", style: "mart", keeper: { top: "#f4f7fa", bottom: "#2f3d56", hair: "#33302c", apron: "#1c6a4c", tail: true },
    items: ["pet-bottle", "receipt", "cardboard-box", "dry-battery"], ask: "歡迎光臨！啊，你是來幫忙的？太好了，進貨的紙箱和客人留下來的東西堆了一些，麻煩你了。" },
  { id: "bento", name: "好吃便當", who: "便當店阿姨", x: -9.6, color: "#e08a1e", style: "counter", menu: [["排骨飯", "90"], ["雞腿飯", "100"], ["素食", "80"]], keeper: { top: "#f3dcd0", bottom: "#5c5470", hair: "#4a3d36", apron: "#e08a1e", bun: true },
    items: ["paper-lunchbox", "disposable-utensils", "bones", "cooking-oil"], ask: "中午忙完，內用的便當盒、骨頭、炸排骨的油都還沒處理。你幫阿姨拿去丟，等一下請你喝湯！" },
  { id: "breakfast", name: "早安早餐", who: "早餐店老闆娘", x: -4.8, color: "#e8744f", style: "counter", menu: [["蛋餅", "35"], ["吐司", "30"], ["豆漿", "20"]], keeper: { top: "#fff4e0", bottom: "#3d5273", hair: "#5a3d2b", apron: "#e8744f", tail: true },
    items: ["eggshell", "tetra-pak", "plastic-bag", "used-tissue"], ask: "早安！一早打了好多蛋，蛋殼一大盆，還有鋁箔包跟塑膠袋。垃圾車來的時候可以幫我丟嗎？" },
  { id: "drinks", name: "珍好喝", who: "飲料店店員", x: 0, color: "#f2b632", text: "#3a2a12", style: "drinks", menu: [["珍珠奶茶", "55"], ["紅茶", "30"], ["綠茶", "30"]], keeper: { top: "#fff1a8", bottom: "#3a2a12", hair: "#2b2623", apron: "#f2b632" },
    items: ["bubble-tea", "drink-paper-cup", "straw", "tea-leaves"], ask: "客人喝完的杯子都直接放櫃檯…珍奶沒喝完的最麻煩，杯子、封膜、吸管、珍珠要分開。交給你了！" },
  { id: "noodle", name: "巷口麵店", who: "麵店老闆", x: 4.8, color: "#b5362c", style: "counter", menu: [["陽春麵", "50"], ["滷味", "時價"], ["燙青菜", "40"]], keeper: { top: "#f6e7c8", bottom: "#3d4a5c", hair: "#33302c", apron: "#b5362c" },
    items: ["vegetable-scraps", "glass-bottle", "seashell", "leftovers"], ask: "來得剛好！挑菜剩下的菜葉、蛤蜊殼、客人的剩菜，還有幾支玻璃瓶。幫我分一分拿去丟吧。" },
  { id: "fruit", name: "水果阿伯", who: "水果阿伯", x: 24.0, color: "#6aa832", style: "fruit", keeper: { top: "#dfe9dd", bottom: "#5a4636", hair: "#b9b4ad", apron: "#3f8f3a" },
    items: ["fruit-peel", "fruit-pit", "styrofoam", "plastic-rope"], ask: "少年仔！切水果的皮跟籽、裝水果的保麗龍箱、綁箱子的繩子，阿伯腰不好，你幫我拿去丟。" },
];
// 在街上找人幫忙的里民：講話之後直接把東西交給你
const FOLKS = [
  { id: "granny", name: "公園的阿嬤", who: "阿嬤", x: 12.3, z: -7.6, face: 0.5, look: { top: "#9a7fc4", bottom: "#5c5470", hair: "#c9c4bd", bun: true, shoe: "#7a5a45" },
    items: ["old-clothes", "newspaper", "mercury-thermometer", "mirror"], ask: "阿嬤在整理家裡的舊東西，舊衣服、舊報紙，還有一支很舊的體溫計跟一面鏡子。你年輕人比較懂，幫阿嬤拿去丟好不好？" },
  { id: "student", name: "搬宿舍的學長", who: "學長", x: -30.5, z: 8.9, face: Math.PI, look: { top: "#6fb38a", bottom: "#44566a", hair: "#2b2623", shoe: "#ffffff" },
    items: ["mattress", "small-appliance", "power-bank", "magazine-book"], ask: "學弟妹！我學期末要搬走了，床墊、壞掉的小電器、膨脹的行動電源、一堆書…可以幫我處理嗎？床墊好像不能直接丟？" },
];
// 街上會出現垃圾的位置（兩邊人行道和小公園）
const SPOTS = [[-41, -4.6], [-36, -5.4], [-31, -4.3], [-27, -5.5], [-20.5, -4.5], [-17.6, -5.1], [-12, -4.3], [-7, -5.4], [-2.4, -4.4], [2.6, -5.4], [7.2, -4.5], [11, -8.9], [15.4, -9.4], [13.6, -6.9], [18.4, -4.5], [21.6, -5.4], [27, -4.4], [31.5, -5.5], [36, -4.5], [41, -5.3],
  [-42, 8.6], [-36, 6.4], [-26, 7.2], [-21, 9.4], [-14.5, 6.6], [-9, 9.2], [8.6, 8.8], [14.5, 6.8], [19.5, 9.3], [25, 7.2], [30, 9.1], [35.5, 6.6], [41, 8.8]];
const STOP_SIGN = [1.6, 3.75];
const VENDING = [-16.2, -5.75], CAT = [15.2, -6.75], SHRINE = [9.8, -7.1];

function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }
const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export class Free {
  constructor({ world, data, audio, rng, talk, wikiUrl, onFinish, onSticker, onAsk, manual = false, speed = 1 }) {
    Object.assign(this, { world, data, audio, rng, talk, wikiUrl, onFinish, onSticker, onAsk, manual, speed });
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    this.clock = 0;
    this.period = 0;
    this.truck = { state: "away", t: T_FIRST, x: -110 };
    this.blend = null;
    this.streetTheme = THEMES[PERIODS[0]];
    this.bag = [];
    this.sel = 0;
    this.uid = 0;
    this.pickups = new Map();          // 還在地上（或店裡）的東西
    this.quests = [...SHOPS.map((s) => ({ ...s, kind: "shop", state: "new", done: 0 })), ...FOLKS.map((f) => ({ ...f, kind: "folk", state: "new", done: 0, given: 0 }))];
    addTerms([...SHOPS, ...FOLKS].flatMap((q) => [q.name, q.who]));      // 店名、人名換行時不要拆開
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.correct = 0; this.wrong = 0; this.cleaned = 0; this.results = [];
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.pointers = new Map();
    this.near = null;
    this.localOpen = null;
    this.shopId = null;
    this.paused = false;
    this.finished = false;
    this.phase = "free";
    this.props = [];                   // 自由模式自己加進場景的東西，離開時要拿掉
    this.used = {};                    // 每個時段只能用一次的小東西（販賣機、拜拜）
    this.visited = new Set();
    this.mapT = 0;
    this.hint = 0;
    this.xp = getXp();                 // 志工等級的經驗（存在瀏覽器裡）
    this.xpGained = 0;
    this.sens = store.get("sens", 1);  // 滑鼠轉視角的靈敏度
    this.guide = new Set(store.get("guide", []));
    this.guideCount = 0;
    this.coarse = matchMedia("(hover: none), (pointer: coarse)").matches;     // 用手指玩的：提示的說法不一樣
  }

  get dialog() { return this.talk.dialog; }
  get rank() { return rankInfo(this.xp); }
  get bagMax() { return this.rank.bag; }
  get stopTime() { return T_STOP + (this.rank.stay || 0); }

  get current() { const b = this.bag[this.sel]; return b ? { item: b.item, part: b.item.parts[b.idx], i: b.idx, entry: b } : null; }
  get clockHeld() { return !!this.dialog || !!this.localOpen; }
  get themeId() { return PERIODS[this.period % PERIODS.length]; }

  // ---------- 開始 ----------
  start() {
    const w = this.world;
    w.setFree(true);
    w.applyTheme(this.themeId);
    w.setCameraMode("free");
    w.clearMarkers();
    w.showPlayer(true);
    w.showTargets(false);
    w.showTarget("bulky", true);
    w.highlight(null);
    w.setTrucksX(this.truck.x);
    w.setBeacon(false);
    w.setHeld(null);
    w.setPlayerPos(-13.5, 6.4);
    w.playerState.facing = Math.PI / 2;
    Object.assign(w.freeCam, { yaw: -Math.PI / 2, pitch: 0.3, dist: 7.6, lastLook: -9 });
    w.snapCamera();
    w.colliders = [[-35, -3.62, 0.3], [-21, -3.62, 0.3], [-7, -3.62, 0.3], [7, -3.62, 0.3], [21, -3.62, 0.3], [35, -3.62, 0.3], [14.2, -8.9, 0.95], [9.8, -8.45, 1.05], [5.0, 5.8, 1.15], [10.6, 9.3, 0.9], [STOP_SIGN[0], STOP_SIGN[1] - 0.25, 0.3]]
      .map(([x, z, r]) => ({ x, z, r }));
    for (const f of FOLKS) w.colliders.push({ x: f.x, z: f.z, r: 0.55 });
    this.buildProps();
    this.spawnLitter(8);
    this.audio.stopMusic();
    this.audio.setTempo(1);
    $("hud-level-name").textContent = "自由模式";
    $("hud-timer").classList.remove("urgent");
    this.talk.onClosed = () => this.world.endTalk();
    this.renderPeriod();
    this.renderHand();
    this.renderScore();
    this.renderQuests();
    this.renderRank();
    this.renderGuide();
    this.renderTimer();
    this.say("巷子裡有垃圾就撿起來，門口有驚嘆號的店可以進去。垃圾車來的時候，走到投放點旁邊丟。", null, "tip");
    this.hint = store.get("freeHint", false) ? 0 : 1;
    $("free-help").hidden = !this.hint;
  }

  // 店門口的腳踏墊和驚嘆號、找人幫忙的里民、垃圾車停靠點的牌子
  buildProps() {
    const w = this.world;
    for (const s of SHOPS) {
      this.props.push(w.addDoorMat(s.x, -5.72));
      w.setBeaconAt(`q:${s.id}`, "!", COLOR.yellow, s.x, 3.9, -5.5, 0.95);
    }
    for (const f of FOLKS) {
      const p = makeKeeper(f.look);
      p.position.set(f.x, w.groundAt(f.x, f.z), f.z);
      p.rotation.y = f.face;
      w.scene.add(p);
      this.props.push(p);
      f.obj = p;
      this.quests.find((q) => q.id === f.id).obj = p;
      w.setBeaconAt(`q:${f.id}`, "!", COLOR.yellow, f.x, p.position.y + 2.55, f.z, 0.8);
    }
    const sign = new THREE.Group();
    const tex = canvasTexture((ctx, cw, ch) => {
      ctx.fillStyle = COLOR.yellow; ctx.beginPath(); ctx.roundRect(4, 4, cw - 8, ch - 8, 22); ctx.fill();
      ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 9; ctx.stroke();
      ctx.fillStyle = COLOR.navy; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `800 54px ${FONT}`; ctx.fillText("垃圾車", cw / 2, ch * 0.34);
      ctx.font = `800 40px ${FONT}`; ctx.fillText("停靠點", cw / 2, ch * 0.7);
    }, 256, 200);
    const face = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const plate = new THREE.Mesh(G.box(1.05, 0.82, 0.07), [toon("#d8a81e"), toon("#d8a81e"), toon("#d8a81e"), toon("#d8a81e"), face, face]);
    plate.position.set(0, 2.45, 0);
    sign.add(mesh(G.cyl(0.05, 0.05, 2.9, 10), toon("#8a949e"), 0, 1.45, 0), plate, rbox(0.4, 0.1, 0.4, 0.03, toon("#6b7785"), 0, 0.05, 0));
    sign.position.set(STOP_SIGN[0], SIDEWALK_Y, STOP_SIGN[1] - 0.25);
    w.scene.add(sign);
    this.props.push(sign);
  }

  // ---------- 地上的垃圾 ----------
  pool() {
    const lv = this.data.levels.find((l) => l.id === PERIOD_LEVEL[this.themeId]);
    return (lv ? lv.items : Object.keys(this.data.items)).filter((id) => !["mattress", "old-furniture", "large-appliance"].includes(id));
  }
  spawnLitter(n) {
    const street = [...this.pickups.values()].filter((p) => !p.shop);
    const free = shuffle(SPOTS.filter(([x, z]) => !street.some((p) => dist(p.x, p.z, x, z) < 1.2)), this.rng);
    const ids = shuffle(this.pool(), this.rng);
    const room = Math.max(0, Math.min(n, 14 - street.length, free.length));
    for (let i = 0; i < room; i++) this.addPickup(this.data.items[ids[i % ids.length]], free[i][0], free[i][1], "street");
  }
  addPickup(item, x, z, src, shop = null) {
    const id = `p${++this.uid}`;
    this.pickups.set(id, { id, item, x, z, src, shop });
    this.world.addPickup(id, item.emoji, x, z);
    return id;
  }

  // ---------- 每一格 ----------
  update(dt) {
    if (this.paused || this.finished) return;
    dt *= this.speed;
    if (!this.clockHeld) {
      this.clock += dt;
      this.tickTruck(dt);
      this.tickTheme(dt);
    }
    if (this.hint && this.clock > 16) this.endHint();
    this.tickMove(dt);
    this.tickNear();
    this.renderTimer();
    this.mapT -= dt;
    if (this.mapT <= 0) { this.mapT = 0.12; this.renderMap(); }
  }

  tickTruck(dt) {
    const w = this.world, tr = this.truck;
    tr.t -= dt;
    if (tr.state === "away") {
      if (tr.t <= 12 && !tr.warned) { tr.warned = true; this.toast("聽到〈給愛麗絲〉了…垃圾車快到了！"); this.audio.startMusic(); w.setBeacon(true); }
      if (tr.t <= 0) { tr.state = "coming"; tr.t = T_COME; w.showTargets(true); }
    } else if (tr.state === "coming") {
      const k = 1 - Math.max(0, tr.t) / T_COME;
      tr.x = -95 + 95 * (1 - (1 - k) ** 3);
      if (tr.t <= 0) {
        tr.state = "parked"; tr.t = this.stopTime; tr.x = 0; tr.tick = 99;
        this.audio.sfx("brake");
        this.say(this.bag.length ? "車停好了！走到你覺得對的投放點旁邊再丟。不確定就過來問我。" : "車停好了！袋子是空的喔，先去撿、去店裡收，下一班再丟也可以。", null, "tip");
      }
    } else if (tr.state === "parked") {
      const sec = Math.ceil(tr.t);
      if (sec <= 10 && sec < tr.tick && sec > 0) { tr.tick = sec; this.audio.sfx("tick"); this.audio.setTempo(1.12); }
      if (tr.t <= 0) { tr.state = "leaving"; tr.t = T_LEAVE; this.audio.sfx("horn"); this.toast("垃圾車要開走了！還有東西就快追！"); }
    } else if (tr.state === "leaving") {
      tr.x += (0.7 + (T_LEAVE - tr.t) * 1.55) * dt;
      if (tr.t <= 0) this.truckGone();
    }
    w.setTrucksX(tr.x);
  }

  truckGone() {
    const w = this.world, tr = this.truck;
    Object.assign(tr, { state: "away", t: T_AWAY, x: -110, warned: false });
    w.setTrucksX(tr.x);
    w.showTargets(false);
    w.showTarget("bulky", true);
    w.setBeacon(false);
    this.audio.stopMusic();
    this.audio.setTempo(1);
    $("hud-timer").classList.remove("urgent");
    // 換下一個時段：天色慢慢變、地上出現新的垃圾
    const from = this.streetTheme;
    this.period += 1;
    this.used = {};
    this.blend = { from, to: THEMES[this.themeId], t: 0 };
    this.spawnLitter(5);
    this.renderPeriod();
    this.toast(`${THEMES[this.themeId].clock}，巷子裡又有新的垃圾了`);
    const open = this.quests.filter((q) => q.state !== "done").length;
    this.say(this.bag.length ? "垃圾車開走了，袋子裡的先留著，下一班再丟。趁現在再去撿一些。" : open ? `垃圾車開走了，下一班大概一分鐘後到。還有 ${open} 個委託沒做完，去店裡看看。` : "垃圾車開走了。巷子裡又有新的垃圾，去撿吧。", null, "tip");
  }

  tickTheme(dt) {
    if (!this.blend) return;
    this.blend.t += dt;
    const k = Math.min(1, this.blend.t / 8);
    this.streetTheme = mixThemes(this.blend.from, this.blend.to, k * k * (3 - 2 * k));
    if (k >= 1) { this.streetTheme = this.blend.to; this.blend = null; if (!this.shopId) this.world.applyTheme(this.themeId); return; }
    if (!this.shopId) this.world.applyTheme(this.streetTheme);
  }

  // 鍵盤／搖桿 → 依鏡頭方向走。A、D 是橫著走，鏡頭會慢慢跟著轉過去；← → 是直接轉鏡頭。
  tickMove(dt) {
    const w = this.world, K = this.keys;
    if (this.clockHeld) { w.setInput(0, 0); return; }
    let ix = this.joy.x, iy = -this.joy.y;
    if (K.has("w") || K.has("arrowup")) iy += 1;
    if (K.has("s") || K.has("arrowdown")) iy -= 1;
    if (K.has("d")) ix += 1;
    if (K.has("a")) ix -= 1;
    const inRoom = !!this.shopId;
    if (inRoom) { if (K.has("arrowright")) ix += 1; if (K.has("arrowleft")) ix -= 1; }
    else {
      const turn = (K.has("arrowright") ? 1 : 0) - (K.has("arrowleft") ? 1 : 0);
      if (turn) w.lookBy(turn * 2.1 * dt, 0);
      else if (ix && w.time - w.freeCam.lastLook > 0.7) w.freeCam.yaw -= ix * 0.85 * dt;
    }
    const m = Math.hypot(ix, iy);
    if (m > 1) { ix /= m; iy /= m; }
    const a = w.camAxes();
    w.playerState.speed = K.has("shift") || this.joy.run ? RUN * (this.rank.run || 1) : WALK;
    if (m > 0.05) {
      w.setInput(a.rx * ix + a.fx * iy, a.rz * ix + a.fz * iy);
      this.stepT = (this.stepT || 0) - dt;                    // 腳步聲：跑的時候比較密
      if (this.stepT <= 0) { this.stepT = w.playerState.speed > WALK ? 0.24 : 0.34; this.audio.sfx("step"); }
    } else if (w.playerState.input.lengthSq()) w.setInput(0, 0);
  }

  // ---------- 現在旁邊可以做什麼 ----------
  tickNear() {
    const w = this.world, p = w.playerState.pos, tr = this.truck;
    let best = null;
    const offer = (d, r, o) => { if (d <= r && (!best || d / r < best.k)) best = { ...o, k: d / r }; };
    if (!this.clockHeld) {
      if (this.shopId) {
        const room = w.room, rx = room.position.x, u = room.userData, q = this.quests.find((s) => s.id === this.shopId);
        for (const pk of this.pickups.values()) if (pk.shop === this.shopId) offer(dist(p.x, p.z, pk.x, pk.z), 1.5, { type: "pickup", id: pk.id, label: `撿起 ${pk.item.name}`, verb: "撿" });
        offer(dist(p.x, p.z, rx + u.keeperAt[0], u.keeperAt[1]), 1.7, { type: "keeper", q, label: `跟${q.who}說話`, verb: "說話" });
        offer(dist(p.x, p.z, rx + u.door[0], u.door[1]), 1.15, { type: "exit", label: "回到街上", verb: "出去" });
      } else {
        const cur = this.current;
        const truckHere = tr.state === "parked" || tr.state === "leaving";
        if (cur) {
          const t = w.nearestTarget();
          if (t && (t === "bulky" || truckHere)) best = { type: "target", bin: t, label: t === "special" ? `把「${cur.part.part}」交給 隨車大哥${this.coarse ? "" : "（想先問他按 T）"}` : `把「${cur.part.part}」丟進 ${this.bins[t].label}`, verb: t === "special" ? "交給他" : "丟", k: -1 };
        }
        for (const pk of this.pickups.values()) if (!pk.shop) offer(dist(p.x, p.z, pk.x, pk.z), 1.6, { type: "pickup", id: pk.id, label: `撿起 ${pk.item.name}`, verb: "撿" });
        for (const s of SHOPS) offer(dist(p.x, p.z, s.x, -5.72), 1.45, { type: "door", shop: s, label: `進去 ${s.name}`, verb: "進去" });
        for (const f of FOLKS) offer(dist(p.x, p.z, f.x, f.z), 2.0, { type: "folk", q: this.quests.find((q) => q.id === f.id), label: `跟${f.who}說話`, verb: "說話" });
        if (truckHere) offer(dist(p.x, p.z, w.dage.position.x, w.dage.position.z), 2.3, { type: "dage", label: "問大哥", verb: "問" });
        if (tr.state === "away" && tr.t > 6) offer(dist(p.x, p.z, STOP_SIGN[0], STOP_SIGN[1]), 1.6, { type: "wait", label: "在這裡等垃圾車（直接跳到車來）", verb: "等車" });
        offer(dist(p.x, p.z, VENDING[0], VENDING[1]), 1.3, { type: "vending", label: this.used.vending ? "販賣機（這個時段買過了）" : "投一罐飲料", verb: "投幣" });
        offer(dist(p.x, p.z, CAT[0], CAT[1]), 1.5, { type: "cat", label: "摸摸貓", verb: "摸" });
        offer(dist(p.x, p.z, SHRINE[0], SHRINE[1]), 1.5, { type: "shrine", label: this.used.shrine ? "土地公（這個時段拜過了）" : "跟土地公拜拜", verb: "拜拜" });
      }
    }
    const changed = best?.label !== this.near?.label;
    this.near = best;
    w.highlight(best?.type === "target" ? best.bin : null);
    if (changed) {
      $("prompt").hidden = !best;
      if (best) { flow($("prompt-text"), best.label, $("prompt")); $("act-label").textContent = best.verb; }
      $("btn-act").classList.toggle("on", !!best);
    }
  }

  use() {
    if (this.dialog) { this.dialogNext(); return; }
    if (this.localOpen) { this.closeLocal(); return; }
    const n = this.near;
    if (!n) { if (this.current) this.toast(this.truck.state === "away" ? "垃圾車還沒來，先留在袋子裡" : "走到投放點旁邊（地上的圈圈）再丟"); return; }
    if (this.hint) this.endHint();
    const act = { pickup: () => this.take(n.id), door: () => this.enterShop(n.shop), exit: () => this.exitShop(), keeper: () => this.talkQuest(n.q), folk: () => this.talkQuest(n.q),
      dage: () => this.talkDage(false), target: () => this.throwTo(n.bin), wait: () => this.waitForTruck(), vending: () => this.vending(), cat: () => this.petCat(), shrine: () => this.pray() }[n.type];
    act?.();
  }

  // ---------- 撿、背包 ----------
  take(id) {
    const pk = this.pickups.get(id);
    if (!pk) return;
    if (this.bag.length >= this.bagMax) {
      const nx = this.rank.next;
      this.toast(`袋子滿了（${this.bagMax} 樣），先去丟一些${nx ? `。升到「${nx.name}」會變 ${nx.bag} 格` : ""}`);
      this.audio.sfx("bad"); restart($("bag-slots"), "full"); return;
    }
    this.pickups.delete(id);
    this.world.removePickup(id);
    this.addToBag(pk.item, pk.src);
    this.world.popAtPlayer(`${pk.item.name}`, "#ffffff");
    this.audio.sfx("pop");
    this.guideDone("pick");
  }
  addToBag(item, src) {
    this.bag.push({ uid: ++this.uid, item, idx: 0, src, state: item.parts.map(() => null), missed: item.parts.map(() => false), asked: item.parts.map(() => false) });
    if (this.bag.length === 1) this.sel = 0;
    this.renderHand(true);
  }
  cycle(step = 1) {
    if (this.bag.length < 2) return;
    this.sel = (this.sel + step + this.bag.length) % this.bag.length;
    this.audio.sfx("click");
    this.renderHand(true);
  }

  // ---------- 丟 ----------
  throwTo(bin) {
    const q = this.current;
    if (!q || this.clockHeld || this.throwing) return;
    const w = this.world;
    if (bin !== "bulky" && this.truck.state !== "parked" && this.truck.state !== "leaving") { this.toast("垃圾車還沒來"); return; }
    if (!w.inReach(bin)) { this.toast("再靠近投放點一點"); return; }
    if (q.part.bin === "local") { this.openLocal(q); return; }
    const e = q.entry, ok = bin === q.part.bin;
    let gain = 0;
    if (ok) {
      this.combo += 1; this.maxCombo = Math.max(this.maxCombo, this.combo);
      gain = (e.missed[q.i] ? 40 : e.asked[q.i] ? 70 : 100) + 20 * (this.rank.combo || 1) * (this.combo - 1);
      if (this.blessed) { gain *= 2; this.blessed = false; }
      this.score += gain;
      if (!e.missed[q.i]) this.correct += 1;
      learn(q.item.id, !e.missed[q.i]);
      this.gainXp(e.missed[q.i] ? XP.retry : e.asked[q.i] ? XP.asked : XP.first);
      this.guideDone("throw");
      if (this.truck.state === "leaving") this.chased = true;
    } else {
      this.combo = 0;
      if (!e.missed[q.i]) { this.wrong += 1; miss(q.item.id); this.results.push({ kind: "wrong", item: q.item, part: q.part, chosen: bin }); }
      e.missed[q.i] = true;
    }
    const combo = this.combo;
    this.throwing = true;
    this.audio.sfx("throw");
    w.throwFx(bin, q.item.emoji, ok, ok ? `+${gain}` : "").then(() => {
      this.throwing = false;
      this.audio.sfx(ok ? "ok" : "bad", combo);
      w.dageReact(ok ? "ok" : "bad");
      if (ok && combo >= 3) w.popAtPlayer(`連擊 ×${combo}`, "#ffffff");
    });
    const right = this.bins[q.part.bin];
    if (ok) {
      this.say(`${pick(PRAISE, this.rng)}${q.part.how}。`, q.part, "ok");
      e.state[q.i] = "ok";
      this.advance(e);
    } else {
      this.say(`${pick(OOPS, this.rng)}「${q.part.part}」不是${this.bins[bin].label}，要${right.where}：${q.part.how}。再丟一次！`, q.part, "bad");
      this.renderHand();
    }
    this.renderScore(ok);
  }

  // 這個部件處理完了：換下一個部件；整樣東西都處理完就從袋子拿掉，算進委託
  advance(e) {
    e.idx += 1;
    if (e.idx >= e.item.parts.length) {
      this.bag.splice(this.bag.indexOf(e), 1);
      this.sel = Math.min(this.sel, Math.max(0, this.bag.length - 1));
      this.cleaned += 1;
      this.questProgress(e.src);
    }
    this.renderHand(true);
    this.renderScore();
  }

  // 依當地規定的東西：不計分，跳出大哥的提醒卡
  openLocal(q) {
    this.localOpen = q;
    this.world.setInput(0, 0);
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
    const seen = new Set(store.get("localSeen", []));
    seen.add(q.item.id);
    store.set("localSeen", [...seen]);
  }
  closeLocal() {
    const q = this.localOpen;
    if (!q) return;
    this.localOpen = null;
    $("local-card").hidden = true;
    this.audio.sfx("click");
    q.entry.state[q.i] = "local";
    this.say("這種沒有全國統一的答案，照當地清潔隊的公告處理，大哥先幫你收著。", null, "think");
    this.advance(q.entry);
  }

  // ---------- 店 ----------
  enterShop(shop) {
    const w = this.world, index = SHOPS.indexOf(shop);
    const fresh = !w.rooms.has(shop.id);
    const room = w.getRoom(shop, index);
    if (fresh) {
      const spots = shuffle(room.userData.spots, this.rng);
      shop.items.forEach((id, i) => this.addPickup(this.data.items[id], room.position.x + spots[i][0], spots[i][1], `shop:${shop.id}`, shop.id));
    }
    this.shopId = shop.id;
    this.visited.add(shop.id);
    this.guideDone("shop");
    this.audio.sfx("doorbell");
    w.setInput(0, 0);
    w.enterRoom(room);
    w.applyTheme(INTERIOR_THEME);
    w.snapCamera();
    document.body.classList.add("in-room");
    $("hud-level-name").textContent = shop.name;
    const q = this.quests.find((s) => s.id === shop.id);
    if (q.state === "new") this.talkQuest(q);
  }
  exitShop() {
    const w = this.world, shop = SHOPS.find((s) => s.id === this.shopId);
    this.shopId = null;
    w.leaveRoom();
    w.applyTheme(this.blend ? this.streetTheme : this.themeId);
    w.setPlayerPos(shop.x, -5.2);
    w.playerState.facing = 0;
    Object.assign(w.freeCam, { yaw: 0.35, pitch: 0.3, lastLook: w.time });   // 出來時鏡頭在馬路這一側，看得到自己和店門口
    w.snapCamera();
    document.body.classList.remove("in-room");
    this.audio.sfx("whoosh");
    $("hud-level-name").textContent = "自由模式";
  }

  // ---------- 委託 ----------
  talkQuest(q) {
    const total = q.items.length;
    const speaker = { who: q.who, mark: (q.kind === "shop" ? q.name : q.who)[0], color: q.color || q.look?.top };
    if (q.state === "done") { this.openDialog({ ...speaker, text: "上次真的謝謝你！巷子乾淨多了。", choices: [{ label: "不客氣！" }] }); return; }
    if (q.state === "new") {
      q.state = "active";
      this.world.setBeaconAt(`q:${q.id}`, null);
      this.renderQuests();
      this.audio.sfx("pop");
    }
    if (q.kind === "shop") {
      const left = [...this.pickups.values()].filter((p) => p.shop === q.id).length;
      this.openDialog({ ...speaker, text: left === total ? q.ask : left ? `還有 ${left} 樣在店裡，麻煩一起帶走～` : `東西都在你那邊了，垃圾車來的時候就拜託你了。（已經丟好 ${q.done} / ${total}）`, choices: [{ label: left ? "好，交給我" : "沒問題" }] }, this.shopKeeperPos());
      return;
    }
    // 里民：直接把東西交給你（袋子裝不下就先給一部分）
    const rest = q.items.slice(q.given);
    if (!rest.length) { this.openDialog({ ...speaker, text: `東西都交給你了，再麻煩你囉。（已經丟好 ${q.done} / ${total}）`, choices: [{ label: "沒問題" }] }, q.obj.position); return; }
    const room = this.bagMax - this.bag.length;
    this.openDialog({
      ...speaker, text: q.given ? "剩下的也可以幫我拿嗎？" : q.ask,
      choices: [{ label: room ? (room >= rest.length ? "好，都給我" : `我先拿 ${room} 樣`) : "袋子滿了，等我一下", run: () => {
        if (!room) return;
        for (const id of rest.slice(0, room)) { this.addToBag(this.data.items[id], `folk:${q.id}`); q.given += 1; }
        this.audio.sfx("pop");
        this.toast(`${q.who}交給你 ${Math.min(room, rest.length)} 樣東西`);
      } }, { label: "等一下再來" }],
    }, q.obj.position);
  }
  shopKeeperPos() { const r = this.world.room; return r ? new THREE.Vector3(r.position.x + r.userData.keeperAt[0], 0, -2.65) : null; }

  questProgress(src) {
    if (!src || src === "street") return;
    const q = this.quests.find((s) => s.id === src.split(":")[1]);
    if (!q || q.state === "done") return;
    q.done += 1;
    if (q.done >= q.items.length) {
      q.state = "done";
      this.score += 300;
      this.gainXp(XP.quest);
      this.audio.sfx("sticker");
      this.toast(`委託完成：${q.name}　+300`);
      const at = q.kind === "shop" ? [q.x, 3.9, -5.5] : [q.x, q.obj.position.y + 2.55, q.z];
      this.world.setBeaconAt(`q:${q.id}`, "✓", "#3ad07a", ...at, 0.9);
      this.world.confetti(this.world.playerState.pos.clone().setY(2.4), 22);
      this.onSticker?.(["helper"]);
      if (this.quests.every((x) => x.state === "done")) {
        this.onSticker?.(["town"]);
        setTimeout(() => !this.finished && this.openDialog({ who: "清潔隊大哥", face: "dage-ok.jpg", text: "整條巷子的委託都做完了！店家、阿嬤、學長都在誇你。巷口里長這個稱號，大哥頒給你。", choices: [{ label: "謝謝大哥！" }] }), 900);
      }
    }
    this.renderQuests();
    this.renderScore(true);
  }

  // ---------- 志工等級 ----------
  gainXp(n) {
    const { before, after } = addXp(n);
    this.xp = after.xp;
    this.xpGained += n;
    this.renderRank(true);
    if (after.index > before.index) this.levelUp(before, after);
  }
  levelUp(before, after) {
    const w = this.world;
    this.audio.sfx("levelup");
    $("toast").classList.remove("show");          // 升級的大字會出現在同一塊地方，先把短訊息收掉
    w.confetti(w.playerState.pos.clone().setY(2.6), 34);
    w.playerReact("ok");
    $("lvup-name").textContent = `Lv.${after.level} ${after.name}`;
    $("lvup-perk").textContent = `袋子 ${before.bag} → ${after.bag} 格${after.perk.includes("，") ? "，" + after.perk.split("，")[1] : ""}`;
    $("levelup").hidden = false;
    restart($("levelup"), "show");
    clearTimeout(this.lvTimer);
    this.lvTimer = setTimeout(() => { $("levelup").hidden = true; }, 3600);
    this.renderHand();
    this.say(`升級了！你現在是「${after.name}」，袋子變成 ${after.bag} 格。${after.next ? "" : "這是最高等級了，大哥以你為榮。"}`, null, "ok");
  }

  // ---------- 新手任務 ----------
  guideLeft() { return GUIDE.filter((g) => !this.guide.has(g.id)); }
  guideDone(id) {
    if (this.guide.has(id)) return;
    const g = GUIDE.find((x) => x.id === id);
    if (g.need) {
      if (this.guideLeft()[0] !== g) return;                 // 要數次數的目標，輪到它才開始算
      this.guideCount += 1;
      if (this.guideCount < g.need) { this.renderGuide(); return; }
    }
    this.guide.add(id);
    store.set("guide", [...this.guide]);
    this.gainXp(XP.guide);
    const left = this.guideLeft();
    this.audio.sfx(left.length ? "xp" : "sticker");
    this.toast(left.length ? `新手任務完成：${g.text}（經驗 +${XP.guide}）` : "新手任務全部完成！接下來自由發揮");
    this.renderGuide(true);
  }
  renderGuide(pop = false) {
    const left = this.guideLeft(), node = $("guide");
    node.hidden = !left.length;
    document.body.classList.toggle("guiding", left.length > 0);
    if (!left.length) return;
    const now = left[0];
    const label = (g) => (g.need && g === now ? `${g.text}（${Math.min(this.guideCount, g.need)}/${g.need}）` : g.text);
    const hint = (g) => (this.coarse ? g.touch : g.key);
    $("guide-step").textContent = `${GUIDE.length - left.length + 1}/${GUIDE.length}`;
    flow($("guide-text"), label(now));
    flow($("guide-hint"), hint(now));
    $("guide-list").replaceChildren(...GUIDE.map((g) => el("li", { class: this.guide.has(g.id) ? "done" : g === now ? "now" : "" },
      [el("span", { text: label(g) }), g === now ? el("small", { text: hint(g) }) : null])));
    if (pop) restart(node, "pop");
  }

  // ---------- 小東西 ----------
  waitForTruck() {
    if (this.truck.state !== "away") return;
    this.truck.t = Math.min(this.truck.t, 3);
    this.toast("你在停靠點等了一下…");
  }
  vending() {
    if (this.used.vending) { this.toast("這個時段買過了，等下一班垃圾車走了再來"); return; }
    if (this.bag.length >= this.bagMax) { this.toast("袋子滿了，拿不下飲料罐"); return; }
    this.used.vending = true;
    this.audio.sfx("clunk");
    this.addToBag(this.data.items["aluminum-can"], "street");
    this.say("咕嚕咕嚕…喝完了。空罐子是你的垃圾了，記得丟對地方。", null, "tip");
  }
  petCat() {
    this.audio.sfx("meow");
    this.world.popText(new THREE.Vector3(CAT[0], 1.9, CAT[1] + 0.2), "喵～", "#ff9dbb", 0.6);
    this.world.playerReact("ok");
    this.onSticker?.(["cat"]);
  }
  pray() {
    if (this.used.shrine) { this.toast("這個時段拜過了"); return; }
    this.used.shrine = true;
    this.blessed = true;
    this.audio.sfx("star");
    this.world.popAtPlayer("保佑分類順利", COLOR.yellow);
    this.toast("土地公保佑：下一次丟對，分數兩倍");
  }

  // ---------- 對話 ----------
  // 走到大哥面前問（或打電話）：手上的東西怎麼丟讀題庫；其他問題送去聊天機器人
  talkDage(phone) {
    this.guideDone("ask");
    const cur = this.current, tr = this.truck;
    const base = { who: phone ? "大哥（電話）" : "清潔隊大哥", face: "dage-ok.jpg" };
    const choices = [];
    if (cur) choices.push({ label: `手上的「${cur.part.part}」要丟哪？`, keep: true, run: () => this.answerPart(base, cur) });
    choices.push({ label: "我想問別的", keep: true, run: () => this.askForm(base) });
    choices.push({ label: "垃圾車什麼時候來？", keep: true, run: () => this.openDialog({ ...base, face: "dage-tip.jpg", text: tr.state === "parked" ? `現在停著，還會停 ${Math.ceil(tr.t)} 秒，要丟快丟。` : tr.state === "away" ? `大概再 ${Math.ceil(tr.t)} 秒到。等不及可以去「垃圾車停靠點」的牌子那邊等。` : tr.state === "leaving" ? "車正要開走，追得上就快丟。追不上就等下一班。" : "正在路上，聽到音樂了嗎？", choices: [{ label: "知道了" }] }, this.dagePos(phone)) });
    choices.push({ label: "沒事，謝謝大哥" });
    this.world.dageReact("wave");
    // 電話裡第一句要跟垃圾車現在的狀況對得上
    const hello = { parked: "喂？我在垃圾車旁邊，車還停著。什麼事？", leaving: "喂？車正要開走了，什麼事快說！", coming: "喂？我是大哥，車快到巷口了。什麼事？" }[tr.state] || "喂？我是大哥，車還在別條巷子。什麼事？";
    this.openDialog({ ...base, text: phone ? hello : "來，找我什麼事？", choices }, this.dagePos(phone));
  }
  dagePos(phone) { return phone || this.shopId ? null : this.world.dage.position; }

  answerPart(base, cur) {
    const it = cur.item;
    if (cur.entry) cur.entry.asked[cur.i] = true;
    this.onAsk?.();
    const rest = it.parts.filter((x, i) => i > cur.i);
    this.openDialog({
      ...base, ...this.talk.partAnswer(it, cur.part),
      choices: [rest.length ? { label: `那「${rest[0].part}」呢？`, keep: true, run: () => this.answerPart(base, { item: it, part: rest[0], i: it.parts.indexOf(rest[0]), entry: cur.entry }) } : null, { label: "懂了，謝謝大哥" }].filter(Boolean),
    }, this.dagePos(base.who.includes("電話")));
  }

  askForm(base) {
    this.openDialog({ ...base, text: "好，你說。", form: (q) => this.askBot(base, q), choices: [{ label: "算了，沒事" }] }, this.dagePos(base.who.includes("電話")));
  }
  // 題庫裡找得到的先直接回答；找不到再連線問聊天機器人（寫在 talk.js）
  askBot(base, question) {
    const pos = this.dagePos(base.who.includes("電話"));
    this.onAsk?.();
    this.talk.ask(base, question, (d) => this.openDialog(d, pos), () => this.askForm(base));
  }
  localAnswer(question) { return this.talk.localAnswer(question); }

  // 開對話框：有對象的位置就把鏡頭轉到兩個人旁邊
  openDialog(d, at = null) {
    const w = this.world;
    w.setInput(0, 0);
    this.keys.clear();
    if (at) { w.startTalk(w.playerState.pos, at); w.playerState.facing = Math.atan2(at.x - w.playerState.pos.x, at.z - w.playerState.pos.z); }
    $("prompt").hidden = true;
    this.near = null;
    this.talk.open(d);
  }
  choose(i) { this.talk.choose(i); }
  dialogNext() { this.talk.next(); }
  closeDialog() { this.talk.close(); }
  submitForm() { this.talk.submitForm(); }
  toggleVoice() { this.talk.toggleVoice(); }

  // ---------- 操作 ----------
  onKey(e, down) {
    if (this.finished) return false;
    const k = e.key.toLowerCase();
    const moveKey = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k);
    if (!down) { if (moveKey) this.keys.delete(k); return moveKey; }
    if (this.dialog) return this.talk.key(k) || moveKey;     // 對話中：W／S、方向鍵是換選項
    if (this.localOpen) { if (k === "e" || k === "enter" || k === " ") this.closeLocal(); return true; }
    if (moveKey) { this.keys.add(k); return true; }
    if (k === "e" || k === "enter") { this.use(); return true; }
    if (k === " ") { if (this.world.jump() !== false) this.audio.sfx("jump"); return true; }
    if (k === "q" || k === "tab") { this.cycle(1); return true; }
    if (k === "t") { this.callDage(); return true; }
    if (/^[0-9]$/.test(k)) { const i = (Number(k) + 9) % 10; if (this.bag[i]) { this.sel = i; this.audio.sfx("click"); this.renderHand(true); } return true; }
    return false;
  }

  // 滑鼠鎖在畫面裡的時候（看不到游標）：移動＝轉視角，左鍵＝E，右鍵＝換手上的東西
  lockedMove(dx, dy) {
    if (this.dialog) { this.talk.nudge(dx); return; }
    if (this.shopId || this.clockHeld) return;
    this.world.lookBy(dx * 0.0026 * this.sens, dy * 0.0019 * this.sens);
  }
  lockedClick(button) {
    if (this.dialog) { this.talk.next(); return; }
    if (button === 2) this.cycle(1); else this.use();
  }
  callDage() {
    if (this.dialog || this.localOpen) return;
    const tr = this.truck;
    const near = !this.shopId && (tr.state === "parked" || tr.state === "leaving") && dist(this.world.playerState.pos.x, this.world.playerState.pos.z, this.world.dage.position.x, this.world.dage.position.z) < 4;
    this.talkDage(!near);
  }

  // 滑鼠／觸控：拖曳＝轉鏡頭；手機左半邊拖曳＝搖桿；點一下地面＝走過去
  pointer(kind, e) {
    const w = this.world;
    if (kind === "down") {
      const touch = e.pointerType !== "mouse";
      const role = touch && e.clientX < window.innerWidth * 0.42 ? "move" : "look";
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: 0, role });
      if (role === "move") this.showJoy(e.clientX, e.clientY, 0, 0);
    } else if (kind === "move") {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx) + Math.abs(dy);
      if (p.role === "look") { if (!this.shopId && !this.clockHeld && p.moved > 6) w.lookBy(dx * 0.0062, dy * 0.004); }
      else {
        const jx = (e.clientX - p.x0) / 52, jy = (e.clientY - p.y0) / 52, m = Math.hypot(jx, jy);
        this.joy.x = m > 1 ? jx / m : jx; this.joy.y = m > 1 ? jy / m : jy; this.joy.run = m > 1.7;
        this.showJoy(p.x0, p.y0, this.joy.x, this.joy.y);
      }
    } else {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      this.pointers.delete(e.pointerId);
      if (p.role === "move") { this.joy.x = 0; this.joy.y = 0; this.joy.run = false; $("joy").hidden = true; return; }
      if (kind === "up" && p.moved < 9 && performance.now() - p.t < 400 && !this.clockHeld) {
        const hit = w.pick(e.clientX, e.clientY);
        if (hit?.type === "target" && this.near?.type === "target") this.use();
        else if (hit?.type === "ground" || hit?.type === "target") { const g = hit.point || w.standPoint(hit.bin); w.walkTo({ x: g.x, z: g.z }); }
      }
    }
  }
  showJoy(x, y, jx, jy) {
    const j = $("joy");
    j.hidden = false;
    j.style.left = `${x}px`; j.style.top = `${y}px`;
    $("joy-knob").style.transform = `translate(${jx * 40}px, ${jy * 40}px)`;
  }
  wheel(e) { if (!this.shopId) this.world.zoomBy(e.deltaY * 0.004); }
  endHint() { this.hint = 0; $("free-help").hidden = true; store.set("freeHint", true); }

  // ---------- 結束今天 ----------
  finish() {
    if (this.finished) return;
    this.finished = true;
    this.closeDialog();
    $("local-card").hidden = true;
    const total = this.correct + this.wrong;
    const accuracy = total ? this.correct / total : 0;
    const questsDone = this.quests.filter((q) => q.state === "done").length;
    const stars = total >= 6 && accuracy >= 0.9 && questsDone >= 3 ? 3 : total >= 4 && accuracy >= 0.7 ? 2 : total >= 2 && accuracy >= 0.4 ? 1 : 0;
    const best = store.get("freeBest", 0);
    store.set("freeBest", Math.max(best, this.score));
    this.stop();
    this.onFinish({ mode: "free", score: this.score, bonus: 0, stars, correct: this.correct, wrong: this.wrong, cleaned: this.cleaned, accuracy, maxCombo: this.maxCombo, results: this.results,
      questsDone, questsTotal: this.quests.length, periods: this.period + 1, newBest: this.score > best && this.score > 0, chaseOk: this.chased ? 1 : 0,
      xpGained: this.xpGained, rank: this.rank });
  }
  // 把自由模式加進場景的東西收乾淨（回選單、重新開始前）
  stop() {
    const w = this.world;
    this.talk.close();
    this.talk.onClosed = null;
    clearTimeout(this.lvTimer);
    $("levelup").hidden = true;
    for (const o of this.props) o.parent?.remove(o);
    this.props = [];
    w.setInput(0, 0);
    w.endTalk();
    w.setFree(false);
    w.setBeacon(false);
    w.setHeld(null);
    this.audio.stopMusic();
    this.audio.setTempo(1);
    document.body.classList.remove("in-room", "guiding");
    for (const id of ["prompt", "joy", "free-help", "guide"]) $(id).hidden = true;
    $("local-card").hidden = true;
    $("hud-timer").classList.remove("urgent");
  }

  // ---------- 畫面 ----------
  sourceText(part) { return this.talk.sourceText(part); }

  say(text, part, mood) {
    sayBubble({ text, part, mood, src: part ? this.sourceText(part) : "", item: itemOfPart(this.data, part) });
  }
  toast(text) {
    const t = $("toast");
    flow(t, text);
    t.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  renderPeriod() {
    $("hud-level-num").textContent = PERIOD_CHAR[this.themeId];
    $("hud-theme").textContent = THEMES[this.themeId].clock;
  }
  renderHand(pop = false) {
    const q = this.current;
    $("hand-count").textContent = `袋子 ${this.bag.length} / ${this.bagMax}`;
    this.renderSlots();
    if (!q) {
      $("hand-emoji").textContent = "👝";
      $("hand-name").textContent = "袋子是空的";
      $("hand-parts").replaceChildren();
      $("hand-tip").textContent = "";
      $("hand-next").textContent = "走到發亮的東西旁邊，按 E 撿起來";
      this.world.setHeld(null);
      return;
    }
    if (pop) restart($("hand-emoji"), "pop");
    $("hand-emoji").textContent = q.item.emoji;
    $("hand-name").textContent = q.item.name;
    const e = q.entry;
    $("hand-parts").replaceChildren(...q.item.parts.map((p, i) => {
      const st = e.state[i];
      const cls = st === "ok" ? "done" : st === "local" ? "local" : i === e.idx ? "now" : "";
      return el("span", { class: `chip ${cls}`, text: p.part + (st === "ok" ? " ✓" : st === "local" ? " ？" : "") });
    }));
    $("hand-tip").textContent = q.item.parts.length > 1 ? `拆成 ${q.item.parts.length} 個部分，一個一個丟` : "";
    $("hand-next").textContent = this.bag.length > 1 ? "按 Q 或數字鍵換手上要丟的那一樣" : "";
    this.world.setHeld(q.item.emoji);
  }
  // 袋子的格子：裝了什麼、哪一格是手上那樣、下一級會多開哪幾格
  renderSlots() {
    const max = this.bagMax, next = this.rank.next;
    const slots = [];
    for (let i = 0; i < max; i++) {
      const b = this.bag[i];
      slots.push(el("button", { class: `slot ${b ? "full" : ""} ${b && i === this.sel ? "sel" : ""}`, type: "button", title: b ? b.item.name : "空的", text: b ? b.item.emoji : "",
        onclick: () => { if (b) { this.sel = i; this.audio.sfx("click"); this.renderHand(true); } } }));
    }
    if (next) for (let i = max; i < Math.min(next.bag, max + 2); i++) slots.push(el("span", { class: "slot locked", title: `升到「${next.name}」開放`, text: "🔒" }));
    $("bag-slots").replaceChildren(...slots);
  }
  renderRank(bump = false) {
    const r = this.rank;
    $("rank-name").textContent = `Lv.${r.level} ${r.name}`;
    $("xp-bar").style.width = `${Math.round(r.ratio * 100)}%`;
    $("xp-text").textContent = r.next ? `${r.into} / ${r.span}` : "最高等級";
    if (bump) restart($("rank"), "bump");
  }
  renderScore(bump = false) {
    $("hud-score").textContent = this.score.toLocaleString();
    if (bump) restart($("hud-score"), "bump");
    $("hud-combo").textContent = this.combo > 1 ? `連擊 ×${this.combo}` : `清掉 ${this.cleaned} 樣`;
    $("hud-combo").classList.toggle("hot", this.combo > 1);
  }
  renderQuests() {
    const done = this.quests.filter((q) => q.state === "done").length;
    $("quest-count").textContent = `${done} / ${this.quests.length}`;
    const active = this.quests.filter((q) => q.state === "active");
    $("quest-list").replaceChildren(...(active.length ? active.slice(0, 5).map((q) => el("li", {}, [el("span", { text: q.name }), el("b", { text: `${q.done}/${q.items.length}` })]))
      : [el("li", { class: "muted", text: done ? "去找還有驚嘆號的店家" : "店門口有驚嘆號的可以進去" })]));
  }
  renderTimer() {
    const tr = this.truck, bar = $("hud-bar");
    const set = (phase, secs, ratio, cls = "") => { $("hud-phase").textContent = phase; $("hud-time").textContent = formatTime(secs); bar.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`; bar.className = cls; };
    if (this.clockHeld) $("hud-phase").textContent = "講話中・時間暫停";
    else if (tr.state === "away") set("下一班垃圾車", tr.t, 1 - tr.t / T_AWAY, "wait");
    else if (tr.state === "coming") set("垃圾車來了…", this.stopTime, 1);
    else if (tr.state === "parked") set("垃圾車停車中", tr.t, tr.t / this.stopTime, tr.t < 10 ? "warn" : "");
    else set("車開走了，快追！", tr.t, tr.t / T_LEAVE, "leave");
    $("hud-timer").classList.toggle("urgent", !this.clockHeld && ((tr.state === "parked" && tr.t < 10) || tr.state === "leaving"));
  }
  // 小地圖：整條巷子壓成一條線，看得到自己、垃圾車、地上的垃圾、還有委託的店
  renderMap() {
    const c = $("minimap"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    const X = (x) => 14 + ((Math.max(-47, Math.min(47, x)) + 47) / 94) * (W - 28);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(23,50,77,.16)"; ctx.beginPath(); ctx.roundRect(8, H / 2 - 5, W - 16, 10, 5); ctx.fill();
    for (const q of this.quests) {
      ctx.fillStyle = q.state === "done" ? "#3ad07a" : q.state === "active" ? COLOR.yellow : "#ffffff";
      ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(X(q.x) - 5, q.kind === "shop" || q.z < 0 ? 3 : H - 13, 10, 10, 3); ctx.fill(); ctx.stroke();
    }
    for (const p of this.pickups.values()) if (!p.shop) { ctx.fillStyle = "#e08a1e"; ctx.beginPath(); ctx.arc(X(p.x), p.z < 0 ? H / 2 - 3 : H / 2 + 3, 2.6, 0, 7); ctx.fill(); }
    const tr = this.truck;
    if (tr.state !== "away") { ctx.fillStyle = COLOR.yellow; ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(X(tr.x - 11) , H / 2 - 5, Math.max(10, X(tr.x + 4.5) - X(tr.x - 11)), 10, 3); ctx.fill(); ctx.stroke(); }
    const px = this.shopId ? SHOPS.find((s) => s.id === this.shopId).x : this.world.playerState.pos.x;
    ctx.fillStyle = COLOR.coral; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(X(px), H / 2, 6, 0, 7); ctx.fill(); ctx.stroke();
  }

  // ---------- 測試用 ----------
  answer() { return this.current?.part.bin || null; }
  teleport(x, z) { this.world.setPlayerPos(x, z); this.world.snapCamera(); this.tickNear(); }
  state() {
    const p = this.world.playerState.pos;
    return { mode: "free", truck: this.truck.state, truckT: this.truck.t, period: this.period, theme: this.themeId, bag: this.bag.map((b) => `${b.item.id}#${b.idx}`), sel: this.sel, score: this.score, combo: this.combo,
      correct: this.correct, wrong: this.wrong, cleaned: this.cleaned, pickups: [...this.pickups.values()].map((k) => ({ id: k.id, item: k.item.id, x: k.x, z: k.z, shop: k.shop })),
      near: this.near && { type: this.near.type, label: this.near.label }, dialog: this.dialog && { who: this.dialog.who, text: this.dialog.text, choices: (this.dialog.choices || []).map((c) => c.label) },
      localOpen: !!this.localOpen, shop: this.shopId, xp: this.xp, level: this.rank.level, bagMax: this.bagMax, guide: [...this.guide], guideCount: this.guideCount, quests: this.quests.map((q) => ({ id: q.id, state: q.state, done: q.done })), player: { x: p.x, z: p.z }, finished: this.finished,
      current: this.current ? { item: this.current.item.id, part: this.current.part.part, bin: this.current.part.bin } : null };
  }
}
