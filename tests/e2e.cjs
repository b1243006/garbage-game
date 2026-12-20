// 自動測試：用無頭瀏覽器真的把每一關玩一遍，檢查分數、星星、結算是不是跟預期一樣，順便截圖。
//
// 需要 Node.js 和 Playwright：
//   npm install playwright && npx playwright install chromium
//   node tests/e2e.cjs
// 結果寫在 tests/report.md，截圖放在 tests/shots/。
//
// 遊戲有「手動時鐘」模式（網址加 ?manual=1），測試用 window.__game.step(秒) 讓時間往前走，
// 所以不用真的等 60 秒，也不會因為電腦快慢而有不同結果。
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");

const ROOT = path.resolve(__dirname, "..");
const SHOTS = path.join(__dirname, "shots");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".txt": "text/plain", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const WRONG = { trash: "recycle", recycle: "trash", food: "trash", special: "trash", bulky: "trash" };
// 每一關應該換成哪一種天色（跟 js/themes.js 的 LEVEL_THEME 一樣；改了那邊這裡也要改）
const THEME = { weekday: "dusk", "drink-party": "bluehour", "after-typhoon": "overcast", "new-year-cleaning": "festive",
  "finals-week": "night", "hotpot-night": "rain", "moving-out": "noon" };
const PHONE = { width: 390, height: 844 };
const yn = (v) => (v ? "是" : "否");
const PHONE_WIDE = { width: 844, height: 390 };
const BIG = { width: 1920, height: 1080 };
const DRAW_BUDGET = 600; // 一個畫面最多畫幾次（太多手機會卡）

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    const file = path.join(ROOT, url === "/" ? "index.html" : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    const type = TYPES[path.extname(file)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": /^(text|application\/json)/.test(type) ? type + "; charset=utf-8" : type });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function open(browser, base, query, size = { width: 1280, height: 720 }, touch = false) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  await page.goto(`${base}/index.html?manual=1&mute=1&${query}`);
  await page.waitForFunction(() => window.__ready === true);
  page.done = async () => { const e = page.errors; await ctx.close(); return e; };
  return page;
}

const step = (page, s) => page.evaluate((x) => window.__game.step(x), s);
const state = (page) => page.evaluate(() => window.__game.state());
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.jpg`), type: "jpeg", quality: 80 });
// 版面測試每一種尺寸、每一個狀態都會量，但截圖只留有代表性的幾張：這個 repo 是用 GitHub 網頁上傳的，一次最多 100 個檔。
// 要每一種都留下來看：SHOTS=all node tests/e2e.cjs
const LAYOUT_SHOTS = new Set(["play-desktop", "play-desktop-big", "play-phone", "play-phone-small", "play-phone-wide", "free-desktop", "free-phone", "free-phone-wide", "free-busy-phone-tiny"]);
const layoutShot = (page, name) => (process.env.SHOTS === "all" || LAYOUT_SHOTS.has(name) ? shot(page, name) : null);
const drawCalls = (page) => page.evaluate(() => { const w = window.__game.world; w.render(); return w.renderer.info.render.calls; });

async function playLevel(browser, base, level, mode, shotName) {
  const page = await open(browser, base, `seed=3&level=${level}`);
  await step(page, 4.4); // 垃圾車開進來
  const theme = (await state(page)).theme;
  const calls = await drawCalls(page);
  if (mode === "chase") { const s0 = await state(page); await step(page, s0.stopLeft + 0.4); }
  let throws = 0;
  const info = { twist: "", picks: 0, bonus: 0, creep: 0, leaveAfter: null };   // 每一關「今天的狀況」有沒有真的發生
  let stopX0 = null;
  const bonusSeen = new Set();
  for (let guard = 0; guard < 120; guard++) {
    const st = await state(page);
    info.twist = st.twist;
    info.picks = Math.max(info.picks, st.picked);
    if (st.phase === "stop") { if (stopX0 === null) stopX0 = st.truckX; info.creep = st.truckX - stopX0; }
    if (st.phase === "leave" && info.leaveAfter === null) info.leaveAfter = throws;
    if (st.finished) break;
    if (st.localOpen) { await page.evaluate(() => window.__game.closeLocal()); continue; }
    if (mode === "idle") { await step(page, 5); continue; }
    if (st.needPick) {   // 風吹滿地：手上沒東西，先走去撿最近的
      await page.evaluate(() => window.__game.goPick());
      await step(page, 1);
      continue;
    }
    if (!st.current) { await step(page, 0.5); continue; }
    if (st.current.bonus) bonusSeen.add(`${st.current.item}#${st.current.part}`);
    info.bonus = bonusSeen.size;
    const bin = mode === "wrong" ? WRONG[st.current.bin] : st.current.bin;
    await page.evaluate((b) => window.__game.throwTo(b), bin);
    await step(page, 2.2);
    throws += 1;
    if (shotName && throws === 3) await shot(page, `${shotName}-play`);
  }
  await step(page, 2.5);
  await page.waitForFunction(() => window.__game.summary, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const sum = await page.evaluate(() => {
    const s = window.__game.summary;
    return s && { reason: s.reason, score: s.score, stars: s.stars, correct: s.correct, wrong: s.wrong, missed: s.missed, total: s.scoredTotal, chaseOk: s.chaseOk, maxCombo: s.maxCombo, quick: s.quick, strikes: s.strikes };
  });
  if (shotName) { await page.waitForTimeout(2200); await shot(page, `${shotName}-result`); }
  // 貼紙簿：結算後有幾張貼紙亮起來
  await page.evaluate(() => window.__game.showScreen("stickers"));
  const stickers = await page.evaluate(() => document.querySelectorAll("#sticker-grid .sticker:not(.locked)").length);
  if (shotName) { await step(page, 0.3); await shot(page, "stickers"); }
  return { sum, theme, calls, stickers, info, errors: await page.done() };
}

async function playSpot(browser, base) {
  const page = await open(browser, base, "seed=11&mode=spot");
  await step(page, 1.5);
  await shot(page, "spot-play");
  const cards = await page.evaluate(() => window.__game.ctrl.cards.map((c, i) => ({ i, wrong: c.wrong })));
  const wrong = cards.filter((c) => c.wrong);
  const right = cards.filter((c) => !c.wrong);
  await page.evaluate((i) => window.__game.mark(i), right[0].i); // 故意點錯一張
  for (const c of wrong) await page.evaluate((i) => window.__game.mark(i), c.i);
  await step(page, 2);
  await page.waitForFunction(() => window.__game.summary, null, { timeout: 15000 });
  await page.waitForTimeout(2400);
  const sum = await page.evaluate(() => { const s = window.__game.summary; return { found: s.found, total: s.totalWrong, fp: s.falsePositive, stars: s.stars }; });
  await shot(page, "spot-result");
  return { sum, errors: await page.done() };
}

// 新手教學：出現時時間要停住，按完三步才開始倒數
async function tutorial(browser, base) {
  const page = await open(browser, base, "seed=3&level=weekday&tutorial=1", BIG); // 用大螢幕測：介面會放大，框要跟著對準
  await step(page, 4.4);
  const opened = await page.evaluate(() => window.__game.coachOpen());
  await page.waitForTimeout(400);
  const off = await page.evaluate(() => {
    const a = document.getElementById("coach-hole").getBoundingClientRect(), b = document.getElementById("hand").getBoundingClientRect();
    return Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.right - b.right), Math.abs(a.bottom - b.bottom));
  });
  const aligned = off <= 16;
  const before = (await state(page)).stopLeft;
  await shot(page, "tutorial");
  await step(page, 3);
  const held = Math.abs((await state(page)).stopLeft - before) < 0.01;
  await page.evaluate((b) => window.__game.throwTo(b), "trash"); // 教學中按了也不能丟
  await step(page, 1.5);
  const blocked = (await state(page)).idx === 0;
  let steps = 0;
  while (steps < 10 && await page.evaluate(() => window.__game.coachOpen())) { await page.evaluate(() => window.__game.coachNext()); await step(page, 0.2); steps += 1; }
  const t1 = (await state(page)).stopLeft;
  await step(page, 2);
  const runs = t1 - (await state(page)).stopLeft > 1.5;
  return { opened, held, blocked, steps, runs, aligned, errors: await page.done() };
}

// 介面有沒有互相蓋到：把幾個主要區塊的位置量出來，兩兩檢查有沒有重疊、有沒有跑出畫面
async function layout(browser, base, size, touch, name) {
  const page = await open(browser, base, "seed=3&level=drink-party", size, touch);
  await step(page, 4.4);
  await page.evaluate((b) => window.__game.throwTo(b), "recycle"); // 丟一次，讓大哥的說明變成最長的那種
  await step(page, 2.2);
  await page.waitForTimeout(300);
  await layoutShot(page, `play-${name}`);
  const boxes = await page.evaluate(() => ["hud-timer", "hud-right", "hand", "targets", "say", "chat-fab"].map((id) => {
    const e = document.getElementById(id); const r = e.getBoundingClientRect();
    return { id, x: r.left, y: r.top, r: r.right, b: r.bottom, shown: r.width > 0 && getComputedStyle(e).visibility !== "hidden" };
  }).filter((b) => b.shown));
  const bad = [];
  for (const a of boxes) {
    if (a.x < -1 || a.y < -1 || a.r > size.width + 1 || a.b > size.height + 1) bad.push(`${a.id} 超出畫面`);
    for (const b of boxes) if (a.id < b.id && a.x < b.r - 2 && b.x < a.r - 2 && a.y < b.b - 2 && b.y < a.b - 2) bad.push(`${a.id} 蓋到 ${b.id}`);
  }
  return { bad, errors: await page.done() };
}

