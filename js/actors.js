// 會動的主角們：垃圾車、資源回收車、清潔隊大哥、玩家、路過的鄰居，還有巨大垃圾的告示牌。
import * as THREE from "three";
import { COLOR, FONT, G, mesh, box, rbox, toon, lambert, basic, outline, xrayMaterial, canvasTexture, glowSprite, blobShadow } from "./gfx.js";
import { drawBinIcon } from "./icons.js";

// ---------- 臉 ----------
// 臉畫在一張貼圖上，貼到圓圓的頭上；換表情就是換貼圖。
const faceCache = new Map();
function faceTexture(skin, expr, { brow = 5, blush = "#f29a8a", cheeks = true } = {}) {
  const key = skin + expr + brow + blush;
  if (faceCache.has(key)) return faceCache.get(key);
  const t = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = skin; ctx.fillRect(0, 0, w, h);
    const ink = "#2a2320";
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.translate(w * 0.25, h * 0.5 + 6); ctx.scale(1.22, 1.22);      // 五官以臉的正中間為原點，放大一點遠遠也看得到
    const cx = 0, cy = 0;
    if (cheeks) { ctx.fillStyle = blush; ctx.globalAlpha = 0.55; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * 46, cy + 20, 15, 9, 0, 0, Math.PI * 2); ctx.fill(); } ctx.globalAlpha = 1; }
    const eye = (s) => {
      const ex = cx + s * 29, ey = cy - 2;
      if (expr === "happy") { ctx.strokeStyle = ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(ex, ey + 5, 10, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke(); return; }
      if (expr === "oops") { ctx.strokeStyle = ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(ex - s * 9, ey - 7); ctx.lineTo(ex + s * 6, ey); ctx.lineTo(ex - s * 9, ey + 7); ctx.stroke(); return; }
      ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(ex, ey, 8.5, expr === "wow" ? 12.5 : 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex - 3, ey - 4, 3.4, 0, Math.PI * 2); ctx.fill();
    };
    eye(-1); eye(1);
    ctx.strokeStyle = ink; ctx.lineWidth = brow;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      if (expr === "oops" || expr === "think") { ctx.moveTo(cx + s * 40, cy - 22); ctx.lineTo(cx + s * 18, cy - 28); }
      else if (expr === "happy") { ctx.moveTo(cx + s * 41, cy - 22); ctx.quadraticCurveTo(cx + s * 29, cy - 31, cx + s * 17, cy - 24); }
      else { ctx.moveTo(cx + s * 40, cy - 24); ctx.lineTo(cx + s * 18, cy - 25); }
      ctx.stroke();
    }
    if (expr === "happy" || expr === "wow") {
      ctx.fillStyle = "#7a2f2a"; ctx.beginPath();
      if (expr === "happy") { ctx.moveTo(cx - 17, cy + 22); ctx.quadraticCurveTo(cx, cy + 50, cx + 17, cy + 22); ctx.closePath(); }
      else ctx.ellipse(cx, cy + 30, 8, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      if (expr === "happy") { ctx.fillStyle = "#f08a8a"; ctx.beginPath(); ctx.ellipse(cx, cy + 35, 8, 5, 0, 0, Math.PI * 2); ctx.fill(); }
    } else {
      ctx.strokeStyle = "#7a2f2a"; ctx.lineWidth = 5; ctx.beginPath();
      if (expr === "oops") { ctx.moveTo(cx - 13, cy + 30); ctx.quadraticCurveTo(cx - 6, cy + 22, cx, cy + 30); ctx.quadraticCurveTo(cx + 6, cy + 38, cx + 13, cy + 30); }
      else if (expr === "think") { ctx.moveTo(cx - 9, cy + 30); ctx.lineTo(cx + 11, cy + 27); }
      else ctx.arc(cx, cy + 18, 15, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
    }
  }, 512, 256);
  faceCache.set(key, t);
  return t;
}

