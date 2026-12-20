// 3D 世界：把場景、車、角色組起來，負責燈光、天色、鏡頭、特效，
// 並提供遊戲邏輯要用的操作（走過去、丟出去、標記…）。這裡不放任何分類知識。
import * as THREE from "three";
import { COLOR, G, mesh, basic, makeBinLabel, makeLabel, makeStickerText, emojiSprite, glyphTexture, glowTexture, bakeStatic } from "./gfx.js";
import { makeSky, makeStars, makeMoon, makeClouds, makeBackdrop, makeGround, makeHouses, SIDEWALK_Y } from "./scenery.js";
import { makeStreetProps, makeThemeExtras } from "./props.js";
import { makeGarbageTruck, makeRecycleTruck, makeDage, makePlayer, makeNpc, makeBulkySign, animatePerson, setFace, addXray } from "./actors.js";
import { THEMES } from "./themes.js";
import { NEAR_FRONT, STREET, PARK, ROOM, walkable, camFree, buildNearRow, buildRoadEnds, makePickup, makeBeacon, makeDoorMat, buildRoom, roomX } from "./town.js";

// 投放點相對於「垃圾車中心」的位置（垃圾車車頭朝 +x）。
// land = 東西落下的位置；stand = 玩家站著丟的位置；label = 名牌的位置；hit = 可以點的範圍。
// bulky 是固定在人行道上的告示牌，不跟車走。
const RECYCLE_DX = -7.6;
const TARGETS = {
  trash:   { land: [-3.95, 1.25, 0.2], stand: [-3.95, 4.0], moves: true, label: [-3.95, 3.95, 0.6], hit: [-3.5, 1.7, 0.2, 1.9, 3.0, 2.5] },
  food:    { land: [-1.95, 1.55, 1.62], stand: [-1.7, 4.1], moves: true, label: [-2.0, 2.3, 2.0], hit: [-1.95, 1.05, 1.65, 1.9, 1.3, 0.9] },
  special: { land: [-5.75, 1.3, 3.45], stand: [-6.15, 5.2], moves: true, label: [-6.7, 2.95, 3.45], hit: [-5.75, 1.1, 3.45, 1.1, 2.2, 1.1] },
  recycle: { land: [-10.5, 1.75, 0.4], stand: [-10.6, 4.0], moves: true, label: [-9.3, 3.7, 0.5], hit: [-8.6, 1.7, 0.25, 3.9, 2.3, 2.4] },
  bulky:   { land: [4.3, 1.45, 5.7], stand: [3.9, 4.3], moves: false, label: [4.6, 3.0, 5.7], hit: [5.0, 1.15, 5.8, 3.6, 2.3, 1.4] },
};
export const TARGET_ORDER = ["trash", "recycle", "food", "special", "bulky"];
const REACH = 1.35;
const BOUNDS = { minX: -30, maxX: 30, minZ: 3.55, maxZ: 8.9 };
const groundY = (z) => (z > 3.12 ? SIDEWALK_Y : z > 2.9 ? SIDEWALK_Y * ((z - 2.9) / 0.22) : z < -3.2 ? SIDEWALK_Y : 0);
const smooth = (cur, target, dt, rate) => cur + (target - cur) * (1 - Math.exp(-dt * rate));
const CONFETTI = ["#F2C230", "#3ad07a", "#ffffff", "#EC6E50", "#5aa0e0"];