// 自由模式：照一個人實際會做的順序玩一輪（撿、進店、丟錯、問大哥、丟對、等天色變、結束）
async function freeRun(browser, base) {
  const page = await open(browser, base, "seed=7&mode=free");
  const S = () => page.evaluate(() => window.__game.free.state());
  const go = (x, z) => page.evaluate(([a, b]) => window.__game.free.teleport(a, b), [x, z]);
  const use = async (t = 0.3) => { await page.evaluate(() => window.__game.free.use()); await step(page, t); };
  const o = {};
  await step(page, 0.5);
  await page.evaluate(() => window.__game.free.endHint());
  o.bagStart = (await S()).bagMax;
  // 1. 撿地上的垃圾
  let s = await S();
  const street0 = s.pickups.filter((k) => !k.shop).length;
  const first = s.pickups.find((k) => !k.shop);
  await go(first.x - 1, first.z + 0.3); await step(page, 0.2);
  o.promptPickup = (await S()).near?.type === "pickup";
  await shot(page, "free-street");
  await use();
  s = await S();
  o.picked = s.bag.length === 1 && s.pickups.filter((k) => !k.shop).length === street0 - 1;
  // 2. 進飲料店：店長交代委託，把店裡四樣東西撿起來，再走出來
  await go(0, -5.5); await step(page, 0.2);
  o.promptDoor = (await S()).near?.type === "door";
  await use(0.5);
  s = await S();
  o.inShop = s.shop === "drinks" && !!s.dialog && s.quests.find((q) => q.id === "drinks").state === "active";
  await page.evaluate(() => window.__game.free.choose(0)); await step(page, 0.4);
  await shot(page, "free-shop");
  for (let i = 0; i < 6; i++) {
    s = await S();
    const k = s.pickups.find((q) => q.shop === "drinks");
    if (!k) break;
    await go(k.x + 0.5, k.z + 0.5); await step(page, 0.2); await use();
  }
  s = await S();
  o.shopItems = s.bag.length === 5;
  await page.evaluate(() => { const g = window.__game, r = g.world.room; g.free.teleport(r.position.x + r.userData.door[0], r.userData.door[1] - 0.2); }); await step(page, 0.2);
  await use(0.5);
  o.backOnStreet = (await S()).shop === null;
  // 3. 垃圾車來了
  await page.evaluate(() => { window.__game.free.truck.t = 0.1; }); await step(page, 10.5);
  s = await S();
  o.truckParked = s.truck === "parked";
  o.calls = await drawCalls(page);
  // 4. 先走到大哥面前問手上這一樣：回答要講到題庫裡正確的投放點
  await page.evaluate(() => { const g = window.__game, d = g.world.dage.position; g.free.teleport(d.x + 0.4, d.z + 1.6); }); await step(page, 0.2);
  await page.evaluate(() => window.__game.free.callDage()); await step(page, 0.6);      // 按 T：人在旁邊就是當面問，不在旁邊才是打電話
  o.faceToFace = (await S()).dialog?.who === "清潔隊大哥";
  await page.evaluate(() => window.__game.free.choose(0)); await step(page, 0.5);
  s = await S();
  const label = await page.evaluate((bin) => (bin === "local" ? "規定不一樣" : window.__game.data.bins.find((b) => b.id === bin).label), s.current.bin);
  o.askAnswer = !!s.dialog && s.dialog.text.includes(label);
  await page.waitForTimeout(300);
  await shot(page, "free-ask");
  await page.evaluate(() => { const f = window.__game.free; f.choose(f.dialog.choices.length - 1); }); await step(page, 0.3);
  // 5. 故意丟錯一次：東西還在袋子裡，可以重丟
  s = await S();
  let scoreBefore = s.score;
  if (s.current.bin !== "local") {
    await page.evaluate((b) => { const g = window.__game, sp = g.world.standPoint(b); g.free.teleport(sp.x, sp.z); }, WRONG[s.current.bin]); await step(page, 0.2);
    await use(1.2);
    s = await S();
    o.wrongKept = s.wrong === 1 && s.bag.length === 5 && s.score === scoreBefore;
  } else o.wrongKept = true;
  // 6. 全部丟到對的地方
  for (let i = 0; i < 30; i++) {
    s = await S();
    if (!s.current) break;
    if (s.localOpen) { await page.evaluate(() => window.__game.free.closeLocal()); await step(page, 0.3); continue; }
    const bin = s.current.bin === "local" ? "trash" : s.current.bin;
    await page.evaluate((b) => { const g = window.__game, sp = g.world.standPoint(b); g.free.teleport(sp.x, sp.z); }, bin); await step(page, 0.2);
    if (i === 2) await shot(page, "free-truck");
    await use(1.2);
    // 升級的橫幅只出現三秒多，丟到一半升級的話要當下看
    if (!o.banner) o.banner = await page.evaluate(() => !document.getElementById("levelup").hidden);
  }
  s = await S();
  o.levelUp = { level: s.level, bagMax: s.bagMax, xp: s.xp, banner: !!o.banner };
  o.allThrown = s.bag.length === 0 && s.cleaned === 5 && s.score > 0;
  o.questDone = s.quests.find((q) => q.id === "drinks").state === "done";
  o.score = s.score;
  // 7. 垃圾車開走後換下一個時段，地上出現新的垃圾
  const streetBefore = s.pickups.filter((k) => !k.shop).length;
  await step(page, s.truckT + 13);
  s = await S();
  o.nextPeriod = s.truck === "away" && s.theme === "bluehour" && s.pickups.filter((k) => !k.shop).length > streetBefore;
  await step(page, 9);
  await page.evaluate(() => { const g = window.__game; g.free.teleport(-20, 6.5); Object.assign(g.world.freeCam, { yaw: -Math.PI / 2, pitch: 0.26, dist: 8 }); }); await step(page, 0.2);
  await shot(page, "free-night");
  // 袋子的格子數跟著等級走：再撿到滿，多的那一樣撿不起來
  s = await S();
  for (let i = 0; i < 9; i++) {
    const k = (await S()).pickups.find((q) => !q.shop);
    if (!k) break;
    await go(k.x - 0.6, k.z + 0.3); await step(page, 0.15); await use(0.15);
  }
  s = await S();
  o.bagCap = { held: s.bag.length, max: s.bagMax, left: s.pickups.filter((q) => !q.shop).length };
  // 8. 結束今天：出現結算，場景回到原本的樣子
  await page.evaluate(() => window.__game.free.finish());
  await page.waitForFunction(() => window.__game.screen === "screen-result", null, { timeout: 8000 });
  o.ended = await page.evaluate(() => window.__game.summary.mode === "free" && !window.__game.world.freeOn && !window.__game.world.nearRow.visible);
  await page.waitForTimeout(1500);
  await shot(page, "free-result");
  // 等級存在瀏覽器裡：重新開網頁，首頁的按鈕下面要寫著現在的等級
  await page.goto(`${base}/index.html?manual=1&mute=1`);
  await page.waitForFunction(() => window.__ready === true);
  o.rankLine = await page.evaluate(() => { const n = document.getElementById("free-rank"); return n.hidden ? "" : n.textContent; });
  return { o, errors: await page.done() };
}

