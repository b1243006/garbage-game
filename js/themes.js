// 每一關的天色。同一條巷子，換光線、天空、窗戶的燈和路上的小東西，就是不同的時間。
// 這裡只有畫面設定，沒有任何分類知識。
//
// sky：天空由上到地平線的三個顏色；sunDir：太陽（或月亮）在天空的方向；
// hemi：整體的環境光；sun：主光（會產生影子）；key：垃圾車旁邊那盞路燈的補光；
// lit：窗戶亮燈的比例（0～1）；sign：招牌發光的程度；lamp：路燈亮度；shop：店裡面的亮度；
// extras：這個天色才出現的東西。

export const THEMES = {
  dusk: {
    label: "傍晚", clock: "傍晚 6:30",
    sky: { top: "#35478c", mid: "#b8739c", hor: "#ffb27c" }, sunDir: [-0.8, 0.1, -0.59], sunCol: "#ffc98a", sunGlow: 1.0,
    fog: { color: "#e9ab93", near: 42, far: 130 },
    hemi: { sky: "#ffd9c0", ground: "#6a6398", i: 1.35 },
    sun: { color: "#ffb679", i: 2.3, pos: [-16, 10.5, 9] },
    key: { color: "#ffd9a8", i: 0 },
    lit: 0.5, sign: 0.45, lamp: 0.75, shop: 1.0, glass: "#8fa9cc",
    stars: 0, moon: 0, clouds: { color: "#ffc7ad", opacity: 0.95 }, bg: "#8f7fae",
    extras: ["motes"], card: ["#35478c", "#c97a98", "#ffb27c"], icon: "sun-low",
  },
  bluehour: {
    label: "入夜", clock: "晚上 7:40",
    sky: { top: "#101d4d", mid: "#2f3f8f", hor: "#8c6fb5" }, sunDir: [-0.7, 0.03, -0.71], sunCol: "#c98bd0", sunGlow: 0.55,
    fog: { color: "#4d4f93", near: 40, far: 125 },
    hemi: { sky: "#9aa8f5", ground: "#2e2d5c", i: 0.95 },
    sun: { color: "#aab2ff", i: 0.75, pos: [-10, 16, 10] },
    key: { color: "#ffd9a0", i: 46 },
    lit: 0.8, sign: 1.0, lamp: 1.0, shop: 1.25, glass: "#3b4f86",
    stars: 0.5, moon: 0, clouds: { color: "#6e6bb5", opacity: 0.7 }, bg: "#3a3f7d",
    extras: ["bulbs", "motes"], card: ["#101d4d", "#3a4a9c", "#9a78c0"], icon: "moon",
  },
  overcast: {
    label: "颱風過後", clock: "下午 4:10",
    sky: { top: "#5f7186", mid: "#9aa7b3", hor: "#e3d8c4" }, sunDir: [0.55, 0.3, -0.78], sunCol: "#fff1cf", sunGlow: 0.5,
    fog: { color: "#b9c1c7", near: 34, far: 105 },
    hemi: { sky: "#e3edf5", ground: "#6f7c88", i: 1.75 },
    sun: { color: "#fff0d4", i: 1.25, pos: [12, 15, 8] },
    key: { color: "#ffffff", i: 0 },
    lit: 0.12, sign: 0.2, lamp: 0, shop: 0.85, glass: "#a9b9c6",
    stars: 0, moon: 0, clouds: { color: "#8f9aa6", opacity: 1 }, bg: "#8f9aa5",
    wet: 0.8, extras: ["leaves", "puddles", "debris"], card: ["#5f7186", "#9aa7b3", "#e3d8c4"], icon: "cloud",
  },
  festive: {
    label: "過年前", clock: "上午 10:00",
    sky: { top: "#3f86d9", mid: "#8fc3f0", hor: "#f3ead2" }, sunDir: [0.62, 0.42, -0.66], sunCol: "#fff6d8", sunGlow: 0.8,
    fog: { color: "#dfe9ee", near: 46, far: 140 },
    hemi: { sky: "#f3f8ff", ground: "#8d8580", i: 1.55 },
    sun: { color: "#fff0cf", i: 2.2, pos: [13, 15, 10] },
    key: { color: "#ffffff", i: 0 },
    lit: 0.05, sign: 0.18, lamp: 0, shop: 0.9, glass: "#9cc4e8",
    stars: 0, moon: 0, clouds: { color: "#ffffff", opacity: 0.95 }, bg: "#a9bfd3",
    extras: ["lanterns", "couplets"], card: ["#3f86d9", "#8fc3f0", "#f3ead2"], icon: "lantern",
  },
  night: {
    label: "深夜", clock: "深夜 11:50",
    sky: { top: "#060b24", mid: "#101a45", hor: "#27306b" }, sunDir: [0.45, 0.5, -0.74], sunCol: "#cfd8ff", sunGlow: 0.25,
    fog: { color: "#1b2350", near: 36, far: 110 },
    hemi: { sky: "#7f90e8", ground: "#1c1f45", i: 0.72 },
    sun: { color: "#9fb0ff", i: 0.6, pos: [9, 17, 9] },
    key: { color: "#ffd59a", i: 62 },
    lit: 0.3, sign: 0.75, lamp: 1.15, shop: 1.2, glass: "#1e2a55",
    stars: 1, moon: 1, clouds: { color: "#2c3670", opacity: 0.55 }, bg: "#1c2452",
    extras: ["moths"], card: ["#060b24", "#17225a", "#2f3a7c"], icon: "moon",
  },
  rain: {
    label: "雨停的晚上", clock: "晚上 9:20",
    sky: { top: "#0b1230", mid: "#1d2552", hor: "#4a3f77" }, sunDir: [-0.5, 0.35, -0.79], sunCol: "#b9a6ff", sunGlow: 0.2,
    fog: { color: "#272c5a", near: 34, far: 100 },
    hemi: { sky: "#8f98ea", ground: "#262350", i: 0.8 },
    sun: { color: "#a6aeff", i: 0.6, pos: [-9, 17, 9] },
    key: { color: "#ffd8a8", i: 58 },
    lit: 0.7, sign: 1.15, lamp: 1.15, shop: 1.3, glass: "#232c5e",
    stars: 0.15, moon: 0, clouds: { color: "#33386f", opacity: 0.7 }, bg: "#222a5c",
    wet: 1, extras: ["puddles", "streaks", "steam"], card: ["#0b1230", "#252e66", "#5a4a8a"], icon: "drop",
  },
  noon: {
    label: "夏天中午", clock: "中午 12:30",
    sky: { top: "#1f6fd6", mid: "#62b3f2", hor: "#d9f1ff" }, sunDir: [-0.2, 0.86, -0.47], sunCol: "#ffffff", sunGlow: 0.6,
    fog: { color: "#d4ecfb", near: 50, far: 150 },
    hemi: { sky: "#ffffff", ground: "#9a8f7c", i: 1.65 },
    sun: { color: "#fff6dc", i: 2.4, pos: [-5, 20, 7] },
    key: { color: "#ffffff", i: 0 },
    lit: 0, sign: 0.15, lamp: 0, shop: 0.8, glass: "#8ec9f2",
    stars: 0, moon: 0, clouds: { color: "#ffffff", opacity: 1 }, bg: "#9cc0dd",
    extras: ["boxes"], card: ["#1f6fd6", "#62b3f2", "#d9f1ff"], icon: "sun",
  },
  morning: {
    label: "清晨", clock: "早上 6:50",
    sky: { top: "#5b8fd8", mid: "#f0b9c6", hor: "#ffe6b8" }, sunDir: [0.78, 0.14, -0.6], sunCol: "#ffe2a8", sunGlow: 0.9,
    fog: { color: "#f2d9d0", near: 44, far: 135 },
    hemi: { sky: "#fff0e4", ground: "#8188ad", i: 1.5 },
    sun: { color: "#ffd9a6", i: 2.0, pos: [15, 11, 9] },
    key: { color: "#ffffff", i: 0 },
    lit: 0.15, sign: 0.25, lamp: 0.25, shop: 0.95, glass: "#a8c3e6",
    stars: 0, moon: 0, clouds: { color: "#ffd9cf", opacity: 0.95 }, bg: "#b9a9c6",
    extras: ["motes"], card: ["#5b8fd8", "#f0b9c6", "#ffe6b8"], icon: "sun-low",
  },
};

