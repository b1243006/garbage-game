// 街上的小東西：路燈、電線桿、機車、盆栽、小公園和土地公廟，還有各種天色才出現的佈置
// （過年的燈籠、颱風後的落葉、搬家的紙箱…）。全部只是佈景。
import * as THREE from "three";
import { COLOR, FONT, G, mesh, box, rbox, toon, lambert, basic, outline, canvasTexture, seeded, glowSprite, lightPool, glowTexture } from "./gfx.js";
import { ROW, SIDEWALK_Y } from "./scenery.js";

const Y = SIDEWALK_Y;

function makeScooter(color, rnd) {
  const g = new THREE.Group();
  const body = toon(color), dark = toon("#2a2d33"), metal = toon("#b9c0c8");
  g.add(rbox(0.95, 0.34, 0.42, 0.1, body, -0.2, 0.52, 0));               // 車身後半
  g.add(rbox(0.5, 0.12, 0.38, 0.05, dark, -0.28, 0.76, 0));               // 坐墊
  g.add(rbox(0.5, 0.08, 0.36, 0.03, dark, 0.25, 0.3, 0));                 // 腳踏板
  const shield = rbox(0.14, 0.74, 0.44, 0.06, body, 0.55, 0.66, 0);       // 前擋板
  shield.rotation.z = -0.22;
  g.add(shield);
  g.add(box(0.07, 0.4, 0.07, metal, 0.6, 1.08, 0, { cast: false }), rbox(0.1, 0.08, 0.62, 0.03, dark, 0.6, 1.27, 0));
  g.add(mesh(G.sphere(0.09, 10, 8), basic("#fff6d6"), 0.68, 0.98, 0, { cast: false }));
  for (const wx of [-0.52, 0.62]) { const w = mesh(G.cyl(0.25, 0.25, 0.13, 16), dark, wx, 0.25, 0); w.rotation.x = Math.PI / 2; g.add(w); }
  if (rnd() < 0.5) g.add(rbox(0.34, 0.3, 0.36, 0.06, toon("#3a3f47"), -0.66, 0.95, 0));   // 後面的置物箱
  return g;
}

function makePlant(rnd, big = false) {
  const g = new THREE.Group();
  const pots = ["#b5623c", "#3f6fa8", "#e9e3d6", "#7d5a40"];
  const k = big ? 1.4 : 1;
  g.add(mesh(G.cyl(0.2 * k, 0.15 * k, 0.3 * k, 12), toon(pots[Math.floor(rnd() * pots.length)]), 0, 0.15 * k, 0));
  const leaf = toon(["#4f9a58", "#3f8a54", "#6aae5e"][Math.floor(rnd() * 3)]);
  g.add(mesh(G.sphere(0.24 * k, 10, 8), leaf, 0, 0.5 * k, 0), mesh(G.sphere(0.17 * k, 10, 8), leaf, 0.14 * k, 0.68 * k, 0.05), mesh(G.sphere(0.15 * k, 10, 8), leaf, -0.13 * k, 0.64 * k, -0.04));
  return g;
}

function makeLamp() {
  const g = new THREE.Group();
  const steel = toon("#4f5d66");
  g.add(mesh(G.cyl(0.07, 0.1, 6.3, 10), steel, 0, 3.15, 0));
  g.add(mesh(G.cyl(0.14, 0.16, 0.5, 10), steel, 0, 0.25, 0));
  const arm = box(0.09, 0.09, 1.9, steel, 0, 6.3, 0.9);
  arm.rotation.x = -0.1;
  g.add(arm, rbox(0.34, 0.14, 0.7, 0.05, steel, 0, 6.36, 1.85));
  const bulb = mesh(G.box(0.24, 0.05, 0.5), new THREE.MeshBasicMaterial({ color: "#fff3cf", toneMapped: false }), 0, 6.27, 1.85, { cast: false });
  const glow = glowSprite("#ffd590", 4.2, 0.9);
  glow.position.set(0, 6.2, 1.85);
  const pool = lightPool("#ffcf86", 5.2, 0.5);
  pool.position.set(0, 0.03, 2.6);
  g.add(bulb, glow, pool);
  g.userData = { bulb, glow, pool };
  return g;
}