// 自由模式的版面：站在一樣垃圾旁邊（會跳出「按 E 撿起」），量各塊介面有沒有互相蓋到
// 量自由模式各塊介面有沒有互相蓋到。兩個狀態都量：
//   平常   ＝ 剛開始，站在一樣垃圾旁邊（有「撿起」的提示）
//   最擠   ＝ 新手任務還在、垃圾車停著、剛丟錯一樣（大哥的話最長、有出處）、畫面上還有一則短訊息、站在投放點旁邊（有「丟進」的提示）
async function freeLayout(browser, base, size, touch, name) {
  const page = await open(browser, base, "seed=7&mode=free", size, touch);
  const S = () => page.evaluate(() => window.__game.free.state());
  const measure = () => page.evaluate(([W, H]) => {
    const ids = ["hud-level", "hud-timer", "hud-right", "hand", "say", "guide", "quests", "chat-fab", "prompt", "btn-act", "btn-swap", "toast", "free-help"];
    const boxes = ids.map((id) => {
      const e = document.getElementById(id); const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      const shown = r.width > 0 && cs.visibility !== "hidden" && cs.display !== "none" && (id !== "toast" || e.classList.contains("show"));
      // 手機上「等級和委託」是一排小標籤，外框是整排寬：改量裡面每一個標籤
      const parts = id === "quests" && cs.display === "flex" ? [...e.querySelectorAll(".rank, .quest-head, #quest-list li:not(.muted)")].map((c) => c.getBoundingClientRect()) : [r];
      return parts.map((q) => ({ id, x: q.left, y: q.top, r: q.right, b: q.bottom, shown: shown && q.width > 0 }));
    }).flat().filter((b) => b.shown);
    const bad = [];
    for (const a of boxes) {
      if (a.x < -1 || a.y < -1 || a.r > W + 1 || a.b > H + 1) bad.push(`${a.id} 超出畫面`);
      for (const b of boxes) if (a.id < b.id && a.x < b.r - 2 && b.x < a.r - 2 && a.y < b.b - 2 && b.y < a.b - 2) bad.push(`${a.id} 蓋到 ${b.id}`);
    }
    return [...new Set(bad)];
  }, [size.width, size.height]);
  await step(page, 0.4);
  // 剛開始：第一次玩會有一張「怎麼操作」的卡片，站在東西旁邊還會同時有提示。這張卡不能蓋到別的東西
  await page.evaluate(() => { const f = window.__game.free; const k = f.state().pickups.find((q) => !q.shop); f.teleport(k.x - 0.6, k.z + 0.3); });
  await step(page, 0.3);
  await page.waitForTimeout(350);
  const first = await page.evaluate(() => ({ help: !document.getElementById("free-help").hidden, prompt: !document.getElementById("prompt").hidden }));
  const bad = (await measure()).map((x) => `剛開始：${x}`);
  if (!(first.help && first.prompt)) bad.push(`剛開始：沒有擺出要量的狀態 ${JSON.stringify(first)}`);
  await page.evaluate(() => { const f = window.__game.free; f.endHint(); const k = f.state().pickups.find((q) => !q.shop); f.teleport(k.x - 1, k.z + 0.3); });
  await step(page, 0.3);
  await page.waitForTimeout(300);
  await layoutShot(page, `free-${name}`);
  bad.push(...(await measure()).map((x) => `平常：${x}`));
  // 新手任務不管哪一種版面，都要看得到「現在要做的那一個」寫了什麼（電腦是清單裡框起來那一項，手機是那一條上的字）
  const goal = await page.evaluate(() => {
    const seen = (e) => { if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 30 && r.height > 8 && cs.visibility !== "hidden" && cs.display !== "none" && e.textContent.trim().length > 3 && [...e.querySelectorAll("*")].every((c) => getComputedStyle(c).display !== "none" || c.id === "guide-hint"); };
    return seen(document.querySelector("#guide-list li.now span")) || seen(document.getElementById("guide-text"));
  });
  if (!goal) bad.push("平常：新手任務看不到現在的目標");
  // 最擠的時候
  for (let i = 0; i < 3; i++) { const k = (await S()).pickups.find((q) => !q.shop); await page.evaluate((k) => window.__game.free.teleport(k.x - 0.6, k.z + 0.3), k); await step(page, 0.15); await page.evaluate(() => window.__game.free.use()); await step(page, 0.2); }
  await page.evaluate(() => { window.__game.free.truck.t = 0.1; }); await step(page, 10.5);
  let s = await S();
  for (let i = 0; i < 5 && s.current && s.current.bin === "local"; i++) { await page.evaluate(() => window.__game.free.cycle(1)); s = await S(); }
  const wrong = { trash: "bulky", recycle: "trash", food: "trash", special: "trash", bulky: "trash" }[s.current.bin];
  await page.evaluate((x) => { const g = window.__game, sp = g.world.standPoint(x); g.free.teleport(sp.x, sp.z); }, wrong); await step(page, 0.2);
  await page.evaluate(() => window.__game.free.use()); await step(page, 1.4);
  await page.evaluate(() => window.__game.free.toast("袋子滿了（5 樣），先去丟一些。升到「巷口幫手」會變 6 格"));
  await page.waitForTimeout(400);
  await layoutShot(page, `free-busy-${name}`);
  const state = await page.evaluate(() => ({ guide: !document.getElementById("guide").hidden, bad: document.getElementById("say").classList.contains("bad"), prompt: !document.getElementById("prompt").hidden, toast: document.getElementById("toast").classList.contains("show") }));
  if (!(state.guide && state.bad && state.prompt && state.toast)) bad.push(`最擠：沒有擺出要量的狀態 ${JSON.stringify(state)}`);
  bad.push(...(await measure()).map((x) => `最擠：${x}`));
  return { bad, errors: await page.done() };
}

// 首頁的「問大哥」：選東西問、考考我、常見錯誤、打字問，答案都要跟題庫一致
async function deskRun(browser, base, data) {
  const page = await open(browser, base, "seed=7&mode=desk");
  const S = () => page.evaluate(() => window.__game.state());
  const pickChoice = (i) => page.evaluate((k) => window.__game.talk.choose(k), i);
  const bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
  const o = {};
  await page.waitForTimeout(600); await step(page, 3);
  let s = await S();
  o.menu = s.mode === "desk" && s.dialog.choices.length >= 5;
  await page.waitForTimeout(300); await shot(page, "desk-menu");
  // 1. 選一樣東西問
  await pickChoice(0); await step(page, 0.5);
  o.pickerCount = await page.evaluate(() => document.querySelectorAll("#picker-grid button").length);
  await page.waitForTimeout(300); await shot(page, "desk-picker");
  await page.fill("#picker-search", "行動電源");
  await page.click("#picker-grid button"); await step(page, 0.5);
  s = await S();
  const pb = data.items["power-bank"].parts[0];
  o.itemAnswer = s.dialog.text.includes(bins[pb.bin].label) && s.dialog.quote.includes(pb.quotes[0]) && s.dialog.src.startsWith("出處：");
  // 2. 考考我：五題都照題庫答
  await page.evaluate(() => window.__game.desk.menu()); await pickChoice(1); await step(page, 0.5);
  await page.waitForTimeout(700); await shot(page, "desk-quiz");
  const order = ["trash", "recycle", "food", "special", "bulky"];
  let asked = 0;
  for (let i = 0; i < 5; i++) {
    s = await S();
    if (!s.quiz || s.quiz.answer === null) break;
    asked += 1;
    await pickChoice(order.indexOf(s.quiz.answer)); await step(page, 0.3);
    await pickChoice(0); await step(page, 0.3);
  }
  s = await S();
  o.quiz = { asked, right: s.quiz?.right, sticker: await page.evaluate(() => JSON.parse(localStorage.getItem("gg:stickers") || "[]").includes("quiz")), xp: await page.evaluate(() => Number(JSON.parse(localStorage.getItem("gg:xp") || "0"))) };
  // 答錯一題：要講出正確的投放點
  await pickChoice(0); await step(page, 0.3);
  s = await S();
  const wrongBin = order.find((b) => b !== s.quiz.answer), rightLabel = bins[s.quiz.answer].where;
  await pickChoice(order.indexOf(wrongBin)); await step(page, 0.3);
  s = await S();
  o.quizWrong = s.quiz.right === 0 && s.dialog.text.includes(rightLabel) && s.dialog.src.startsWith("出處：");
  // 3. 常見錯誤
  await page.evaluate(() => window.__game.desk.menu()); await pickChoice(2); await step(page, 0.3);
  s = await S();
  o.mistake = s.dialog.src.startsWith("出處：") && s.dialog.quote.length > 4;
  // 4. 打字問：題庫有的直接回答
  await page.evaluate(() => window.__game.desk.menu()); await pickChoice(3); await step(page, 0.3);
  await page.fill("#dlg-input", "珍奶要怎麼丟"); await page.press("#dlg-input", "Enter"); await step(page, 0.3);
  s = await S();
  o.typed = s.dialog.text.includes(data.items["bubble-tea"].name) && s.dialog.src.startsWith("出處：");
  // 5. Esc 先回選單，再按一次回首頁
  await page.keyboard.press("Escape"); await step(page, 0.3);
  s = await S();
  o.escMenu = s.mode === "desk" && s.dialog.choices.length >= 5;
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__game.screen === "screen-title", null, { timeout: 8000 });
  o.back = await page.evaluate(() => document.getElementById("dialog").hidden && !document.body.classList.contains("desk") && window.__game.world.player.visible);
  return { o, errors: await page.done() };
}

async function deskLayout(browser, base, size, touch, name) {
  const page = await open(browser, base, "seed=7&mode=desk", size, touch);
  await page.waitForTimeout(600); await step(page, 2);
  await page.evaluate(() => window.__game.talk.choose(0)); await step(page, 0.3);
  await page.waitForTimeout(350);
  await shot(page, `desk-${name}`);
  const boxes = await page.evaluate(() => ["desk-bar", "picker", "dialog"].map((id) => {
    const e = document.getElementById(id); const r = e.getBoundingClientRect();
    return { id, x: r.left, y: r.top, r: r.right, b: r.bottom, shown: r.width > 0 };
  }).filter((b) => b.shown));
  const bad = [];
  for (const a of boxes) {
    if (a.x < -1 || a.y < -1 || a.r > size.width + 1 || a.b > size.height + 1) bad.push(`${a.id} 超出畫面`);
    for (const b of boxes) if (a.id < b.id && !(a.id === "desk-bar" && b.id === "picker" && touch) && a.x < b.r - 2 && b.x < a.r - 2 && a.y < b.b - 2 && b.y < a.b - 2) bad.push(`${a.id} 蓋到 ${b.id}`);
  }
  if (boxes.length < 3) bad.push("有東西沒顯示");
  return { bad, errors: await page.done() };
}

// 關卡裡按「問大哥」：時間要停住，回答照題庫，問過再丟分數比較少
async function askRun(browser, base, data) {
  const page = await open(browser, base, "seed=5&level=drink-party");
  const bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
  const o = {};
  await step(page, 4.6);
  let s = await state(page);
  const t0 = s.stopLeft, cur = s.current;
  await page.click("#chat-fab"); await step(page, 2);
  o.opened = await page.evaluate(() => !!window.__game.talk.dialog && document.getElementById("chat").hidden);
  o.held = Math.abs((await state(page)).stopLeft - t0) < 0.01;
  await page.waitForTimeout(350); await shot(page, "level-ask");
  await page.keyboard.press("1"); await step(page, 0.5);
  const d = await page.evaluate(() => { const x = window.__game.talk.dialog; return { text: x.text, src: x.src || "" }; });
  o.answer = d.text.includes(bins[cur.bin].label) && d.src.startsWith("出處：");
  await page.keyboard.press("1"); await step(page, 0.5);
  o.closed = await page.evaluate(() => !window.__game.talk.dialog);
  await page.evaluate((b) => window.__game.throwTo(b), cur.bin); await step(page, 2.2);
  o.score = (await state(page)).score;
  return { o, errors: await page.done() };
}