// 哪一關用哪個天色（關卡的內容在題庫，這裡只決定畫面）
export const LEVEL_THEME = {
  weekday: "dusk",
  "drink-party": "bluehour",
  "after-typhoon": "overcast",
  "new-year-cleaning": "festive",
  "finals-week": "night",
  "hotpot-night": "rain",
  "moving-out": "noon",
  spot: "morning",
  title: "dusk",
};

export function themeFor(levelId) {
  return THEMES[LEVEL_THEME[levelId]] ? LEVEL_THEME[levelId] : "dusk";
}

// 兩個天色之間的過渡（自由模式的時間會一直走）：顏色和數字照比例混，開關類的過一半才切換。
const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixColor = (a, b, k) => "#" + hex2(a).map((v, i) => Math.round(v + (hex2(b)[i] - v) * k).toString(16).padStart(2, "0")).join("");
const mixNum = (a, b, k) => (a ?? 0) + ((b ?? 0) - (a ?? 0)) * k;
export function mixThemes(A, B, k) {
  if (k <= 0) return A;
  if (k >= 1) return B;
  const late = k >= 0.5 ? B : A;
  return {
    label: late.label, clock: late.clock,
    sky: { top: mixColor(A.sky.top, B.sky.top, k), mid: mixColor(A.sky.mid, B.sky.mid, k), hor: mixColor(A.sky.hor, B.sky.hor, k) },
    sunDir: A.sunDir.map((v, i) => mixNum(v, B.sunDir[i], k)), sunCol: mixColor(A.sunCol, B.sunCol, k), sunGlow: mixNum(A.sunGlow, B.sunGlow, k),
    fog: { color: mixColor(A.fog.color, B.fog.color, k), near: mixNum(A.fog.near, B.fog.near, k), far: mixNum(A.fog.far, B.fog.far, k) },
    hemi: { sky: mixColor(A.hemi.sky, B.hemi.sky, k), ground: mixColor(A.hemi.ground, B.hemi.ground, k), i: mixNum(A.hemi.i, B.hemi.i, k) },
    sun: { color: mixColor(A.sun.color, B.sun.color, k), i: mixNum(A.sun.i, B.sun.i, k), pos: A.sun.pos.map((v, i) => mixNum(v, B.sun.pos[i], k)) },
    key: { color: mixColor(A.key.color, B.key.color, k), i: mixNum(A.key.i, B.key.i, k) },
    lit: mixNum(A.lit, B.lit, k), sign: mixNum(A.sign, B.sign, k), lamp: mixNum(A.lamp, B.lamp, k), shop: mixNum(A.shop, B.shop, k), glass: late.glass,
    stars: mixNum(A.stars, B.stars, k), moon: late.moon, clouds: { color: mixColor(A.clouds.color, B.clouds.color, k), opacity: mixNum(A.clouds.opacity, B.clouds.opacity, k) },
    bg: mixColor(A.bg, B.bg, k), wet: mixNum(A.wet, B.wet, k), extras: late.extras,
  };
}
