// 內建的小百科：不用離開遊戲就能查每樣東西怎麼丟。
// 內容全部讀題庫（data/game-data.json，從第九週的「垃圾分類小百科」轉出來的）：
// 每個部件丟哪裡、怎麼處理、官方原文、出處連結、常見錯誤。這個檔只負責排版和搜尋，不寫任何分類知識。
import { $, el } from "./util.js";
import { binIconImg } from "./icons.js";
import { learned, missed, review } from "./rank.js";

const STATUS = [["all", "全部"], ["ok", "丟對過"], ["bad", "丟錯過"], ["new", "還沒遇過"]];

export class Wiki {
  constructor({ data, audio, siteUrl = "", onOpen = null, onClose = null }) {
    Object.assign(this, { data, audio, siteUrl, onOpen, onClose });
    this.bins = Object.fromEntries(data.bins.map((b) => [b.id, b]));
    this.items = Object.values(data.items);
    this.cats = data.categories;
    this.stack = [];
    this.cat = "all";
    this.status = "all";
    this.query = "";
    this.isOpen = false;
    $("wiki-close").onclick = () => this.close();
    $("wiki-back").onclick = () => this.back();
  }

  // target：不給＝首頁；物品 id；"bin:recycle"；"sources"；"search:關鍵字"
  open(target = "home") {
    const fresh = !this.isOpen, body = $("wiki-body");
    if (fresh) {
      this.stack = []; this.query = ""; this.cat = "all"; this.status = "all"; this.homeScroll = 0;
      this.lastFocus = document.activeElement;
      this.onOpen?.(); this.audio.sfx("open");
    }
    this.isOpen = true;
    $("screen-wiki").hidden = false;
    if (target.startsWith("search:")) { this.query = target.slice(7); this.cat = "all"; this.status = "all"; target = "home"; }
    const top = this.stack[this.stack.length - 1];
    if (top === "home") this.homeScroll = body.scrollTop;      // 記住首頁捲到哪，按上一頁回來時還在原地
    if (top !== target) this.stack.push(target);
    this.render();
    body.scrollTop = 0;
    if (fresh) $("wiki-close").focus({ preventScroll: true });
  }
  back() {
    if (this.stack.length <= 1) { this.close(); return; }
    this.stack.pop();
    this.audio.sfx("back");
    this.render();
    $("wiki-body").scrollTop = this.stack[this.stack.length - 1] === "home" ? this.homeScroll : 0;
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    $("screen-wiki").hidden = true;
    this.audio.sfx("back");
    this.onClose?.();
    try { if (this.lastFocus?.isConnected) this.lastFocus.focus({ preventScroll: true }); } catch { /* 原本的按鈕不見了就算了 */ }
    this.lastFocus = null;
  }

  render() {
    const t = this.stack[this.stack.length - 1] || "home";
    this.have = learned(); this.bad = missed(); this.todo = review();
    $("wiki-back").hidden = this.stack.length <= 1;
    const body = $("wiki-body");
    let title = "垃圾分類小百科", view;
    if (t === "home") view = this.home();
    else if (t === "sources") { title = "資料出處"; view = this.sources(); }
    else if (t.startsWith("bin:")) { const b = this.bins[t.slice(4)]; title = b ? b.name : title; view = b ? this.binView(b) : this.home(); }
    else { const it = this.data.items[t]; title = it ? it.name : title; view = it ? this.itemView(it) : this.home(); }
    $("wiki-title").textContent = title;
    body.replaceChildren(...view);
  }