// 自由模式的滑鼠：真的用滑鼠點、移動、按 Esc（這一項不用手動時鐘，照實際時間跑）
async function lookRun(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/index.html?mute=1&seed=7`);
  await page.waitForFunction(() => window.__ready === true);
  const P = () => page.evaluate(() => ({ locked: window.__game.pointer.locked(), yaw: window.__game.world.freeCam.yaw, pause: !document.getElementById("screen-pause").hidden, hint: !document.getElementById("lock-hint").hidden }));
  const o = {};
  await page.click("#btn-free");
  await page.waitForFunction(() => window.__game.free && window.__game.pointer.locked(), null, { timeout: 6000 }).catch(() => {});
  let s = await P();
  o.lockedAtStart = s.locked;
  await page.waitForTimeout(400);
  const yaw0 = (await P()).yaw;
  // 無頭瀏覽器裡鎖住的滑鼠不會回報真的位移（每次都是跳過去又跳回來），所以直接送三個「往右 40 像素」的移動事件
  await page.evaluate(() => { for (let i = 0; i < 3; i++) document.dispatchEvent(new MouseEvent("mousemove", { movementX: 40, movementY: 2 })); });
  await page.waitForTimeout(200);
  const yawA = (await P()).yaw;
  o.turned = Math.abs(yawA - yaw0) > 0.2 && Math.abs(yawA - yaw0) < 0.5;
  // 瀏覽器偶爾回報的超大位移要被擋掉，視角不能突然甩一大圈
  await page.evaluate(() => document.dispatchEvent(new MouseEvent("mousemove", { movementX: 900, movementY: 0 })));
  await page.waitForTimeout(100);
  o.noJump = Math.abs((await P()).yaw - yawA) < 0.01;
  // 走到一樣垃圾旁邊：提示上是「E」「左鍵」兩顆鍵並排，不能疊成兩行
  await page.evaluate(() => { const f = window.__game.free; f.endHint(); const k = f.state().pickups.find((q) => !q.shop); f.teleport(k.x - 0.6, k.z + 0.3); });
  await page.waitForTimeout(700);
  o.keys = await page.evaluate(() => {
    const p = document.getElementById("prompt"), ks = [...p.querySelectorAll("kbd")].filter((k) => getComputedStyle(k).display !== "none").map((k) => k.getBoundingClientRect());
    const text = document.getElementById("prompt-text").getBoundingClientRect(), box = p.getBoundingClientRect();
    return !p.hidden && ks.length === 2 && Math.abs(ks[0].top - ks[1].top) < 1 && ks[0].height < 34 && ks[1].height < 34 && ks[1].left >= ks[0].right && box.height < 56
      && Math.abs((box.left + box.right) / 2 - window.innerWidth / 2) < 3 && text.left >= ks[1].right;
  });
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  s = await P();
  o.escPauses = !s.locked && s.pause;
  // 改成按住拖曳：不鎖滑鼠，拖曳才轉
  await page.click("#btn-pause-settings");
  await page.click('#set-look button[data-v="drag"]');
  o.lookLabel = "滑鼠視角：" + await page.evaluate(() => document.querySelector("#set-look button.on").textContent);
  await page.click("#set-close");
  await page.waitForTimeout(1300);
  await page.click("#btn-resume"); await page.waitForTimeout(500);
  s = await P();
  o.dragNoLock = !s.locked && !s.pause && !s.hint;
  const yaw1 = s.yaw;
  await page.mouse.move(700, 300); await page.mouse.down(); await page.mouse.move(760, 300, { steps: 5 }); await page.mouse.move(840, 305, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(200);
  o.dragTurns = Math.abs((await P()).yaw - yaw1) > 0.05;
  await ctx.close();
  return { o, errors };
}

// 內建的小百科：每一頁都要跟題庫一字不差；遊戲中打開要停住倒數；丟錯的東西會被標起來、進複習清單
async function wikiRun(browser, base, data) {
  const page = await open(browser, base, "seed=3&tutorial=0");
  const o = {};
  const W = () => page.evaluate(() => ({ open: !document.getElementById("screen-wiki").hidden, title: document.getElementById("wiki-title").textContent, items: document.querySelectorAll(".wk-item").length }));
  await step(page, 0.3);
  await page.click("#btn-wiki");
  let w = await W();
  o.home = w.open && w.items === Object.keys(data.items).length && (await page.evaluate(() => document.querySelectorAll(".wk-bincard").length)) === data.bins.length;
  await page.waitForTimeout(200); await shot(page, "wiki-home");
  // 搜尋：結果數要跟自己照題庫算的一樣
  await page.fill("#wiki-search", "電池");
  const hits = Object.values(data.items).filter((it) => [it.name, ...(it.aliases || []), ...it.parts.map((x) => x.part)].some((n) => n.includes("電池") || "電池".includes(n))).length;
  o.search = (await W()).items === hits && hits > 0 && hits < 20;
  o.hits = hits;
  await page.fill("#wiki-search", "");
  // 63 樣東西一頁一頁對：名稱、每個部件、丟哪裡、做法、原文、出處連結
  o.badItems = await page.evaluate(() => {
    const g = window.__game, bins = Object.fromEntries(g.data.bins.map((b) => [b.id, b])), wrong = [];
    for (const it of Object.values(g.data.items)) {
      g.openWiki(it.id);
      const rows = [...document.querySelectorAll(".wk-parts > li")];
      const ok = document.getElementById("wiki-title").textContent === it.name && rows.length === it.parts.length && it.parts.every((p, i) => {
        const r = rows[i], b = bins[p.bin], link = r.querySelector(".wk-src a");
        return r.querySelector(".wk-row b").textContent === p.part && r.querySelector(".wk-bin").textContent.endsWith(b.label || b.name)
          && r.querySelector(".wk-how").textContent === p.how + "。" && r.querySelector(".quote").textContent === `「${p.quotes[0]}」`
          && link && link.getAttribute("href") === g.data.sources[p.docs[0]].url;
      });
      if (!ok) wrong.push(it.id);
      g.wiki.back();
    }
    return wrong;
  });
  // 五種去處＋依當地規定：列出來的部件數跟題庫一樣；資料出處頁列出全部來源
  const b = await page.evaluate(() => {
    const g = window.__game, bad = [];
    for (const bin of g.data.bins) {
      g.openWiki("bin:" + bin.id);
      const n = Object.values(g.data.items).reduce((a, it) => a + it.parts.filter((p) => p.bin === bin.id).length, 0);
      if (document.querySelectorAll(".wk-part").length !== n || document.getElementById("wiki-title").textContent !== bin.name) bad.push(bin.id);
      g.wiki.back();
    }
    g.openWiki("sources");
    const src = document.querySelectorAll(".wk-sources li").length;
    g.wiki.back();
    return { bad, src };
  });
  o.bins = b.bad.length === 0;
  o.sources = b.src === Object.keys(data.sources).length;
  // 一層一層點進去，再用 Esc 一層一層退出來
  await page.click(".wk-item");
  await page.waitForTimeout(200); await shot(page, "wiki-item");
  await page.click(".wk-parts .wk-bin");
  const t1 = (await W()).title;
  await page.keyboard.press("Escape");
  const t2 = (await W()).title;
  await page.keyboard.press("Escape");
  const t3 = (await W()).title;
  await page.keyboard.press("Escape");
  o.back = t1 !== t2 && t3 === "垃圾分類小百科" && !(await W()).open;
  // 關卡中打開：倒數停住；關掉才繼續
  await page.evaluate(() => window.__game.startLevel("weekday"));
  await step(page, 6);
  let s = await state(page);
  const left0 = s.stopLeft;
  await page.click("#btn-pause"); await page.click("#btn-pause-wiki");
  await step(page, 3);
  const held = (await state(page)).stopLeft === left0 && (await W()).open;
  await page.keyboard.press("Escape");                      // 關小百科，回到暫停
  const backToPause = await page.evaluate(() => !document.getElementById("screen-pause").hidden);
  await page.click("#btn-resume");
  await step(page, 1);
  o.pause = held && backToPause && (await state(page)).stopLeft < left0;
  // 故意丟錯一樣：結算的「看小百科」要打開那一樣，上面標著丟錯過
  for (let i = 0; i < 8; i++) {
    s = await state(page);
    if (s.localOpen) { await page.evaluate(() => window.__game.closeLocal()); continue; }
    if (s.needPick) { await page.evaluate(() => window.__game.goPick()); await step(page, 1.5); continue; }
    if (s.current) break;
    await step(page, 0.5);
  }
  const wrongItem = s.current.item;
  await page.evaluate((x) => window.__game.throwTo(x), WRONG[s.current.bin]); await step(page, 2.2);
  await page.evaluate(() => window.__game.finishNow());
  await page.waitForFunction(() => window.__game.screen === "screen-result", null, { timeout: 8000 });
  await page.waitForTimeout(500);
  await page.click("#res-list .mistake.wrong .actions .mini");
  w = await W();
  o.resultLink = w.open && w.title === data.items[wrongItem].name && (await page.evaluate(() => !!document.querySelector(".wk-tags .chip.miss")));
  await page.evaluate(() => window.__game.wiki.close());
  // 複習：首頁問大哥的「考考我」要出這一樣；答對就從複習清單拿掉
  await page.evaluate(() => window.__game.startDesk());
  await page.waitForTimeout(300); await step(page, 2);
  const label = await page.evaluate(() => window.__game.talk.dialog.choices[1].label);
  await page.evaluate(() => window.__game.talk.choose(1)); await step(page, 0.4);
  const inQuiz = await page.evaluate((id) => window.__game.desk.quiz.qs.some((q) => q.item.id === id), wrongItem);
  const order = ["trash", "recycle", "food", "special", "bulky"];
  for (let i = 0; i < 5; i++) {
    s = await state(page);
    if (!s.quiz || s.quiz.answer === null) break;
    await page.evaluate((k) => window.__game.talk.choose(k), order.indexOf(s.quiz.answer)); await step(page, 0.3);
    await page.evaluate(() => window.__game.talk.choose(0)); await step(page, 0.3);
  }
  const cleared = await page.evaluate((id) => !JSON.parse(localStorage.getItem("gg:review") || "[]").includes(id), wrongItem);
  o.review = label.includes("複習") && inQuiz && cleared;
  o.reviewLabel = label;
  return { o, errors: await page.done() };
}

// 設定：音量、語音、每秒張數馬上生效並記住；換畫質會重新載入並回到設定；重設進度要按兩次，而且不會動到設定
async function settingsRun(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/index.html?manual=1&seed=3`);
  await page.waitForFunction(() => window.__ready === true);
  const o = {};
  await page.evaluate(() => { localStorage.setItem("gg:xp", "100"); localStorage.setItem("gg:learned", '["bubble-tea"]'); });
  await page.click("#btn-settings");
  o.opened = await page.evaluate(() => !document.getElementById("screen-settings").hidden);
  await page.evaluate(() => { const r = document.getElementById("set-music"); r.value = "40"; r.dispatchEvent(new Event("input", { bubbles: true })); });
  o.volume = await page.evaluate(() => Math.abs(window.__game.audio.vol.music - 0.4) < 0.001 && JSON.parse(localStorage.getItem("gg:volMusic")) === 0.4);
  await page.click('#set-voice button[data-v="false"]');
  o.voice = await page.evaluate(() => window.__game.talk.voice === false);
  await page.click('#set-fps button[data-v="true"]');
  o.fps = await page.evaluate(() => !document.getElementById("fps").hidden);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, "settings.jpg"), type: "jpeg", quality: 80 });
  await Promise.all([page.waitForNavigation(), page.click('#set-quality button[data-v="low"]')]);
  await page.waitForFunction(() => window.__ready === true);
  o.quality = await page.evaluate(() => window.__game.world.quality === "low" && window.__game.settingsOpen && document.querySelector("#set-quality button.on").dataset.v === "low");
  o.kept = await page.evaluate(() => Math.abs(window.__game.audio.vol.music - 0.4) < 0.001 && !document.getElementById("fps").hidden && window.__game.talk.voice === false);
  await page.click("#set-reset");
  o.resetAsk = await page.evaluate(() => document.getElementById("set-reset").textContent.includes("再按一次") && localStorage.getItem("gg:xp") === "100");
  await Promise.all([page.waitForNavigation(), page.click("#set-reset")]);
  await page.waitForFunction(() => window.__ready === true);
  o.reset = await page.evaluate(() => localStorage.getItem("gg:xp") === null && localStorage.getItem("gg:learned") === null
    && JSON.parse(localStorage.getItem("gg:volMusic")) === 0.4 && JSON.parse(localStorage.getItem("gg:quality")) === "low");
  await ctx.close();
  return { o, errors };
}

