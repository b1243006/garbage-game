// 小工具：亂數、DOM、儲存。遊戲邏輯不放這裡。

// 可以指定種子的亂數（mulberry32）。同一個種子每次出題順序都一樣，方便測試和錄影。
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const pick = (list, rng) => list[Math.floor(rng() * list.length)];

export const $ = (id) => document.getElementById(id);

// 建立元素：el("div", { class: "x", text: "…" }, [子元素])
export function el(tag, attrs = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k === "html") n.innerHTML = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [].concat(children)) if (c !== null && c !== undefined) n.append(c);
  return n;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// localStorage 在部分瀏覽器（無痕、嵌入頁）會丟錯，所以一律包起來。
export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem("gg:" + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem("gg:" + key, JSON.stringify(value)); } catch { /* 存不了就算了 */ }
  },
};

export function params() {
  const p = new URLSearchParams(location.search);
  const num = (k, d) => (p.has(k) && !Number.isNaN(Number(p.get(k))) ? Number(p.get(k)) : d);
  return {
    seed: num("seed", 0),
    speed: num("speed", 1),
    level: p.get("level") || "",
    mode: p.get("mode") || "",
    mute: p.get("mute") === "1",
    quality: p.get("quality") || "",
    bot: p.get("bot") || "",
    manual: p.get("manual") === "1",
    record: p.get("record") === "1",
    fps: p.get("fps") === "1",           // 顯示每秒張數
    tutorial: p.get("tutorial") || "",   // 1 = 一定顯示新手教學，0 = 不顯示
    theme: p.get("theme") || "",         // 選單畫面想看哪個天色（預覽用）
  };
}

export function formatTime(t) {
  const s = Math.max(0, Math.ceil(t));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