  // ---------- 小零件 ----------
  binPill(id, small = false) {
    const b = this.bins[id];
    return el("button", { type: "button", class: `wk-bin ${small ? "small" : ""}`, style: `--c:${b.color}`, title: `看「${b.name}」是什麼`, onclick: () => this.open(`bin:${id}`) },
      [b.label ? binIconImg(id, b.color) : el("i", { class: "q", text: "？" }), b.label || b.name]);
  }
  srcLine(part) {
    const s = this.data.sources[part.docs[0]];
    if (!s) return null;
    return el("p", { class: "wk-src" }, ["出處：", el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.link_name || s.title }), `（${s.org}）`]);
  }
  statusOf(it) { return this.have.has(it.id) ? "ok" : this.bad[it.id] ? "bad" : "new"; }
  matches(it) {
    const q = this.query.trim();
    if (this.cat !== "all" && it.category !== this.cat) return false;
    if (this.status === "ok" && !this.have.has(it.id)) return false;
    if (this.status === "bad" && !this.bad[it.id]) return false;
    if (this.status === "new" && (this.have.has(it.id) || this.bad[it.id])) return false;
    if (!q) return true;
    return [it.name, ...(it.aliases || []), ...it.parts.map((p) => p.part)].some((n) => n && (n.includes(q) || q.includes(n)));
  }
  list() { return this.items.filter((it) => this.matches(it)); }

  // ---------- 首頁：五種去處、分類、全部物品 ----------
  home() {
    const done = this.items.filter((it) => this.have.has(it.id)).length;
    const search = el("input", { id: "wiki-search", type: "search", maxlength: "20", placeholder: "打字找：珍奶、電池、便當盒…", autocomplete: "off", "aria-label": "找東西", value: this.query });
    search.oninput = () => { this.query = search.value; this.fill(); };
    const chip = (on, label, fn) => el("button", { type: "button", class: `wk-chip ${on ? "on" : ""}`, text: label, onclick: () => { fn(); this.audio.sfx("click"); this.render(); } });
    this.grid = el("ul", { class: "wk-grid" });
    this.count = el("span", { class: "count" });
    const out = [
      el("p", { class: "wk-lead" }, [`收錄 ${this.items.length} 樣常見的垃圾，每一樣寫明要拆成哪幾個部分、各自丟哪裡，並附上官方原文和出處。你在遊戲裡丟對過 ${done} 樣。各縣市規定可能不同，實際丟法以所在地清潔隊的公告為準。`]),
      el("h3", { text: "五種去處" }),
      el("div", { class: "wk-bins" }, this.data.bins.map((b) => el("button", { type: "button", class: "wk-bincard", style: `--c:${b.color}`, onclick: () => this.open(`bin:${b.id}`) }, [
        b.label ? binIconImg(b.id, b.color) : el("i", { class: "q", text: "？" }),
        el("b", { text: b.label || b.name }), el("span", { text: b.label ? b.name : "不計分" }),
      ]))),
      el("div", { class: "wk-find" }, [el("h3", { text: "所有東西" }), this.count]),
      search,
      el("div", { class: "wk-chips" }, [chip(this.cat === "all", "全部", () => { this.cat = "all"; }), ...this.cats.map((c) => chip(this.cat === c.id, c.name, () => { this.cat = c.id; }))]),
      el("div", { class: "wk-chips" }, STATUS.map(([id, label]) => chip(this.status === id, label, () => { this.status = id; }))),
      this.grid,
      el("p", { class: "wk-foot" }, [
        el("button", { type: "button", class: "mini", text: "資料出處與整理方式", onclick: () => this.open("sources") }),
        this.siteUrl ? el("a", { class: "mini ghost", href: this.siteUrl, target: "_blank", rel: "noopener", text: "網站版小百科（另開視窗）" }) : null,
      ].filter(Boolean)),
    ];
    this.fill();
    return out;
  }
  fill() {
    const list = this.list();
    this.count.textContent = `${list.length} 樣`;
    this.grid.replaceChildren(...(list.length ? list.map((it) => {
      const st = this.statusOf(it);
      const bins = [...new Set(it.parts.map((p) => p.bin))];
      return el("li", {}, [el("button", { type: "button", class: `wk-item ${st}`, onclick: () => { this.audio.sfx("click"); this.open(it.id); } }, [
        el("span", { class: "pe", text: it.emoji }), el("span", { class: it.name.length > 5 ? "pn long" : "pn", text: it.name }),
        el("span", { class: "dots" }, bins.map((b) => el("i", { style: `background:${this.bins[b].color}`, title: this.bins[b].label || this.bins[b].name }))),
      ])]);
    }) : [el("li", { class: "empty", text: "找不到符合的東西。換個說法，或把上面的篩選改回「全部」。" })]));
  }

  // ---------- 一樣東西 ----------
  itemView(it) {
    const cat = this.cats.find((c) => c.id === it.category);
    const list = this.list().some((x) => x.id === it.id) ? this.list() : this.items;
    const i = list.findIndex((x) => x.id === it.id), prev = list[i - 1], next = list[i + 1];
    const st = this.statusOf(it);
    const levels = this.data.levels.filter((lv) => lv.items.includes(it.id));
    const go = (x) => { this.stack[this.stack.length - 1] = x.id; this.audio.sfx("click"); this.render(); $("wiki-body").scrollTop = 0; };
    return [
      el("div", { class: "wk-hero" }, [
        el("span", { class: "big", text: it.emoji }),
        el("div", {}, [
          el("div", { class: "wk-tags" }, [
            cat ? el("span", { class: "chip", text: cat.name }) : null,
            st === "ok" ? el("span", { class: "chip done", text: "你丟對過 ✓" }) : null,
            this.bad[it.id] ? el("span", { class: "chip miss", text: `丟錯過 ${this.bad[it.id]} 次` }) : null,
            this.todo.has(it.id) ? el("span", { class: "chip local", text: "複習清單" }) : null,
          ].filter(Boolean)),
          it.aliases?.length ? el("p", { class: "wk-alias", text: `也叫：${it.aliases.join("、")}` }) : null,
          el("p", { class: "wk-sum", text: it.parts.length > 1 ? `要拆成 ${it.parts.length} 個部分，各自丟不同地方。` : "整個丟同一個地方。" }),
        ].filter(Boolean)),
      ]),
      el("h3", { text: "怎麼丟" }),
      el("ol", { class: "wk-parts" }, it.parts.map((p) => el("li", {}, [
        el("div", { class: "wk-row" }, [el("b", { text: p.part }), el("span", { class: "arrow", text: "→" }), this.binPill(p.bin)]),
        el("p", { class: "wk-how", text: `${p.how}。` }),
        el("p", { class: "quote", text: `「${p.quotes[0]}」` }),
        this.srcLine(p),
      ].filter(Boolean)))),
      el("div", { class: "wk-notes" }, [
        it.mistake ? el("div", { class: "wk-note bad" }, [el("b", { text: "常見錯誤" }), el("p", { text: it.mistake })]) : null,
        it.brother ? el("div", { class: "wk-note dage" }, [el("img", { src: "assets/img/dage-tip.jpg", alt: "" }), el("div", {}, [el("b", { text: "大哥說" }), el("p", { text: it.brother })])]) : null,
        it.local_note ? el("div", { class: "wk-note local" }, [el("b", { text: "各地規定不同" }), el("p", { text: it.local_note })]) : null,
      ].filter(Boolean)),
      levels.length ? el("p", { class: "wk-where", text: `關卡挑戰會遇到：${levels.map((lv) => `第 ${lv.level} 關「${lv.name}」`).join("、")}` }) : null,
      el("div", { class: "wk-nav" }, [
        el("button", { type: "button", class: "btn quiet small", disabled: prev ? null : "", onclick: () => prev && go(prev) }, [prev ? `← ${prev.name}` : "← 沒有了"]),
        el("button", { type: "button", class: "btn quiet small", disabled: next ? null : "", onclick: () => next && go(next) }, [next ? `${next.name} →` : "沒有了 →"]),
      ]),
    ].filter(Boolean);
  }

  // ---------- 一種去處 ----------
  binView(b) {
    const parts = [];
    for (const it of this.items) it.parts.forEach((p) => { if (p.bin === b.id) parts.push({ it, p }); });
    const docs = (b.docs || []).map((d) => this.data.sources[d]).filter(Boolean);
    return [
      el("div", { class: "wk-hero bin", style: `--c:${b.color}` }, [
        b.label ? binIconImg(b.id, b.color, "bin-ico big") : el("i", { class: "q big", text: "？" }),
        el("div", {}, [
          el("p", { class: "wk-sum", text: b.label ? `遊戲裡的投放點：${b.label}（${b.where}）` : `遊戲裡不計分：${b.where}` }),
          b.desc ? el("p", { text: b.desc }) : null,
        ].filter(Boolean)),
      ]),
      b.handover ? el("h3", { text: "怎麼交出去" }) : null,
      b.handover ? el("p", { class: "wk-how", text: b.handover }) : null,
      docs.length ? el("p", { class: "wk-src" }, ["出處：", ...docs.flatMap((s, i) => [i ? "、" : "", el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.link_name || s.title })])]) : null,
      el("h3", { text: `哪些東西丟這裡（${parts.length} 個）` }),
      el("div", { class: "wk-list" }, parts.map(({ it, p }) => el("button", { type: "button", class: "wk-part", onclick: () => this.open(it.id) }, [
        el("span", { class: "pe", text: it.emoji }), it.parts.length < 2 ? it.name : p.part.includes(it.name) ? p.part : `${it.name}・${p.part}`,
      ]))),
    ].filter(Boolean);
  }

  // ---------- 資料出處 ----------
  sources() {
    const used = {};
    for (const it of this.items) for (const p of it.parts) for (const d of p.docs) used[d] = (used[d] || 0) + 1;
    const src = this.data.source || {};
    return [
      el("p", { class: "wk-lead", text: "這份小百科的每一句「怎麼丟」都有出處。做法是先把下面這些官方資料整理成原始資料，再逐樣物品對照原文寫出要拆成哪幾個部分、各自丟哪裡；資料沒有寫的不自己補，各縣市做法不同的就標成「依當地規定」。遊戲的題目、大哥的回答都只讀這一份資料。" }),
      el("ol", { class: "wk-sources" }, Object.entries(this.data.sources).map(([id, s]) => el("li", {}, [
        el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.link_name || s.title }),
        el("span", { text: `${s.title}・${s.org}${used[id] ? `・${used[id]} 個部件引用` : ""}` }),
      ]))),
      el("p", { class: "wk-where", text: `資料版本：${src.commit || ""}，轉成遊戲題庫的日期 ${this.data.generated || ""}。各縣市規定可能不同，實際丟法以所在地清潔隊公告為準；也可以撥環境部資源回收免付費專線詢問。` }),
      this.siteUrl ? el("p", { class: "wk-foot" }, [el("a", { class: "mini ghost", href: this.siteUrl, target: "_blank", rel: "noopener", text: "網站版小百科（另開視窗）" })]) : null,
      el("h3", { text: "遊戲用到的素材" }),
      el("ul", { class: "wk-credits" }, [
        ["3D 畫面", "three.js（MIT 授權）；場景、人物、車子都是用程式拼出來的，沒有用現成的模型"],
        ["標題字型", "昭源環方 Chiron GoRound TC（SIL OFL 1.1）"],
        ["表情符號圖案", "Twemoji（CC-BY 4.0）"],
        ["音樂與音效", "垃圾車音樂是貝多芬〈給愛麗絲〉的開頭（公有領域），所有聲音都由程式即時合成，沒有用音檔"],
        ["大哥的頭像", "第十二週作業時用 ChatGPT 依自己寫的風格說明產生"],
      ].map(([k, v]) => el("li", {}, [el("b", { text: `${k}：` }), v]))),
    ].filter(Boolean);
  }
}
