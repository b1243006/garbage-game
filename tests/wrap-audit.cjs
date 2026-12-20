// 找「跳行」：把每個畫面、每種螢幕大小都走一遍，量每一段字實際排成幾行。
//   wrap   ＝ 應該只有一行的東西（按鈕、標籤、標題、數字）被擠成兩行
//   orphan ＝ 一段話的最後一行只剩一兩個字
// 用法跟 e2e 一樣：node tests/wrap-audit.cjs [螢幕名稱…]，不給名稱就全部跑。結果寫在 tests/wrap-report.md。
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const ROOT = path.resolve(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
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
let BASE = "";
const launch = () => chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const open = async (b, q, vp, errs) => {
  const touch = vp.width < 900 || (vp.width < 1100 && vp.height > vp.width);
  const p = await b.newPage({ viewport: vp, hasTouch: touch, isMobile: touch });
  p.on("pageerror", (e) => errs.push("PE " + e.message));
  await p.goto(`${BASE}/index.html?${q}`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 90000 });
  await p.waitForTimeout(300);
  return p;
};
const AUDIT = `window.__audit = (label) => {
  const out = [];
  const SINGLE = 'button:not(.level-card):not(.title-hot):not(.pick), .btn, .chip, kbd, .count, .lv-twist, .secs, h2, h3, .strong, .pn, .tbtn, .mini, .q-head, #hud-phase, #hud-time, .rank-line, .desk-bar, .hud-box b, .name, .lv-clock, .xp-text, label, .tile, .dlg-name, .picker-head, .hand-head, #hand-name, #hand-count, .slot, #lvup-name, #lvup-perk, .lock-hint, .who, th, .wk-chip, .wk-bin, .set-row > span, .goal, .guide b, .corner, .fps, .wk-part, .wk-bincard b, .wk-bincard span, .seg button, .wk-row b, #wiki-title, output, .guide-head b, #guide-step, .guide-list li > span, .guide-now b, .say-more, .dlg-top b, #dlg-voice';
  const INLINE = /^(inline|inline-block|inline-flex|contents)$/;
  const shown = (p) => { for (let e = p; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false; } return true; };
  // 一段字排成幾行、最後一行多寬
  const measure = (node) => {
    const range = document.createRange(); range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) return null;
    const tops = []; for (const r of rects) if (!tops.some((y) => Math.abs(y - r.top) < r.height * 0.6)) tops.push(r.top);
    const lastTop = Math.max(...tops);
    const last = rects.filter((r) => Math.abs(r.top - lastTop) < r.height * 0.6);
    return { lines: tops.length, lastW: Math.max(...last.map((r) => r.right)) - Math.min(...last.map((r) => r.left)) };
  };
  const name = (e) => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).join('.') : '') || e.tagName;
  // 按鍵提示、數字標籤這種小東西：裡面不管放幾個零件（包含用 CSS 的 ::after 加上去的字，那種字量不到行數），都只能排成一排。
  // 量它的盒子：內容比盒子高，或盒子比一行字高出很多，就是疊成兩排了。
  for (const e of document.querySelectorAll('kbd, #prompt .keys, .count, .corner, #guide-step, .say-more, .chip, .secs')) {
    if (e.closest('[hidden], script, style') || !shown(e) || !e.getClientRects().length) continue;
    const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs * 1.3;
    const inner = e.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (e.scrollHeight - e.clientHeight > 1 || inner > Math.max(lh, 26) * 1.8) out.push({ label, kind: 'wrap', sel: name(e), text: (e.textContent.trim() + ' ' + [getComputedStyle(e, '::before').content, getComputedStyle(e, '::after').content].filter((c) => c && c !== 'none' && c !== 'normal').join(' ')).slice(0, 46), lines: 2 });
  }
  const blocks = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const t = n.textContent.trim(); if (t.length < 2) continue;
    const p = n.parentElement; if (!p || p.closest('[hidden], script, style, noscript') || !shown(p)) continue;
    const single = p.closest(SINGLE);
    if (single) { const m = measure(n); if (m && m.lines > 1) out.push({ label, kind: 'wrap', sel: name(single), text: t.slice(0, 46), lines: m.lines }); continue; }
    // 孤字要看「整段」的最後一行（一段裡有連結、粗體時，單看其中一小段會誤判）
    let blk = p; while (blk !== document.body && INLINE.test(getComputedStyle(blk).display)) blk = blk.parentElement;
    blocks.add(blk);
  }
  for (const blk of blocks) {
    if ([...blk.children].some((c) => !INLINE.test(getComputedStyle(c).display) && c.textContent.trim())) continue;     // 裡面還有別的段落：各自算
    const m = measure(blk); if (!m || m.lines < 2) continue;
    const fs = parseFloat(getComputedStyle(blk).fontSize);
    if (m.lastW < fs * 2.4) out.push({ label, kind: 'orphan', sel: name(blk), text: blk.textContent.trim().replace(/\\s+/g, ' ').slice(0, 46), lines: m.lines });
  }
  return out;
};`;
const VPS = { pc: [1280, 720], laptop: [1366, 650], short: [1280, 580], user: [1544, 739], hd: [1920, 950], phone: [390, 844], small: [360, 640], tiny: [327, 665], wide: [844, 390], widesmall: [740, 360], pad: [768, 1024], padwide: [1024, 768] };
(async () => {
  const want = process.argv.slice(2);
  const server = await serve(); BASE = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(); const all = [];
  for (const [vn, [w, h]] of Object.entries(VPS)) {
    if (want.length && !want.includes(vn)) continue;
    const errs = [];
    const mk = async (q) => { const p = await open(b, 'manual=1&mute=1&' + q, { width: w, height: h }, errs); await p.evaluate(AUDIT); return p; };
    const A = async (p, label) => { await p.waitForTimeout(120); const r = await p.evaluate((l) => window.__audit(l), label); for (const x of r) all.push({ vp: vn, ...x }); };
    const G = (p, f, a) => p.evaluate(f, a);
    const step = (p, s) => p.evaluate((s) => window.__game.step(s), s);
    const state = (p) => G(p, () => window.__game.state());
    const WRONG = { trash: 'recycle', recycle: 'trash', food: 'trash', special: 'trash', bulky: 'trash' };
    // 選單
    let p = await mk('seed=3');
    await step(p, 1);
    // 先確認這支檢查自己抓得到：放一段一定會剩孤字的字、一顆一定會被擠成兩行的按鈕
    const probe = await G(p, () => {
      const a = Object.assign(document.createElement('p'), { id: '__probe', textContent: '一二三四五六' });
      a.style.cssText = 'position:fixed;left:0;top:0;width:5.2em;font-size:16px;margin:0;text-wrap:wrap;line-break:auto;';
      const b = Object.assign(document.createElement('button'), { id: '__probe2', textContent: '一二三四五' });
      b.style.cssText = 'position:fixed;left:0;top:80px;width:3em;font-size:16px;padding:0;border:0;white-space:normal;';
      // 第三種：一顆按鍵提示，用 CSS 在後面多加幾個字，結果上下疊成兩排（12/19 真的發生過的錯）
      const c = Object.assign(document.createElement('kbd'), { id: '__probe3', textContent: 'E' });
      c.style.cssText = 'position:fixed;left:0;top:140px;';
      const st = Object.assign(document.createElement('style'), { textContent: '#__probe3::after { content: "／左鍵"; font-size: 11px; }' });
      document.body.append(a, b, c, st);
      const r = window.__audit('probe');
      a.remove(); b.remove(); c.remove(); st.remove();
      return { orphan: r.some((x) => x.kind === 'orphan' && x.sel.includes('__probe')), wrap: r.some((x) => x.kind === 'wrap' && x.sel.includes('__probe2')), stack: r.some((x) => x.kind === 'wrap' && x.sel.includes('__probe3')) };
    });
    if (!probe.orphan || !probe.wrap || !probe.stack) { console.log('檢查工具自己壞了：', probe); process.exit(2); }
    await A(p, 'title');
    for (const s of ['levels', 'howto', 'stickers']) { await G(p, (s) => window.__game.showScreen(s), s); await A(p, s); }
    if (await G(p, () => !!document.getElementById('screen-wiki'))) {
      await G(p, () => window.__game.openWiki()); await A(p, 'wiki-home');
      await G(p, () => window.__game.openWiki('bubble-tea')); await A(p, 'wiki-item');
      await G(p, () => window.__game.openWiki('bin:recycle')); await A(p, 'wiki-bin');
      await G(p, () => window.__game.openWiki('sources')); await A(p, 'wiki-sources');
      for (const id of Object.keys(await G(p, () => window.__game.data.items))) { await G(p, (id) => window.__game.openWiki(id), id); await A(p, 'wiki-' + id); await G(p, () => window.__game.wiki.back()); }
      for (const id of ['trash', 'food', 'special', 'bulky', 'local']) { await G(p, (id) => window.__game.openWiki('bin:' + id), id); await A(p, 'wiki-bin-' + id); await G(p, () => window.__game.wiki.back()); }
      await G(p, () => window.__game.wiki.close());
    }
    if (await G(p, () => !!document.getElementById('screen-settings'))) { await G(p, () => window.__game.openSettings()); await A(p, 'settings'); await G(p, () => document.getElementById('set-reset').click()); await A(p, 'settings-reset'); await G(p, () => window.__game.closeSettings()); }
    await p.close();
    // 關卡
    for (const lv of ['weekday', 'after-typhoon', 'hotpot-night', 'moving-out']) {
      p = await mk(`seed=5&level=${lv}`);
      await step(p, 1); await A(p, `lv-${lv}-intro`);
      await step(p, 3.5); await A(p, `lv-${lv}-stop`);
      for (let i = 0; i < 4; i++) {
        let st = await state(p);
        if (st.localOpen) { await A(p, `lv-${lv}-local`); await G(p, () => window.__game.closeLocal()); st = await state(p); }
        if (st.needPick) { await A(p, `lv-${lv}-needpick`); await G(p, () => window.__game.goPick()); await step(p, 1.5); st = await state(p); }
        if (!st.current) break;
        await G(p, (x) => window.__game.throwTo(x), i % 2 ? WRONG[st.current.bin] : st.current.bin);
        await step(p, 2.2); await A(p, `lv-${lv}-throw${i}`);
      }
      if (lv === 'weekday') {
        await G(p, () => window.__game.ctrl.askDage()); await step(p, 1); await A(p, 'lv-ask');
        await G(p, () => window.__game.talk.choose(0)); await step(p, 0.5); await A(p, 'lv-ask-answer');
        await G(p, () => window.__game.talk.close());
        await p.keyboard.press('Escape'); await A(p, 'pause'); await p.keyboard.press('Escape');
        for (let i = 0; i < 40; i++) { const st = await state(p); if (st.finished) break; if (st.localOpen) { await G(p, () => window.__game.closeLocal()); continue; } if (!st.current) { await step(p, 0.5); continue; } await G(p, (x) => window.__game.throwTo(x), i % 3 === 0 ? WRONG[st.current.bin] : st.current.bin); await step(p, 2.2); }
        await step(p, 2); await p.waitForTimeout(1500); await A(p, 'result');
      }
      await p.close();
    }
    p = await mk('seed=5&mode=spot'); await step(p, 3); await A(p, 'spot'); await G(p, () => window.__game.mark(0)); await step(p, 1); await A(p, 'spot-mark');
    await G(p, () => window.__game.ctrl.finish()); await step(p, 1); await p.waitForTimeout(1300); await A(p, 'spot-result'); await p.close();
    // 自由模式
    p = await mk('seed=21&mode=free');
    if (w > 900) await G(p, () => document.body.classList.add('locked'));     // 電腦上滑鼠鎖在畫面裡時，提示會多一顆「左鍵」；測試裡鎖不了，直接把那個狀態打開
    await step(p, 1.2); await A(p, 'free-start');
    await G(p, () => window.__game.free.endHint());
    for (let i = 0; i < 6; i++) { const st = await state(p); const pk = st.pickups.find((k) => !k.shop); if (!pk) break; await G(p, (k) => window.__game.free.teleport(k.x, k.z + 0.5), pk); await step(p, 0.2); await A(p, `free-prompt${i}`); await G(p, () => window.__game.free.use()); await step(p, 0.3); await A(p, `free-bag${i}`); }
    for (const x of [-24, -14.4, -9.6, -4.8, 0, 4.8, 24]) {
      await G(p, (x) => window.__game.free.teleport(x, -4.6), x); await G(p, (x) => window.__game.world.walkTo({ x, z: -5.6 }), x); await step(p, 1.2); await A(p, `free-door${x}`);
      await G(p, () => window.__game.free.use()); await step(p, 1.2); await A(p, `free-shop-talk${x}`);
      await G(p, () => window.__game.free.choose(0)); await step(p, 0.8); await A(p, `free-shop${x}`);
      await G(p, () => window.__game.free.exitShop()); await step(p, 1);
    }
    for (const [x, z] of [[12.3, -6.2], [-30.5, 7.6]]) { await G(p, ([x, z]) => window.__game.free.teleport(x, z), [x, z]); await step(p, 0.5); await G(p, () => window.__game.free.use()); await step(p, 1); await A(p, `free-folk${x}`); await G(p, () => window.__game.free.choose(0)); await step(p, 0.5); await A(p, `free-folk-after${x}`); }
    await A(p, 'free-quests');
    for (const [x, z, n] of [[15.2, -5.6, 'cat'], [9.8, -5.9, 'shrine'], [-16.2, -4.7, 'vending'], [1.6, 4.6, 'stop']]) { await G(p, ([x, z]) => window.__game.free.teleport(x, z), [x, z]); await step(p, 0.6); await A(p, `free-${n}`); await G(p, () => window.__game.free.use()); await step(p, 0.5); await A(p, `free-${n}-use`); }
    for (let i = 0; i < 60; i++) { const s = await state(p); if (s.truck === 'parked') break; await step(p, 1); if (i === 5) await A(p, 'free-waiting'); }
    await step(p, 0.5); await A(p, 'free-parked');
    await G(p, () => window.__game.free.callDage()); await step(p, 1); await A(p, 'free-dage');
    await G(p, () => window.__game.free.choose(0)); await step(p, 0.5); await A(p, 'free-dage-answer');
    await G(p, () => window.__game.free.closeDialog());
    for (let i = 0; i < 10; i++) {
      const st = await state(p); if (!st.current) break;
      if (st.localOpen) { await A(p, 'free-local'); await G(p, () => window.__game.free.closeLocal()); continue; }
      const right = st.current.bin === 'local' ? 'trash' : st.current.bin; const bin = i === 1 ? WRONG[right] : right;
      const pt = await G(p, (bin) => { const g = window.__game.world.standPoint(bin); return { x: g.x, z: g.z }; }, bin);
      await G(p, (pt) => window.__game.free.teleport(pt.x, pt.z), pt); await step(p, 0.3); await A(p, `free-throw-prompt${i}`);
      await G(p, (bin) => window.__game.free.throwTo(bin), bin); await step(p, 1.2); await A(p, `free-throw${i}`);
    }
    await G(p, () => window.__game.free.gainXp(200)); await step(p, 0.3); await A(p, 'free-levelup');
    await p.keyboard.press('Escape'); await A(p, 'free-pause'); await p.keyboard.press('Escape');
    await G(p, () => window.__game.ctrl.finish()); await step(p, 1); await p.waitForTimeout(1200); await A(p, 'free-result'); await p.close();
    // 首頁問大哥
    p = await mk('seed=7&mode=desk'); await p.waitForTimeout(500); await step(p, 2); await A(p, 'desk-menu');
    await G(p, () => window.__game.talk.choose(0)); await step(p, 0.3); await A(p, 'desk-picker');
    for (const id of ['bubble-tea', 'power-bank', 'eggshell', 'mattress']) { await G(p, (id) => { const g = window.__game; const it = g.data.items[id] || Object.values(g.data.items)[0]; g.desk.answerItem(it, 0); }, id); await step(p, 0.3); await A(p, `desk-answer-${id}`); }
    await G(p, () => window.__game.desk.menu()); await G(p, () => window.__game.talk.choose(1)); await step(p, 0.3);
    for (let i = 0; i < 5; i++) { await A(p, `desk-quiz${i}`); const st = await state(p); const order = ['trash', 'recycle', 'food', 'special', 'bulky']; await G(p, (k) => window.__game.talk.choose(k), i % 2 ? (order.indexOf(st.quiz.answer) + 1) % 5 : order.indexOf(st.quiz.answer)); await step(p, 0.3); await A(p, `desk-quiz-fb${i}`); await G(p, () => window.__game.talk.choose(0)); await step(p, 0.3); }
    await A(p, 'desk-quiz-end');
    for (let i = 0; i < 6; i++) { await G(p, () => window.__game.desk.mistake()); await step(p, 0.2); await A(p, `desk-mistake${i}`); }
    await G(p, () => window.__game.desk.askForm()); await step(p, 0.2); await A(p, 'desk-form');
    await p.fill('#dlg-input', '今天天氣如何'); await p.press('#dlg-input', 'Enter'); await step(p, 0.2); await A(p, 'desk-unknown');
    await p.close();
    if (errs.length) console.log(vn, 'ERRORS', errs.slice(0, 3));
  }
  // 彙整：同一個元素＋同一段字只列一次，後面寫出現在哪些螢幕
  const seen = new Map();
  for (const x of all) { const k = x.kind + '|' + x.sel + '|' + x.text; if (!seen.has(k)) seen.set(k, { ...x, vps: new Set(), labels: new Set() }); seen.get(k).vps.add(x.vp); seen.get(k).labels.add(x.label); }
  const rows = [...seen.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.sel.localeCompare(b.sel));
  const wraps = rows.filter((r) => r.kind === "wrap"), orphans = rows.filter((r) => r.kind === "orphan");
  console.log("檢查", Object.keys(VPS).filter((v) => !want.length || want.includes(v)).join("、"), "→ 單行被擠成兩行", wraps.length, "處；最後一行只剩一兩個字", orphans.length, "處");
  for (const r of rows) console.log(`${r.kind}\t[${[...r.vps].join(",")}]\t${r.sel.slice(0, 44)}\t${r.lines}行\t${r.text}\t@${[...r.labels].slice(0, 2).join(",")}`);
  const md = ["# 跳行檢查報告", "",
    `- 時間：${new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}（台北時間）`,
    `- 螢幕：${Object.entries(VPS).filter(([v]) => !want.length || want.includes(v)).map(([v, [w, h]]) => `${v} ${w}×${h}`).join("、")}`,
    `- 結果：應該單行卻換行 **${wraps.length}** 處；最後一行只剩一兩個字 **${orphans.length}** 處`, "",
    rows.length ? "| 種類 | 螢幕 | 元素 | 行數 | 文字 | 出現在 |\n|---|---|---|---|---|---|" : "沒有找到跳行。",
    ...rows.map((r) => `| ${r.kind === "wrap" ? "單行換行" : "孤字"} | ${[...r.vps].join(" ")} | \`${r.sel.slice(0, 40)}\` | ${r.lines} | ${r.text.replace(/\|/g, "／")} | ${[...r.labels].slice(0, 2).join("、")} |`), ""].join("\n");
  fs.writeFileSync(path.join(__dirname, "wrap-report.md"), md);
  await b.close();
  server.close();
  process.exit(wraps.length ? 1 : 0);
})();