function makePole(withBox) {
  const g = new THREE.Group();
  const conc = toon("#9c9a94"), dark = toon("#56606a");
  g.add(mesh(G.cyl(0.11, 0.15, 7.7, 10), conc, 0, 3.85, 0));
  g.add(box(1.7, 0.1, 0.1, dark, 0, 7.15, 0), box(1.2, 0.1, 0.1, dark, 0, 6.6, 0));
  for (const dx of [-0.75, 0, 0.75]) g.add(mesh(G.cyl(0.05, 0.05, 0.16, 8), toon("#e9e6de"), dx, 7.28, 0, { cast: false }));
  if (withBox) g.add(mesh(G.cyl(0.3, 0.3, 0.75, 14), toon("#7f8f8a"), 0.36, 5.75, 0.1), box(0.3, 0.42, 0.2, toon("#b9c0c8"), -0.02, 1.7, 0.16));
  return g;
}

function wire(a, b, sag, color = "#2a2f36") {
  const pts = [];
  for (let t = 0; t <= 1.0001; t += 0.0625) pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t));
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color }));
}

function makeBoard(text, color) {
  const g = new THREE.Group();
  const tex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#2f3b36"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#b98a54"; ctx.lineWidth = 10; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = color; ctx.font = `800 44px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, 48);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    for (let i = 0; i < 4; i++) ctx.fillRect(22, 90 + i * 24, w - 44 - (i % 2) * 30, 6);
  }, 128, 200);
  const a = mesh(G.box(0.6, 0.95, 0.04), [lambert("#b98a54"), lambert("#b98a54"), lambert("#b98a54"), lambert("#b98a54"), new THREE.MeshLambertMaterial({ map: tex }), lambert("#8a6a45")], 0, 0.5, 0.13);
  a.rotation.x = -0.26;
  const b = box(0.6, 0.95, 0.04, lambert("#8a6a45"), 0, 0.5, -0.13);
  b.rotation.x = 0.26;
  g.add(a, b);
  return g;
}

function makeCat() {
  const g = new THREE.Group();
  const fur = toon("#f2a65a"), white = toon("#fff6ea");
  g.add(outline(mesh(G.capsule(0.16, 0.26, 4, 10), fur, 0, 0.2, 0), 0.02));
  g.children[0].rotation.z = Math.PI / 2;
  const head = outline(mesh(G.sphere(0.17, 14, 10), fur, 0.3, 0.36, 0), 0.02);
  for (const dz of [-0.09, 0.09]) { const e = mesh(G.cone(0.06, 0.11, 6), fur, 0.02, 0.17, dz, { cast: false }); head.add(e); }
  head.add(mesh(G.sphere(0.07, 8, 6), white, 0.11, -0.05, 0, { cast: false }));
  for (const dz of [-0.06, 0.06]) head.add(mesh(G.sphere(0.022, 6, 5), basic("#1b1b1b"), 0.15, 0.03, dz, { cast: false }));
  const tail = new THREE.Group();
  tail.position.set(-0.3, 0.24, 0);
  tail.add(mesh(G.capsule(0.04, 0.34, 3, 8), fur, 0, 0.17, 0, { cast: false }));
  g.add(head, tail);
  g.userData = { tail, head };
  return g;
}

function makeBanyan() {
  const g = new THREE.Group();
  const bark = toon("#7a5a45"), leaf = toon("#3f8a54"), leaf2 = toon("#58a863");
  g.add(mesh(G.cyl(0.5, 0.78, 2.7, 10), bark, 0, 1.35, 0));
  for (const [dx, dz, h] of [[-0.9, 0.3, 2.2], [0.85, -0.2, 2.4], [0.3, 0.9, 2.0], [-0.4, -0.8, 2.3]]) g.add(mesh(G.cyl(0.05, 0.07, h, 6), bark, dx, h / 2, dz, { cast: false }));
  const blobs = [[0, 4.5, 0, 2.3, leaf], [-1.9, 4.0, 0.5, 1.6, leaf], [1.9, 4.2, -0.2, 1.75, leaf], [0.3, 5.7, -0.5, 1.5, leaf2], [0.8, 3.9, 1.3, 1.35, leaf2], [-0.9, 5.2, 0.6, 1.25, leaf2], [-0.6, 3.7, -1.2, 1.4, leaf]];
  const crown = new THREE.Group();
  for (const [x, y, z, r, m] of blobs) { const s = mesh(G.sphere(1, 14, 10), m, x, y, z); s.scale.setScalar(r); crown.add(s); }
  g.add(crown);
  const ribbon = mesh(G.torus(0.62, 0.05, 6, 20), toon("#c8372d"), 0, 1.5, 0, { cast: false });
  ribbon.rotation.x = Math.PI / 2;
  g.add(ribbon);
  g.userData = { crown };
  return g;
}