// 自由模式的新手任務：四個目標照著做完，每個給一點經驗，全部做完就收起來，下次不再出現
async function guideRun(browser, base) {
  const page = await open(browser, base, "seed=7&mode=free");
  const S = () => page.evaluate(() => window.__game.free.state());
  const G = () => page.evaluate(() => ({ shown: !document.getElementById("guide").hidden, step: document.getElementById("guide-step").textContent, text: document.getElementById("guide-text").textContent }));
  const go = (x, z) => page.evaluate(([a, b]) => window.__game.free.teleport(a, b), [x, z]);
  const use = async (t = 0.3) => { await page.evaluate(() => window.__game.free.use()); await step(page, t); };
  const o = {};
  await step(page, 0.5);
  await page.evaluate(() => window.__game.free.endHint());
  let g = await G();
  o.first = g.shown && g.step.includes("1/4") && g.text.includes("0/3");
  // 自己一塊（不在委託那一塊裡面），列出四個目標，現在這一個有寫怎麼做
  o.card = await page.evaluate(() => { const n = document.getElementById("guide"), q = document.getElementById("quests"), li = [...document.querySelectorAll("#guide-list li")];
    return n.parentElement.id === "side" && !q.contains(n) && n.classList.contains("panel") && li.length === 4 && li[0].classList.contains("now") && !!li[0].querySelector("small")?.textContent
      && n.getBoundingClientRect().bottom <= q.getBoundingClientRect().top; });
  const xp0 = (await S()).xp;
  for (let i = 0; i < 3; i++) { const k = (await S()).pickups.find((q) => !q.shop); await go(k.x - 0.6, k.z + 0.3); await step(page, 0.15); await use(0.15); }
  let s = await S();
  o.pick = s.guide.includes("pick") && s.xp === xp0 + 5 && (await G()).step.includes("2/4");
  await page.waitForTimeout(200); await shot(page, "free-guide");
  await go(0, -5.5); await step(page, 0.2); await use(0.5);
  await page.evaluate(() => window.__game.free.choose(0)); await step(page, 0.4);
  o.shop = (await S()).guide.includes("shop");
  await page.evaluate(() => window.__game.free.exitShop()); await step(page, 1);
  await page.evaluate(() => window.__game.free.callDage()); await step(page, 0.6);
  o.ask = (await S()).guide.includes("ask");
  const helloAway = (await S()).dialog?.text || "";
  await page.evaluate(() => window.__game.free.closeDialog()); await step(page, 0.3);
  await page.evaluate(() => { window.__game.free.truck.t = 0.1; }); await step(page, 10.5);
  // 垃圾車停著的時候從遠處打電話：大哥不能再說「車還在別條巷子」
  await page.evaluate(() => window.__game.free.teleport(-30, 6)); await step(page, 0.2);
  await page.evaluate(() => window.__game.free.callDage()); await step(page, 0.6);
  const helloParked = (await S()).dialog?.text || "";
  o.hello = helloAway.includes("別條巷子") && helloParked.includes("停著") && !helloParked.includes("別條巷子");
  await page.evaluate(() => window.__game.free.closeDialog()); await step(page, 0.3);
  for (let i = 0; i < 12; i++) {
    s = await S();
    if (!s.current || s.guide.includes("throw")) break;
    if (s.localOpen) { await page.evaluate(() => window.__game.free.closeLocal()); await step(page, 0.3); continue; }
    const bin = s.current.bin === "local" ? "trash" : s.current.bin;
    await page.evaluate((x) => { const w = window.__game, sp = w.world.standPoint(x); w.free.teleport(sp.x, sp.z); }, bin); await step(page, 0.2);
    await use(1.2);
  }
  s = await S();
  o.thrown = s.guide.includes("throw");
  o.hidden = !(await G()).shown;
  o.stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gg:guide") || "[]").length === 4);
  // 再開一次自由模式：不會再出現
  await page.goto(`${base}/index.html?manual=1&mute=1&seed=7&mode=free`);
  await page.waitForFunction(() => window.__ready === true);
  await step(page, 0.5);
  o.gone = !(await G()).shown;
  return { o, errors: await page.done() };
}

// 手機、平板的防護：網頁的設定有沒有寫對（真的手機上的行為這裡測不到，只能確認該有的都有）
async function mobileRun(browser, base) {
  const page = await open(browser, base, "seed=3", PHONE, true);
  const o = await page.evaluate(async () => {
    const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.content || "";
    const cs = getComputedStyle(document.body);
    let manifest = null;
    try { manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json(); } catch { /* 讀不到就是 null */ }
    const icon = await new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth); i.onerror = () => r(0); i.src = document.querySelector('link[rel="apple-touch-icon"]').href; });
    return {
      viewport: meta("viewport").includes("viewport-fit=cover"), webapp: meta("apple-mobile-web-app-capable") === "yes",
      noSelect: (cs.userSelect || cs.webkitUserSelect) === "none", touchAction: getComputedStyle(document.documentElement).touchAction === "manipulation",
      overscroll: cs.overscrollBehaviorY === "none", manifest: !!manifest && manifest.icons.length >= 2 && manifest.display === "fullscreen", icon,
      quality: window.__game.world.quality, adaptive: window.__game.world.adaptive,
    };
  });
  // 切到別的 App：遊戲要自己暫停（這裡用假的「頁面被藏起來」事件模擬）
  await page.goto(`${base}/index.html?mute=1&seed=3&level=weekday&tutorial=0`);
  await page.waitForFunction(() => window.__ready === true);
  await page.waitForTimeout(600);
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
  o.autoPause = await page.evaluate(() => !document.getElementById("screen-pause").hidden && window.__game.ctrl.paused);
  return { o, errors: await page.done() };
}