export class World {
  constructor(canvas, { quality = "high", preserve = false, adaptive = true } = {}) {
    this.adaptive = adaptive;
    this.autoLowered = false;
    this.canvas = canvas;
    this.quality = quality;
    const low = quality === "low";
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, preserveDrawingBuffer: preserve, powerPreference: "high-performance" });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog("#e9ab93", 42, 130);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
    this.camMode = "title";
    this.camPos = new THREE.Vector3(-5, 3.6, 16);
    this.camLook = new THREE.Vector3(-5, 3, 0);
    this.camSnap = true;
    this.shakeAmt = 0;
    this.time = 0;
    this.truckX = 0;
    this.truckV = 0;

    // 燈光：環境光＋主光（太陽或月亮，有影子）＋垃圾車旁的路燈補光
    this.hemi = new THREE.HemisphereLight("#ffd9c0", "#6a6398", 1.35);
    this.sun = new THREE.DirectionalLight("#ffb679", 2.3);
    this.sun.castShadow = !low;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, top: 16, bottom: -14, near: 1, far: 70 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.key = new THREE.PointLight("#ffd9a8", 0, 19, 1.7);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.key);

    this.buildWorld(low);
    this.buildActors(low);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.effects = [];
    this.markers = [];
    // 自由模式用的東西（第一次進自由模式才真的蓋出來）
    this.houseSets = [this.houses];
    this.freeOn = false;
    this.freeCam = { yaw: -Math.PI / 2, pitch: 0.3, dist: 7.6, lastLook: -9, target: new THREE.Vector3() };
    this.pickups = new Map();
    this.beacons = new Map();
    this.rooms = new Map();
    this.room = null;
    this.colliders = [];
    this.talk = null;
    this.ambient = { noteT: 0, puffT: 0, steamT: 0, leafT: 0 };
    this.applyTheme("dusk");
    this.resize();
  }

  // ---------- 建場景 ----------
  buildWorld(low) {
    const S = this.scene;
    this.sky = makeSky();
    this.stars = makeStars();
    this.moon = makeMoon();
    this.clouds = makeClouds();
    this.backdrop = makeBackdrop();
    this.ground = makeGround();
    this.houses = makeHouses({ low });
    this.props = makeStreetProps(this.houses, { low });
    this.extras = makeThemeExtras(this.houses, { low });
    // 不會動的佈景合併起來畫（見 gfx.js 的 bakeStatic）
    this.bakeInfo = [this.backdrop, this.ground, this.houses, this.props, ...Object.values(this.extras)].map((g) => bakeStatic(g));
    S.add(this.sky.dome, this.stars, this.moon, ...this.clouds, this.backdrop, this.ground, this.houses, this.props, ...Object.values(this.extras));

    // 空氣裡飄的小光點（傍晚的灰塵、晚上繞著路燈的小飛蟲）
    const n = low ? 36 : 70;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), color: "#ffe2b0", size: 0.16, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    this.motes.frustumCulled = false;
    this.moteSeed = Array.from({ length: n }, (_, i) => [Math.sin(i * 12.9898) * 43758.5453 % 1, Math.sin(i * 78.233) * 12543.123 % 1, Math.sin(i * 39.425) * 9631.77 % 1].map((v) => Math.abs(v)));
    S.add(this.motes);
  }

  buildActors(low) {
    this.truck = makeGarbageTruck();
    this.recycleTruck = makeRecycleTruck();
    this.dage = makeDage();
    this.player = addXray(makePlayer());
    this.bulkySign = makeBulkySign();
    this.bulkySign.position.set(TARGETS.bulky.land[0], SIDEWALK_Y, TARGETS.bulky.land[2]);
    this.bulkySign.rotation.y = -0.3;
    for (const tr of [this.truck, this.recycleTruck]) {
      this.bakeInfo.push(bakeStatic(tr.userData.shake, tr.userData));
      for (const wh of tr.userData.wheels) bakeStatic(wh);
      if (tr.userData.bucket) bakeStatic(tr.userData.bucket);
    }
    this.bakeInfo.push(bakeStatic(this.bulkySign));
    this.scene.add(this.truck, this.recycleTruck, this.dage, this.player, this.bulkySign);

    this.npcs = [];
    for (let i = 0; i < (low ? 2 : 4); i++) {
      const p = makeNpc(i);
      const dir = i % 2 ? -1 : 1;
      p.userData.walk = { x: -26 + i * 14.5, z: -4.15 - (i % 2) * 0.75, dir, speed: 0.95 + i * 0.17 };
      this.scene.add(p);
      this.npcs.push(p);
    }

    this.playerState = { pos: new THREE.Vector3(-1.5, SIDEWALK_Y, 5.4), facing: 0, walking: 0, goal: null, input: new THREE.Vector2(), speed: 5.4, idle: 0, react: null, reactT: 0 };
    this.player.position.copy(this.playerState.pos);

    // 投放點：地上的光圈、名牌、可以點的範圍
    this.rings = {};
    this.labels = {};
    this.hitboxes = [];
    const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (const id of TARGET_ORDER) {
      const ring = new THREE.Group();
      const disc = mesh(G.circle(0.74, 36), new THREE.MeshBasicMaterial({ color: COLOR[id], transparent: true, opacity: 0.22, depthWrite: false }), 0, 0, 0, { cast: false });
      const rim = mesh(G.ring(0.62, 0.76, 44), new THREE.MeshBasicMaterial({ color: COLOR[id], transparent: true, opacity: 0.95, depthWrite: false }), 0, 0, 0, { cast: false });
      const white = mesh(G.ring(0.76, 0.82, 44), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false }), 0, 0, 0, { cast: false });
      ring.add(disc, rim, white);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 4;
      ring.userData = { disc, rim, white };
      this.scene.add(ring);
      this.rings[id] = ring;
      const t = TARGETS[id];
      const hb = mesh(G.box(t.hit[3], t.hit[4], t.hit[5]), hitMat, 0, 0, 0, { cast: false });
      hb.userData.bin = id;
      this.scene.add(hb);
      this.hitboxes.push(hb);
    }
    this.setTrucksX(0);
    this.heldSprite = null;
  }

  // ---------- 天色 ----------
  // id 可以是天色的名字，也可以直接給一組設定（自由模式兩個天色之間的過渡、進到店裡）
  applyTheme(id) {
    const named = typeof id === "string";
    const T = named ? (THEMES[id] || THEMES.dusk) : id;
    if (named) this.theme = id;
    this.T = T;
    const u = this.sky.uniforms;
    u.cTop.value.set(T.sky.top); u.cMid.value.set(T.sky.mid); u.cHor.value.set(T.sky.hor);
    u.sunDir.value.set(...T.sunDir).normalize(); u.sunCol.value.set(T.sunCol); u.sunGlow.value = T.moon ? 0 : T.sunGlow;
    this.scene.fog.color.set(T.fog.color); this.scene.fog.near = T.fog.near; this.scene.fog.far = T.fog.far;
    this.hemi.color.set(T.hemi.sky); this.hemi.groundColor.set(T.hemi.ground); this.hemi.intensity = T.hemi.i;
    this.sun.color.set(T.sun.color); this.sun.intensity = T.sun.i;
    this.key.color.set(T.key.color); this.key.intensity = T.key.i;
    this.stars.material.opacity = T.stars;
    this.moon.visible = !!T.moon;
    for (const c of this.clouds) { c.material.color.set(T.clouds.color); c.material.opacity = T.clouds.opacity; }
    const bd = this.backdrop.userData;
    bd.far.material.color.set(T.bg).lerp(new THREE.Color(T.sky.hor), 0.45);
    bd.near.material.color.set(T.bg).lerp(new THREE.Color(T.sky.hor), 0.12);
    bd.litMat.opacity = Math.min(1, T.lit * 1.3);
    bd.bodyMat.color.set(T.bg).lerp(new THREE.Color(T.sky.mid), 0.55);       // 後排的公寓退成天色裡的剪影，越遠越接近天空的顏色
    bd.bodyMat2.color.set(T.bg).lerp(new THREE.Color(T.sky.mid), 0.2);

    for (const set of this.houseSets) {
      const H = set.userData;
      for (const p of H.lightPlanes) { p.visible = p.userData.rank < Math.min(1, T.lit * 1.3); p.material.opacity = 0.96; }
      for (const m of H.shopMats) m.color.setScalar(Math.min(1, T.shop) * m.userData.dim);
      for (const m of H.signMats) m.emissiveIntensity = T.sign;
      for (const g of H.signGlows) { g.material.opacity = g.userData.baseOpacity * Math.max(0, Math.min(1, (T.sign - 0.3) * 1.5)); g.visible = g.material.opacity > 0.02; }
    }
    const P = this.props.userData;
    for (const l of P.lamps) {
      l.bulb.material.color.set(T.lamp > 0.1 ? "#fff3cf" : "#9aa3a8");
      l.glow.material.opacity = Math.min(1, T.lamp) * 0.9; l.glow.visible = T.lamp > 0.05;
      l.pool.material.opacity = Math.min(1, T.lamp) * 0.42; l.pool.visible = T.lamp > 0.05;
    }
    for (const g of P.shrineGlows) if (g) g.visible = T.lamp > 0.3;
    P.vendMat.color.setScalar(T.lamp > 0.3 ? 1 : 0.82);
    const lightsOn = T.lamp >= 0.9;
    for (const tr of [this.truck, this.recycleTruck]) {
      for (const g of tr.userData.headlights) g.visible = lightsOn;
      for (const g of tr.userData.taillights || []) g.visible = lightsOn;
    }
    const G0 = this.ground.userData;
    G0.wet.material.opacity = (T.wet || 0) * 0.1;
    G0.wet.material.color.set(T.sky.mid);
    G0.roadMat.color.set(T.wet ? "#b9bfcc" : "#ffffff");
    this.extras.puddles.userData.mat.color.set(T.sky.mid).lerp(new THREE.Color("#ffffff"), 0.35);
    for (const [k, obj] of Object.entries(this.extras)) obj.visible = T.extras.includes(k) && !this.room;
    this.motes.visible = T.extras.includes("motes") || T.extras.includes("moths");
    this.motes.material.color.set(T.extras.includes("moths") ? "#fff6d6" : "#ffe2b0");
    // 影子很淡的天色（晚上、陰天）補上腳下的圓影
    const blobs = this.quality === "low" || T.sun.i < 1.4;
    for (const o of [this.player, this.dage, ...this.npcs]) o.userData.shadow.visible = blobs;
    this.truck.userData.blob.visible = blobs; this.recycleTruck.userData.blob.visible = blobs;
    if (named) for (const e of this.effects) if (e.ambient) e.kill = true;
  }

  // ---------- 自由模式 ----------
  // 打開：把巷子另一側和路的兩頭蓋出來（只蓋一次），人可以走整條街；關掉：回到原本關卡用的舞台。
  setFree(on) {
    if (on && !this.nearRow) {
      const low = this.quality === "low";
      this.nearRow = buildNearRow(low);
      this.roadEnds = buildRoadEnds();
      bakeStatic(this.nearRow); bakeStatic(this.roadEnds);
      this.scene.add(this.nearRow, this.roadEnds);
      this.houseSets.push(this.nearRow);
      this.doorMats = new THREE.Group();
      this.scene.add(this.doorMats);
    }
    this.freeOn = on;
    if (this.nearRow) { this.nearRow.visible = on; this.roadEnds.visible = on; this.doorMats.visible = on; }
    if (!on) { this.leaveRoom(); this.clearPickups(); this.clearBeacons(); this.talk = null; this.colliders = []; this.playerState.speed = 5.4; this.playerState.jump = undefined; }
    this.applyTheme(this.T);
  }
  addDoorMat(x, z, rotY = 0) { const m = makeDoorMat(); m.position.set(x, SIDEWALK_Y, z); m.rotation.y = rotY; this.doorMats.add(m); return m; }

  // 這個位置的地面高度（馬路、人行道、小公園、店裡）
  groundAt(x, z) {
    if (x > 200) return 0;
    if (this.freeOn && z < -6.2 && x > PARK.minX - 0.4 && x < PARK.maxX + 0.4) return 0.26;
    return groundY(z);
  }

  // 把人限制在可以走的地方；撞到東西就沿著邊滑過去
  confine(pos, prevX, prevZ) {
    if (!this.freeOn) {
      pos.x = Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, pos.x));
      pos.z = Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, pos.z));
      return;
    }
    if (this.room) {
      pos.x = Math.max(this.room.position.x + ROOM.minX, Math.min(this.room.position.x + ROOM.maxX, pos.x));
      pos.z = Math.max(ROOM.minZ, Math.min(ROOM.maxZ, pos.z));
      for (const c of this.room.userData.colliders) this.pushOut(pos, this.room.position.x + c.x, c.z, c.r);
      return;
    }
    if (!walkable(pos.x, pos.z)) {
      if (walkable(pos.x, prevZ)) pos.z = prevZ;
      else if (walkable(prevX, pos.z)) pos.x = prevX;
      else { pos.x = prevX; pos.z = prevZ; }
    }
    for (const c of this.colliders) this.pushOut(pos, c.x, c.z, c.r);
    // 垃圾車和資源回收車（停著或開過去的時候都不能穿過去）
    const x0 = this.truckX - 11.5, x1 = this.truckX + 4.6, z0 = -1.3, z1 = 2.2, pad = 0.35;
    if (pos.x > x0 - pad && pos.x < x1 + pad && pos.z > z0 - pad && pos.z < z1 + pad) {
      const dl = pos.x - (x0 - pad), dr = (x1 + pad) - pos.x, dn = pos.z - (z0 - pad), df = (z1 + pad) - pos.z;
      const m = Math.min(dl, dr, dn, df);
      if (m === dn) pos.z = z0 - pad; else if (m === df) pos.z = z1 + pad; else if (m === dl) pos.x = x0 - pad; else pos.x = x1 + pad;
    }
    this.pushOut(pos, this.dage.position.x, this.dage.position.z, 0.6);
  }
  pushOut(pos, cx, cz, r) {
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d >= r || d < 1e-4) return;
    pos.x = cx + (dx / d) * r; pos.z = cz + (dz / d) * r;
  }

  // 鏡頭：轉視角、拉遠拉近、目前「前面」是哪個方向
  lookBy(dx, dy) {
    const c = this.freeCam;
    c.yaw -= dx; c.pitch = Math.max(0.06, Math.min(1.15, c.pitch + dy)); c.lastLook = this.time;
  }
  zoomBy(d) { this.freeCam.dist = Math.max(4, Math.min(11.5, this.freeCam.dist + d)); }
  camAxes() {
    const y = this.room ? 0 : this.freeCam.yaw;
    return { fx: -Math.sin(y), fz: -Math.cos(y), rx: Math.cos(y), rz: -Math.sin(y) };
  }
  jump() { const ps = this.playerState; if (ps.jump !== undefined) return false; ps.jump = 0; ps.jumpV = 5.6; return true; }

  // 地上的東西、頭上的提示
  addPickup(id, emoji, x, z) {
    const p = makePickup(emoji);
    p.position.set(x, this.groundAt(x, z), z);
    p.userData.born = this.time;
    this.scene.add(p);
    this.pickups.set(id, p);
    return p;
  }
  removePickup(id) { const p = this.pickups.get(id); if (p) { this.scene.remove(p); this.pickups.delete(id); } }
  clearPickups() { for (const p of this.pickups.values()) this.scene.remove(p); this.pickups.clear(); }
  setBeaconAt(id, ch, color, x, y, z, size = 0.8) {
    this.removeBeacon(id);
    if (!ch) return;
    const b = makeBeacon(ch, color, size);
    b.position.set(x, y, z); b.userData.baseY = y;
    this.scene.add(b);
    this.beacons.set(id, b);
  }
  removeBeacon(id) { const b = this.beacons.get(id); if (b) { this.scene.remove(b); this.beacons.delete(id); } }
  clearBeacons() { for (const b of this.beacons.values()) this.scene.remove(b); this.beacons.clear(); }

  // 店裡面：第一次進去才蓋。進店＝把人搬到那間房間、換室內燈光；出來再換回街上的天色。
  getRoom(shop, index) {
    if (!this.rooms.has(shop.id)) {
      const r = buildRoom(shop, index);
      bakeStatic(r);
      r.visible = false;
      this.scene.add(r);
      this.rooms.set(shop.id, r);
    }
    return this.rooms.get(shop.id);
  }
  enterRoom(room) {
    this.leaveRoom();
    this.room = room;
    room.visible = true;
    this.setPlayerPos(room.position.x + room.userData.door[0], room.userData.door[1] - 0.7);
    this.playerState.facing = Math.PI;
    this.setCameraMode("room");
  }
  leaveRoom() {
    if (!this.room) return;
    this.room.visible = false;
    this.room = null;
    if (this.freeOn) this.setCameraMode("free");
  }
  startTalk(a, b) { this.talk = { a: a.clone(), b: b.clone() }; }
  endTalk() { this.talk = null; }
  showTarget(id, on) { this.rings[id].visible = on; if (this.labels[id]) this.labels[id].visible = on; }

  // ---------- 投放點 ----------
  setTargetLabels(bins) {
    for (const b of bins) {
      if (!TARGET_ORDER.includes(b.id)) continue;
      if (this.labels[b.id]) this.scene.remove(this.labels[b.id]);
      const lab = makeBinLabel(b.id, b.label, b.color, 0.78);
      lab.userData.bin = b.id;
      this.scene.add(lab);
      this.labels[b.id] = lab;
    }
    this.setTrucksX(this.truckX);
  }
  showPlayer(on) { this.player.visible = on; }
  showTargets(on) {
    for (const id of TARGET_ORDER) { this.rings[id].visible = on; if (this.labels[id]) this.labels[id].visible = on; }
  }

  setTrucksX(x) {
    this.truckX = x;
    this.truck.position.set(x, 0, 0.2);
    this.recycleTruck.position.set(x + RECYCLE_DX, 0, 0.25);
    const sp = TARGETS.special.land;
    this.dage.position.set(x + sp[0], groundY(sp[2]), sp[2]);
    for (const id of TARGET_ORDER) {
      const t = TARGETS[id];
      const ox = t.moves ? x : 0;
      this.rings[id].position.set(t.stand[0] + ox, groundY(t.stand[1]) + 0.02, t.stand[1]);
      const hb = this.hitboxes.find((h) => h.userData.bin === id);
      hb.position.set(t.hit[0] + ox, t.hit[1], t.hit[2]);
      const lab = this.labels[id];
      if (lab) lab.position.set(t.label[0] + ox, t.label[1], t.label[2]);
    }
  }

  standPoint(bin) {
    const t = TARGETS[bin];
    return new THREE.Vector3(t.stand[0] + (t.moves ? this.truckX : 0), groundY(t.stand[1]), t.stand[1]);
  }
  landPoint(bin) {
    const t = TARGETS[bin];
    return new THREE.Vector3(t.land[0] + (t.moves ? this.truckX : 0), t.land[1], t.land[2]);
  }
  distanceTo(bin) {
    const p = this.playerState.pos, s = this.standPoint(bin);
    return Math.hypot(p.x - s.x, p.z - s.z);
  }
  nearestTarget(within = REACH) {
    let best = null, bd = Infinity;
    for (const id of TARGET_ORDER) { const d = this.distanceTo(id); if (d < bd) { bd = d; best = id; } }
    return bd <= within ? best : null;
  }
  inReach(bin) { return this.distanceTo(bin) <= REACH; }

  // ---------- 玩家 ----------
  setPlayerPos(x, z) {
    const ps = this.playerState;
    ps.pos.set(x, this.groundAt(x, z), z);
    ps.goal = null; ps.facing = 0; ps.idle = 0;
    this.freeCam.target.set(x, ps.pos.y + 1.5, z);
    this.player.position.copy(ps.pos);
    this.camSnap = true;
  }
  walkTo(point) {
    this.playerState.goal = this.freeOn ? new THREE.Vector3(point.x, 0, point.z)
      : new THREE.Vector3(Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, point.x)), 0, Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, point.z)));
  }
  stopWalk() { this.playerState.goal = null; }
  setInput(x, z) { this.playerState.input.set(x, z); if (x || z) this.playerState.goal = null; }

  setHeld(emoji) {
    if (this.heldSprite) { this.player.remove(this.heldSprite); this.heldSprite = null; }
    this.player.userData.bag.visible = !!emoji;
    if (!emoji) return;
    const s = emojiSprite(emoji, 0.86);
    s.position.set(0, 2.62, 0);
    this.player.add(s);
    this.heldSprite = s;
    this.heldPop = 0;
  }

  highlight(bin) {
    for (const id of TARGET_ORDER) {
      this.rings[id].userData.on = id === bin;
      if (this.labels[id]) this.labels[id].userData.on = id === bin;
    }
  }
  hover(bin) { this.hoverBin = bin; }

  dageReact(kind) { this.dage.userData.react = kind; this.dage.userData.reactT = 0; }
  playerReact(kind) { this.playerState.react = kind; this.playerState.reactT = 0; }
  setBeacon(on) { this.truck.userData.beaconOn = on; }
  shake(amount = 0.25) { this.shakeAmt = Math.max(this.shakeAmt, amount); }

  // ---------- 特效 ----------
  addFx(fx) { this.effects.push({ t: 0, ...fx }); }

  // 丟出去：從玩家頭上沿拋物線飛到投放點。丟對：彩紙、光圈、加分的字；丟錯：彈出來、鏡頭晃一下。
  throwFx(bin, emoji, ok, text = "") {
    const from = this.playerState.pos.clone().add(new THREE.Vector3(0, 2.3, 0));
    const to = this.landPoint(bin);
    const mid = from.clone().lerp(to, 0.5);
    mid.y = Math.max(from.y, to.y) + 1.9;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const s = emojiSprite(emoji, 0.72, 30);
    this.scene.add(s);
    this.player.userData.throwT = 0;
    const ps = this.playerState;
    ps.facing = Math.atan2(to.x - ps.pos.x, to.z - ps.pos.z);
    ps.idle = 0;
    return new Promise((resolve) => {
      this.addFx({ dur: 0.46, update: (e) => {
        const k = Math.min(e.t / e.dur, 1);
        s.position.copy(curve.getPoint(k));
        s.material.rotation = k * 7;
        const sc = 0.72 * (1 - Math.max(0, k - 0.8) * (ok ? 2.2 : 0));
        s.scale.set(sc, sc, 1);
        if (k < 1) return false;
        if (ok) {
          this.scene.remove(s);
          this.confetti(to, 16);
          this.pulse(to, COLOR[bin]);
          this.popText(to.clone().add(new THREE.Vector3(0, 0.9, 0)), text || "✓", "#3ad07a");
          if (bin === "trash") this.truck.userData.compact = 0;
        } else {
          this.bounceOut(s, to);
          this.puff(to, "#d1493b", 8);
          this.popText(to.clone().add(new THREE.Vector3(0, 0.9, 0)), text || "✗", "#ff6a55");
          this.shake(0.22);
        }
        this.playerReact(ok ? "ok" : "bad");
        resolve();
        return true;
      } });
    });
  }

  confetti(at, n = 14) {
    for (let i = 0; i < n; i++) {
      const p = new THREE.Sprite(new THREE.SpriteMaterial({ color: CONFETTI[i % CONFETTI.length], transparent: true, depthTest: false, fog: false, toneMapped: false }));
      p.scale.set(0.13, 0.2, 1);
      p.position.copy(at);
      p.renderOrder = 28;
      const a = (i / n) * Math.PI * 2, sp = 1.6 + ((i * 37) % 10) / 6;
      const v = new THREE.Vector3(Math.cos(a) * sp, 3.2 + ((i * 53) % 10) / 5, Math.sin(a) * sp * 0.6);
      this.scene.add(p);
      this.addFx({ dur: 0.95, update: (e, dt) => {
        v.y -= 9 * dt;
        p.position.addScaledVector(v, dt);
        p.material.rotation += dt * (6 + i);
        p.material.opacity = 1 - Math.max(0, e.t - 0.55) / 0.4;
        if (e.t < e.dur) return false;
        this.scene.remove(p); return true;
      } });
    }
  }
  puff(at, color, n = 6) {
    for (let i = 0; i < n; i++) {
      const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthTest: false, fog: false, toneMapped: false }));
      p.position.copy(at); p.renderOrder = 27;
      const a = (i / n) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * 1.2, 0.8, Math.sin(a) * 0.8);
      this.scene.add(p);
      this.addFx({ dur: 0.5, update: (e, dt) => {
        p.position.addScaledVector(v, dt);
        const k = e.t / e.dur;
        p.scale.setScalar(0.3 + k * 0.6); p.material.opacity = 0.7 * (1 - k);
        if (k < 1) return false;
        this.scene.remove(p); return true;
      } });
    }
  }
  pulse(at, color) {
    const r = mesh(G.ring(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, fog: false, toneMapped: false, side: THREE.DoubleSide }), at.x, at.y, at.z, { cast: false });
    r.renderOrder = 26;
    this.scene.add(r);
    this.addFx({ dur: 0.45, update: (e) => {
      const k = e.t / e.dur;
      r.quaternion.copy(this.camera.quaternion);
      r.scale.setScalar(0.6 + k * 2.4); r.material.opacity = 1 - k;
      if (k < 1) return false;
      this.scene.remove(r); return true;
    } });
  }
  bounceOut(s, at) {
    const v = new THREE.Vector3(-0.6, 3.6, 2.2);
    this.addFx({ dur: 0.8, update: (e, dt) => {
      v.y -= 11 * dt;
      s.position.addScaledVector(v, dt);
      s.material.rotation -= dt * 9;
      s.material.opacity = 1 - Math.max(0, e.t - 0.45) / 0.35;
      if (e.t < e.dur) return false;
      this.scene.remove(s); return true;
    } });
  }
  // 跳出來的貼紙字（+100、連擊、✓ ✗）
  popText(at, text, color = COLOR.yellow, size = 0.72) {
    const s = makeStickerText(text, { fill: color, size });
    s.position.copy(at);
    const base = s.scale.clone();
    this.scene.add(s);
    this.addFx({ dur: 1.05, update: (e) => {
      const k = e.t / e.dur;
      const pop = k < 0.16 ? 0.4 + (k / 0.16) * 0.8 : k < 0.26 ? 1.2 - ((k - 0.16) / 0.1) * 0.2 : 1;
      s.scale.set(base.x * pop, base.y * pop, 1);
      s.position.y = at.y + k * 0.9;
      s.material.opacity = 1 - Math.max(0, k - 0.7) / 0.3;
      if (k < 1) return false;
      this.scene.remove(s); return true;
    } });
  }
  popAtPlayer(text, color) { this.popText(this.playerState.pos.clone().add(new THREE.Vector3(0, 3.3, 0)), text, color, 0.8); }

  // 一顆往上飄的小東西（音符、煙、蒸氣）
  floatUp(tex, at, { color = "#ffffff", size = 0.5, rise = 1.1, dur = 1.6, sway = 0.3, additive = false, opacity = 1, grow = 0, ambient = false } = {}) {
    const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    p.position.copy(at); p.scale.setScalar(size); p.renderOrder = 18;
    this.scene.add(p);
    const ph = this.time * 3 + at.x;
    this.addFx({ dur, ambient, update: (e, dt) => {
      const k = e.t / e.dur;
      p.position.y += rise * dt;
      p.position.x += Math.sin(ph + e.t * 3) * sway * dt;
      p.scale.setScalar(size * (1 + grow * k));
      p.material.opacity = opacity * Math.min(1, k * 6) * (1 - Math.max(0, k - 0.6) / 0.4);
      if (k < 1 && !e.kill) return false;
      this.scene.remove(p); return true;
    } });
  }

  // ---------- 找碴模式的標記 ----------
  clearMarkers() {
    for (const m of this.markers) this.scene.remove(m);
    this.markers = [];
  }
  addMarker(bin, emoji, text, slot) {
    // 一個投放點的東西往上疊成一排；中間三個投放點靠得近，左右稍微錯開
    const t = TARGETS[bin];
    const shift = { special: -0.9, food: 1.0, recycle: 0, trash: 0, bulky: 0 }[bin];
    const lab = makeLabel(text, { border: COLOR[bin], size: 1.0, emoji });
    lab.position.set(t.label[0] + (t.moves ? this.truckX : 0) + shift, t.label[1] + 0.98 * (slot + 1), t.label[2]);
    lab.userData.marker = this.markers.length;
    this.scene.add(lab);
    this.markers.push(lab);
    return this.markers.length - 1;
  }
  markMarker(i, state) {
    const m = this.markers[i];
    if (!m) return;
    m.material.color.set(state === "found" ? "#b6f0c9" : state === "fp" ? "#f6c2bb" : "#ffffff");
    if (state === "found") { this.confetti(m.position, 12); this.popText(m.position.clone().add(new THREE.Vector3(0, 0.5, 0)), "抓到！", "#3ad07a", 0.6); }
    if (state === "fp") { this.shake(0.18); this.popText(m.position.clone().add(new THREE.Vector3(0, 0.5, 0)), "沒放錯", "#ff6a55", 0.6); }
  }

  // ---------- 滑鼠／觸控點到什麼 ----------
  pick(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    if (this.markers.length) {
      const hit = this.raycaster.intersectObjects(this.markers, false)[0];
      if (hit) return { type: "marker", index: hit.object.userData.marker };
    }
    const hitLab = this.raycaster.intersectObjects([...Object.values(this.labels), ...this.hitboxes], false)[0];
    if (hitLab) return { type: "target", bin: hitLab.object.userData.bin };
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, p)) return { type: "ground", point: p };
    return null;
  }

  setCameraMode(mode) { if (mode !== this.camMode) { this.camMode = mode; this.applyViewShift(); } }
  // 場景裡的一個點在畫面上的位置（首頁點大哥、點垃圾車用）
  screenPos(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera), r = this.canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, front: v.z < 1 };
  }
  snapCamera() { this.camSnap = true; }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = w < h;
    this.narrow = w / h < 1.25;
    this.short = h <= 520 && w > h;
    this.camera.fov = this.portrait ? 62 : 50;
    this.camera.updateProjectionMatrix();
    this.viewShift = null;
    this.applyViewShift();
  }

  // 手機直的時候，下面的「手上的垃圾」和按鈕比上面的計時條高很多，
  // 所以把整個畫面往上挪一點，讓垃圾車和投放點落在沒被介面蓋住的那一段正中間。
  applyViewShift() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    const shift = this.portrait && this.camMode === "play" ? 60 : 0;
    if (shift === this.viewShift) return;
    this.viewShift = shift;
    if (shift) this.camera.setViewOffset(w, h, 0, shift, w, h); else this.camera.clearViewOffset();
  }

  // 太慢就自動降畫質（先降解析度，再關影子）
  // 自動調畫質：每 60 格（很慢的裝置是每 2.5 秒）看一次「中間值」，慢於每秒約 38 張就降一階。
  // 順序：解析度一路降到 1 倍 → 關掉即時陰影（改用腳下的圓影）→ 解析度再降到 0.75 倍。只降不升，免得忽高忽低。
  // 用中間值不用平均：剛進場景、切關卡、切回分頁時偶爾有一格特別久，不能因為這樣就判定這台很慢。
  reportFrame(ms) {
    if (!this.adaptive) return;
    const p = this.perf || (this.perf = { list: [], t: 0 });
    p.list.push(ms); p.t += Math.min(ms, 1000);
    if (p.list.length < 60 && !(p.t >= 2500 && p.list.length >= 8)) return;
    const mid = p.list.sort((x, y) => x - y)[p.list.length >> 1];
    this.perf = null;
    if (mid < 26) { this.lastSlow = 0; this.noGain = 0; return; }
    // 連續兩次降解析度都沒有變快（差不到一成），慢的就不是畫面大小，不要再犧牲解析度；但真的非常卡的時候還是照降
    if (this.lastStep === "res" && this.lastSlow) this.noGain = mid > this.lastSlow * 0.92 ? (this.noGain || 0) + 1 : 0;
    const stuck = this.noGain >= 2 && mid < 45;
    const step = mid >= 45 ? 0.5 : 0.25;
    if (this.pixelRatio > 1 && !stuck) { this.setPixelRatio(Math.max(1, this.pixelRatio - step)); this.lastStep = "res"; }
    else if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false; this.sun.castShadow = false; this.quality = "low";
      this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
      this.applyTheme(this.theme);
      this.lastStep = "shadow";
    } else if (this.pixelRatio > 0.75 && !stuck) { this.setPixelRatio(Math.max(0.75, this.pixelRatio - 0.25)); this.lastStep = "res"; }
    else return;
    this.lastSlow = mid;
    this.autoLowered = true;
  }
  setPixelRatio(v) {
    this.pixelRatio = v;
    this.renderer.setPixelRatio(v);
    this.resize();
  }

  // ---------- 每一格 ----------
  update(dt) {
    this.time += dt;
    const t = this.time;
    const ps = this.playerState;
    const T = this.T;

    // 玩家移動：鍵盤方向優先，否則走向目標點
    let vx = ps.input.x, vz = ps.input.y;
    if (!vx && !vz && ps.goal) {
      const dx = ps.goal.x - ps.pos.x, dz = ps.goal.z - ps.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.08) ps.goal = null; else { vx = dx / d; vz = dz / d; if (d < 0.35) { vx *= d / 0.35; vz *= d / 0.35; } }
    }
    const mag = Math.hypot(vx, vz);
    let face = null;
    if (mag > 0.01) {
      const k = Math.min(1, mag);
      const px = ps.pos.x, pz = ps.pos.z;
      ps.pos.x += (vx / mag) * ps.speed * k * dt;
      ps.pos.z += (vz / mag) * ps.speed * k * dt;
      this.confine(ps.pos, px, pz);
      if (ps.goal && Math.hypot(ps.pos.x - px, ps.pos.z - pz) < ps.speed * k * dt * 0.2) ps.goal = null;   // 被擋住走不過去就停下來
      face = Math.atan2(vx, vz);
      ps.walking = Math.min(1, ps.walking + dt * 7);
      ps.idle = 0;
    } else {
      ps.walking = Math.max(0, ps.walking - dt * 7);
      ps.idle += dt;
      if (ps.idle > 0.9 && !this.freeOn) face = 0.12;          // 站著沒事就轉過來面向鏡頭
    }
    if (face !== null) {
      let diff = face - ps.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ps.facing += diff * Math.min(1, dt * (mag > 0.01 ? 13 : 4));
    }
    ps.pos.y = this.groundAt(ps.pos.x, ps.pos.z);
    const u = this.player.userData;
    let hop = 0;
    if (ps.jump !== undefined) {                 // 跳一下（自由模式）
      ps.jumpV -= 19 * dt; ps.jump += ps.jumpV * dt;
      if (ps.jump <= 0) { ps.jump = undefined; } else hop = ps.jump;
    }
    if (ps.react) {
      ps.reactT += dt;
      if (ps.react === "ok") hop += Math.max(0, Math.sin(Math.min(ps.reactT / 0.38, 1) * Math.PI)) * 0.22;
      setFace(this.player, ps.react === "ok" ? "happy" : "oops");
      if (ps.reactT > 0.95) { ps.react = null; setFace(this.player, "smile"); }
    }
    this.player.position.set(ps.pos.x, ps.pos.y + hop, ps.pos.z);
    this.player.rotation.y = ps.facing;
    animatePerson(this.player, t, ps.walking, { keepRightArm: u.throwT !== undefined, rate: ps.speed > 6.5 ? 14 : 10.5 });
    if (u.throwT !== undefined) {
      u.throwT += dt;
      u.armR.rotation.x = -Math.sin(Math.min(u.throwT / 0.32, 1) * Math.PI) * 2.4;
      if (u.throwT > 0.32) delete u.throwT;
    }
    if (ps.react === "bad") u.head.rotation.y = Math.sin(ps.reactT * 20) * 0.22 * Math.max(0, 1 - ps.reactT / 0.6); else u.head.rotation.y = 0;
    if (this.heldSprite) {
      this.heldPop = Math.min(1, (this.heldPop || 0) + dt * 5);
      const pop = this.heldPop < 1 ? 0.5 + this.heldPop * 0.5 + Math.sin(this.heldPop * Math.PI) * 0.25 : 1;
      this.heldSprite.scale.set(0.86 * pop, 0.86 * pop, 1);
      this.heldSprite.position.y = 2.62 + Math.sin(t * 3) * 0.05;
      if (this.talk) this.heldSprite.visible = false;          // 講話時鏡頭很近，頭上的圖示會擋住畫面
      else if (this.camMode !== "free") this.heldSprite.visible = true;
    }

    // 清潔隊大哥
    const d = this.dage.userData;
    const sp = TARGETS.special.land;
    let dy = 0;
    animatePerson(this.dage, t, 0);
    d.armR.rotation.set(0, 0, 0.18); d.armL.rotation.set(0, 0, -0.18); d.head.rotation.y = 0;
    if (d.react) {
      d.reactT += dt;
      if (d.react === "ok") {
        setFace(this.dage, "happy");
        d.armR.rotation.z = 2.5 + Math.sin(d.reactT * 12) * 0.12;
        dy = Math.max(0, Math.sin(Math.min(d.reactT / 0.4, 1) * Math.PI)) * 0.24;
      } else if (d.react === "bad") {
        setFace(this.dage, "oops");
        d.head.rotation.y = Math.sin(d.reactT * 16) * 0.34;
        d.armL.rotation.z = -1.5; d.armR.rotation.z = 1.5;
        d.armL.rotation.x = d.armR.rotation.x = -0.6;
      } else if (d.react === "wave") {
        setFace(this.dage, "happy");
        d.armR.rotation.z = 2.3 + Math.sin(d.reactT * 9) * 0.38;
      } else if (d.react === "think") setFace(this.dage, "think");
      if (d.reactT > (d.react === "wave" ? 2.2 : 1.15)) { d.react = null; setFace(this.dage, "smile"); }
    }
    this.dage.position.y = groundY(sp[2]) + dy;
    this.dage.rotation.y = Math.atan2(ps.pos.x - this.dage.position.x, ps.pos.z - this.dage.position.z) * 0.7;

    // 路過的鄰居
    for (const p of this.npcs) {
      const w = p.userData.walk;
      w.x += w.dir * w.speed * dt;
      if (w.x > 36) w.x = -36; else if (w.x < -36) w.x = 36;
      p.position.set(w.x, SIDEWALK_Y, w.z);
      p.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      animatePerson(p, t, 1, { rate: 8 });
    }

    // 車：輪子轉、車身抖、警示燈閃、車尾壓縮板、音樂的音符、排氣
    const tu = this.truck.userData;
    // 車速直接從位置的變化算（瞬間搬位置不算）
    if (dt > 0) {
      const v = (this.truckX - (this._lastTruckX ?? this.truckX)) / dt;
      this.truckV = Math.abs(v) > 40 ? 0 : v;
    }
    this._lastTruckX = this.truckX;
    const moving = Math.abs(this.truckV) > 0.05;
    for (const tr of [this.truck, this.recycleTruck]) {
      for (const w of tr.userData.wheels) w.rotation.z -= (this.truckV * dt) / 0.5;
      tr.userData.shake.position.y = Math.sin(t * 38 + tr.position.x) * (moving ? 0.012 : 0.005);
    }
    const blink = tu.beaconOn ? 0.55 + Math.sin(t * 9) * 0.45 : 0;
    tu.beaconGlow.material.opacity = blink * 0.95; tu.beaconGlow.visible = blink > 0.02;
    tu.beacon.material.color.set(tu.beaconOn && blink > 0.5 ? "#ffc15a" : "#b06a1a");
    if (tu.compact !== undefined) {
      tu.compact += dt;
      const k = Math.min(tu.compact / 0.7, 1);
      tu.blade.position.y = 2.0 - Math.sin(k * Math.PI) * 0.75;
      tu.bucket.rotation.z = -Math.sin(k * Math.PI) * 0.1;
      if (k >= 1) delete tu.compact;
    }
    const A = this.ambient;
    if (tu.beaconOn) {
      A.noteT -= dt;
      if (A.noteT <= 0) {
        A.noteT = 0.42;
        const at = tu.speaker.clone().add(this.truck.position);
        at.z += (Math.sin(t * 7) > 0 ? 0.5 : -0.4);
        this.floatUp(glyphTexture(Math.sin(t * 5) > 0 ? "♪" : "♫", Math.sin(t * 3) > 0 ? COLOR.yellow : "#ffffff"), at, { size: 0.62, rise: 1.3, dur: 1.5, sway: 0.5 });
      }
    }
    if (moving) {
      A.puffT -= dt;
      if (A.puffT <= 0) { A.puffT = 0.16; this.floatUp(glowTexture(), tu.exhaust.clone().add(this.truck.position), { color: "#c9ccd2", size: 0.5, rise: 0.9, dur: 0.9, sway: 0.2, opacity: 0.5, grow: 1.4 }); }
    }
    // 這個天色才有的動態：蒸氣、落葉
    if (T.extras.includes("steam")) {
      A.steamT -= dt;
      if (A.steamT <= 0) { A.steamT = 0.3; for (const s of this.houses.userData.steamAt) this.floatUp(glowTexture(), new THREE.Vector3(s[0] + Math.sin(t * 9) * 0.3, s[1], s[2]), { color: "#ffffff", size: 0.6, rise: 0.7, dur: 2.2, sway: 0.25, opacity: 0.34, grow: 1.6, ambient: true }); }
    }
    if (T.extras.includes("leaves")) {
      A.leafT -= dt;
      if (A.leafT <= 0) {
        A.leafT = 0.5;
        const at = new THREE.Vector3(this.camLook.x - 14 + ((t * 7.3) % 28), 7 + ((t * 3.1) % 2), -2 + ((t * 5.7) % 8));
        this.floatUp(glyphTexture("●", ["#7fae4f", "#b9833f", "#5d9a4a"][Math.floor(t * 3) % 3], 32), at, { size: 0.2, rise: -1.6, dur: 4.2, sway: 1.6, ambient: true });
      }
    }
    if (this.motes.visible) {
      const pos = this.motes.geometry.attributes.position;
      const moth = T.extras.includes("moths");
      const lamps = [-21, -7, 7, 21];
      for (let i = 0; i < this.moteSeed.length; i++) {
        const [a, b, c] = this.moteSeed[i];
        if (moth) {
          const lx = lamps[i % 4], r = 0.4 + a * 0.9, sp2 = 1.5 + b * 2.5;
          pos.setXYZ(i, lx + Math.cos(t * sp2 + c * 6) * r, 6.25 + Math.sin(t * sp2 * 1.3 + a * 6) * 0.45, -1.75 + Math.sin(t * sp2 + c * 6) * r);
        } else {
          pos.setXYZ(i, this.camLook.x - 16 + ((a * 32 + t * (0.15 + b * 0.25)) % 32), 0.6 + ((b * 6 + Math.sin(t * 0.4 + c * 6) * 0.5 + t * 0.05) % 6), -4 + c * 11 + Math.sin(t * 0.5 + a * 6) * 0.4);
        }
      }
      pos.needsUpdate = true;
    }
    // 佈景的小動作：貓尾巴、樹、雲、理髮店的燈
    const an = this.props.userData.animated;
    an.cat.userData.tail.rotation.x = Math.sin(t * 2.4) * 0.5 - 0.3;
    an.cat.userData.head.rotation.y = Math.sin(t * 0.7) * 0.4;
    an.tree.userData.crown.rotation.z = Math.sin(t * 0.8) * 0.012;
    for (const c of this.clouds) { c.position.x += c.userData.speed * dt; if (c.position.x > 190) c.position.x = -190; }
    if (this.houses.userData.barberPole) this.houses.userData.barberPole.material.map.offset.y = -t * 0.4;
    if (this.extras.lanterns.visible) this.extras.lanterns.rotation.x = Math.sin(t * 1.3) * 0.012;

    // 投放點光圈與名牌
    for (const id of TARGET_ORDER) {
      const r = this.rings[id];
      const on = r.userData.on, hov = this.hoverBin === id;
      const s = on ? 1.16 + Math.sin(t * 8) * 0.08 : hov ? 1.1 : 1;
      r.scale.set(s, s, 1);
      r.userData.disc.material.opacity = on ? 0.42 : hov ? 0.34 : 0.2;
      r.userData.rim.material.opacity = on || hov ? 1 : 0.8;
      const lab = this.labels[id];
      if (lab) {
        const k = smooth(lab.userData.k || 1, on ? 1.2 : hov ? 1.12 : 1, dt, 14);
        lab.userData.k = k;
        // 自由模式鏡頭比較近，名牌縮小一點；鏡頭貼到名牌前面時把它縮到看不見，才不會整個畫面被一塊牌子擋住
        const fs = this.talk ? 0 : this.freeOn ? 0.7 * Math.max(0, Math.min(1, (this.camera.position.distanceTo(lab.position) - 2.6) / 4.2)) : 1;   // 講話時名牌先收起來
        lab.scale.set(lab.userData.baseScale.x * k * fs, lab.userData.baseScale.y * k * fs, 1);
      }
    }

    // 特效
    // 地上可以撿的東西：上下浮、黃圈一縮一放；頭上的提示上下跳
    for (const p of this.pickups.values()) {
      const pu = p.userData, k = Math.min(1, (t - pu.born) * 4);
      pu.sprite.position.y = 0.78 + Math.sin(t * 2.6 + pu.phase) * 0.09;
      pu.sprite.scale.setScalar(0.95 * (0.3 + 0.7 * k));
      const rs = 1 + Math.sin(t * 3.4 + pu.phase) * 0.12;
      pu.ring.scale.set(rs, rs, 1);
      pu.glow.material.opacity = 0.3 + Math.sin(t * 2.6 + pu.phase) * 0.12;
    }
    for (const b of this.beacons.values()) b.position.y = b.userData.baseY + Math.abs(Math.sin(t * 3 + b.userData.phase)) * 0.22;

    // 特效跑到一半常常會再放出新的特效（丟中 → 彩紙、光圈、加分的字），
    // 所以先把清單換成新的再跑：新放出來的會進新清單，不會被漏掉（漏掉就會永遠留在場景裡）。
    const running = this.effects;
    this.effects = [];
    for (const e of running) { e.t += dt; if (!e.update(e, dt)) this.effects.push(e); }

    // 鏡頭：依模式算出想要的位置，再平滑地移過去
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    let direct = false;                          // 自由模式的鏡頭自己會跟，不用再多一層緩動
    if (this.camMode === "title") {
      const a = t * 0.07;
      if (this.portrait) { want.set(-2.4 + Math.sin(a) * 2.2, 4.4, 24); look.set(-2.2, 4.3, 0); }
      else { want.set(-6.6 + Math.sin(a) * 2.6, 3.5 + Math.cos(a * 1.3) * 0.25, 16.4); look.set(-6.2 + Math.sin(a) * 1.2, 3.25, 0); }
    } else if (this.camMode === "desk") {
      // 首頁的問大哥：鏡頭在大哥面前，他站在畫面偏左，右邊和下面留給對話框
      const d = this.dage.position, sway = Math.sin(t * 0.5) * 0.12;
      if (this.short) { want.set(d.x - 1.9 + sway, 1.95, d.z + 4.4); look.set(d.x - 1.45, 1.0, d.z); }      // 手機橫的：對話框在左邊，大哥站右邊
      else if (this.portrait) { want.set(d.x + 0.5 + sway, 2.6, d.z + 6.6); look.set(d.x + 0.2, 0.15, d.z); }
      else if (this.narrow) { want.set(d.x + 1.4 + sway, 2.1, d.z + 5.0); look.set(d.x + 0.6, 0.75, d.z); }
      else { want.set(d.x + 2.5 + sway, 2.05, d.z + 4.5); look.set(d.x + 1.55, 0.72, d.z); }
    } else if (this.talk && !this.room) {
      // 講話：鏡頭繞到兩個人的側面，兩個人都入鏡
      const { a, b } = this.talk;
      if (!this.freeOn) {
        // 關卡模式：玩家在人行道、大哥在車旁邊，鏡頭留在人行道這一側，越過玩家的肩膀看大哥
        const side = a.x >= b.x ? 1 : -1, far = this.portrait ? 5.6 : 3.7;
        want.set(a.x + side * (this.portrait ? 0.5 : 2.1), this.portrait ? 3.3 : 2.5, Math.max(a.z, b.z) + far);
        look.set((a.x + b.x * 2) / 3, this.portrait ? 0.7 : 1.3, (a.z + b.z * 2) / 3);
      } else {
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = Math.max(a.y, b.y) + 1.35;
      let dx = b.x - a.x, dz = b.z - a.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      let px = -dz, pz = dx;
      const dist = this.portrait ? 6.4 : 4.6;
      const s = camFree(mx + px * dist, mz + pz * dist) ? 1 : camFree(mx - px * dist, mz - pz * dist) ? -1 : (pz > 0 ? 1 : -1);
      // 往玩家這一側偏一點，變成越過玩家肩膀看對方的臉，不是兩個人的正側面
      want.set(mx + px * s * dist * 0.86 - dx * 1.9, my + 0.8, mz + pz * s * dist * 0.86 - dz * 1.9);
      look.set(mx + dx * 0.35, my - 0.05, mz + dz * 0.35);
      }
    } else if (this.camMode === "room") {
      const cx = this.room.position.x, fx = cx + (ps.pos.x - cx) * 0.4;
      // 手機直的：上面三分之一是介面，鏡頭往上看一點，讓店面落在中間偏下、不被擋住的地方
      if (this.portrait) { want.set(fx, 10.5, 15); look.set(fx, 2.9, -0.2); }
      else { want.set(fx, 5.9, 9.3); look.set(fx, 0.95, -0.55); }
    } else if (this.camMode === "free") {
      const c = this.freeCam;
      const tx = ps.pos.x, ty = ps.pos.y + 1.5, tz = ps.pos.z;
      if (this.camSnap) { c.target.set(tx, ty, tz); c.k = 1; }
      else c.target.set(smooth(c.target.x, tx, dt, 14), smooth(c.target.y, ty, dt, 8), smooth(c.target.z, tz, dt, 14));
      const cp = Math.cos(c.pitch);
      // 鏡頭不能鑽進房子裡：這個方向最遠可以退到幾成（1＝不用拉近）
      const reach = (yaw) => {
        const ax = Math.sin(yaw) * cp * c.dist, az = Math.cos(yaw) * cp * c.dist;
        if (camFree(c.target.x + ax, c.target.z + az)) return 1;
        let lo = 0.1, hi = 1;
        for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (camFree(c.target.x + ax * mid, c.target.z + az * mid)) lo = mid; else hi = mid; }
        return lo;
      };
      let k = reach(c.yaw);
      // 背後就是牆的時候（剛從店裡出來、貼著騎樓走），鏡頭自己繞到比較空的那一側
      if (k < 0.8 && t - c.lastLook > 0.5) {
        let l = reach(c.yaw + 0.5), r = reach(c.yaw - 0.5);
        if (Math.max(l, r) < k + 0.04) { l = reach(c.yaw + 1.57); r = reach(c.yaw - 1.57); }
        if (Math.max(l, r) > k + 0.02) c.yaw += (l >= r ? 1 : -1) * dt * 2.6;
      }
      const ox = Math.sin(c.yaw) * cp * c.dist, oy = Math.sin(c.pitch) * c.dist, oz = Math.cos(c.yaw) * cp * c.dist;
      c.k = smooth(c.k ?? 1, k, dt, k < (c.k ?? 1) ? 30 : 5);
      // 被牆擋住、鏡頭只能貼很近的時候，改成從上面往下看，才不會整個畫面都是後腦勺
      want.set(c.target.x + ox * c.k, c.target.y + oy * c.k + 0.25 + (1 - c.k) * 4.2, c.target.z + oz * c.k);
      look.set(c.target.x, c.target.y + 0.75 * c.k, c.target.z);
      if (this.heldSprite) this.heldSprite.visible = c.k > 0.72;
      direct = true;
    } else if (this.camMode === "spot") {
      // 找碴：右邊是清單，所以把兩台車擺在畫面左邊六成；手機直的時候清單在下面，車擺上半部
      if (this.portrait) { want.set(-3.2, 15.5, 27); look.set(-3.2, -0.2, 1.6); }
      else { want.set(3.2, 7.9, 19.2); look.set(3.2, 1.5, 0.6); }
    } else {
      // 垃圾車還在左邊遠方時，鏡頭壓低、看向它開過來的方向
      const arriving = Math.max(0, Math.min(1, (-this.truckX - 3) / 22));
      const fx = ps.pos.x * 0.72 + Math.max(-10, Math.min(8, this.truckX)) * 0.16 - 1.3;
      if (this.portrait) { want.set(fx - arriving * 3, 11.8 - arriving * 3, 20.8); look.set(fx - arriving * 5, 0.9 + arriving, 2.2); }
      else { want.set(fx - arriving * 5, 7.4 - arriving * 2.6, 16.2); look.set(fx - arriving * 9, 1.3 + arriving * 0.9, 1.0); }
    }
    if (this.camSnap || direct) { this.camPos.copy(want); this.camLook.copy(look); this.camSnap = false; }
    else {
      const rate = this.camMode === "title" ? 1.6 : this.talk ? 5 : this.camMode === "desk" ? 2.6 : 3.4;
      this.camPos.set(smooth(this.camPos.x, want.x, dt, rate), smooth(this.camPos.y, want.y, dt, rate), smooth(this.camPos.z, want.z, dt, rate));
      this.camLook.set(smooth(this.camLook.x, look.x, dt, rate), smooth(this.camLook.y, look.y, dt, rate), smooth(this.camLook.z, look.z, dt, rate));
    }
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 0.9);
    const sh = this.shakeAmt * this.shakeAmt * 4;
    this.camera.position.set(this.camPos.x + Math.sin(t * 61) * sh, this.camPos.y + Math.sin(t * 47) * sh, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.sky.dome.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    if (this.moon.visible) this.moon.position.copy(this.camera.position).addScaledVector(this.sky.uniforms.sunDir.value, 235);
    const fx2 = this.camLook.x;
    this.sun.position.set(fx2 + T.sun.pos[0], T.sun.pos[1], 2 + T.sun.pos[2]);
    this.sun.target.position.set(fx2, 0, 1);
    this.key.position.set(this.truckX - 2.8, 5.6, 3.4);
  }

  // 垃圾車的速度（給輪子和排氣用），由遊戲流程告訴場景
  setTruckSpeed(v) { this.truckV = v; }

  render() { this.renderer.render(this.scene, this.camera); }
}
