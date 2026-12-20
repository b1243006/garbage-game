// 自由模式才用到的場景：巷子的另一側、路的兩頭、地上可以撿的東西、店裡面。
// 一樣全部用基本形狀組出來，店名都是虛構的。這裡不放任何分類知識。
import * as THREE from "three";
import { COLOR, FONT, toon, lambert, basic, G, mesh, box, rbox, canvasTexture, emojiSticker, glowTexture, glyphTexture, seeded } from "./gfx.js";
import { makeHouses, ROW, SIDEWALK_Y, NEAR_ORDER } from "./scenery.js";
import { makeKeeper } from "./actors.js";

export const NEAR_FRONT = 10.6;                       // 巷子另一側那排房子的正面在 z = 10.6
export const PARK = { minX: 7.5, maxX: 16.5, minZ: -10.2 };
export const STREET = { minX: -47, maxX: 47, minZ: -6.05, maxZ: NEAR_FRONT - 0.3 };
export const ROOM = { W: 9, D: 6.4, H: 3.4, minX: -4.0, maxX: 4.0, minZ: -1.35, maxZ: 2.75 };
export const roomX = (index) => 300 + index * 40;     // 店裡面蓋在很遠的地方，進店時把人和鏡頭搬過去

// 人可以走的地方（街上＋小公園）；鏡頭可以待的地方（不能鑽進房子裡）
export const walkable = (x, z) => (x >= STREET.minX && x <= STREET.maxX && z >= STREET.minZ && z <= STREET.maxZ)
  || (x >= PARK.minX && x <= PARK.maxX && z >= PARK.minZ && z <= STREET.minZ + 0.2);
export const camFree = (x, z) => (Math.abs(x) <= 62 && z >= -4.9 && z <= NEAR_FRONT - 1.4)      // 兩邊都留在遮雨棚外面
  || (x >= PARK.minX + 0.2 && x <= PARK.maxX - 0.2 && z >= PARK.minZ - 0.4 && z <= -4.8);

// 進店時用的燈光：室內暖色、背景是深藍
export const INTERIOR_THEME = {
  label: "店裡", clock: "", sky: { top: "#17324D", mid: "#17324D", hor: "#17324D" }, sunDir: [0, 1, 0], sunCol: "#ffffff", sunGlow: 0,
  fog: { color: "#17324D", near: 80, far: 260 }, hemi: { sky: "#fff6e6", ground: "#b9a58c", i: 1.55 },
  sun: { color: "#fff1d6", i: 1.5, pos: [-5, 13, 9] }, key: { color: "#ffd9a8", i: 0 },
  lit: 0, sign: 0.4, lamp: 0, shop: 1, glass: "#8fa9cc", stars: 0, moon: 0, clouds: { color: "#17324D", opacity: 0 }, bg: "#17324D", wet: 0, extras: [],
};

// ---------- 巷子的另一側 ----------
export function buildNearRow(low) {
  const row = makeHouses({ low, seed: 4107, order: NEAR_ORDER, skip: [] });
  row.rotation.y = Math.PI;                           // 轉過來面對原本那一排
  row.position.z = NEAR_FRONT + ROW.frontZ;
  row.userData.steamAt = [];                          // 蒸氣的位置是照沒轉過的座標記的，這一排不用
  return row;
}