// 大哥剛講完一樣東西：按 B（或點那句話）直接翻開小百科的那一頁，倒數停住；另外檢查「被擋住時的剪影」有裝好
async function saidRun(browser, base, data) {
  const page = await open(browser, base, "seed=3&level=weekday&tutorial=0");
  const o = {};
  const W = () => page.evaluate(() => ({ open: !document.getElementById("screen-wiki").hidden, title: document.getElementById("wiki-title").textContent }));
  await step(page, 5);
  let s;
  for (let i = 0; i < 8; i++) {
    s = await state(page);
    if (s.localOpen) { await page.evaluate(() => window.__game.closeLocal()); continue; }
    if (s.needPick) { await page.evaluate(() => window.__game.goPick()); await step(page, 1.5); continue; }
    if (s.current) break;
    await step(page, 0.5);
  }
  const item = s.current.item;
  await page.evaluate((x) => window.__game.throwTo(x), s.current.bin); await step(page, 2.2);
  o.marked = await page.evaluate((id) => { const n = document.getElementById("say"); return n.dataset.item === id && n.classList.contains("more") && !document.getElementById("say-more").hidden && !document.getElementById("say-foot").hidden; }, item);
  const left0 = (await state(page)).stopLeft;
  await page.keyboard.press("b");
  await step(page, 2);
  let w = await W();
  o.keyOpens = w.open && w.title === data.items[item].name && (await state(page)).stopLeft === left0;
  await page.keyboard.press("Escape"); await step(page, 1);
  o.resumes = !(await W()).open && (await state(page)).stopLeft < left0;
  // 用點的也可以
  await page.click("#say");
  w = await W();
  o.clickOpens = w.open && w.title === data.items[item].name;
  await page.evaluate(() => window.__game.wiki.close());
  // 不是在講東西的話（例如開場白）不能點
  await page.evaluate(() => window.__game.ctrl.say("測試用的一句話", null, "tip"));
  await page.keyboard.press("b");
  o.plainNoLink = !(await W()).open && (await page.evaluate(() => document.getElementById("say-foot").hidden && !document.getElementById("say").classList.contains("more")));
  // 剪影：玩家身上每個部位多一層只在被擋住時才畫的；所有人都排在場景之後畫
  o.xray = await page.evaluate(() => {
    const w = window.__game.world; let x = 0, late = true, people = 0;
    w.player.traverse((m) => { if (m.isMesh && m.userData.xray) { x += 1; if (m.renderOrder !== 1 || m.material.depthWrite !== false) late = false; } });
    for (const p of [w.player, w.dage]) p.traverse((m) => { if (m.isMesh && !m.userData.xray && m !== p.userData.shadow) { people += 1; if (m.renderOrder !== 2) late = false; } });
    return { layers: x, ok: x >= 8 && late && people > 20 };
  });
  return { o, errors: await page.done() };
}

// 換行只斷在詞和詞中間（js/flow.js）：字一個都不能少、名稱不能被拆開、很窄的手機也不能凸出去；
// 對話框的打字機要一開始就把整段排好（打字的時候框不會變高），打到一半按一下直接打完
async function flowRun(browser, base) {
  const page = await open(browser, base, "seed=7&mode=free", { width: 327, height: 665 }, true);
  const o = {};
  await step(page, 0.5);
  // 題庫裡每一句（做法、原文、大哥的話、糾正的句子、提示）都拿來切一次
  o.stat = await page.evaluate(() => {
    const g = window.__game, d = g.data, U = g.units, texts = [];
    for (const it of Object.values(d.items)) {
      for (const k of ["mistake", "brother", "local_note"]) if (it[k]) texts.push(it[k]);
      for (const pt of it.parts) {
        texts.push(pt.how + "。", `「${pt.quotes[0]}」`);
        for (const b of d.bins) if (b.label) texts.push(`欸欸欸，「${pt.part}」不是${b.label}，要交給資源回收車：${pt.how}。再丟一次！`, `把「${pt.part}」丟進 ${b.label}`);
      }
    }
    for (const b of d.bins) for (const k of ["desc", "handover"]) if (b[k]) texts.push(b[k]);
    const labels = d.bins.flatMap((b) => [b.label, b.name]).filter(Boolean);
    let lossy = 0, lone = 0, split = 0, units = 0;
    for (const t of texts) {
      const u = U(t); units += u.length;
      if (u.join("") !== t) lossy += 1;
      for (const x of u) if (/^[\u3400-\u9fff]$/.test(x)) lone += 1;
      for (const L of labels) for (let at = t.indexOf(L); at >= 0; at = t.indexOf(L, at + 1)) {
        let pos = 0, whole = false;
        for (const x of u) { if (at >= pos && at + L.length <= pos + x.length) whole = true; pos += x.length; }
        if (!whole) split += 1;
      }
    }
    return { texts: texts.length, units, lossy, lone, split };
  });
  // 最長的名稱＋丟錯：大哥的話、提示、短訊息都要在框裡面
  await page.evaluate(() => { const g = window.__game, f = g.free; f.endHint(); f.addToBag(g.data.items["plastic-bag"], "street"); f.truck.t = 0.1; });
  await step(page, 10.5);
  const at = async (bin) => { await page.evaluate((x) => { const g = window.__game, sp = g.world.standPoint(x); g.free.teleport(sp.x, sp.z); }, bin); await step(page, 0.25); };
  const cur = (await state(page)).current;
  await at(WRONG[cur.bin]);
  o.prompt = await page.evaluate(() => { const n = document.getElementById("prompt"); return !n.hidden && n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().right <= innerWidth && n.querySelectorAll(".nb").length >= 2; });
  await page.evaluate(() => window.__game.free.use()); await step(page, 1.2);
  o.say = await page.evaluate(() => { const n = document.getElementById("say-text"); return n.scrollWidth <= n.clientWidth + 1 && n.querySelectorAll(".nb").length >= 6 && n.textContent.includes("再丟一次"); });
  o.toast = await page.evaluate(() => { window.__game.free.toast("新手任務完成：等垃圾車來，丟對 1 樣（經驗 +5）"); const n = document.getElementById("toast"), r = n.getBoundingClientRect(); return n.scrollWidth <= n.clientWidth + 1 && r.left >= 0 && r.right <= innerWidth && n.querySelectorAll(".nb").length >= 3; });
  await layoutShot(page, "free-phone-small-longname");
  // 打字機（這一段照真的時間跑）
  o.type = await page.evaluate(async () => {
    const t = window.__game.talk, text = "這種沒有全國統一的答案，照當地清潔隊的公告處理，大哥先幫你收著。不確定就打開小百科看原文出處。";
    const was = t.manual; t.manual = false;
    t.open({ who: "隨車大哥", face: "dage-ok.jpg", text, choices: [{ label: "知道了" }] });
    const body = document.getElementById("dlg-text"), ghosts = () => body.querySelectorAll(".ghost").length;
    const h0 = body.offsetHeight, g0 = ghosts();
    await new Promise((r) => setTimeout(r, 260));
    const h1 = body.offsetHeight, g1 = ghosts();
    t.next();                                   // 打到一半按一下：直接打完，對話框還開著
    const h2 = body.offsetHeight, g2 = ghosts(), same = body.textContent === text, open = t.isOpen;
    t.next();                                   // 再按一下才是選「知道了」
    const closed = !t.isOpen;
    t.manual = was;
    return { ok: g0 > 3 && g1 < g0 && g2 === 0 && h0 === h1 && h1 === h2 && h0 > 20 && same && open && closed, h0, h1, h2, g0, g1, g2 };
  });
  return { o, errors: await page.done() };
}