function makeShrine() {
  const g = new THREE.Group();
  const stone = toon("#b9b4aa"), red = toon("#c23b2e"), gold = toon("#e8a21c");
  g.add(rbox(2.2, 0.5, 1.8, 0.06, stone, 0, 0.25, 0), rbox(1.2, 0.2, 0.5, 0.04, stone, 0, 0.1, 1.05));
  g.add(outline(rbox(1.6, 1.2, 1.3, 0.05, red, 0, 1.1, 0), 0.025));
  g.add(mesh(G.plane(0.86, 0.86), basic("#2a1a16"), 0, 1.05, 0.66, { cast: false }));
  const idol = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#e8a21c"; ctx.beginPath(); ctx.arc(w / 2, h * 0.36, w * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(w * 0.24, h * 0.5, w * 0.52, h * 0.46, 14); ctx.fill();
    ctx.fillStyle = "#c23b2e"; ctx.fillRect(w * 0.3, h * 0.62, w * 0.4, h * 0.1);
  }, 64, 64);
  g.add(mesh(G.plane(0.6, 0.6), new THREE.MeshBasicMaterial({ map: idol, transparent: true }), 0, 1.0, 0.67, { cast: false }));
  for (const s of [-1, 1]) {
    const roof = box(1.15, 0.12, 1.9, gold, s * 0.5, 2.0, 0);
    roof.rotation.z = -s * 0.5;
    g.add(roof);
    const tip = mesh(G.cone(0.1, 0.42, 6), gold, s * 1.02, 1.82, 0.9);
    tip.rotation.z = -s * 1.1;
    g.add(tip);
    const lan = mesh(G.sphere(0.2, 12, 10), new THREE.MeshBasicMaterial({ color: "#ff4a3a", toneMapped: false }), s * 0.72, 1.45, 0.8, { cast: false });
    lan.scale.y = 0.85;
    const glow = glowSprite("#ff6a4a", 1.6, 0.5);
    glow.position.copy(lan.position);
    g.add(lan, glow, box(0.05, 0.1, 0.05, gold, s * 0.72, 1.66, 0.8, { cast: false }));
    g.userData[`glow${s}`] = glow;
  }
  g.add(box(0.14, 0.16, 2.0, toon("#c8372d"), 0, 2.28, 0));
  g.add(mesh(G.cyl(0.18, 0.14, 0.26, 10), gold, 0, 0.63, 1.0));
  return g;
}

function makeBench() {
  const g = new THREE.Group();
  const wood = toon("#b98a54");
  for (const dz of [-0.16, 0, 0.16]) g.add(rbox(1.6, 0.06, 0.13, 0.02, wood, 0, 0.45, dz));
  for (const dy of [0.7, 0.9]) g.add(rbox(1.6, 0.13, 0.06, 0.02, wood, 0, dy, -0.26));
  for (const dx of [-0.65, 0.65]) g.add(box(0.08, 0.95, 0.08, toon("#4f5d66"), dx, 0.47, -0.26), box(0.08, 0.45, 0.08, toon("#4f5d66"), dx, 0.22, 0.2));
  return g;
}

function boxTexture() {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#c79a66"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e3c79b"; ctx.fillRect(w * 0.42, 0, w * 0.16, h);
    ctx.strokeStyle = "rgba(90,60,30,.5)"; ctx.lineWidth = 3; ctx.strokeRect(2, 2, w - 4, h - 4);
  }, 64, 64);
}

