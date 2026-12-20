// 3D 共用的小工具：顏色、卡通材質、描邊、圓角方塊、貼圖、文字標籤、光暈。
// 配色沿用第十二週「巷口清潔隊」的風格設定：深藍輪廓、米白、垃圾車黃。
import * as THREE from "three";
import { drawEmoji } from "./emoji.js";
import { RoundedBoxGeometry } from "../vendor/RoundedBoxGeometry.js";
import { drawBinIcon } from "./icons.js";

export const COLOR = {
  navy: "#17324D", yellow: "#F2C230", cream: "#F6F5F1", white: "#FFFFFF", grey: "#DDE2E5",
  skin: "#F6CBA8", work: "#2E4A6E", coral: "#EC6E50", asphalt: "#4A4F5A",
  trash: "#5B6470", recycle: "#1F6FB2", food: "#2F7D4F", special: "#B8541B", bulky: "#6A4BB0",
};
export const FONT = "'Chiron GoRound TC','Noto Sans TC','Noto Sans CJK TC','Microsoft JhengHei','PingFang TC',sans-serif";
export const EMOJI_FONT = "'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif";

// ---------- 材質 ----------
// 卡通材質：亮暗分成四階，陰影邊界乾淨，像公仔
const toonGradient = (() => {
  const t = new THREE.DataTexture(new Uint8Array([105, 165, 222, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const matCache = new Map();
export function toon(color, extra = {}) {
  const key = "t" + color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshToonMaterial({ color, gradientMap: toonGradient, ...extra }));
  return matCache.get(key);
}
export function lambert(color, extra = {}) {
  const key = "l" + color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}
export function basic(color, extra = {}) {
  const key = "b" + color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshBasicMaterial({ color, ...extra }));
  return matCache.get(key);
}

// 描邊：把同一個形狀沿著法線往外推一點、只畫背面，看起來就是深藍粗輪廓（跟貼紙的畫風一致）
const outlineCache = new Map();
export function outlineMaterial(thick = 0.035, color = COLOR.navy) {
  const key = thick + color;
  if (outlineCache.has(key)) return outlineCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n  transformed += normalize(normal) * ${thick.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => "outline" + key;
  m.userData.outline = true;
  m.userData.thick = thick;
  m.userData.color = color;
  outlineCache.set(key, m);
  return m;
}
// 被東西擋住時看得到的剪影：只畫「前面已經有東西」的那些點（深度測試反過來），而且隔一點畫一點，
// 看起來像隔著一層紗看到後面的人。用在玩家身上：走到電線桿、柱子、車子後面，還是看得出人在哪。
const xrayCache = new Map();
export function xrayMaterial(color = "#fff3c4") {
  const key = String(color);
  if (xrayCache.has(key)) return xrayCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <dithering_fragment>",
      "#include <dithering_fragment>\n  if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard;");
  };
  m.customProgramCacheKey = () => "xray";
  xrayCache.set(key, m);
  return m;
}

export function outline(m, thick = 0.035) {
  const o = new THREE.Mesh(m.geometry, outlineMaterial(thick));
  o.castShadow = false;
  o.userData.outline = true;
  m.add(o);
  return m;
}

// ---------- 形狀 ----------
const geoCache = new Map();
function cached(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
export const G = {
  box: (w, h, d) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)),
  rbox: (w, h, d, r = 0.08, seg = 3) => cached(`r${w},${h},${d},${r},${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2))),
  cyl: (rt, rb, h, seg = 20, open = false) => cached(`c${rt},${rb},${h},${seg},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open)),
  sphere: (r, ws = 20, hs = 14) => cached(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs)),
  capsule: (r, len, cs = 5, rs = 12) => cached(`p${r},${len},${cs},${rs}`, () => new THREE.CapsuleGeometry(r, len, cs, rs)),
  plane: (w, h) => cached(`pl${w},${h}`, () => new THREE.PlaneGeometry(w, h)),
  cone: (r, h, seg = 16) => cached(`co${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
  torus: (r, t, rs = 10, ts = 28, arc = Math.PI * 2) => cached(`to${r},${t},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc)),
  circle: (r, seg = 28) => cached(`ci${r},${seg}`, () => new THREE.CircleGeometry(r, seg)),
  ring: (ri, ro, seg = 40) => cached(`ri${ri},${ro},${seg}`, () => new THREE.RingGeometry(ri, ro, seg)),
};

