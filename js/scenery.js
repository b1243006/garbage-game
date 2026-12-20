// 場景（不會動的部分）：天空、遠山、地面、對面那一排透天厝和店面。
// 店名都是虛構的，不用真實品牌。
import * as THREE from "three";
import { COLOR, FONT, G, mesh, box, rbox, toon, lambert, basic, canvasTexture, seeded, glowSprite } from "./gfx.js";

export const ROW = { pitch: 4.8, width: 4.7, frontZ: -6.3, depth: 4.6, shopZ: -7.8, floorH: 2.9, groundH: 3.0 };
export const SIDEWALK_Y = 0.19;

// ---------- 天空 ----------
export function makeSky() {
  const uniforms = {
    cTop: { value: new THREE.Color("#35478c") }, cMid: { value: new THREE.Color("#b8739c") }, cHor: { value: new THREE.Color("#ffb27c") },
    sunDir: { value: new THREE.Vector3(-0.8, 0.1, -0.59) }, sunCol: { value: new THREE.Color("#ffc98a") }, sunGlow: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cHor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunGlow;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 c = mix(cHor, cMid, smoothstep(-0.02, 0.2, h));
        c = mix(c, cTop, smoothstep(0.14, 0.62, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        c += sunCol * (pow(s, 10.0) * 0.28 + pow(s, 90.0) * 0.5 + smoothstep(0.9985, 0.9993, s) * 0.9) * sunGlow;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 18), mat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return { dome, uniforms };
}

export function makeStars() {
  const rnd = seeded(77);
  const pos = [];
  for (let i = 0; i < 320; i++) {
    const a = rnd() * Math.PI * 2, e = 0.06 + rnd() * 1.2;
    pos.push(Math.cos(a) * Math.cos(e) * 240, Math.sin(e) * 240, Math.sin(a) * Math.cos(e) * 240);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffffff", size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false, toneMapped: false }));
  p.frustumCulled = false;
  p.renderOrder = -9;
  return p;
}

export function makeMoon() {
  const g = new THREE.Group();
  const tex = canvasTexture((ctx, w) => {
    ctx.fillStyle = "#fdf6d8"; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(214,200,150,.55)";
    for (const [x, y, r] of [[0.38, 0.4, 0.09], [0.6, 0.55, 0.12], [0.45, 0.68, 0.06], [0.66, 0.32, 0.05]]) { ctx.beginPath(); ctx.arc(w * x, w * y, w * r, 0, Math.PI * 2); ctx.fill(); }
  }, 128, 128);
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  disc.scale.set(13, 13, 1);
  const halo = glowSprite("#cfd8ff", 60, 0.5);
  g.add(halo, disc);
  g.userData = { disc, halo };
  g.renderOrder = -8;
  return g;
}

export function makeClouds() {
  const rnd = seeded(5);
  const tex = canvasTexture((ctx, w, h) => {
    const blobs = [[0.2, 0.62, 0.16], [0.36, 0.48, 0.22], [0.54, 0.42, 0.26], [0.72, 0.52, 0.2], [0.86, 0.64, 0.13], [0.5, 0.66, 0.3]];
    for (const [x, y, r] of blobs) {
      const g = ctx.createRadialGradient(w * x, h * y, 0, w * x, h * y, w * r);
      g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.6, "rgba(255,255,255,.85)"); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w * x, h * y, w * r, 0, Math.PI * 2); ctx.fill();
    }
  }, 256, 128);
  const list = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
    const k = 34 + rnd() * 40;
    s.scale.set(k, k * 0.5, 1);
    s.position.set(-170 + i * 42 + rnd() * 20, 30 + rnd() * 34, -150 - rnd() * 50);
    s.userData.speed = 0.5 + rnd() * 0.7;
    s.renderOrder = -7;
    list.push(s);
  }
  return list;
}