async function screens(browser, base) {
  const out = [];
  for (const [name, size, touch] of [["desktop", { width: 1280, height: 720 }, false], ["phone", PHONE, true]]) {
    for (const [screen, query] of [["title", ""], ["levels", "mode=levels"], ["howto", "mode=howto"]]) {
      const page = await open(browser, base, query, size, touch);
      await step(page, 0.5);
      await page.waitForTimeout(300);
      await shot(page, `${screen}-${name}`);
      out.push({ name: `${screen}（${name === "phone" ? "手機" : "電腦"}）`, errors: await page.done() });
    }
  }
  return out;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const started = Date.now();
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "game-data.json"), "utf8"));
  const rows = [];
  const add = (name, expect, actual, ok, errors) => {
    rows.push({ name, expect, actual, ok: ok && !errors.length, errors });
    console.log(ok && !errors.length ? "✅" : "❌", name, actual, errors.join(" | "));
  };

  let maxCalls = 0;
  let firstRun = null;
  const twists = {};
  for (const lv of data.levels) {
    const shotName = lv.id === "weekday" ? "weekday" : null;
    let r = await playLevel(browser, base, lv.id, "right", shotName);
    let s = r.sum;
    if (!firstRun) firstRun = r;
    maxCalls = Math.max(maxCalls, r.calls);
    add(`${lv.name}：全部丟對`, `時間內丟完、3 顆星、全對，天色是 ${THEME[lv.id]}`, `${s.correct}/${s.total} 對、${s.stars} 星、${s.score} 分、天色 ${r.theme}`,
      s.reason === "done" && s.stars === 3 && s.correct === s.total && r.theme === THEME[lv.id], r.errors);
    const right = r;
    r = await playLevel(browser, base, lv.id, "wrong");
    s = r.sum;
    // 「三次機會」那關丟錯三次車就開走，後面的來不及丟完是對的
    const allWrong = lv.id === "hotpot-night" ? s.wrong >= 3 && s.wrong + s.missed === s.total : s.wrong === s.total;
    add(`${lv.name}：全部丟錯`, "0 分、0 星", `${s.correct}/${s.total} 對、${s.wrong} 錯、${s.stars} 星、${s.score} 分`,
      s.score === 0 && s.stars === 0 && allWrong, r.errors);
    twists[lv.id] = { right: right.info, wrong: r.info, rs: right.sum, ws: s };
  }
  {
    const T = twists, n = (id) => data.levels.find((l) => l.id === id).items.length;
    const checks = [
      ["平日倒垃圾：沒有特別狀況", T["weekday"].right.twist === ""],
      [`手搖飲聚會後：連擊加倍`, T["drink-party"].right.twist === "combo2" && T["drink-party"].rs.score > 100 * T["drink-party"].rs.total + 20 * (T["drink-party"].rs.total * (T["drink-party"].rs.total - 1)) / 2],
      [`颱風後大掃除：垃圾散在地上，撿了 ${T["after-typhoon"].right.picks}/${n("after-typhoon")} 樣`, T["after-typhoon"].right.picks === n("after-typhoon")],
      [`過年大掃除：紅包題 ${T["new-year-cleaning"].right.bonus} 題`, T["new-year-cleaning"].right.bonus === 3],
      [`期末考週：快手加分 ${T["finals-week"].rs.quick} 次`, T["finals-week"].rs.quick > 0],
      [`宿舍火鍋夜：丟錯第 ${T["hotpot-night"].wrong.leaveAfter} 次後車就開走`, T["hotpot-night"].wrong.leaveAfter === 3 && T["hotpot-night"].right.leaveAfter === null],
      [`學期末搬宿舍：倒數時車往前開了 ${T["moving-out"].right.creep.toFixed(1)} 公尺`, T["moving-out"].right.creep > 2 && T["weekday"].right.creep === 0],
    ];
    add("每一關自己的狀況", "六種狀況都真的發生，第一關維持基本規則", checks.map(([t, ok]) => `${ok ? "✓" : "✗"} ${t}`).join("；"), checks.every(([, ok]) => ok), []);
  }
  let r = await playLevel(browser, base, "weekday", "idle");
  add("平日倒垃圾：都不丟，等車開走", "車開走、全部算沒丟到", `${r.sum.missed}/${r.sum.total} 沒丟、${r.sum.stars} 星`,
    r.sum.reason === "left" && r.sum.missed === r.sum.total && r.sum.stars === 0, r.errors);
  r = await playLevel(browser, base, "weekday", "chase");
  add("平日倒垃圾：車開走後才追著丟", "追車時丟對的也算分，拿到「追車成功」貼紙", `${r.sum.correct}/${r.sum.total} 對、${r.sum.score} 分、追車丟對 ${r.sum.chaseOk} 個`,
    r.sum.correct > 0 && r.sum.score > 0 && r.sum.chaseOk > 0, r.errors);
  r = await playSpot(browser, base);
  add("找碴模式：找出全部放錯的，另外點錯一張", "全部找到、點錯 1 張", `找到 ${r.sum.found}/${r.sum.total}、點錯 ${r.sum.fp}、${r.sum.stars} 星`,
    r.sum.found === r.sum.total && r.sum.fp === 1, r.errors);

  add("貼紙簿：第一關全對之後", "至少亮 3 張（第一次倒垃圾、三顆星、連擊高手）", `亮了 ${firstRun.stickers} 張、最高連擊 ${firstRun.sum.maxCombo}`,
    firstRun.stickers >= 3, []);
  const t = await tutorial(browser, base);
  add("新手教學：第一關（1920×1080）", "教學出現、框對準「手上的垃圾」、時間停住、這時不能丟，按完才開始倒數", `出現 ${t.opened ? "是" : "否"}、框對準 ${t.aligned ? "是" : "否"}、時間停住 ${t.held ? "是" : "否"}、擋住投放 ${t.blocked ? "是" : "否"}、共 ${t.steps} 步、之後倒數 ${t.runs ? "是" : "否"}`,
    t.opened && t.aligned && t.held && t.blocked && t.steps === 3 && t.runs, t.errors);
  add("效能：一個畫面的繪製次數", `不超過 ${DRAW_BUDGET} 次`, `七關裡最多 ${maxCalls} 次`, maxCalls > 0 && maxCalls <= DRAW_BUDGET, []);
  for (const [name, size, touch, label] of [["desktop", { width: 1280, height: 720 }, false, "電腦 1280×720"], ["desktop-big", BIG, false, "電腦大螢幕 1920×1080"], ["phone", PHONE, true, "手機直的 390×844"], ["phone-small", { width: 360, height: 640 }, true, "小手機 360×640"], ["phone-tiny", { width: 327, height: 665 }, true, "很小的手機 327×665"], ["phone-wide-small", { width: 740, height: 360 }, true, "手機橫的 740×360"], ["phone-wide", PHONE_WIDE, true, "手機橫的 844×390"]]) {
    const l = await layout(browser, base, size, touch, name);
    add(`版面：遊戲中（${label}）`, "計時、分數、手上的垃圾、五個按鈕、大哥的話、問大哥，互相不重疊也不超出畫面", l.bad.length ? l.bad.join("、") : "沒有重疊", !l.bad.length, l.errors);
  }
  {
    const f = await freeRun(browser, base);
    const o = f.o;
    add("自由模式：撿地上的垃圾", "走到旁邊會提示可以撿，撿了袋子多一樣、地上少一樣", `有提示 ${yn(o.promptPickup)}、撿到 ${yn(o.picked)}`, o.promptPickup && o.picked, f.errors);
    add("自由模式：進店接委託", "門口可以進去、店長交代委託、店裡四樣都撿得到、走得出來", `可以進店 ${yn(o.promptDoor && o.inShop)}、四樣都撿到 ${yn(o.shopItems)}、回到街上 ${yn(o.backOnStreet)}`, o.promptDoor && o.inShop && o.shopItems && o.backOnStreet, []);
    add("自由模式：走到大哥面前問", "是當面問（不是打電話），回答裡講到題庫寫的正確投放點", `當面 ${yn(o.faceToFace)}、答案正確 ${yn(o.askAnswer)}`, o.faceToFace && o.askAnswer, []);
    add("自由模式：丟錯", "東西留在袋子裡可以重丟，不加分", `留在袋子裡 ${yn(o.wrongKept)}`, o.wrongKept, []);
    add("自由模式：垃圾車來了全部丟對", "袋子清空、分數增加、飲料店的委託完成", `垃圾車有來 ${yn(o.truckParked)}、清空 ${yn(o.allThrown)}、委託完成 ${yn(o.questDone)}、${o.score} 分`, o.truckParked && o.allThrown && o.questDone, []);
    add("自由模式：升級，袋子變大", "一開始 5 格；丟對東西、完成委託後升到 Lv.2，跳出升級畫面，袋子變 6 格，多的撿不起來；重開網頁等級還在",
      `Lv.${o.levelUp.level}、經驗 ${o.levelUp.xp}、袋子 ${o.levelUp.bagMax} 格、升級畫面 ${yn(o.levelUp.banner)}、撿到 ${o.bagCap.held}/${o.bagCap.max} 就滿了（地上還有 ${o.bagCap.left} 樣）、首頁寫「${o.rankLine}」`,
      o.bagStart === 5 && o.levelUp.level === 2 && o.levelUp.bagMax === 6 && o.levelUp.banner && o.bagCap.held === 6 && o.bagCap.max === 6 && o.bagCap.left > 0 && o.rankLine.includes("Lv.2"), []);
    add("自由模式：時間會走", "垃圾車開走後換成晚上，地上出現新的垃圾", `換時段 ${yn(o.nextPeriod)}`, o.nextPeriod, []);
    add("自由模式：結束今天", "出現結算畫面，場景回到關卡用的樣子", `正常結束 ${yn(o.ended)}`, o.ended, []);
    add("自由模式：一個畫面的繪製次數", `不超過 ${DRAW_BUDGET} 次`, `${o.calls} 次`, o.calls > 0 && o.calls <= DRAW_BUDGET, []);
    for (const [name, size, touch, label] of [["desktop", { width: 1280, height: 720 }, false, "電腦 1280×720"], ["desktop-user", { width: 1544, height: 739 }, false, "電腦 1544×739"], ["phone", PHONE, true, "手機直的 390×844"],
      ["phone-360", { width: 360, height: 740 }, true, "手機直的 360×740"], ["phone-tiny", { width: 327, height: 665 }, true, "很小的手機 327×665"], ["phone-wide", PHONE_WIDE, true, "手機橫的 844×390"],
      ["phone-wide-small", { width: 740, height: 360 }, true, "手機橫的 740×360"], ["phone-wide-se", { width: 667, height: 375 }, true, "手機橫的 667×375"], ["tablet", { width: 768, height: 1024 }, true, "平板直的 768×1024"]]) {
      const l = await freeLayout(browser, base, size, touch, name);
      add(`版面：自由模式（${label}）`, "平常和最擠的時候（新手任務＋丟錯的說明＋短訊息＋提示）都量：計時、分數、袋子、大哥的話、新手任務、等級委託、提示、按鈕、短訊息，互相不重疊也不超出畫面", l.bad.length ? l.bad.join("、") : "沒有重疊", !l.bad.length, l.errors);
    }
  }
  {
    const page = await open(browser, base, "seed=3&level=weekday&quality=low");
    await step(page, 4.4);
    const q = await page.evaluate(() => window.__game.world.quality);
    await shot(page, "play-low");
    add("畫質：低（舊手機用）", "能進遊戲、沒有錯誤", `畫質 ${q}`, q === "low", await page.done());
  }
  {
    const r = await deskRun(browser, base, data);
    const o = r.o;
    add("首頁問大哥：選東西問", `鏡頭到大哥面前、選單有五個以上選項、清單列出全部 ${Object.keys(data.items).length} 樣；問「行動電源」，回答裡有題庫寫的投放點、原文和出處`,
      `選單 ${yn(o.menu)}、清單 ${o.pickerCount} 樣、答案正確 ${yn(o.itemAnswer)}`, o.menu && o.pickerCount === Object.keys(data.items).length && o.itemAnswer, r.errors);
    add("首頁問大哥：考考我", "五題照題庫作答全對，拿到「大哥的徒弟」貼紙和經驗；故意答錯時，大哥講出正確的投放點並附出處",
      `出 ${o.quiz.asked} 題、答對 ${o.quiz.right}、貼紙 ${yn(o.quiz.sticker)}、經驗 ${o.quiz.xp}、答錯有講解 ${yn(o.quizWrong)}`, o.quiz.asked === 5 && o.quiz.right === 5 && o.quiz.sticker && o.quiz.xp === 25 && o.quizWrong, []);
    add("首頁問大哥：常見錯誤、打字問、離開", "常見錯誤有原文和出處；打「珍奶要怎麼丟」直接照題庫回答；Esc 先回選單、再按一次回首頁",
      `常見錯誤 ${yn(o.mistake)}、打字問 ${yn(o.typed)}、Esc 回選單 ${yn(o.escMenu)}、回首頁 ${yn(o.back)}`, o.mistake && o.typed && o.escMenu && o.back, []);
    for (const [label, size, touch, name] of [["電腦 1280×720", { width: 1280, height: 720 }, false, "desktop"], ["手機直的 390×844", PHONE, true, "phone"], ["手機橫的 844×390", { width: 844, height: 390 }, true, "phone-wide"]]) {
      const l = await deskLayout(browser, base, size, touch, name);
      add(`版面：首頁問大哥（${label}）`, "標題列、物品清單、對話框都在畫面裡，互相不重疊", l.bad.length ? l.bad.join("、") : "沒有重疊", l.bad.length === 0, l.errors);
    }
  }
  {
    const r = await askRun(browser, base, data);
    const o = r.o;
    add("關卡裡問大哥", "在場景裡開對話框（不是聊天視窗）、倒數停住、回答有正確投放點和出處；問過再丟對是 70 分",
      `對話框 ${yn(o.opened)}、時間停住 ${yn(o.held)}、答案正確 ${yn(o.answer)}、關得掉 ${yn(o.closed)}、得 ${o.score} 分`, o.opened && o.held && o.answer && o.closed && o.score === 70, r.errors);
  }
  {
    const r = await lookRun(browser, base);
    const o = r.o;
    add("自由模式：滑鼠直接轉視角", "按「自由模式」後滑鼠鎖在畫面裡，移動就轉視角；提示上「E」「左鍵」兩顆鍵並排、提示在畫面正中間；Esc 放開滑鼠並暫停；到「暫停 → 設定」改成「按住拖曳」後不鎖滑鼠，拖曳才轉",
      `一進去就鎖住 ${yn(o.lockedAtStart)}、移動會轉 ${yn(o.turned)}、不會亂跳 ${yn(o.noJump)}、提示的兩顆鍵並排 ${yn(o.keys)}、Esc 暫停 ${yn(o.escPauses)}、${o.lookLabel}、拖曳模式不鎖 ${yn(o.dragNoLock)}、拖曳會轉 ${yn(o.dragTurns)}`,
      o.lockedAtStart && o.turned && o.noJump && o.keys && o.escPauses && o.dragNoLock && o.dragTurns, r.errors);
  }
  {
    const r = await wikiRun(browser, base, data);
    const o = r.o;
    add("內建小百科：內容跟題庫一致", `首頁列出 ${Object.keys(data.items).length} 樣東西和 ${data.bins.length} 種去處；每一樣的部件、丟哪裡、做法、原文、出處連結都跟題庫一字不差；搜尋、去處頁、出處頁的數量正確`,
      `首頁 ${yn(o.home)}、搜尋「電池」${o.hits} 樣 ${yn(o.search)}、對不上的東西 ${o.badItems.length} 樣、去處頁 ${yn(o.bins)}、出處頁 ${yn(o.sources)}、Esc 一層層退 ${yn(o.back)}`,
      o.home && o.search && o.badItems.length === 0 && o.bins && o.sources && o.back, r.errors);
    add("內建小百科：遊戲中打開、錯題、複習", "關卡中從暫停打開小百科，倒數停住，關掉回到暫停；丟錯的東西在結算可以直接點開、標成丟錯過；首頁「考考我」會先出丟錯的，答對就從複習清單拿掉",
      `倒數停住再繼續 ${yn(o.pause)}、結算點開那一樣 ${yn(o.resultLink)}、${o.reviewLabel}、複習後清掉 ${yn(o.review)}`, o.pause && o.resultLink && o.review, []);
  }
  {
    const r = await settingsRun(browser, base);
    const o = r.o;
    add("設定", "音量、語音、每秒張數馬上生效並記住；換畫質會重新載入並回到設定；重設進度要按兩次，等級和紀錄清掉、設定留著",
      `打開 ${yn(o.opened)}、音量 ${yn(o.volume)}、語音 ${yn(o.voice)}、每秒張數 ${yn(o.fps)}、畫質換成省電 ${yn(o.quality)}、重新載入後設定還在 ${yn(o.kept)}、先問一次 ${yn(o.resetAsk)}、重設 ${yn(o.reset)}`,
      o.opened && o.volume && o.voice && o.fps && o.quality && o.kept && o.resetAsk && o.reset, r.errors);
  }
  {
    const r = await guideRun(browser, base);
    const o = r.o;
    add("自由模式：新手任務", "第一次玩有四個小目標（撿 3 樣、丟對 1 樣、進店、問大哥），自己一塊、列成清單、現在這一個寫著怎麼做；每個做完 +5 經驗；全部做完就收起來，之後不再出現",
      `一開始顯示 ${yn(o.first)}、自己一塊列出四個目標 ${yn(o.card)}、撿 3 樣 ${yn(o.pick)}、進店 ${yn(o.shop)}、問大哥 ${yn(o.ask)}、丟對 ${yn(o.thrown)}、做完收起來 ${yn(o.hidden)}、有記住 ${yn(o.stored)}、下次不出現 ${yn(o.gone)}`,
      o.first && o.card && o.pick && o.shop && o.ask && o.thrown && o.hidden && o.stored && o.gone, r.errors);
    add("自由模式：打電話給大哥", "電話裡第一句要跟垃圾車的狀況對得上：車還沒來說「車還在別條巷子」，車停著的時候說「車還停著」", `對得上 ${yn(o.hello)}`, o.hello, []);
  }
  {
    const r = await mobileRun(browser, base);
    const o = r.o;
    add("手機的防護設定", "不能縮放、不能選字、不能把頁面拉動；有加到主畫面用的圖示和設定檔；手機預設用省電畫質並自動調整；切到別的 App 會自己暫停",
      `全螢幕設定 ${yn(o.viewport && o.webapp)}、不選字 ${yn(o.noSelect)}、不縮放 ${yn(o.touchAction)}、不拉動 ${yn(o.overscroll)}、設定檔 ${yn(o.manifest)}、圖示 ${o.icon}px、畫質 ${o.quality}／自動調整 ${yn(o.adaptive)}、自動暫停 ${yn(o.autoPause)}`,
      o.viewport && o.webapp && o.noSelect && o.touchAction && o.overscroll && o.manifest && o.icon === 180 && o.quality === "low" && o.adaptive && o.autoPause, r.errors);
  }
  {
    const r = await saidRun(browser, base, data);
    const o = r.o;
    add("大哥的話可以翻小百科", "大哥講完一樣東西，按 B 或點那句話就翻開小百科的那一頁，倒數停住，關掉才繼續；不是在講東西的話不能點",
      `有標示 ${yn(o.marked)}、按 B 打開 ${yn(o.keyOpens)}、關掉繼續 ${yn(o.resumes)}、用點的打開 ${yn(o.clickOpens)}、一般的話不能點 ${yn(o.plainNoLink)}`, o.marked && o.keyOpens && o.resumes && o.clickOpens && o.plainNoLink, r.errors);
    add("被擋住時的剪影", "玩家走到電線桿、柱子、車子後面時還看得到人：玩家身上有一層只在被擋住時才畫的剪影，而且所有人都排在場景之後才畫（站在別人後面不會出現剪影）",
      `剪影 ${o.xray.layers} 層、順序正確 ${yn(o.xray.ok)}`, o.xray.ok, []);
  }
  {
    const r = await flowRun(browser, base);
    const o = r.o, st = o.stat;
    add("換行只斷在詞和詞中間", "一句話換行時不會把一個詞切成兩半（例如「油／漬」「垃圾／車」）：題庫每一句切完再接回去要一字不差、不能有落單的字、投放點名稱不能被拆開；最窄的手機遇到最長的名稱也不能凸出框外",
      `試了 ${st.texts} 句（切成 ${st.units} 段）：接回去不一樣 ${st.lossy} 句、落單的字 ${st.lone} 個、名稱被拆開 ${st.split} 次；327 寬手機＋最長名稱：提示在框內 ${yn(o.prompt)}、大哥的話在框內 ${yn(o.say)}、短訊息在框內 ${yn(o.toast)}`,
      st.texts > 400 && st.lossy === 0 && st.lone === 0 && st.split === 0 && o.prompt && o.say && o.toast, r.errors);
    add("對話框的打字機", "整段先排好、還沒打到的字先藏著，所以打字的時候框不會變高、字不會在行和行之間跳；打到一半按一下直接打完，再按一下才是選答案",
      `一開始藏著 ${o.type.g0} 段 → 0.26 秒後 ${o.type.g1} 段 → 按一下 ${o.type.g2} 段；框的高度 ${o.type.h0}／${o.type.h1}／${o.type.h2}；通過 ${yn(o.type.ok)}`, o.type.ok, []);
  }
  for (const sc of await screens(browser, base)) add(`畫面：${sc.name}`, "正常顯示、沒有錯誤", "已截圖", true, sc.errors);

  await browser.close();
  server.close();
  const pass = rows.filter((x) => x.ok).length;
  const secs = Math.round((Date.now() - started) / 1000);
  const md = [
    "# 自動測試報告", "",
    `- 時間：${new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}（台北時間）`,
    `- 結果：**${pass} / ${rows.length} 通過**，花了 ${secs} 秒`,
    "- 方法：無頭 Chromium 開遊戲，用手動時鐘（`?manual=1`）一步一步玩；截圖在 `tests/shots/`", "",
    "| 情境 | 預期 | 實際 | 結果 |", "|---|---|---|---|",
    ...rows.map((x) => `| ${x.name} | ${x.expect} | ${x.actual} | ${x.ok ? "✅" : "❌ " + x.errors.join("；")} |`), "",
  ].join("\n");
  fs.writeFileSync(path.join(__dirname, "report.md"), md);
  console.log(`\n${pass}/${rows.length} 通過，${secs} 秒，報告：tests/report.md`);
  process.exit(pass === rows.length ? 0 : 1);
})();