// ---------- 人 ----------
// 大頭的公仔比例。回傳的 group.userData 裡有手腳的參考，動畫用。
function makePerson(o) {
  const g = new THREE.Group();
  const th = o.outline === false ? 0 : 0.028;
  const ol = (m) => (th ? outline(m, th) : m);
  const skin = o.skin || COLOR.skin;
  const top = toon(o.top), bottom = toon(o.bottom), shoe = toon(o.shoe || "#f4f4f4"), hand = toon(o.gloves || skin);
  const belly = o.belly || 0;

  const legs = [-1, 1].map((s) => {
    const leg = new THREE.Group();
    leg.position.set(s * 0.13, 0.62, 0);
    leg.add(ol(mesh(G.capsule(0.115, 0.34, 4, 10), bottom, 0, -0.3, 0)));
    leg.add(ol(rbox(0.21, 0.15, 0.34, 0.06, shoe, 0, -0.55, 0.05)));
    if (o.boots) leg.add(mesh(G.cyl(0.125, 0.12, 0.22, 10), shoe, 0, -0.42, 0));
    return leg;
  });
  const torso = new THREE.Group();
  torso.position.y = 1.02;
  const body = ol(mesh(G.capsule(0.27 + belly, 0.36, 6, 14), top, 0, 0, 0));
  body.scale.z = 0.92;
  torso.add(body);
  const arms = [-1, 1].map((s) => {
    const arm = new THREE.Group();
    arm.position.set(s * (0.33 + belly), 0.22, 0);
    arm.add(ol(mesh(G.capsule(0.088, 0.3, 4, 8), top, 0, -0.21, 0)));
    arm.add(ol(mesh(G.sphere(0.1, 12, 10), hand, 0, -0.46, 0)));
    arm.rotation.z = s * 0.18;
    return arm;
  });
  torso.add(...arms);
  const head = new THREE.Group();
  head.position.y = 0.66;
  const faces = {};
  for (const e of o.faces || ["smile"]) faces[e] = faceTexture(skin, e, o.face);
  const faceMat = new THREE.MeshToonMaterial({ map: faces[(o.faces || ["smile"])[0]], gradientMap: toon("#fff").gradientMap });
  const skull = ol(mesh(G.sphere(0.36, 28, 20), faceMat, 0, 0, 0));
  head.add(skull);
  if (o.hair) {
    const hm = toon(o.hair);
    const cap = mesh(new THREE.SphereGeometry(0.385, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hm, 0, 0.02, -0.035);
    cap.rotation.x = -0.28;
    head.add(cap);
    if (o.fringe !== false) { const f = mesh(new THREE.SphereGeometry(0.375, 20, 8, Math.PI * 0.2, Math.PI * 0.6, 0, Math.PI * 0.3), hm, 0, 0.035, 0.02); f.rotation.x = 0.5; head.add(f); }
    if (o.bun) head.add(ol(mesh(G.sphere(0.15, 12, 10), hm, 0, 0.36, -0.14)));
    if (o.tail) { const tl = mesh(G.capsule(0.08, 0.26, 4, 8), hm, 0, 0.0, -0.4); tl.rotation.x = 0.5; head.add(tl); }
  }
  torso.add(head);
  g.add(...legs, torso);
  const shadow = blobShadow(0.46, 0.3);
  shadow.position.y = 0.015;
  g.add(shadow);
  g.userData = { legL: legs[0], legR: legs[1], armL: arms[0], armR: arms[1], torso, head, faces, faceMat, shadow, phase: Math.random() * 6 };
  g.traverse((m) => { if (m.isMesh && !m.userData.outline && m !== shadow) m.castShadow = true; });
  return g;
}

// 人都排在場景之後才畫（見 addXray）：玩家被「場景」擋住時才出現剪影，站在別人後面不會。
// 帽子、背心、圍裙是做完身體之後才加的，所以每個做人的函式最後都要呼叫一次。
function asActor(g) {
  g.traverse((m) => { if (m.isMesh && m !== g.userData.shadow && !m.userData.xray) m.renderOrder = 2; });
  return g;
}

export function setFace(person, expr) {
  const u = person.userData;
  if (u.faces[expr] && u.faceMat.map !== u.faces[expr]) { u.faceMat.map = u.faces[expr]; u.faceMat.needsUpdate = true; }
}

// 幫一個人加上「被擋住時的剪影」。畫的順序：場景（0）→ 剪影（1）→ 這個人自己（2），
// 這樣剪影只會出現在場景擋住他的地方，不會畫到他自己身上。鞋子不加（貼著地面，會在地上閃）。
export function addXray(person) {
  const body = [];
  person.traverse((m) => { if (m.isMesh) body.push(m); });
  for (const m of body) {
    if (m === person.userData.shadow) continue;
    m.renderOrder = 2;
    if (m.userData.outline || m.material.transparent) continue;
    m.geometry.computeBoundingBox();
    const wy = m.getWorldPosition(new THREE.Vector3()).y + m.geometry.boundingBox.min.y;
    if (wy < 0.03) continue;
    // 剪影用那個部位原本的顏色（臉是貼圖，用膚色代替），看起來才像同一個人
    const x = new THREE.Mesh(m.geometry, xrayMaterial(m.material.map ? COLOR.skin : "#" + m.material.color.getHexString()));
    x.renderOrder = 1;
    x.castShadow = x.receiveShadow = false;
    x.userData.xray = true;
    m.add(x);
  }
  return person;
}

// 走路、站著呼吸的共用動作
export function animatePerson(p, t, walk, extra = {}) {
  const u = p.userData;
  const k = t * (extra.rate || 10.5) + u.phase;
  const swing = Math.sin(k) * 0.75 * walk;
  u.legL.rotation.x = swing; u.legR.rotation.x = -swing;
  u.armL.rotation.x = -swing * 0.8;
  if (!extra.keepRightArm) u.armR.rotation.x = swing * 0.8;
  u.torso.position.y = 1.02 + Math.abs(Math.sin(k)) * 0.05 * walk + Math.sin(t * 2.2 + u.phase) * 0.008 * (1 - walk);
  u.torso.rotation.x = 0.1 * walk;
  u.torso.rotation.z = Math.sin(k) * 0.04 * walk;
  u.head.rotation.z = -Math.sin(k) * 0.03 * walk;
}

// 清潔隊大哥：照第十二週的角色設定——深藍鴨舌帽（黃點）、黃色反光背心兩條淺灰條、白毛巾、白手套、深藍雨鞋
export function makeDage() {
  const g = makePerson({ top: COLOR.work, bottom: COLOR.work, shoe: "#1f3552", gloves: "#ffffff", boots: true, belly: 0.05, faces: ["smile", "happy", "oops", "think"], face: { brow: 7 } });
  const u = g.userData;
  const vestMat = toon(COLOR.yellow, { side: THREE.DoubleSide });
  const vest = mesh(G.cyl(0.345, 0.365, 0.5, 18, true), vestMat, 0, -0.02, 0);
  vest.scale.z = 0.94;
  outline(vest, 0.028);
  u.torso.add(vest);
  for (const sy of [-0.13, 0.06]) { const s = mesh(G.cyl(0.352, 0.372, 0.07, 18, true), toon("#e3e7ea", { side: THREE.DoubleSide }), 0, sy, 0, { cast: false }); s.scale.z = 0.94; u.torso.add(s); }
  const towel = mesh(G.torus(0.25, 0.075, 8, 18), toon("#ffffff"), 0, 0.34, 0.02);
  towel.rotation.x = Math.PI / 2;
  u.torso.add(towel);
  for (const s of [-1, 1]) u.torso.add(rbox(0.13, 0.3, 0.07, 0.03, toon("#ffffff"), s * 0.14, 0.18, 0.27));
  const capM = toon(COLOR.work);
  const cap = outline(mesh(new THREE.SphereGeometry(0.39, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), capM, 0, 0.05, 0), 0.028);
  cap.scale.y = 0.95;
  const brim = outline(mesh(G.cyl(0.3, 0.3, 0.05, 20), capM, 0, 0.07, 0.3), 0.022);
  brim.scale.set(1, 1, 0.75);
  u.head.add(cap, brim, mesh(G.sphere(0.075, 10, 8), toon(COLOR.yellow), 0, 0.33, 0.27, { cast: false }));
  g.scale.setScalar(1.03);
  return asActor(g);
}

// 玩家：穿帽 T、拿著藍色垃圾袋的大學生
export function makePlayer() {
  const g = makePerson({ top: COLOR.coral, bottom: "#3d5273", shoe: "#ffffff", hair: "#2b2623", faces: ["smile", "happy", "oops", "wow"] });
  const u = g.userData;
  const hood = mesh(G.torus(0.2, 0.09, 8, 16), toon(COLOR.coral), 0, 0.33, -0.08);
  hood.rotation.x = Math.PI / 2 + 0.35;
  u.torso.add(hood, rbox(0.3, 0.16, 0.06, 0.03, toon("#d95c40"), 0, -0.12, 0.26));
  const bag = outline(mesh(G.sphere(0.3, 16, 12), toon("#5aa0e0"), 0, -0.78, 0.02), 0.028);
  bag.scale.set(1, 1.12, 0.9);
  bag.add(mesh(G.cone(0.11, 0.22, 8), toon("#5aa0e0"), 0, 0.36, 0, { cast: false }));
  u.armR.add(bag);
  u.bag = bag;
  return asActor(g);
}

// 路過的鄰居（只是讓巷子有人氣，不能互動）
const NPC_LOOKS = [
  { top: "#9a7fc4", bottom: "#5c5470", hair: "#b9b4ad", bun: true, shoe: "#7a5a45" },
  { top: "#f4f1e8", bottom: "#2f3d56", hair: "#33302c", shoe: "#2a2d33" },
  { top: "#6fb38a", bottom: "#d9c9a8", hair: "#5a3d2b", tail: true, shoe: "#ffffff" },
  { top: "#f2c230", bottom: "#44566a", hair: "#2b2623", shoe: "#e86a5c" },
];
export function makeNpc(i) {
  const g = makePerson({ ...NPC_LOOKS[i % NPC_LOOKS.length], outline: false });
  const bag = mesh(G.sphere(0.22, 10, 8), toon(i % 2 ? "#e9e6de" : "#5aa0e0"), 0, -0.68, 0);
  g.userData.armR.add(bag);
  g.scale.setScalar(0.94);
  return asActor(g);
}

// 店長、里民：自由模式裡可以講話的人。穿圍裙的是店長。
export function makeKeeper({ top = "#f4f1e8", bottom = "#3d4a5c", hair = "#33302c", apron = null, bun = false, tail = false, shoe = "#2a2d33" } = {}) {
  const g = makePerson({ top, bottom, hair, bun, tail, shoe, faces: ["smile", "happy", "oops", "think"] });
  if (apron) {
    const u = g.userData;
    u.torso.add(rbox(0.5, 0.56, 0.08, 0.03, toon(apron), 0, -0.06, 0.3), rbox(0.2, 0.14, 0.05, 0.02, toon("#ffffff"), 0, -0.12, 0.345, { cast: false }));
  }
  return asActor(g);
}

// ---------- 車 ----------
function wheel(r = 0.5) {
  const g = new THREE.Group();
  const tire = mesh(G.cyl(r, r, 0.34, 22), toon("#22252b"));
  tire.rotation.x = Math.PI / 2;
  const hub = mesh(G.cyl(r * 0.52, r * 0.52, 0.36, 14), toon("#cfd5db"));
  hub.rotation.x = Math.PI / 2;
  g.add(tire, hub);
  for (let a = 0; a < 5; a++) { const b = box(r * 0.16, r * 0.16, 0.38, toon("#7d8791"), Math.cos(a * 1.257) * r * 0.3, Math.sin(a * 1.257) * r * 0.3, 0, { cast: false }); g.add(b); }
  return g;
}
const glassTex = () => canvasTexture((ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#5d82a8"); g.addColorStop(1, "#253f5c");
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,.3)";
  ctx.beginPath(); ctx.moveTo(w * 0.12, 0); ctx.lineTo(w * 0.36, 0); ctx.lineTo(w * 0.16, h); ctx.lineTo(-w * 0.08, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w * 0.46, 0); ctx.lineTo(w * 0.54, 0); ctx.lineTo(w * 0.34, h); ctx.lineTo(w * 0.26, h); ctx.closePath(); ctx.fill();
}, 128, 64);
let glassMat = null;
const glass = () => (glassMat ||= new THREE.MeshBasicMaterial({ map: glassTex(), toneMapped: false }));