// ---------- 路的兩頭：圍牆、行道樹，一路延伸到霧裡，垃圾車就從那邊開過來 ----------
export function buildRoadEnds() {
  const g = new THREE.Group();
  const rnd = seeded(909);
  const asphalt = lambert("#474c55"), walkN = lambert("#e2d8c8"), walkF = lambert("#d6d2ca");
  const wallM = lambert("#e9dfcf"), capM = lambert("#cfc8ba"), trunk = toon("#7a5a45");
  const leaves = [toon("#5d9a4a"), toon("#4a8a45"), toon("#6fae58")];
  for (const s of [-1, 1]) {
    const flat = (w, d, mat, x, y, z) => { const m = mesh(G.plane(w, d), mat, x, y, z, { cast: false, receive: true }); m.rotation.x = -Math.PI / 2; return m; };
    g.add(flat(80, 6.14, asphalt, s * 125, 0, -0.05), flat(80, 9.6, walkN, s * 125, SIDEWALK_Y, 7.82), flat(80, 4.9, walkF, s * 125, SIDEWALK_Y, -5.53));
    for (const side of [-1, 1]) {
      const z = side < 0 ? ROW.frontZ - 0.25 : NEAR_FRONT + 0.25;
      g.add(box(110, 2.3, 0.3, wallM, s * 105.6, SIDEWALK_Y + 1.15, z, { receive: true }), box(110, 0.12, 0.44, capM, s * 105.6, SIDEWALK_Y + 2.36, z, { cast: false }));
      for (let d = 54; d < 158; d += 6.2 + rnd() * 1.6) {
        const tx = s * d, tz = z + side * (1.5 + rnd() * 0.8), h = 2.6 + rnd() * 0.8;
        g.add(mesh(G.cyl(0.15, 0.2, h, 8), trunk, tx, SIDEWALK_Y + h / 2, tz));
        for (let k = 0; k < 3; k++) {
          const r = 1.25 + rnd() * 0.7;
          const b = mesh(G.sphere(1, 12, 9), leaves[Math.floor(rnd() * 3)], tx + (rnd() - 0.5) * 1.5, SIDEWALK_Y + h + 0.5 + rnd() * 0.9, tz + (rnd() - 0.5) * 1.2);
          b.scale.set(r, r * 0.82, r);
          g.add(b);
        }
      }
    }
  }
  return g;
}

// ---------- 地上可以撿的東西：一張會浮動的貼紙＋地上的黃圈 ----------
export function makePickup(emoji) {
  const g = new THREE.Group();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiSticker(emoji), transparent: true, alphaTest: 0.3, fog: false, toneMapped: false }));
  s.scale.set(0.95, 0.95, 1);
  s.position.y = 0.78;
  const ring = mesh(G.ring(0.4, 0.5, 28), new THREE.MeshBasicMaterial({ color: COLOR.yellow, transparent: true, opacity: 0.9, depthWrite: false, fog: false }), 0, 0.03, 0, { cast: false });
  ring.rotation.x = -Math.PI / 2;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: "#ffe9a0", transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  glow.scale.set(1.9, 1.9, 1);
  glow.position.y = 0.6;
  g.add(ring, glow, s);
  g.userData = { sprite: s, ring, glow, phase: Math.random() * 6 };
  return g;
}

// 頭上的提示：驚嘆號（有委託）、勾勾（完成了）、箭頭（可以進去）
export function makeBeacon(ch = "!", color = COLOR.yellow, size = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyphTexture(ch, color, 128), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  s.scale.set(size, size, 1);
  s.renderOrder = 20;
  s.userData = { baseY: 0, size, phase: Math.random() * 6 };
  return s;
}

// 店門口的腳踏墊（走上去可以進店）
export function makeDoorMat(color = COLOR.yellow) {
  const g = new THREE.Group();
  g.add(rbox(1.7, 0.05, 0.9, 0.02, toon(color), 0, 0.03, 0, { cast: false, receive: true }));
  const arrow = mesh(G.plane(0.7, 0.5), new THREE.MeshBasicMaterial({ map: glyphTexture("▲", "#ffffff", 96), transparent: true, depthWrite: false }), 0, 0.062, 0, { cast: false });
  arrow.rotation.x = -Math.PI / 2;
  g.add(arrow);
  return g;
}

// ---------- 店裡面：一間 9×6.4 公尺的房間，前面那道牆拿掉，鏡頭從前上方往裡看 ----------
const tint = (hex, to, k) => `#${new THREE.Color(hex).lerp(new THREE.Color(to), k).getHexString()}`;

