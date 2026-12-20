// 五個投放點的圖示：自己用 canvas 畫，網頁按鈕和 3D 標籤共用同一套，
// 不靠表情符號（每台電腦、手機的表情符號長得不一樣）。
// 圖示畫在 100×100 的格子裡，fg 是圖案顏色，bg 是挖洞處要補的底色。

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }

const DRAW = {
  // 垃圾車（車頭朝右）
  trash(ctx, fg, bg) {
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(10, 30); ctx.lineTo(3, 42); ctx.lineTo(3, 62); ctx.lineTo(10, 68); ctx.closePath(); ctx.fill(); // 車尾投入口
    rr(ctx, 9, 26, 52, 42, 8);                                         // 壓縮車斗
    ctx.beginPath(); ctx.moveTo(64, 38); ctx.lineTo(80, 38); ctx.quadraticCurveTo(84, 38, 86, 42);
    ctx.lineTo(95, 55); ctx.lineTo(95, 68); ctx.lineTo(64, 68); ctx.closePath(); ctx.fill();   // 車頭
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(70, 44); ctx.lineTo(79, 44); ctx.lineTo(86, 55); ctx.lineTo(70, 55); ctx.closePath(); ctx.fill(); // 車窗
    for (const x of [22, 34, 46]) rr(ctx, x, 33, 4, 28, 2);            // 車斗的直條
    for (const x of [27, 78]) {
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, 70, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, 70, 9.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, 70, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  },
  // 資源回收：三個箭頭繞一圈
  recycle(ctx, fg) {
    ctx.strokeStyle = fg; ctx.fillStyle = fg; ctx.lineWidth = 12; ctx.lineCap = "butt";
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(50, 52); ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath(); ctx.arc(0, 0, 30, -Math.PI * 0.5 - 0.72, -Math.PI * 0.5 + 0.38); ctx.stroke();
      ctx.translate(30 * Math.cos(-Math.PI * 0.5 + 0.38), 30 * Math.sin(-Math.PI * 0.5 + 0.38));
      ctx.rotate(0.38);
      ctx.beginPath(); ctx.moveTo(-2, -15); ctx.lineTo(19, 0); ctx.lineTo(-2, 15); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  },
  // 廚餘桶：桶子上有一片葉子
  food(ctx, fg, bg) {
    ctx.fillStyle = fg;
    rr(ctx, 14, 22, 72, 13, 6);
    rr(ctx, 40, 12, 20, 12, 5);
    ctx.beginPath(); ctx.moveTo(21, 39); ctx.lineTo(79, 39); ctx.lineTo(72, 86); ctx.quadraticCurveTo(71, 92, 65, 92);
    ctx.lineTo(35, 92); ctx.quadraticCurveTo(29, 92, 28, 86); ctx.closePath(); ctx.fill();
    ctx.fillStyle = bg;
    ctx.save(); ctx.translate(50, 65); ctx.rotate(-0.6);
    ctx.beginPath(); ctx.moveTo(-17, 0); ctx.quadraticCurveTo(0, -17, 17, 0); ctx.quadraticCurveTo(0, 17, -17, 0); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = fg; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.save(); ctx.translate(50, 65); ctx.rotate(-0.6); ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.stroke(); ctx.restore();
  },
  // 隨車大哥：一隻工作手套（交到大哥手上）
  special(ctx, fg) {
    ctx.fillStyle = fg;
    rr(ctx, 27, 40, 46, 38, 13);                                       // 手掌
    rr(ctx, 27, 20, 10.5, 36, 5.2);
    rr(ctx, 39, 12, 10.5, 42, 5.2);
    rr(ctx, 51, 14, 10.5, 40, 5.2);
    rr(ctx, 62.5, 22, 10.5, 34, 5.2);
    ctx.save(); ctx.translate(26, 60); ctx.rotate(-0.85); rr(ctx, -6, -24, 12, 30, 6); ctx.restore(); // 大拇指
    rr(ctx, 29, 81, 42, 10, 4);                                        // 袖口
  },
  // 預約清運：電話話筒
  bulky(ctx, fg) {
    ctx.fillStyle = fg;
    ctx.save(); ctx.translate(50, 50); ctx.rotate(-0.72);
    rr(ctx, -44, -13, 88, 17, 8.5);
    rr(ctx, -44, -13, 27, 34, 10);
    rr(ctx, 17, -13, 27, 34, 10);
    ctx.restore();
  },
  // 依當地規定：地圖上的定位點
  local(ctx, fg, bg) {
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(50, 40, 26, Math.PI * 0.85, Math.PI * 0.15); ctx.lineTo(50, 92); ctx.closePath(); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(50, 40, 10, 0, Math.PI * 2); ctx.fill();
  },
};

// 把圖示畫在 ctx 上：左上角 (x, y)，邊長 size
export function drawBinIcon(ctx, id, x, y, size, fg = "#fff", bg = "#17324D") {
  const fn = DRAW[id];
  if (!fn) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  fn(ctx, fg, bg);
  ctx.restore();
}

// 給網頁用：圓形色塊＋白色圖示的圖片網址（會暫存）
const cache = new Map();
export function binIconUrl(id, color, px = 96) {
  const key = `${id}|${color}|${px}`;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#17324D";
  ctx.beginPath(); ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(px / 2, px / 2, px / 2 - px * 0.06, 0, Math.PI * 2); ctx.fill();
  drawBinIcon(ctx, id, px * 0.2, px * 0.2, px * 0.6, "#fff", color);
  const url = c.toDataURL("image/png");
  cache.set(key, url);
  return url;
}

// 小工具：做一個 <img> 圖示
export function binIconImg(id, color, cls = "bin-ico") {
  const img = document.createElement("img");
  img.src = binIconUrl(id, color);
  img.alt = "";
  img.className = cls;
  img.draggable = false;
  return img;
}