function cabin(g, { x, len, color, stripe, bumper }) {
  const cab = outline(rbox(len, 1.95, 2.2, 0.2, toon(color), x, 1.78, 0), 0.04);
  g.add(cab);
  g.add(rbox(len + 0.03, 0.42, 2.23, 0.1, toon(stripe), x, 1.08, 0));
  g.add(outline(rbox(0.3, 0.36, 2.26, 0.1, toon(bumper), x + len / 2 - 0.04, 0.72, 0), 0.03));
  const fx = x + len / 2 + 0.012;
  const ws = mesh(G.plane(1.84, 0.82), glass(), fx, 2.12, 0, { cast: false });
  ws.rotation.y = Math.PI / 2;
  g.add(ws, box(0.04, 0.04, 1.9, toon(COLOR.navy), fx, 1.69, 0, { cast: false }));
  for (const s of [-1, 1]) {
    const sw = mesh(G.plane(len * 0.56, 0.74), glass(), x + len * 0.12, 2.13, s * 1.112, { cast: false });
    if (s < 0) sw.rotation.y = Math.PI;
    g.add(sw);
    g.add(box(0.03, 1.1, 0.02, toon(COLOR.navy), x - len * 0.22, 1.7, s * 1.112, { cast: false }));
    g.add(rbox(0.1, 0.3, 0.16, 0.04, toon("#2a2d33"), x + len / 2 - 0.12, 2.26, s * 1.24));
    const wiper = box(0.02, 0.5, 0.03, toon("#1b1d22"), fx + 0.01, 1.92, s * 0.42, { cast: false });
    wiper.rotation.x = s * 0.5;
    g.add(wiper);
  }
  g.add(box(0.04, 0.26, 0.9, toon("#2a2d33"), fx, 1.08, 0, { cast: false }));
  const lights = [];
  for (const s of [-1, 1]) {
    g.add(rbox(0.08, 0.22, 0.44, 0.04, basic("#fff6d6", { toneMapped: false }), fx, 1.08, s * 0.74, { cast: false }));
    const gl = glowSprite("#ffe6a8", 1.5, 0.55);
    gl.position.set(fx + 0.2, 1.08, s * 0.74);
    g.add(gl);
    lights.push(gl);
  }
  return { cab, lights };
}