// 遠山和後面幾棟比較高的公寓：只是剪影，顏色跟著天色變
export function makeBackdrop() {
  const g = new THREE.Group();
  const rnd = seeded(31);
  const hills = (seed, amp, base) => canvasTexture((ctx, w, h) => {
    const r = seeded(seed);
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(0, h);
    let y = h * base;
    for (let x = 0; x <= w; x += 16) { y += (r() - 0.5) * amp; y = Math.max(h * 0.12, Math.min(h * 0.9, y)); ctx.lineTo(x, y); }
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  }, 1024, 128);
  const far = new THREE.Mesh(G.plane(620, 46), new THREE.MeshBasicMaterial({ map: hills(3, 26, 0.45), transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  far.position.set(0, 18, -210);
  const near = new THREE.Mesh(G.plane(560, 34), new THREE.MeshBasicMaterial({ map: hills(9, 18, 0.55), transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  near.position.set(30, 11, -180);
  far.renderOrder = -6; near.renderOrder = -5;
  g.add(far, near);

  // 後排公寓：只有顏色的剪影，窗戶的燈另外一層
  const litTex = canvasTexture((ctx, w, h) => {
    const r = seeded(12);
    for (let y = 10; y < h - 8; y += 22) for (let x = 8; x < w - 10; x += 20) if (r() < 0.4) { ctx.fillStyle = r() < 0.75 ? "#ffd58a" : "#cfe6ff"; ctx.fillRect(x, y, 11, 12); }
  }, 128, 256, { repeat: true });
  const bodyMat = new THREE.MeshBasicMaterial({ color: "#8f7fae", fog: false, toneMapped: false });
  const bodyMat2 = new THREE.MeshBasicMaterial({ color: "#8f7fae", fog: false, toneMapped: false });
  const litMat = new THREE.MeshBasicMaterial({ map: litTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false });
  for (let i = 0; i < 16; i++) {
    const back = i % 2 === 0;
    const w = 6 + rnd() * 6, h = (back ? 13 : 9) + rnd() * (back ? 11 : 6), x = -78 + i * 10.4 + rnd() * 4, z = back ? -40 - rnd() * 8 : -24 - rnd() * 6;
    const b = new THREE.Mesh(G.box(1, 1, 1), back ? bodyMat : bodyMat2);
    b.scale.set(w, h, 6); b.position.set(x, h / 2, z);
    const l = new THREE.Mesh(G.plane(1, 1), litMat);
    l.scale.set(w * 0.9, h * 0.9, 1); l.position.set(x, h / 2, z + 3.05);
    g.add(b, l);
    if (rnd() < 0.55) { const t = new THREE.Mesh(G.box(1, 1, 1), back ? bodyMat : bodyMat2); t.scale.set(1.8, 1.5, 1.8); t.position.set(x + (rnd() - 0.5) * 3, h + 0.7, z); g.add(t); }
  }
  g.userData = { far, near, bodyMat, bodyMat2, litMat };
  return g;
}

// ---------- 地面 ----------
function asphaltTexture() {
  return canvasTexture((ctx, w, h) => {
    const r = seeded(4);
    ctx.fillStyle = "#565b66"; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 70 + Math.floor(r() * 60);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 12},${0.25 + r() * 0.35})`;
      ctx.fillRect(r() * w, r() * h, 1 + r() * 2.2, 1 + r() * 2.2);
    }
    for (let i = 0; i < 10; i++) { ctx.fillStyle = `rgba(40,44,52,${0.06 + r() * 0.08})`; ctx.beginPath(); ctx.ellipse(r() * w, r() * h, 20 + r() * 50, 8 + r() * 18, r() * 3, 0, Math.PI * 2); ctx.fill(); }
  }, 256, 256, { repeat: true });
}
function pavingTexture(base, line, alt) {
  return canvasTexture((ctx, w, h) => {
    const r = seeded(8);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const tw = w / 4, th = h / 8;
    for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) {
      const x = col * tw + (row % 2 ? tw / 2 : 0), y = row * th;
      if (r() < 0.3) { ctx.fillStyle = alt; ctx.globalAlpha = 0.2 + r() * 0.35; ctx.fillRect(x, y, tw, th); ctx.globalAlpha = 1; }
      ctx.strokeStyle = line; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.7; ctx.strokeRect(x + 1, y + 1, tw - 2, th - 2); ctx.globalAlpha = 1;
    }
  }, 256, 256, { repeat: true });
}

export function makeGround() {
  const g = new THREE.Group();
  const road = asphaltTexture(); road.repeat.set(46, 1.8);
  const roadMat = new THREE.MeshLambertMaterial({ map: road, color: "#ffffff" });
  const roadMesh = mesh(G.plane(170, 6.14), roadMat, 0, 0, -0.05, { cast: false, receive: true });
  roadMesh.rotation.x = -Math.PI / 2;
  g.add(roadMesh);

  const nearTex = pavingTexture("#e9dfd0", "#cfc3b1", "#d9b9a4"); nearTex.repeat.set(60, 3.6);
  const nearMat = new THREE.MeshLambertMaterial({ map: nearTex });
  const farTex = pavingTexture("#dcd8d0", "#bfbab0", "#c8c2b6"); farTex.repeat.set(60, 1.8);
  const farMat = new THREE.MeshLambertMaterial({ map: farTex });
  const side = lambert("#cfc6b8");
  // 近側人行道（玩家站的這一邊）
  const nearTop = mesh(G.plane(170, 9.6), nearMat, 0, SIDEWALK_Y, 7.82, { cast: false, receive: true });
  nearTop.rotation.x = -Math.PI / 2;
  g.add(nearTop, box(170, SIDEWALK_Y, 0.02, side, 0, SIDEWALK_Y / 2, 3.03, { cast: false }));
  g.add(box(170, 0.03, 0.24, lambert("#f1ece3"), 0, SIDEWALK_Y + 0.005, 3.14, { cast: false, receive: true }));   // 路緣石
  // 對面人行道，一路鋪到店門口
  const farTop = mesh(G.plane(170, 4.9), farMat, 0, SIDEWALK_Y, -5.53, { cast: false, receive: true });
  farTop.rotation.x = -Math.PI / 2;
  g.add(farTop, box(170, SIDEWALK_Y, 0.02, side, 0, SIDEWALK_Y / 2, -3.09, { cast: false }));
  g.add(box(170, 0.03, 0.24, lambert("#f1ece3"), 0, SIDEWALK_Y + 0.005, -3.2, { cast: false, receive: true }));

  // 路面標線
  const paint = (w, d, color, x, z, y = 0.012) => { const m = mesh(G.plane(w, d), basic(color), x, y, z, { cast: false }); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; return m; };
  const lines = new THREE.Group();
  lines.add(paint(170, 0.16, "#d84a3a", 0, 2.84), paint(170, 0.16, "#e3b62c", 0, -2.94));   // 紅線、黃線
  for (let z = -2.4; z <= 2.3; z += 0.95) lines.add(paint(3.0, 0.5, "#eef0ee", 14.2, z));      // 斑馬線
  lines.add(paint(0.34, 5.6, "#eef0ee", 11.8, -0.05));
  const slow = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#eef0ee"; ctx.font = `800 ${h * 0.86}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("慢", w / 2, h / 2 + 6);
  }, 128, 160);
  const slowM = mesh(G.plane(2.2, 2.9), new THREE.MeshBasicMaterial({ map: slow, transparent: true, opacity: 0.85 }), -19, 0.013, -0.1, { cast: false });
  slowM.rotation.x = -Math.PI / 2;
  lines.add(slowM);
  g.add(lines);
  // 人孔蓋和補過的柏油
  const cover = canvasTexture((ctx, w) => {
    ctx.fillStyle = "#3d424b"; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.48, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#5c626d"; ctx.lineWidth = 3;
    for (let r = 0.14; r < 0.46; r += 0.1) { ctx.beginPath(); ctx.arc(w / 2, w / 2, w * r, 0, Math.PI * 2); ctx.stroke(); }
    for (let a = 0; a < 8; a++) { ctx.beginPath(); ctx.moveTo(w / 2, w / 2); ctx.lineTo(w / 2 + Math.cos(a * 0.785) * w * 0.46, w / 2 + Math.sin(a * 0.785) * w * 0.46); ctx.stroke(); }
  }, 64, 64);
  for (const [x, z] of [[-11.5, -1.2], [5.6, 1.3], [22, -0.6], [-27, 1.0]]) {
    const m = mesh(G.plane(0.86, 0.86), new THREE.MeshLambertMaterial({ map: cover, transparent: true }), x, 0.011, z, { cast: false, receive: true });
    m.rotation.x = -Math.PI / 2; g.add(m);
  }
  for (const [x, z, w, d] of [[-6, -1.6, 3.2, 1.1], [9, 0.9, 2.2, 1.6], [-24, 0.4, 4, 0.9], [27, -1.1, 3, 1.3]]) {
    const m = mesh(G.plane(w, d), new THREE.MeshLambertMaterial({ color: "#3f444d", transparent: true, opacity: 0.35 }), x, 0.008, z, { cast: false, receive: true });
    m.rotation.x = -Math.PI / 2; g.add(m);
  }
  // 下過雨的路面：一層淡淡的反光
  const wet = mesh(G.plane(170, 6.14), new THREE.MeshBasicMaterial({ color: "#9fb6ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.006, -0.05, { cast: false });
  wet.rotation.x = -Math.PI / 2;
  g.add(wet);
  g.userData = { roadMat, nearMat, farMat, wet };
  return g;
}

// ---------- 透天厝 ----------
const SHOPS = [
  { name: "早安早餐", sub: "蛋餅・吐司・豆漿", style: "counter", color: "#e8744f", awning: ["#e8744f", "#fff4e0"] },
  { name: "巷口麵店", sub: "陽春麵・滷味", style: "counter", color: "#b5362c", awning: ["#b5362c", "#f6e7c8"] },
  { name: "珍好喝", sub: "手搖飲料", style: "drinks", color: "#f2b632", text: "#3a2a12" },
  { name: "好吃便當", sub: "排骨・雞腿・素食", style: "counter", color: "#e08a1e", awning: ["#e08a1e", "#fff"] },
  { name: "巷口超商", sub: "24 小時", style: "mart", color: "#f4f7fa", text: "#1c6a4c", stripe: ["#1c6a4c", "#f08a24"] },
  { name: "平安藥局", sub: "處方・保健", style: "shelves", color: "#2f8f6b" },
  { name: "阿明五金", sub: "水電材料", style: "shelves", color: "#2a5fa8", awning: ["#2a5fa8", "#e9eef5"] },
  { name: "潔白洗衣", sub: "自助洗衣", style: "washers", color: "#2aa3b3" },
  { name: "水果阿伯", sub: "現切水果", style: "fruit", color: "#6aa832", awning: ["#3f8f3a", "#f2f5d8"] },
  { name: "涼涼冰店", sub: "剉冰・豆花", style: "counter", color: "#3b8fd6", awning: ["#3b8fd6", "#fff"] },
  { name: "二手書店", sub: "漫畫・小說", style: "shelves", color: "#7a5236" },
  { name: "阿珠理髮", sub: "洗・剪・燙", style: "barber", color: "#c9588c" },
  { name: "小書包文具", sub: "文具・影印", style: "shelves", color: "#7556c4", awning: ["#7556c4", "#f1ecff"] },
  { name: "", sub: "", style: "shutter", color: "#9aa3ad" },
  { name: "", sub: "", style: "door", color: "#a8483c" },
  // 以下是巷子另一側的店（自由模式才看得到），店名一樣都是虛構的
  { name: "明亮眼鏡", sub: "驗光・配鏡", style: "shelves", color: "#3d6fb0" },
  { name: "阿嬤雜貨", sub: "柑仔店", style: "shelves", color: "#b5653a", awning: ["#b5653a", "#f6e7c8"] },
  { name: "巷尾咖啡", sub: "手沖・甜點", style: "counter", color: "#6b4a34", awning: ["#6b4a34", "#efe2cf"] },
  { name: "日日花店", sub: "鮮花・盆栽", style: "fruit", color: "#d2608a", awning: ["#d2608a", "#fff0f5"] },
  { name: "老王機車行", sub: "保養・換胎", style: "shelves", color: "#4a5560" },
  { name: "大碗公自助餐", sub: "便當・合菜", style: "counter", color: "#c7452f", awning: ["#c7452f", "#fff"] },
  { name: "毛毛寵物", sub: "美容・用品", style: "shelves", color: "#e08a3c" },
  { name: "阿福鎖店", sub: "開鎖・打鑰匙", style: "shelves", color: "#7a6a2a" },
  { name: "阿海釣具", sub: "釣竿・餌料", style: "shelves", color: "#2f7f8f", awning: ["#2f7f8f", "#e6f4f5"] },
  { name: "甜甜麵包", sub: "現烤出爐", style: "counter", color: "#d99a3a", awning: ["#d99a3a", "#fff6e0"] },
  { name: "萬事通影印", sub: "影印・護貝", style: "shelves", color: "#5b5fc0" },
  { name: "金順銀樓", sub: "金飾・鐘錶", style: "shelves", color: "#b88a1e" },
  { name: "小樹苗安親班", sub: "課後輔導", style: "door", color: "#5a9a4a" },
];
// 巷子另一側那排房子（轉了 180 度，所以這裡的號碼是從右排到左）
export const NEAR_ORDER = { "-10": 13, "-9": 21, "-8": 14, "-7": 16, "-6": 26, "-5": 19, "-4": 13, "-3": 17, "-2": 15, "-1": 14, 0: 20, 1: 24, 2: 18, 3: 13, 4: 22, 5: 27, 6: 14, 7: 23, 8: 25, 9: 13, 10: 14 };
// 巷子中間（垃圾車停的地方）正對面的店，從左到右
const SHOP_ORDER = { "-5": 6, "-4": 11, "-3": 4, "-2": 3, "-1": 0, 0: 2, 1: 1, 4: 5, 5: 8, 6: 9, 7: 13, 8: 10, "-6": 7, "-7": 14, "-8": 12, "-9": 13, 9: 14, "-10": 5, 10: 7 };
const WALLS = ["#f1e6d6", "#e3ebf0", "#f3dcd0", "#dfe9dd", "#f4efdf", "#e9dccb", "#dfe3f0", "#f0e1e6"];
const FRAMES = ["#5a4636", "#8a949e", "#3f5f58", "#6b7785"];

function signTexture(shop) {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = shop.color; ctx.fillRect(0, 0, w, h);
    if (shop.stripe) { ctx.fillStyle = shop.stripe[0]; ctx.fillRect(0, h - 34, w, 16); ctx.fillStyle = shop.stripe[1]; ctx.fillRect(0, h - 18, w, 18); }
    ctx.strokeStyle = "rgba(23,50,77,.85)"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
    const fg = shop.text || "#fff";
    ctx.fillStyle = fg; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `800 74px ${FONT}`;
    const nw = ctx.measureText(shop.name).width;
    ctx.font = `800 30px ${FONT}`;
    const sw = ctx.measureText(shop.sub).width;
    const x0 = (w - nw - sw - 26) / 2;
    ctx.font = `800 74px ${FONT}`; ctx.fillText(shop.name, x0, h / 2 + (shop.stripe ? -10 : 4));
    ctx.globalAlpha = 0.92; ctx.font = `800 30px ${FONT}`; ctx.fillText(shop.sub, x0 + nw + 26, h / 2 + (shop.stripe ? 0 : 16));
  }, 640, 128);
}

function awningTexture([a, b]) {
  return canvasTexture((ctx, w, h) => {
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? b : a; ctx.fillRect((i * w) / 8, 0, w / 8 + 1, h); }
    ctx.fillStyle = "rgba(0,0,0,.12)"; ctx.fillRect(0, h - 10, w, 10);
  }, 256, 64);
}

// 店裡面的樣子（畫得亮亮的，晚上看起來像開著燈）
function shopTexture(shop, seed) {
  return canvasTexture((ctx, w, h) => {
    const r = seeded(seed);
    const wall = ctx.createLinearGradient(0, 0, 0, h);
    wall.addColorStop(0, "#fff3d6"); wall.addColorStop(1, "#e9d2a6");
    ctx.fillStyle = wall; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#b9a680"; ctx.fillRect(0, h - 26, w, 26);
    const st = shop.style;
    const shelves = (x0, x1, rows, palette) => {
      const rh = (h - 70) / rows;
      for (let i = 0; i < rows; i++) {
        const y = 22 + i * rh;
        ctx.fillStyle = "#8a6a45"; ctx.fillRect(x0, y + rh - 8, x1 - x0, 8);
        for (let x = x0 + 6; x < x1 - 14; ) {
          const bw = 10 + r() * 16, bh = rh * (0.45 + r() * 0.4);
          ctx.fillStyle = palette[Math.floor(r() * palette.length)];
          ctx.fillRect(x, y + rh - 8 - bh, bw, bh);
          x += bw + 3;
        }
      }
    };
    if (st === "shelves") {
      shelves(16, w - 130, 3, ["#e86a5c", "#f2c230", "#5aa9e6", "#7bc47f", "#f6f1e7", "#b58be0", "#f29e4c"]);
      ctx.fillStyle = "#6f5437"; ctx.fillRect(w - 118, h - 118, 104, 92);
      ctx.fillStyle = "#3d2f20"; ctx.fillRect(w - 104, h - 150, 40, 30);
    } else if (st === "fruit") {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
        const x = 30 + i * 52 + (row % 2) * 12, y = h - 60 - row * 54;
        ctx.fillStyle = "#a57b4b"; ctx.fillRect(x - 22, y + 10, 46, 22);
        ctx.fillStyle = ["#e94f3a", "#f6b52c", "#f08a24", "#8cc152", "#d94f8c", "#f3d53c"][(i + row * 2) % 6];
        for (const [dx, dy] of [[-10, 4], [8, 4], [-1, -8]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, 11, 0, Math.PI * 2); ctx.fill(); }
      }
    } else if (st === "counter" || st === "drinks") {
      ctx.fillStyle = "#3d3229"; ctx.fillRect(40, 20, w - 80, 84);                                     // 菜單板
      for (let i = 0; i < (st === "drinks" ? 18 : 10); i++) {
        const cols = st === "drinks" ? 6 : 5, cx = 58 + (i % cols) * ((w - 116) / cols), cy = 36 + Math.floor(i / cols) * 24;
        ctx.fillStyle = st === "drinks" ? ["#f6d7a8", "#c98b5a", "#f2a6b6", "#a8d8a0", "#f3e08c", "#d6b3f0"][i % 6] : "#f6efe0";
        ctx.fillRect(cx, cy, (w - 116) / cols - 14, st === "drinks" ? 14 : 10);
      }
      ctx.fillStyle = shop.color; ctx.fillRect(20, h - 128, w - 40, 104);                               // 櫃檯
      ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(20, h - 136, w - 40, 12);
      for (let i = 0; i < 6; i++) {
        const x = 60 + i * 74;
        if (st === "drinks") { ctx.fillStyle = ["#c98b5a", "#f6d7a8", "#8fbf6a"][i % 3]; ctx.beginPath(); ctx.roundRect(x - 11, h - 172, 22, 36, 4); ctx.fill(); ctx.fillStyle = "#fff"; ctx.fillRect(x - 13, h - 176, 26, 6); }
        else { ctx.fillStyle = "#9aa3ad"; ctx.beginPath(); ctx.ellipse(x, h - 144, 24, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#d9dee3"; ctx.beginPath(); ctx.ellipse(x, h - 148, 20, 8, 0, 0, Math.PI * 2); ctx.fill(); }
      }
    } else if (st === "washers") {
      ctx.fillStyle = "#eef3f6"; ctx.fillRect(16, 40, w - 32, h - 70);
      for (let row = 0; row < 2; row++) for (let i = 0; i < 6; i++) {
        const x = 62 + i * 78, y = 86 + row * 94;
        ctx.fillStyle = "#cdd6dc"; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#4f8fb8"; ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.arc(x - 8, y - 8, 8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (st === "mart") {
      ctx.fillStyle = "#f7fbff"; ctx.fillRect(0, 0, w, h - 26);
      shelves(14, w * 0.56, 4, ["#e86a5c", "#f2c230", "#5aa9e6", "#7bc47f", "#f29e4c", "#ffffff"]);
      for (let i = 0; i < 3; i++) {
        const x = w * 0.6 + i * 66;
        ctx.fillStyle = "#bfe3f7"; ctx.fillRect(x, 26, 58, h - 60);
        ctx.strokeStyle = "#7d8f9c"; ctx.lineWidth = 4; ctx.strokeRect(x, 26, 58, h - 60);
        for (let k = 0; k < 4; k++) { ctx.fillStyle = ["#e86a5c", "#5aa9e6", "#f2c230", "#7bc47f"][(k + i) % 4]; ctx.fillRect(x + 8, 40 + k * 50, 42, 26); }
      }
    } else if (st === "barber") {
      for (let i = 0; i < 3; i++) {
        const x = 70 + i * 150;
        ctx.fillStyle = "#cfe6f2"; ctx.beginPath(); ctx.roundRect(x - 44, 30, 88, 120, 14); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.fillRect(x - 30, 44, 14, 92);
        ctx.fillStyle = "#7c3b55"; ctx.beginPath(); ctx.roundRect(x - 34, h - 110, 68, 60, 12); ctx.fill();
        ctx.fillStyle = "#555"; ctx.fillRect(x - 5, h - 52, 10, 28);
      }
    } else if (st === "shutter") {
      ctx.fillStyle = "#b9c0c7"; ctx.fillRect(0, 0, w, h - 26);
      ctx.strokeStyle = "#8f979f"; ctx.lineWidth = 3;
      for (let y = 8; y < h - 26; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      ctx.fillStyle = "#8f979f"; ctx.fillRect(w * 0.62, 70, 96, h - 96);
      ctx.strokeStyle = "#6f777f"; ctx.strokeRect(w * 0.62, 70, 96, h - 96);
    } else {
      ctx.fillStyle = "#ead9c2"; ctx.fillRect(0, 0, w, h - 26);
      ctx.fillStyle = shop.color; ctx.fillRect(w / 2 - 110, 40, 220, h - 66);
      ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.fillRect(w / 2 - 96, 56, 86, 90); ctx.fillRect(w / 2 + 10, 56, 86, 90);
      ctx.strokeStyle = "#5c2a24"; ctx.lineWidth = 5; ctx.strokeRect(w / 2 - 110, 40, 220, h - 66); ctx.beginPath(); ctx.moveTo(w / 2, 40); ctx.lineTo(w / 2, h - 26); ctx.stroke();
      ctx.fillStyle = "#8c6a4a"; ctx.fillRect(30, h - 106, 90, 80);
      ctx.fillStyle = "#4f8a4a"; ctx.beginPath(); ctx.arc(w - 70, h - 96, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#b5623c"; ctx.fillRect(w - 92, h - 66, 44, 40);
    }
    // 天花板的日光燈
    ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(w * 0.2, 6, w * 0.6, 7);
    const sh = ctx.createLinearGradient(0, 0, 0, 40);
    sh.addColorStop(0, "rgba(40,30,20,.35)"); sh.addColorStop(1, "rgba(40,30,20,0)");
    ctx.fillStyle = sh; ctx.fillRect(0, 0, w, 40);
  }, 512, 300);
}

// 二、三樓的外牆：磁磚、窗戶、鐵窗、冷氣、遮雨棚、水管。windows 會回傳窗戶的位置，給「亮燈」那一層用。
function facadeLayout(variant) {
  const r = seeded(100 + variant * 17);
  const wins = [];
  const floors = [[0, 3, 1, 2, 0, 3, 1][variant], [2, 0, 3, 1, 1, 2, 0][variant]];
  floors.forEach((type, f) => {
    const y0 = f * 310;
    if (type === 0) for (const x of [70, 300]) wins.push({ x, y: y0 + 96, w: 142, h: 134, cage: true, lit: r() < 0.6 });
    else if (type === 1) { wins.push({ x: 84, y: y0 + 92, w: 344, h: 138, panes: 3, lit: r() < 0.65 }); wins.push({ ac: true, x: 92, y: y0 + 244 }); }
    else if (type === 2) wins.push({ x: 70, y: y0 + 60, w: 372, h: 230, balcony: true, lit: r() < 0.7 });
    else for (const x of [44, 204, 364]) wins.push({ x, y: y0 + 78, w: 104, h: 164, canopy: true, lit: r() < 0.55 });
  });
  return wins;
}
function facadeTexture(variant) {
  const wins = facadeLayout(variant);
  const frame = FRAMES[variant % FRAMES.length];
  return canvasTexture((ctx, w, h) => {
    const r = seeded(300 + variant * 7);
    ctx.fillStyle = "#f8f5ee"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(120,110,95,.16)"; ctx.lineWidth = 1;                                     // 小口磚
    for (let y = 0; y < h; y += 10) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 ? 0 : 16; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 10); ctx.stroke(); }
    for (const fy of [0, 310]) {                                                                       // 樓板
      ctx.fillStyle = "rgba(90,80,70,.28)"; ctx.fillRect(0, fy + 296, w, 14);
      ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.fillRect(0, fy + 292, w, 4);
      const st = ctx.createLinearGradient(0, fy, 0, fy + 60);
      st.addColorStop(0, "rgba(80,70,60,.22)"); st.addColorStop(1, "rgba(80,70,60,0)");
      ctx.fillStyle = st; ctx.fillRect(0, fy, w, 60);
    }
    for (let i = 0; i < 7; i++) {                                                                      // 雨水痕
      const x = r() * w, y = r() * h * 0.8, len = 40 + r() * 90;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, "rgba(90,84,74,.2)"); g.addColorStop(1, "rgba(90,84,74,0)");
      ctx.fillStyle = g; ctx.fillRect(x, y, 5 + r() * 8, len);
    }
    const glass = (x, y, gw, gh) => {
      const g = ctx.createLinearGradient(x, y, x + gw, y + gh);
      g.addColorStop(0, "#7892b0"); g.addColorStop(1, "#4d6480");
      ctx.fillStyle = g; ctx.fillRect(x, y, gw, gh);
      ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.beginPath(); ctx.moveTo(x + gw * 0.15, y); ctx.lineTo(x + gw * 0.4, y); ctx.lineTo(x + gw * 0.1, y + gh); ctx.lineTo(x, y + gh); ctx.lineTo(x, y + gh * 0.5); ctx.closePath(); ctx.fill();
    };
    for (const q of wins) {
      if (q.ac) {
        ctx.fillStyle = "rgba(60,60,60,.25)"; ctx.fillRect(q.x + 4, q.y + 44, 78, 6);
        ctx.fillStyle = "#f4f4f0"; ctx.beginPath(); ctx.roundRect(q.x, q.y, 84, 46, 5); ctx.fill();
        ctx.strokeStyle = "#a9aeb2"; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(q.x + 26, q.y + 23, 15, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(q.x + 50, q.y + 10 + i * 9); ctx.lineTo(q.x + 76, q.y + 10 + i * 9); ctx.stroke(); }
        continue;
      }
      ctx.fillStyle = "rgba(60,50,40,.22)"; ctx.fillRect(q.x - 4, q.y + q.h, q.w + 8, 9);              // 窗台的影子
      ctx.fillStyle = frame; ctx.fillRect(q.x - 7, q.y - 7, q.w + 14, q.h + 14);
      if (q.balcony) {
        ctx.fillStyle = "#3a4353"; ctx.fillRect(q.x, q.y, q.w, q.h);
        glass(q.x + 16, q.y + 18, q.w * 0.42, q.h - 18);
        glass(q.x + q.w * 0.5 + 8, q.y + 44, q.w * 0.42, q.h * 0.42);
        const cols = ["#f6f1e7", "#e86a5c", "#5aa9e6", "#f2c230", "#9ad0a0"];                              // 晾的衣服
        for (let i = 0; i < 5; i++) { ctx.fillStyle = cols[(i + variant) % 5]; ctx.fillRect(q.x + 34 + i * 62, q.y + 12, 40, 52 + ((i * 13) % 20)); }
        ctx.strokeStyle = "#d9dee3"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q.x, q.y + 10); ctx.lineTo(q.x + q.w, q.y + 10); ctx.stroke();
        ctx.fillStyle = "#e9e3d6"; ctx.fillRect(q.x - 12, q.y + q.h - 78, q.w + 24, 78);                 // 女兒牆
        ctx.strokeStyle = "rgba(90,80,70,.4)"; ctx.lineWidth = 2;
        for (let x = q.x - 2; x < q.x + q.w + 12; x += 22) { ctx.beginPath(); ctx.moveTo(x, q.y + q.h - 70); ctx.lineTo(x, q.y + q.h - 6); ctx.stroke(); }
        ctx.fillStyle = "#cfc8ba"; ctx.fillRect(q.x - 16, q.y + q.h - 84, q.w + 32, 9);
        for (const px of [q.x + 20, q.x + q.w - 54]) { ctx.fillStyle = "#4f8a4a"; ctx.beginPath(); ctx.arc(px + 16, q.y + q.h - 96, 20, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(px + 34, q.y + q.h - 90, 14, 0, Math.PI * 2); ctx.fill(); }
        continue;
      }
      glass(q.x, q.y, q.w, q.h);
      ctx.strokeStyle = frame; ctx.lineWidth = 5;
      const n = q.panes || 2;
      for (let i = 1; i < n; i++) { ctx.beginPath(); ctx.moveTo(q.x + (q.w * i) / n, q.y); ctx.lineTo(q.x + (q.w * i) / n, q.y + q.h); ctx.stroke(); }
      if (q.canopy) {
        ctx.fillStyle = ["#3f8f6a", "#3b78c2", "#b8643a"][variant % 3];
        ctx.beginPath(); ctx.moveTo(q.x - 14, q.y - 8); ctx.lineTo(q.x + q.w + 14, q.y - 8); ctx.lineTo(q.x + q.w + 24, q.y + 22); ctx.lineTo(q.x - 24, q.y + 22); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(q.x - 24, q.y + 22, q.w + 48, 6);
      }
      if (q.cage) {                                                                                    // 鐵窗和盆栽
        ctx.strokeStyle = "rgba(40,48,60,.85)"; ctx.lineWidth = 3;
        ctx.strokeRect(q.x - 12, q.y + 8, q.w + 24, q.h + 6);
        for (let x = q.x - 12; x <= q.x + q.w + 12; x += 15) { ctx.beginPath(); ctx.moveTo(x, q.y + 8); ctx.lineTo(x, q.y + q.h + 14); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(q.x - 12, q.y + q.h * 0.55); ctx.lineTo(q.x + q.w + 12, q.y + q.h * 0.55); ctx.stroke();
        ctx.fillStyle = "#4f8a4a"; for (const px of [q.x + 14, q.x + 60, q.x + 104]) { ctx.beginPath(); ctx.arc(px, q.y + q.h - 8, 15, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = "#b5623c"; for (const px of [q.x + 14, q.x + 60, q.x + 104]) ctx.fillRect(px - 10, q.y + q.h, 20, 12);
      }
    }
    ctx.fillStyle = "#9aa3ad"; ctx.fillRect(w - 20, 0, 8, h);                                          // 排水管
    ctx.fillStyle = "#7d8791"; for (let y = 40; y < h; y += 120) ctx.fillRect(w - 23, y, 14, 7);
  }, 512, 620);
}
function facadeLightsTexture(variant) {
  const wins = facadeLayout(variant);
  return canvasTexture((ctx) => {
    for (const q of wins) {
      if (q.ac || !q.lit) continue;
      const warm = (variant + q.x) % 5 === 0 ? ["#e8f3ff", "#bcd9ff"] : ["#ffe9b0", "#ffc266"];
      const lit = (x, y, gw, gh) => {
        ctx.save(); ctx.shadowColor = warm[1]; ctx.shadowBlur = 26;
        const g = ctx.createLinearGradient(0, y, 0, y + gh);
        g.addColorStop(0, warm[0]); g.addColorStop(1, warm[1]);
        ctx.fillStyle = g; ctx.fillRect(x, y, gw, gh); ctx.restore();
        ctx.fillStyle = "rgba(190,120,60,.35)"; ctx.fillRect(x, y, gw * 0.18, gh); ctx.fillRect(x + gw * 0.82, y, gw * 0.18, gh);   // 窗簾
      };
      if (q.balcony) { lit(q.x + 16, q.y + 18, q.w * 0.42, q.h - 96); lit(q.x + q.w * 0.5 + 8, q.y + 44, q.w * 0.42, q.h * 0.42); }
      else {
        lit(q.x, q.y, q.w, q.h);
        ctx.strokeStyle = "rgba(60,45,30,.7)"; ctx.lineWidth = 5;
        const n = q.panes || 2;
        for (let i = 1; i < n; i++) { ctx.beginPath(); ctx.moveTo(q.x + (q.w * i) / n, q.y); ctx.lineTo(q.x + (q.w * i) / n, q.y + q.h); ctx.stroke(); }
        if (q.cage) { ctx.strokeStyle = "rgba(30,36,48,.8)"; ctx.lineWidth = 3; for (let x = q.x + 3; x <= q.x + q.w; x += 15) { ctx.beginPath(); ctx.moveTo(x, q.y); ctx.lineTo(x, q.y + q.h); ctx.stroke(); } }
      }
    }
  }, 512, 620);
}

function corrugatedTexture(color) {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) { ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(x, 0, 3, h); ctx.fillStyle = "rgba(0,0,0,.14)"; ctx.fillRect(x + 5, 0, 2, h); }
  }, 64, 64, { repeat: true });
}

// 一整排房子。回傳要跟著天色調整的材質和物件。
export function makeHouses({ low = false, seed = 2026, order = SHOP_ORDER, skip = [2, 3], from = -10, to = 10 } = {}) {
  const group = new THREE.Group();
  const rnd = seeded(seed);
  const facades = [], lights = [];
  for (let v = 0; v < 7; v++) { facades.push(facadeTexture(v)); lights.push(facadeLightsTexture(v)); }
  const roofTex = ["#3f8f6a", "#b5483a", "#4f7fb8", "#aab2ba"].map(corrugatedTexture);
  const handles = { lightPlanes: [], shopMats: [], signMats: [], signGlows: [], signs: [], columns: [], steamAt: [], roofs: [] };
  const ceiling = lambert("#6b6258");
  const steel = toon("#c9d1d8");
  const slots = [];
  for (let i = from; i <= to; i++) if (!skip.includes(i)) slots.push(i);             // 主要那一排的 2、3 號空下來做小公園

  for (const i of slots) {
    const x = i * ROW.pitch;
    const g = new THREE.Group();
    g.position.set(x, 0, 0);
    const shop = SHOPS[order[i] ?? Math.floor(rnd() * 15)];
    const upper = rnd() < 0.42 && Math.abs(i) !== 1 ? 1 : 2;                         // 上面幾層樓
    const upH = upper * ROW.floorH, top = ROW.groundH + upH;
    const wallColor = WALLS[Math.floor(rnd() * WALLS.length)];
    const wall = lambert(wallColor);
    const variant = Math.floor(rnd() * 7);
    const zc = ROW.frontZ - ROW.depth / 2;

    // 樓上的量體＋正面外牆貼圖＋亮燈的窗
    g.add(box(ROW.width, upH, ROW.depth, wall, 0, ROW.groundH + upH / 2, zc, { receive: true }));
    const geo = new THREE.PlaneGeometry(ROW.width, upH);
    if (upper === 1) { const uv = geo.attributes.uv; const off = rnd() < 0.5 ? 0 : 0.5; for (let k = 0; k < uv.count; k++) uv.setY(k, off + uv.getY(k) * 0.5); }
    const face = mesh(geo, new THREE.MeshLambertMaterial({ map: facades[variant], color: wallColor }), 0, ROW.groundH + upH / 2, ROW.frontZ + 0.012, { cast: false, receive: true });
    const lit = mesh(geo, new THREE.MeshBasicMaterial({ map: lights[variant], transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), 0, ROW.groundH + upH / 2, ROW.frontZ + 0.02, { cast: false });
    lit.userData.rank = rnd();
    handles.lightPlanes.push(lit);
    g.add(face, lit);

    // 一樓：騎樓柱子、店面、天花板
    for (const cx of [-ROW.width / 2 + 0.2, ROW.width / 2 - 0.2]) {
      const col = rbox(0.4, ROW.groundH, 0.4, 0.04, lambert(wallColor), cx, ROW.groundH / 2, ROW.frontZ - 0.22, { receive: true });
      g.add(col);
      handles.columns.push([x + cx, ROW.frontZ - 0.01]);
    }
    g.add(box(0.1, ROW.groundH, 1.6, wall, -ROW.width / 2 + 0.05, ROW.groundH / 2, ROW.frontZ - 0.8, { cast: false }));
    g.add(box(0.1, ROW.groundH, 1.6, wall, ROW.width / 2 - 0.05, ROW.groundH / 2, ROW.frontZ - 0.8, { cast: false }));
    const cl = mesh(G.plane(ROW.width, 1.6), ceiling, 0, ROW.groundH - 0.02, ROW.frontZ - 0.8, { cast: false });
    cl.rotation.x = Math.PI / 2;
    g.add(cl);
    const shopMat = new THREE.MeshBasicMaterial({ map: shopTexture(shop, 40 + i * 3), toneMapped: false });
    shopMat.userData.dim = shop.style === "shutter" || shop.style === "door" ? 0.62 : 1;
    handles.shopMats.push(shopMat);
    g.add(mesh(G.plane(ROW.width - 0.1, ROW.groundH - 0.2), shopMat, 0, ROW.groundH / 2 + 0.08, ROW.shopZ, { cast: false }));

    // 招牌（晚上會亮）
    if (shop.name) {
      const tex = signTexture(shop);
      const sm = new THREE.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.4 });
      handles.signMats.push(sm);
      const sign = new THREE.Mesh(G.box(4.3, 0.86, 0.18), [lambert("#3a4450"), lambert("#3a4450"), lambert("#3a4450"), lambert("#3a4450"), sm, lambert("#3a4450")]);
      sign.position.set(0, ROW.groundH + 0.34, ROW.frontZ + 0.14);
      sign.castShadow = true;
      g.add(sign);
      handles.signs.push({ x, color: shop.color === "#f4f7fa" ? "#bfe6d2" : shop.color, style: shop.style });
      const glow = glowSprite(shop.color === "#f4f7fa" ? "#d8fff0" : shop.color, 5.2, 0.4);
      glow.position.set(0, ROW.groundH + 0.3, ROW.frontZ + 0.6);
      handles.signGlows.push(glow);
      g.add(glow);
      if (shop.style === "counter" && (shop.name.includes("麵") || shop.name.includes("便當"))) handles.steamAt.push([x - 0.8, 1.7, ROW.shopZ + 0.5]);
    }
    if (shop.awning) {
      const aw = mesh(G.box(4.4, 0.06, 1.25), new THREE.MeshLambertMaterial({ map: awningTexture(shop.awning) }), 0, ROW.groundH - 0.42, ROW.frontZ + 0.52);
      aw.rotation.x = 0.42;
      g.add(aw);
    }
    if (shop.style === "barber") {                                                    // 理髮店的三色旋轉燈
      const pole = mesh(G.cyl(0.13, 0.13, 0.8, 14), new THREE.MeshBasicMaterial({ map: canvasTexture((ctx, w, h) => { for (let k = -4; k < 12; k++) { ctx.fillStyle = ["#e23b3b", "#fff", "#2b6fd6", "#fff"][(k + 4) % 4]; ctx.beginPath(); ctx.moveTo(0, k * 16); ctx.lineTo(w, k * 16 + 32); ctx.lineTo(w, k * 16 + 48); ctx.lineTo(0, k * 16 + 16); ctx.fill(); } }, 64, 128, { repeat: true }), toneMapped: false }), ROW.width / 2 - 0.2, 1.9, ROW.frontZ + 0.12, { cast: false });
      pole.userData.spinTexture = true;
      g.add(pole, box(0.34, 0.1, 0.34, steel, ROW.width / 2 - 0.2, 2.35, ROW.frontZ + 0.12), box(0.34, 0.1, 0.34, steel, ROW.width / 2 - 0.2, 1.45, ROW.frontZ + 0.12));
      handles.barberPole = pole;
    }

    // 屋頂：女兒牆、水塔、鐵皮加蓋、天線
    g.add(box(ROW.width, 0.5, 0.16, wall, 0, top + 0.25, ROW.frontZ - 0.08));
    g.add(box(ROW.width + 0.06, 0.1, 0.3, lambert("#cfc8ba"), 0, top + 0.53, ROW.frontZ - 0.08, { cast: false }));
    const pick = rnd();
    if (pick < 0.45) {
      const tx = (rnd() - 0.5) * 2.2, tz = zc + (rnd() - 0.3) * 1.2;
      g.add(mesh(G.cyl(0.62, 0.62, 1.25, 18), steel, tx, top + 1.5, tz), mesh(G.cone(0.66, 0.34, 18), steel, tx, top + 2.3, tz));
      for (const [dx, dz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) g.add(box(0.07, 0.9, 0.07, toon("#7d8791"), tx + dx, top + 0.45, tz + dz, { cast: false }));
    } else if (pick < 0.8) {
      const k = Math.floor(rnd() * 4), rw = 2.8 + rnd() * 1.4;
      const hut = box(rw, 1.9, 3.2, new THREE.MeshLambertMaterial({ map: roofTex[k] }), (rnd() - 0.5) * 0.8, top + 0.95, zc - 0.3);
      const roof = box(rw + 0.4, 0.08, 3.7, new THREE.MeshLambertMaterial({ map: roofTex[k] }), hut.position.x, top + 2.05, zc - 0.3);
      roof.rotation.x = 0.12;
      g.add(hut, roof);
    }
    if (!low && rnd() < 0.5) {
      const ax = (rnd() - 0.5) * 3.4;
      g.add(box(0.05, 1.8, 0.05, toon("#6d7680"), ax, top + 1.4, ROW.frontZ - 0.6, { cast: false }));
      for (const ay of [2.0, 1.7, 1.4]) g.add(box(0.7 - (2.0 - ay) * 0.5, 0.04, 0.04, toon("#6d7680"), ax, top + ay, ROW.frontZ - 0.6, { cast: false }));
    }
    handles.roofs.push({ x, top });
    group.add(g);
  }
  group.userData = handles;
  return group;
}