export function mesh(geo, mat, x = 0, y = 0, z = 0, { cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}
export const box = (w, h, d, mat, x, y, z, o) => mesh(G.box(w, h, d), mat, x, y, z, o);
export const rbox = (w, h, d, r, mat, x, y, z, o) => mesh(G.rbox(w, h, d, r), mat, x, y, z, o);

// ---------- 貼圖 ----------
export function canvasTexture(draw, w, h, { repeat = false, aniso = 4 } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 固定種子的亂數（場景每次長得一樣，測試截圖才穩定）
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 柔和的圓形光暈（路燈、車燈、招牌的光）
let glowTex = null;
export function glowTexture() {
  if (!glowTex) {
    glowTex = canvasTexture((ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.18, "rgba(255,255,255,.62)");
      g.addColorStop(0.45, "rgba(255,255,255,.2)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
    }, 128, 128);
  }
  return glowTex;
}
export function glowSprite(color, size, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  s.scale.set(size, size, 1);
  s.userData.baseOpacity = opacity;
  return s;
}
// 地上的光圈（路燈照在地面）：平貼地面的加亮圓片
export function lightPool(color, radius, opacity = 0.5) {
  const m = new THREE.Mesh(G.plane(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.scale.set(radius * 2, radius * 2, 1);
  m.userData.baseOpacity = opacity;
  m.renderOrder = 2;
  return m;
}
// 腳下的圓影（低畫質沒有即時陰影時用）
let blobTex = null;
export function blobShadow(radius = 0.5, opacity = 0.32) {
  if (!blobTex) {
    blobTex = canvasTexture((ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, "rgba(10,20,35,1)"); g.addColorStop(0.55, "rgba(10,20,35,.55)"); g.addColorStop(1, "rgba(10,20,35,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
    }, 64, 64);
  }
  const m = new THREE.Mesh(G.plane(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.scale.set(radius * 2, radius * 2, 1);
  m.renderOrder = 1;
  return m;
}

// ---------- 文字與貼紙 ----------
function spriteFrom(tex, W, H, size, order = 20) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false, toneMapped: false }));
  const k = 0.0062 * size;
  s.scale.set(W * k, H * k, 1);
  s.renderOrder = order;
  s.userData.baseScale = s.scale.clone();
  return s;
}

// 投放點的名牌：色塊＋圖示＋名字，外面一圈白邊和深藍框，像貼紙
export function makeBinLabel(binId, text, color, size = 1) {
  const font = `800 60px ${FONT}`;
  const meas = document.createElement("canvas").getContext("2d");
  meas.font = font;
  const tw = meas.measureText(text).width;
  const pad = 14, ih = 96, W = Math.ceil(tw + ih + 62 + pad * 2), H = ih + 28 + pad * 2;
  const tex = canvasTexture((ctx) => {
    ctx.fillStyle = COLOR.navy; ctx.beginPath(); ctx.roundRect(pad, pad + 6, W - pad * 2, H - pad * 2, 44); ctx.fill();          // 陰影
    ctx.fillStyle = COLOR.navy; ctx.beginPath(); ctx.roundRect(pad, pad - 4, W - pad * 2, H - pad * 2, 44); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(pad + 6, pad + 2, W - pad * 2 - 12, H - pad * 2 - 12, 38); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(pad + 13, pad + 9, W - pad * 2 - 26, H - pad * 2 - 26, 32); ctx.fill();
    drawBinIcon(ctx, binId, pad + 26, pad + 16, 84, "#fff", color);
    ctx.fillStyle = "#fff"; ctx.font = font; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(text, pad + 122, pad + 60);
  }, W, H);
  return spriteFrom(tex, W, H, size);
}

// 一般的小標籤（找碴模式的物品牌、浮出來的字）
export function makeLabel(text, { bg = "#fff", fg = COLOR.navy, border = COLOR.navy, size = 1, emoji = "" } = {}) {
  const font = `800 58px ${FONT}`;
  const meas = document.createElement("canvas").getContext("2d");
  meas.font = font;
  const tw = meas.measureText(text).width;
  const ew = emoji ? 78 : 0;
  const W = Math.ceil(tw + ew + 76), H = 112;
  const tex = canvasTexture((ctx) => {
    ctx.fillStyle = border; ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 34); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(12, 12, W - 24, H - 24, 27); ctx.fill();
    ctx.textBaseline = "middle";
    if (emoji) drawEmoji(ctx, emoji, 36 + 34, H / 2, 66, EMOJI_FONT);
    ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = "left";
    ctx.fillText(text, 38 + ew, H / 2 + 3);
  }, W, H);
  return spriteFrom(tex, W, H, size);
}

// 貼紙字：白色粗邊＋深藍框＋彩色字（「+100」「讚啦！」這種跳出來的字）
export function makeStickerText(text, { fill = COLOR.yellow, size = 1, px = 96 } = {}) {
  const font = `800 ${px}px ${FONT}`;
  const meas = document.createElement("canvas").getContext("2d");
  meas.font = font;
  const tw = meas.measureText(text).width;
  const W = Math.ceil(tw + 64), H = Math.ceil(px * 1.5);
  const tex = canvasTexture((ctx) => {
    ctx.font = font; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 26; ctx.strokeText(text, W / 2, H / 2 + 5);
    ctx.strokeStyle = COLOR.navy; ctx.lineWidth = 24; ctx.strokeText(text, W / 2, H / 2);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 12; ctx.strokeText(text, W / 2, H / 2);
    ctx.fillStyle = fill; ctx.fillText(text, W / 2, H / 2);
  }, W, H);
  return spriteFrom(tex, W, H, size, 32);
}

// 物品貼紙：白底圓角＋深藍框，中間是物品的表情符號
const stickerCache = new Map();
export function emojiSticker(emoji, { round = true } = {}) {
  const key = emoji + round;
  if (!stickerCache.has(key)) {
    stickerCache.set(key, canvasTexture((ctx, w) => {
      ctx.fillStyle = "rgba(23,50,77,.35)"; ctx.beginPath(); ctx.arc(w / 2 + 3, w / 2 + 7, w * 0.44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COLOR.navy; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.41, 0, Math.PI * 2); ctx.fill();
      drawEmoji(ctx, emoji, w / 2, w / 2, w * 0.56, EMOJI_FONT);
    }, 160, 160));
  }
  return stickerCache.get(key);
}
export function emojiSprite(emoji, size = 0.8, order = 25) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiSticker(emoji), depthTest: false, transparent: true, fog: false, toneMapped: false }));
  s.scale.set(size, size, 1);
  s.renderOrder = order;
  return s;
}