export function makeGarbageTruck() {
  const g = new THREE.Group();
  const yellow = toon(COLOR.yellow), deep = toon("#e3ae1c"), navy = toon(COLOR.navy), dark = toon("#2f333a"), steel = toon("#c2c9d0");
  const shake = new THREE.Group();      // 引擎發動時會微微抖的部分（車身，不含輪子）
  g.add(shake);
  shake.add(box(6.5, 0.3, 1.7, dark, 0.1, 0.78, 0, { cast: false }));
  const { lights } = cabin(shake, { x: 2.75, len: 1.8, color: COLOR.yellow, stripe: "#ffffff", bumper: COLOR.navy });

  // 壓縮車斗
  shake.add(outline(rbox(4.3, 2.4, 2.3, 0.26, yellow, -0.35, 2.08, 0), 0.04));
  shake.add(rbox(4.33, 0.26, 2.33, 0.08, navy, -0.35, 1.26, 0));
  for (const rx of [-1.9, -0.87, 0.16, 1.2]) shake.add(rbox(0.13, 1.72, 2.36, 0.05, deep, rx, 2.34, 0, { cast: false }));
  const banner = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, 26); ctx.fill();
    ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 8; ctx.stroke();
    ctx.fillStyle = COLOR.food; ctx.beginPath(); ctx.arc(74, h / 2, 46, 0, Math.PI * 2); ctx.fill();
    drawBinIcon(ctx, "recycle", 40, h / 2 - 36, 70, "#fff", COLOR.food);
    ctx.fillStyle = COLOR.navy; ctx.font = `800 68px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText("垃圾不落地", 142, h / 2 + 4);
  }, 512, 128);
  for (const s of [-1, 1]) {
    const b = mesh(G.plane(2.5, 0.625), new THREE.MeshLambertMaterial({ map: banner, transparent: true }), 0.34, 2.5, s * 1.186, { cast: false });
    if (s < 0) b.rotation.y = Math.PI;
    shake.add(b);
  }
  // 車尾：斗門和投入口（一個開口朝上的斗，東西往裡面丟）
  shake.add(outline(rbox(1.2, 2.5, 2.3, 0.24, deep, -2.98, 2.03, 0), 0.04));
  const mouth = box(0.3, 1.0, 1.84, basic("#14171c"), -3.47, 1.72, 0, { cast: false });
  shake.add(mouth);
  const blade = rbox(0.12, 0.62, 1.8, 0.04, steel, -3.52, 2.0, 0, { cast: false });
  shake.add(blade);
  const bucket = new THREE.Group();
  bucket.position.set(-3.95, 1.0, 0);
  bucket.add(outline(rbox(0.86, 0.14, 2.16, 0.05, deep, 0, -0.26, 0), 0.035));
  bucket.add(outline(rbox(0.12, 0.62, 2.16, 0.05, deep, -0.4, 0.02, 0), 0.035));
  for (const s of [-1, 1]) bucket.add(outline(rbox(0.86, 0.66, 0.12, 0.05, deep, 0, 0.04, s * 1.03), 0.035));
  bucket.add(box(0.7, 0.3, 1.9, basic("#1b1e24"), 0.02, -0.06, 0, { cast: false }));
  for (const [bx, bz, c] of [[-0.05, -0.5, "#3f6b4a"], [0.1, 0.1, "#5aa0e0"], [-0.1, 0.6, "#e9e6de"]]) bucket.add(mesh(G.sphere(0.24, 10, 8), toon(c), bx, 0.1, bz, { cast: false }));
  bucket.add(rbox(0.1, 0.1, 2.3, 0.04, navy, -0.42, 0.36, 0, { cast: false }));
  shake.add(bucket);
  const tails = [];
  for (const s of [-1, 1]) {
    shake.add(rbox(0.08, 0.34, 0.2, 0.03, basic("#e23b2e", { toneMapped: false }), -3.59, 2.5, s * 0.92, { cast: false }));
    const gl = glowSprite("#ff5a3c", 1.5, 0.7);
    gl.position.set(-3.7, 2.5, s * 0.92);
    shake.add(gl);
    tails.push(gl);
  }
  // 掛在旁邊的廚餘桶（兩側都有，玩家丟的是靠人行道這一側）
  for (const s of [-1, 1]) {
    shake.add(box(1.75, 0.07, 0.07, steel, -1.95, 1.4, s * 1.24, { cast: false }), box(1.75, 0.07, 0.07, steel, -1.95, 0.72, s * 1.66, { cast: false }));
    for (const bx of [-2.36, -1.54]) {
      const b = outline(mesh(G.cyl(0.31, 0.27, 0.78, 18), toon(COLOR.food), bx, 1.06, s * 1.62), 0.03);
      b.add(mesh(G.cyl(0.33, 0.33, 0.06, 18), toon("#246140"), 0, 0.4, 0, { cast: false }));
      b.add(mesh(G.cyl(0.27, 0.27, 0.02, 18), basic("#5a4a32"), 0, 0.44, 0, { cast: false }));
      shake.add(b);
    }
  }
  // 掃把、排氣管、警示燈、放音樂的喇叭
  const broom = new THREE.Group();
  broom.add(mesh(G.cyl(0.025, 0.025, 1.5, 6), toon("#b98a54"), 0, 0, 0, { cast: false }), rbox(0.34, 0.2, 0.06, 0.02, toon("#d9b25a"), 0, -0.82, 0, { cast: false }));
  broom.position.set(0.9, 2.0, 1.2); broom.rotation.z = 0.5;
  shake.add(broom);
  shake.add(mesh(G.cyl(0.07, 0.07, 1.5, 8), dark, 1.72, 2.5, -0.95), mesh(G.cyl(0.09, 0.09, 0.16, 8), steel, 1.72, 3.28, -0.95, { cast: false }));
  const beacon = mesh(G.cyl(0.14, 0.17, 0.2, 14), basic("#ffa62e", { toneMapped: false }), 2.75, 2.87, 0, { cast: false });
  const beaconGlow = glowSprite("#ffb547", 2.6, 0.9);
  beaconGlow.position.set(2.75, 2.95, 0);
  shake.add(beacon, beaconGlow);
  for (const s of [-1, 1]) { const sp = mesh(G.cone(0.17, 0.34, 12), steel, 3.25, 2.9, s * 0.55); sp.rotation.z = Math.PI / 2; shake.add(sp); }
  const plate = canvasTexture((ctx, w, h) => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#1b1d22"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6); ctx.fillStyle = "#1b1d22"; ctx.font = `800 40px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("清潔-520", w / 2, h / 2 + 3); }, 192, 64);
  const pl = mesh(G.plane(0.62, 0.2), new THREE.MeshBasicMaterial({ map: plate }), 3.765, 0.74, 0, { cast: false });
  pl.rotation.y = Math.PI / 2;
  shake.add(pl);

  const wheels = [];
  for (const [wx, wz] of [[2.75, 1.04], [-0.75, 1.04], [-1.95, 1.04], [2.75, -1.04], [-0.75, -1.04], [-1.95, -1.04]]) { const w = wheel(0.5); w.position.set(wx, 0.5, wz); g.add(w); wheels.push(w); }
  const sh = blobShadow(1, 0.34); sh.scale.set(8.4, 3.2, 1); sh.position.set(-0.2, 0.012, 0); g.add(sh);
  g.userData = { shake, wheels, beacon, beaconGlow, headlights: lights, taillights: tails, blade, bucket, speaker: new THREE.Vector3(3.3, 3.15, 0), exhaust: new THREE.Vector3(1.72, 3.4, -0.95), blob: sh };
  g.traverse((m) => { if (m.isMesh && !m.userData.outline && m.material.type !== "MeshBasicMaterial") m.castShadow = true; });
  return g;
}