// 街道上固定的東西
export function makeStreetProps(houses, { low = false } = {}) {
  const g = new THREE.Group();
  const rnd = seeded(909);
  const h = { lamps: [], animated: {}, npcSlots: [] };

  for (const x of [-21, -7, 7, 21, -35, 35]) {
    const l = makeLamp();
    l.position.set(x, Y, -3.62);
    g.add(l);
    h.lamps.push(l.userData);
  }
  const poleX = [-30, -14.2, 2.4, 18.6, 34];
  poleX.forEach((x, i) => { const p = makePole(i % 2 === 1); p.position.set(x, Y, -3.85); g.add(p); });
  for (let i = 0; i < poleX.length - 1; i++) {
    for (const [dx, y] of [[-0.75, 7.36], [0, 7.36], [0.75, 7.36], [-0.5, 6.7]]) g.add(wire([poleX[i] + dx, y, -3.85], [poleX[i + 1] + dx, y, -3.85], 0.55 + (i % 2) * 0.15));
  }
  if (!low) for (const [px, hx] of [[-14.2, -12.2], [2.4, 0.6], [18.6, 20.4]]) g.add(wire([px, 6.7, -3.85], [hx, 6.0, ROW.frontZ], 0.3));

  // 對面騎樓前面停的機車
  const sc = ["#8fc3d8", "#efe6d2", "#d85c4c", "#5f7fa8", "#f2c230", "#7fb38a", "#3f4650"];
  [-20.6, -19.7, -12.3, -11.4, -2.6, -1.7, 5.4, 17.6, 18.5, 19.4, 24.5, -26.2].forEach((x, i) => {
    const s = makeScooter(sc[i % sc.length], rnd);
    s.position.set(x, Y, -5.25 + (i % 3) * 0.06);
    s.rotation.y = Math.PI / 2 + (rnd() - 0.5) * 0.22;
    g.add(s);
  });
  [[-17.6, 9.0], [-16.6, 9.05], [13.4, 9.0]].forEach(([x, z], i) => { const s = makeScooter(sc[(i + 3) % sc.length], rnd); s.position.set(x, Y, z); s.rotation.y = -Math.PI / 2 + 0.1; g.add(s); });

  // 柱子旁邊的盆栽、店門口的立牌
  houses.userData.columns.forEach(([cx, cz], i) => {
    if (rnd() < 0.42) { const p = makePlant(rnd, rnd() < 0.3); p.position.set(cx + (i % 2 ? -0.45 : 0.45), Y, cz + 0.42); g.add(p); }
  });
  for (const [x, text, color] of [[-6.2, "早餐", "#ffd98a"], [3.4, "麵", "#ffb3a6"], [-0.9, "飲料", "#fff1a8"]]) {
    const b = makeBoard(text, color);
    b.position.set(x, Y, -5.75);
    b.rotation.y = (rnd() - 0.5) * 0.3;
    g.add(b);
  }
  // 超商門口的販賣機
  const vendTex = canvasTexture((ctx, w, hh) => {
    ctx.fillStyle = "#e9f2f7"; ctx.fillRect(0, 0, w, hh);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { ctx.fillStyle = ["#e86a5c", "#5aa9e6", "#f2c230", "#7bc47f", "#b58be0"][(r + c * 2) % 5]; ctx.beginPath(); ctx.roundRect(10 + c * 28, 10 + r * 30, 20, 24, 4); ctx.fill(); }
    ctx.fillStyle = "#2f3b46"; ctx.fillRect(10, hh - 44, w - 20, 30);
  }, 128, 190);
  const vend = new THREE.Mesh(G.rbox(0.95, 1.85, 0.7, 0.06), [toon("#2f8fd6"), toon("#2f8fd6"), toon("#2f8fd6"), toon("#2f8fd6"), new THREE.MeshBasicMaterial({ map: vendTex, toneMapped: false }), toon("#2f8fd6")]);
  vend.position.set(-16.2, Y + 0.93, -6.05);
  vend.castShadow = true;
  g.add(vend);
  h.vendMat = vend.material[4];
  // 路口反射鏡、鄰居先拿出來的垃圾袋
  const mirror = new THREE.Group();
  mirror.add(mesh(G.cyl(0.05, 0.05, 2.9, 8), toon("#e8842c"), 0, 1.45, 0), mesh(G.cyl(0.5, 0.5, 0.08, 20), toon("#e8842c"), 0, 3.0, 0), mesh(G.circle(0.42, 20), basic("#cfe3f2"), 0, 3.0, 0.05, { cast: false }));
  mirror.children[1].rotation.x = Math.PI / 2;
  mirror.position.set(7.1, Y, -3.7);
  g.add(mirror);
  for (const [x, z, c] of [[-8.6, -4.1, "#3f6b4a"], [-8.1, -4.25, "#e9e6de"], [16.6, -4.2, "#3f6b4a"], [-23.3, -4.3, "#3f6b4a"]]) {
    const b = outline(mesh(G.sphere(0.3, 12, 10), toon(c), x, Y + 0.27, z), 0.02);
    b.scale.set(1, 0.92, 0.95);
    b.add(mesh(G.cone(0.09, 0.18, 6), toon(c), 0, 0.32, 0, { cast: false }));
    g.add(b);
  }
  // 近側人行道邊邊的東西（玩家這一側，貼著畫面下緣）
  for (const [x, z] of [[16.2, 9.4], [-24, 9.4], [22.5, 9.4]]) { const p = makePlant(rnd, true); p.position.set(x, Y, z); g.add(p); }
  const bench = makeBench(); bench.position.set(10.6, Y, 9.2); bench.rotation.y = Math.PI; g.add(bench);
  g.add(rbox(0.9, 1.25, 0.5, 0.05, toon("#8fa39a"), -21.6, Y + 0.63, 9.3));

  // 小公園：榕樹、土地公廟、長椅和一隻貓
  const park = new THREE.Group();
  park.position.set(12, 0, 0);
  park.add(box(9.4, 0.26, 4.9, lambert("#7fb86a"), 0, 0.13, -8.75, { cast: false, receive: true }));
  park.add(rbox(4.0, 0.5, 0.3, 0.05, toon("#c9c2b4"), 2.6, 0.38, -6.5), rbox(1.6, 0.5, 0.3, 0.05, toon("#c9c2b4"), -3.8, 0.38, -6.5));
  park.add(box(9.4, 5.2, 0.3, lambert("#d9d2c4"), 0, 2.6, -11.1, { receive: true }));
  const ivy = canvasTexture((ctx, w, hh) => { const r = seeded(6); for (let i = 0; i < 240; i++) { ctx.fillStyle = ["#4f9a58", "#3f8a54", "#6aae5e"][i % 3]; ctx.beginPath(); ctx.arc(r() * w, hh - r() * r() * hh, 5 + r() * 9, 0, Math.PI * 2); ctx.fill(); } }, 256, 128);
  park.add(mesh(G.plane(9.4, 4.2), new THREE.MeshLambertMaterial({ map: ivy, transparent: true }), 0, 2.2, -10.93, { cast: false }));
  const tree = makeBanyan(); tree.position.set(2.2, 0.26, -8.9); park.add(tree);
  const shrine = makeShrine(); shrine.position.set(-2.2, 0.26, -8.3); shrine.scale.setScalar(0.95); park.add(shrine);
  const pb = makeBench(); pb.position.set(1.4, 0.26, -7.3); pb.rotation.y = 0.2; park.add(pb);
  const cat = makeCat(); cat.position.set(3.2, 0.63, -6.5); cat.rotation.y = -0.5; park.add(cat);
  for (let i = 0; i < 5; i++) { const p = makePlant(rnd); p.position.set(-4.2 + i * 0.6 + (i > 2 ? 4.6 : 0), 0.26, -7.0 - (i % 2) * 0.3); park.add(p); }
  g.add(park);
  h.animated.cat = cat;
  h.animated.tree = tree;
  h.shrineGlows = [shrine.userData["glow-1"], shrine.userData.glow1];

  g.userData = h;
  return g;
}