// 單純的字（音符、葉子這類小裝飾）
const glyphCache = new Map();
export function glyphTexture(ch, color = "#fff", px = 96, font = FONT) {
  const key = ch + color + px + font;
  if (!glyphCache.has(key)) {
    glyphCache.set(key, canvasTexture((ctx, w) => {
      ctx.font = `800 ${Math.floor(w * 0.78)}px ${font}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      ctx.strokeStyle = COLOR.navy; ctx.lineWidth = w * 0.11; ctx.strokeText(ch, w / 2, w / 2 + w * 0.03);
      ctx.fillStyle = color; ctx.fillText(ch, w / 2, w / 2 + w * 0.03);
    }, px, px));
  }
  return glyphCache.get(key);
}

// ---------- 合併不會動的佈景 ----------
// 巷子裡的房子、招牌、路燈有一千多個小零件，一個零件畫一次的話手機會很吃力。
// 這裡把「不會動、同一種材質」的零件合併成一個大模型：畫面一模一樣，繪製次數少掉八成。
// 會動或之後要個別開關的東西（放在 userData 裡被記住的）會自動跳過。
const bakedOutline = new Map();
export function bakeStatic(root, keep = null) {
  root.updateMatrixWorld(true);
  const skip = new Set();
  const mark = (v, d = 0) => {
    if (!v || typeof v !== "object" || d > 5) return;
    if (v.isObject3D) { skip.add(v); return; }
    if (v.isMaterial || v.isTexture || v.isBufferGeometry || v.isColor || v.isVector3 || ArrayBuffer.isView(v)) return;
    for (const x of Array.isArray(v) ? v : Object.values(v)) mark(x, d + 1);
  };
  root.traverse((o) => mark(o.userData));
  if (keep) mark(keep);

  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map();
  const done = new Set();
  const m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const bucketFor = (mat, o) => {
    let outMat = mat;
    if (mat.userData.outline) {
      const c = mat.userData.color;
      if (!bakedOutline.has(c)) bakedOutline.set(c, new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide }));
      outMat = bakedOutline.get(c);
    }
    const key = `${outMat.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}`;
    if (!buckets.has(key)) buckets.set(key, { mat: outMat, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, pos: [], nor: [], uv: [], idx: [], count: 0 });
    return buckets.get(key);
  };
  const okMat = (m) => m && !m.transparent && !m.isShaderMaterial;
  const visit = (o) => {
    if (o !== root && (skip.has(o) || !o.visible || o.userData.dynamic)) return;
    const mat = o.material;
    const geo = o.geometry;
    const multi = Array.isArray(mat);
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o !== root && geo?.attributes.position && geo.attributes.normal && (multi ? mat.every(okMat) && geo.groups.length : okMat(mat))) {
      m4.multiplyMatrices(inv, o.matrixWorld);
      n3.getNormalMatrix(m4);
      const flip = m4.determinant() < 0;
      const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, I = geo.index;
      const put = (b, i, thick) => {
        p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
        if (thick) p.addScaledVector(n.normalize(), thick);
        p.applyMatrix4(m4); n.applyMatrix3(n3).normalize();
        b.pos.push(p.x, p.y, p.z); b.nor.push(n.x, n.y, n.z);
        if (U) b.uv.push(U.getX(i), U.getY(i)); else b.uv.push(0, 0);
      };
      if (multi) {
        // 一個方塊六個面用不同材質（房子正面是貼圖、其他面是素色）：每一面各自歸到它的材質那一堆
        for (const gr of geo.groups) {
          const b = bucketFor(mat[gr.materialIndex], o);
          for (let k = gr.start; k < gr.start + gr.count; k += 3) {
            const tri = [0, 1, 2].map((j) => (I ? I.getX(k + j) : k + j));
            if (flip) tri.reverse();
            for (const vi of tri) { put(b, vi, 0); b.idx.push(b.count++); }
          }
        }
      } else {
        const b = bucketFor(mat, o);
        const thick = mat.userData.outline ? mat.userData.thick : 0;
        for (let i = 0; i < P.count; i++) put(b, i, thick);
        const tri = I ? I.count : P.count;
        for (let i = 0; i < tri; i += 3) {
          const a = (I ? I.getX(i) : i) + b.count, c1 = (I ? I.getX(i + 1) : i + 1) + b.count, c2 = (I ? I.getX(i + 2) : i + 2) + b.count;
          if (flip) b.idx.push(a, c2, c1); else b.idx.push(a, c1, c2);
        }
        b.count += P.count;
      }
      done.add(o);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);

  // 把已經合併進去的零件拿掉；底下還掛著別的東西（光暈、會動的零件）就留一個空的節點給它們
  const strip = (o) => {
    for (const c of [...o.children]) strip(c);
    if (!done.has(o)) return;
    if (!o.children.length) { o.removeFromParent(); return; }
    const holder = new THREE.Object3D();
    holder.position.copy(o.position); holder.quaternion.copy(o.quaternion); holder.scale.copy(o.scale);
    holder.userData = o.userData; holder.name = o.name;
    for (const c of [...o.children]) holder.add(c);
    const parent = o.parent;
    parent.add(holder); parent.remove(o);
  };
  strip(root);

  let made = 0;
  for (const b of buckets.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setIndex(b.count > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
    const m = new THREE.Mesh(geo, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.receive; m.renderOrder = b.order;
    m.matrixAutoUpdate = false;
    m.userData.baked = true;
    root.add(m);
    made++;
  }
  return { merged: done.size, into: made };
}