export function makeRecycleTruck() {
  const g = new THREE.Group();
  const blue = toon(COLOR.recycle), navy = toon(COLOR.navy), dark = toon("#2f333a");
  const shake = new THREE.Group();
  g.add(shake);
  shake.add(box(5.1, 0.26, 1.6, dark, -0.1, 0.72, 0, { cast: false }));
  const { lights } = cabin(shake, { x: 1.85, len: 1.6, color: "#f7f9fb", stripe: COLOR.recycle, bumper: "#44566a" });
  shake.add(outline(rbox(3.75, 0.3, 2.14, 0.06, blue, -0.95, 0.98, 0), 0.035));          // 車床
  shake.add(outline(rbox(0.12, 1.5, 2.1, 0.04, blue, 0.92, 1.85, 0), 0.03));            // 靠車頭那面
  for (const s of [-1, 1]) {
    shake.add(rbox(3.75, 0.1, 0.1, 0.03, navy, -0.95, 2.56, s * 1.02));
    shake.add(rbox(3.75, 0.08, 0.08, 0.03, blue, -0.95, 1.85, s * 1.02, { cast: false }));
    for (let px = -2.75; px <= 0.86; px += 0.72) shake.add(rbox(0.09, 1.46, 0.09, 0.03, blue, px, 1.85, s * 1.02));
  }
  const banner = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, 22); ctx.fill();
    ctx.strokeStyle = COLOR.recycle; ctx.lineWidth = 8; ctx.stroke();
    ctx.fillStyle = COLOR.recycle; ctx.beginPath(); ctx.arc(66, h / 2, 42, 0, Math.PI * 2); ctx.fill();
    drawBinIcon(ctx, "recycle", 35, h / 2 - 32, 62, "#fff", COLOR.recycle);
    ctx.font = `800 64px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText("資源回收車", 128, h / 2 + 4);
  }, 512, 116);
  const bm = mesh(G.plane(2.5, 0.566), new THREE.MeshLambertMaterial({ map: banner, transparent: true }), -0.75, 1.55, 1.085, { cast: false });
  shake.add(bm);
  // 車上已經分好類的回收物（只是佈景）
  const stuff = [["#c79a66", -0.2, 0.3, 0.7, 0.5, 0.6], ["#b98a54", -0.25, -0.45, 0.6, 0.7, 0.55], ["#e9eef2", -1.1, 0.35, 0.6, 0.5, 0.6], ["#9ad0e8", -1.15, -0.4, 0.62, 0.62, 0.62], ["#8fc98a", -2.0, 0.3, 0.6, 0.45, 0.6], ["#f1e3b0", -1.95, -0.42, 0.66, 0.56, 0.6]];
  for (const [c, x, z, w, h, d] of stuff) shake.add(rbox(w, h, d, 0.06, toon(c), x, 1.13 + h / 2, z));
  for (const [x, z] of [[-1.1, 0.35], [-1.3, 0.2], [-0.95, 0.5], [-1.2, 0.5]]) shake.add(mesh(G.sphere(0.15, 8, 6), toon("#ffffff"), x, 1.78, z, { cast: false }));
  const wheels = [];
  for (const [wx, wz] of [[1.85, 1.0], [-1.8, 1.0], [1.85, -1.0], [-1.8, -1.0]]) { const w = wheel(0.46); w.position.set(wx, 0.46, wz); g.add(w); wheels.push(w); }
  const sh = blobShadow(1, 0.32); sh.scale.set(6.2, 3.0, 1); sh.position.set(-0.1, 0.012, 0); g.add(sh);
  g.userData = { shake, wheels, headlights: lights, blob: sh };
  g.traverse((m) => { if (m.isMesh && !m.userData.outline && m.material.type !== "MeshBasicMaterial") m.castShadow = true; });
  return g;
}

// 巨大垃圾的告示牌，旁邊放一張等清潔隊來收的舊沙發
export function makeBulkySign() {
  const g = new THREE.Group();
  const tex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = COLOR.bulky; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 34); ctx.fill();
    ctx.fillStyle = COLOR.cream; ctx.beginPath(); ctx.roundRect(14, 14, w - 28, h - 28, 24); ctx.fill();
    ctx.fillStyle = COLOR.bulky; ctx.beginPath(); ctx.arc(76, 84, 50, 0, Math.PI * 2); ctx.fill();
    drawBinIcon(ctx, "bulky", 40, 48, 72, "#fff", COLOR.bulky);
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = COLOR.bulky; ctx.font = `800 70px ${FONT}`; ctx.fillText("巨大垃圾", 140, 86);
    ctx.fillStyle = COLOR.navy; ctx.font = `800 50px ${FONT}`; ctx.textAlign = "center"; ctx.fillText("先預約，再搬出來", w / 2, 190);
    ctx.fillStyle = COLOR.yellow; ctx.beginPath(); ctx.roundRect(40, 232, w - 80, 46, 23); ctx.fill();
    ctx.fillStyle = COLOR.navy; ctx.font = `800 30px ${FONT}`; ctx.fillText("打給清潔隊約時間", w / 2, 257);
  }, 480, 300);
  const board = new THREE.Mesh(G.rbox(2.1, 1.32, 0.1, 0.04), [toon(COLOR.bulky), toon(COLOR.bulky), toon(COLOR.bulky), toon(COLOR.bulky), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), toon(COLOR.bulky)]);
  board.position.set(0, 1.62, 0);
  board.castShadow = true;
  outline(board, 0.03);
  board.children[0].material = board.children[0].material;   // 描邊用單一材質
  g.add(board);
  for (const s of [-1, 1]) g.add(mesh(G.cyl(0.05, 0.05, 1.9, 8), toon("#5c6673"), s * 0.8, 0.95, -0.02));
  // 舊沙發
  const sofa = new THREE.Group();
  const cloth = toon("#7fa08f"), cloth2 = toon("#6b8a7b");
  sofa.add(outline(rbox(1.3, 0.34, 0.74, 0.1, cloth, 0, 0.36, 0), 0.03));
  sofa.add(outline(rbox(1.3, 0.62, 0.22, 0.1, cloth2, 0, 0.72, -0.3), 0.03));
  for (const s of [-1, 1]) sofa.add(outline(rbox(0.22, 0.46, 0.74, 0.1, cloth2, s * 0.62, 0.5, 0), 0.03));
  sofa.add(rbox(0.26, 0.16, 0.02, 0.02, basic("#fff6d6"), 0.3, 0.86, -0.18, { cast: false }));
  sofa.position.set(1.75, 0, 0.3);
  sofa.rotation.y = -0.25;
  sofa.traverse((m) => { if (m.isMesh && !m.userData.outline) m.castShadow = true; });
  g.add(sofa);
  const sh = blobShadow(1, 0.3); sh.scale.set(2.4, 1.2, 1); sh.position.set(1.7, 0.015, 0.3); g.add(sh);
  return g;
}