export function buildRoom(shop, index) {
  const g = new THREE.Group();
  g.position.set(roomX(index), 0, 0);
  const { W, D, H } = ROOM;
  const rnd = seeded(500 + index * 13);
  const wallC = tint(shop.color, "#fff8ea", 0.8), trim = tint(shop.color, "#ffffff", 0.15), wood = toon("#b98a5a"), woodD = toon("#8c6442"), white = toon("#f4f1ea"), steel = toon("#c9d1d8");
  const PAL = ["#e8744f", "#f2c230", "#5aa0e0", "#6fb38a", "#c9588c", "#f4f1e8", "#7556c4", "#e08a1e"];

  // 外面包一個深藍的大盒子，從店裡往外看不會看到街上
  g.add(mesh(G.box(80, 40, 80), new THREE.MeshBasicMaterial({ color: COLOR.navy, side: THREE.BackSide, fog: false }), 0, 12, 0, { cast: false }));
  const floorTex = canvasTexture((ctx, w, h) => {
    const a = tint(shop.color, "#f3ead9", 0.86), b = tint(shop.color, "#f3ead9", 0.66);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { ctx.fillStyle = (x + y) % 2 ? a : b; ctx.fillRect(x * w / 2, y * h / 2, w / 2, h / 2); }
    ctx.strokeStyle = "rgba(23,50,77,.12)"; ctx.lineWidth = 3; ctx.strokeRect(0, 0, w, h); ctx.strokeRect(0, 0, w / 2, h / 2);
  }, 128, 128, { repeat: true });
  floorTex.repeat.set(W / 1.6, D / 1.6);
  const floor = mesh(G.plane(W, D), new THREE.MeshLambertMaterial({ map: floorTex }), 0, 0, 0, { cast: false, receive: true });
  floor.rotation.x = -Math.PI / 2;
  const wall = lambert(wallC);
  g.add(floor, box(W + 0.5, H, 0.25, wall, 0, H / 2, -D / 2 - 0.125, { receive: true }), box(0.25, H, D, wall, -W / 2 - 0.125, H / 2, 0, { receive: true }), box(0.25, H, D, wall, W / 2 + 0.125, H / 2, 0, { receive: true }));
  g.add(box(W, 0.14, 0.06, lambert(trim), 0, 1.05, -D / 2 + 0.03, { cast: false }), box(0.06, 0.14, D, lambert(trim), -W / 2 + 0.03, 1.05, 0, { cast: false }), box(0.06, 0.14, D, lambert(trim), W / 2 - 0.03, 1.05, 0, { cast: false }));
  // 牆上的店名
  const signTex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = shop.color; ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, 26); ctx.fill();
    ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 8; ctx.stroke();
    ctx.fillStyle = shop.text || "#ffffff"; ctx.font = `800 ${h * 0.56}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(shop.name, w / 2, h / 2 + 4);
  }, 512, 128);
  g.add(mesh(G.plane(3.6, 0.9), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }), 0, H - 0.62, -D / 2 + 0.02, { cast: false }));
  // 門口：兩根門柱、腳踏墊
  g.add(rbox(0.26, 0.95, 0.26, 0.05, woodD, -1.3, 0.475, D / 2 - 0.13), rbox(0.26, 0.95, 0.26, 0.05, woodD, 1.3, 0.475, D / 2 - 0.13));
  const mat = makeDoorMat(); mat.position.set(0, 0, D / 2 - 0.62); mat.rotation.y = Math.PI; g.add(mat);

  const shelf = (x, w, colors) => {
    g.add(box(w, 2.3, 0.5, wood, x, 1.15, -D / 2 + 0.27));
    for (let r = 0; r < 3; r++) {
      const y = 0.42 + r * 0.66;
      g.add(box(w - 0.12, 0.05, 0.54, woodD, x, y - 0.03, -D / 2 + 0.3, { cast: false }));
      for (let k = 0, n = Math.round(w / 0.34); k < n; k++) {
        const hh = 0.2 + rnd() * 0.26;
        g.add(rbox(0.22, hh, 0.22, 0.03, toon(colors[Math.floor(rnd() * colors.length)]), x - w / 2 + 0.22 + k * ((w - 0.44) / Math.max(1, n - 1)), y + hh / 2, -D / 2 + 0.56, { cast: false }));
      }
    }
  };
  const counter = (x, w) => {
    g.add(rbox(w, 1.0, 0.8, 0.05, toon(tint(shop.color, "#ffffff", 0.25)), x, 0.5, -1.95), rbox(w + 0.12, 0.08, 0.92, 0.03, wood, x, 1.04, -1.95));
    g.add(rbox(0.5, 0.34, 0.4, 0.04, toon("#3a4450"), x + w / 2 - 0.5, 1.25, -1.95), rbox(0.36, 0.22, 0.05, 0.02, toon("#9fd0ff"), x + w / 2 - 0.5, 1.5, -1.8, { cast: false }));
  };
  const table = (x, z) => {
    g.add(mesh(G.cyl(0.62, 0.62, 0.07, 22), white, x, 0.78, z), mesh(G.cyl(0.07, 0.1, 0.76, 10), steel, x, 0.38, z));
    for (const [dx, dz] of [[-0.85, 0.2], [0.8, -0.25]]) g.add(mesh(G.cyl(0.22, 0.22, 0.08, 14), toon(shop.color), x + dx, 0.48, z + dz), mesh(G.cyl(0.04, 0.06, 0.46, 8), steel, x + dx, 0.23, z + dz, { cast: false }));
    colliders.push({ x, z, r: 0.78 });
  };
  const fridge = (x) => {
    g.add(rbox(1.5, 2.3, 0.7, 0.05, white, x, 1.15, -D / 2 + 0.4), box(1.3, 1.9, 0.04, toon("#bfe3f2"), x, 1.25, -D / 2 + 0.76, { cast: false }));
    for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) g.add(mesh(G.cyl(0.08, 0.08, 0.26, 10), toon(PAL[(r * 3 + k) % PAL.length]), x - 0.48 + k * 0.24, 0.52 + r * 0.44, -D / 2 + 0.66, { cast: false }));
  };
  const crates = (x, n) => {
    for (let k = 0; k < n; k++) {
      const cx = x + k * 1.05;
      g.add(box(0.95, 0.5, 0.7, wood, cx, 0.72, -D / 2 + 0.6), box(0.9, 0.5, 0.06, woodD, cx, 0.24, -D / 2 + 0.9, { cast: false }));
      const c = ["#e8744f", "#f2c230", "#6fb38a", "#e0a03c", "#d2608a"][(k + index) % 5];
      for (let i = 0; i < 7; i++) g.add(mesh(G.sphere(0.15, 10, 8), toon(c), cx - 0.3 + (i % 4) * 0.2, 1.02 + (i > 3 ? 0.12 : 0), -D / 2 + 0.5 + (i % 2) * 0.22, { cast: false }));
    }
  };
  const board = (x, lines) => {
    const tex = canvasTexture((ctx, w, h) => {
      ctx.fillStyle = "#2f3d36"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#b98a5a"; ctx.lineWidth = 12; ctx.strokeRect(0, 0, w, h);
      ctx.fillStyle = "#fdf6e3"; ctx.font = `800 30px ${FONT}`; ctx.textBaseline = "middle";
      lines.forEach((t, i) => { ctx.textAlign = "left"; ctx.fillText(t[0], 26, 44 + i * 44); ctx.textAlign = "right"; ctx.fillText(t[1], w - 26, 44 + i * 44); });
    }, 256, 192);
    g.add(mesh(G.plane(1.7, 1.25), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), x, 2.0, -D / 2 + 0.02, { cast: false }));
  };

  const colliders = [];
  let keeperX = -1.6;
  if (shop.style === "mart") { fridge(-3.4); shelf(-1.2, 2.4, PAL); shelf(1.5, 2.4, PAL); counter(3.1, 1.9); keeperX = 3.0; }
  else if (shop.style === "drinks") { counter(-0.9, 4.4); fridge(3.3); board(-3.4, shop.menu || []); for (let k = 0; k < 3; k++) g.add(mesh(G.cyl(0.16, 0.13, 0.5, 12), steel, -2.4 + k * 0.5, 1.33, -2.0)); keeperX = -0.6; }
  else if (shop.style === "fruit") { crates(-0.6, 4); counter(-3.0, 2.0); keeperX = -3.0; }
  else if (shop.style === "shelves") { shelf(-0.4, 2.6, ["#8a949e", "#e8744f", "#2a5fa8", "#f2c230", "#3a4450"]); shelf(2.6, 2.6, ["#8a949e", "#6fb38a", "#2a5fa8", "#f4f1e8"]); counter(-3.0, 2.0); keeperX = -3.0; }
  else { counter(-1.8, 3.8); board(1.6, shop.menu || []); shelf(3.4, 1.5, PAL); table(2.9, 0.3); keeperX = -1.6; }

  const keeper = makeKeeper(shop.keeper);
  keeper.position.set(keeperX, 0, -2.65);
  g.add(keeper);
  g.userData = {
    keeper, colliders,
    keeperAt: [keeperX, -1.25],                                  // 站在櫃檯前面的這個位置可以跟店長講話
    spots: [[-3.1, 1.3], [-1.2, 0.1], [0.7, 1.5], [1.4, -0.3], [3.3, 1.9], [-2.9, -0.5]],
    door: [0, ROOM.maxZ - 0.1],
  };
  return g;
}