// 各種天色才出現的佈置，全部先做好，換天色時切換顯示
export function makeThemeExtras(houses, { low = false } = {}) {
  const ex = {};
  const cols = houses.userData.columns;

  // 過年：一整排紅燈籠、柱子上的「福」
  {
    const g = new THREE.Group();
    const pts = [];
    for (let x = -27; x <= 27.01; x += 1.35) { const t = ((x + 27) % 6.75) / 6.75; pts.push([x, 4.72 - Math.sin(t * Math.PI) * 0.42, -5.95]); }
    const body = new THREE.InstancedMesh(G.sphere(0.21, 12, 10), new THREE.MeshLambertMaterial({ color: "#e0352b", emissive: "#a31a12", emissiveIntensity: 0.5 }), pts.length);
    const cap = new THREE.InstancedMesh(G.cyl(0.08, 0.08, 0.46, 8), lambert("#e8b23a"), pts.length);
    const m = new THREE.Matrix4();
    pts.forEach(([x, y, z], i) => { m.makeScale(1, 0.86, 1).setPosition(x, y - 0.26, z); body.setMatrixAt(i, m); m.makeScale(1, 1, 1).setPosition(x, y - 0.26, z); cap.setMatrixAt(i, m); });
    g.add(body, cap);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), new THREE.LineBasicMaterial({ color: "#7a1d16" })));
    ex.lanterns = g;
    const fu = canvasTexture((ctx, w) => {
      ctx.translate(w / 2, w / 2); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#d3312a"; ctx.fillRect(-w * 0.33, -w * 0.33, w * 0.66, w * 0.66);
      ctx.strokeStyle = "#e8b23a"; ctx.lineWidth = 5; ctx.strokeRect(-w * 0.29, -w * 0.29, w * 0.58, w * 0.58);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = "#ffe08a"; ctx.font = `800 ${w * 0.42}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("福", 0, 4);
    }, 128, 128);
    const stick = new THREE.InstancedMesh(G.plane(0.62, 0.62), new THREE.MeshLambertMaterial({ map: fu, transparent: true }), cols.length);
    cols.forEach(([x, z], i) => { m.makeTranslation(x, 1.85, z + 0.012); stick.setMatrixAt(i, m); });
    ex.couplets = stick;
  }
  // 入夜：一串串小燈泡
  {
    const pos = [];
    for (let seg = -4; seg < 4; seg++) {
      const x0 = seg * 7 + 0.4, flip = seg % 2 === 0;
      for (let k = 0; k <= 14; k++) { const t = k / 14; pos.push(x0 + t * 7, 5.05 - Math.sin(t * Math.PI) * 0.5, flip ? -3.7 - t * 2.3 : -6.0 + t * 2.3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const bulbs = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), color: "#ffd98a", size: 0.9, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    const g = new THREE.Group();
    g.add(bulbs);
    for (let seg = -4; seg < 4; seg++) { const x0 = seg * 7 + 0.4, flip = seg % 2 === 0; g.add(wire([x0, 5.05, flip ? -3.7 : -6.0], [x0 + 7, 5.05, flip ? -6.0 : -3.7], 0.5, "#1c2030")); }
    ex.bulbs = g;
  }
  // 颱風後：落葉、樹枝、積水、被吹倒的東西
  {
    const r = seeded(4242);
    const n = low ? 90 : 190;
    const leaves = new THREE.InstancedMesh(G.plane(0.26, 0.14), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    const tones = ["#5d9a4a", "#7fae4f", "#a8a24a", "#b9833f", "#4f8a4a"];
    for (let i = 0; i < n; i++) {
      const z = -6 + r() * 15, onWalk = z > 3.1 || z < -3.2;
      e.set(-Math.PI / 2 + (r() - 0.5) * 0.3, 0, r() * Math.PI * 2);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(-26 + r() * 52, (onWalk ? Y : 0) + 0.02 + r() * 0.01, z), q, new THREE.Vector3(0.7 + r() * 0.9, 0.7 + r() * 0.9, 1));
      leaves.setMatrixAt(i, m);
      leaves.setColorAt(i, c.set(tones[Math.floor(r() * tones.length)]));
    }
    ex.leaves = leaves;
    const g = new THREE.Group();
    const branch = (x, z, rot, onWalk) => {
      const b = new THREE.Group();
      const stick = mesh(G.cyl(0.05, 0.08, 2.2, 6), toon("#7a5a45"), 0, 0.08, 0);
      stick.rotation.z = Math.PI / 2;
      b.add(stick);
      for (const [dx, dz, s] of [[0.7, 0.2, 0.4], [1.0, -0.15, 0.34], [0.3, -0.25, 0.3], [-0.2, 0.22, 0.26]]) { const l = mesh(G.sphere(1, 8, 6), toon("#5d9a4a"), dx, 0.2, dz); l.scale.set(s, s * 0.6, s); b.add(l); }
      b.position.set(x, onWalk ? Y : 0, z); b.rotation.y = rot;
      return b;
    };
    g.add(branch(-13.5, 2.0, 0.4, false), branch(8.2, -1.9, -0.7, false), branch(-1.6, -4.4, 1.2, true), branch(14.5, 6.8, 0.2, true));
    const board = makeBoard("今日", "#ffd98a"); board.position.set(-3.6, Y + 0.12, -4.5); board.rotation.set(Math.PI / 2 - 0.2, 0.5, 0); g.add(board);
    const cone = mesh(G.cone(0.2, 0.55, 12), toon("#f0782c"), 3.6, 0.2, -2.3); cone.rotation.z = Math.PI / 2 - 0.1; g.add(cone);
    for (const [dx, dy] of [[0, 0], [0.5, 0], [0.25, 0.2]]) g.add(rbox(0.55, 0.2, 0.34, 0.08, toon("#c9b48f"), -9.3 + dx, Y + 0.1 + dy, -6.0));
    const umb = new THREE.Group();
    umb.add(mesh(G.cone(0.6, 0.28, 8, 1, true), toon("#3f78c2", { side: THREE.DoubleSide }), 0, 0.2, 0), mesh(G.cyl(0.02, 0.02, 0.9, 6), toon("#555"), 0, -0.2, 0));
    umb.position.set(-16.5, 0.35, -1.9); umb.rotation.set(1.9, 0.3, 0.4);
    g.add(umb);
    ex.debris = g;
  }
  // 積水（颱風後、雨停的晚上）
  {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: "#9fb6d0", transparent: true, opacity: 0.5, depthWrite: false });
    const rim = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.18, depthWrite: false });
    const r = seeded(77);
    for (const [x, z, sx, sz] of [[-12, -1.4, 2.1, 0.9], [-7.2, 1.6, 1.5, 0.7], [-0.6, -2.1, 2.6, 0.8], [3.3, 1.5, 1.7, 0.8], [8.4, -0.8, 2.2, 1.1], [14, 1.8, 1.6, 0.6], [-18.5, 0.7, 2.4, 1.0], [20.5, -1.6, 2.0, 0.8], [-4.2, 0.2, 1.1, 0.5]]) {
      const p = mesh(G.circle(1, 22), mat, x, 0.014, z, { cast: false });
      p.rotation.x = -Math.PI / 2; p.rotation.z = r() * 3; p.scale.set(sx, sz, 1); p.renderOrder = 2;
      const q = mesh(G.ring(0.86, 1, 22), rim, x, 0.016, z, { cast: false });
      q.rotation.copy(p.rotation); q.scale.copy(p.scale); q.renderOrder = 3;
      g.add(p, q);
    }
    g.userData.mat = mat;
    ex.puddles = g;
  }
  // 雨停的晚上：招牌和路燈映在濕濕的路面上
  {
    const g = new THREE.Group();
    const tex = canvasTexture((ctx, w, h) => {
      const gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgba(255,255,255,.95)"); gr.addColorStop(0.5, "rgba(255,255,255,.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
      const side = ctx.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, "rgba(0,0,0,1)"); side.addColorStop(0.3, "rgba(0,0,0,0)"); side.addColorStop(0.7, "rgba(0,0,0,0)"); side.addColorStop(1, "rgba(0,0,0,1)");
      ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = side; ctx.fillRect(0, 0, w, h);
    }, 64, 128);
    for (const s of houses.userData.signs) {
      const p = mesh(G.plane(3.0, 5.6), new THREE.MeshBasicMaterial({ map: tex, color: s.color, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }), s.x, 0.02, -0.4, { cast: false });
      p.rotation.x = -Math.PI / 2; p.renderOrder = 3;
      g.add(p);
    }
    ex.streaks = g;
  }
  // 搬家：到處堆的紙箱
  {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ map: boxTexture() });
    const r = seeded(55);
    const stack = (x, z, n, base) => {
      for (let i = 0; i < n; i++) {
        const s = 0.55 + r() * 0.3;
        const b = mesh(G.rbox(1, 1, 1, 0.03), mat, x + (r() - 0.5) * 0.25 + (i > 1 ? 0.75 : 0), base + s * 0.35 + (i === 1 ? 0.62 : 0), z + (r() - 0.5) * 0.2);
        b.scale.set(s * 1.25, s * 0.72, s);
        b.rotation.y = (r() - 0.5) * 0.5;
        g.add(b);
      }
    };
    stack(-8.0, -5.4, 3, Y); stack(1.5, -5.3, 2, Y); stack(-15.2, -5.3, 3, Y); stack(8.6, 9.0, 3, Y); stack(-12.5, 9.1, 2, Y); stack(22, -5.4, 3, Y);
    const mat2 = rbox(1.4, 1.9, 0.24, 0.1, toon("#f1ece3"), -3.1, Y + 0.96, -6.12);
    mat2.rotation.z = 0.08;
    g.add(mat2);
    ex.boxes = g;
  }
  for (const k of Object.keys(ex)) ex[k].visible = false;
  return ex;
}
