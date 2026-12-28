/* =========================================================
 *  textures.js — 全部贴图都在浏览器里现算（零外部素材）
 *  烘焙姜饼的细孔与碎屑、糖霜的厚度起伏、毛线围巾、针叶、雪粉、糖果条纹……
 * ========================================================= */
'use strict';

const Tex = {};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  return c;
}
function canvasTex(c, srgb, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}
/* 可平铺的值噪声 */
function pnoise(x, y, px, py, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (i, j) => hash2(((i % px) + px) % px + seed * 17, ((j % py) + py) % py + seed * 31);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function pfbm(x, y, period, oct, seed) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += a * pnoise(x * f, y * f, period * f, period * f, seed + o * 7); n += a; a *= 0.5; f *= 2; }
  return s / n;
}
/* 高度场 → 法线贴图 */
function normalFromHeight(h, size, strength) {
  const c = makeCanvas(size), g = c.getContext('2d');
  const img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1 + size) % size) * size, yd = ((y + 1) % size) * size, yc = y * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size;
      const dx = (h[yc + xr] - h[yc + xl]) * strength;
      const dy = (h[yd + x] - h[yu + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (yc + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255;
      d[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      d[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
function paintField(size, fn) {
  const c = makeCanvas(size), g = c.getContext('2d');
  const img = g.createImageData(size, size), d = img.data;
  const out = [0, 0, 0, 255];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x, y, out);
    const i = (y * size + x) * 4;
    d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = out[3];
  }
  g.putImageData(img, 0, 0);
  return c;
}
/* 在高度场里盖章：圆形凹坑 / 凸起 */
function stamp(h, size, cx, cy, r, depth) {
  const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r), y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy, q = (dx * dx + dy * dy) / (r * r);
    if (q >= 1) continue;
    const k = (1 - q) * (1 - q);
    h[(((y % size) + size) % size) * size + (((x % size) + size) % size)] += depth * k;
  }
}

function buildTextures() {
  const R = rng(20261225);

  /* ---- 姜饼：细孔 + 碎屑 + 烘焙色斑 ---- */
  {
    const S = 512, h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      h[y * S + x] = pfbm(x / S * 6, y / S * 6, 6, 4, 3) * 0.9 + pfbm(x / S * 48, y / S * 48, 48, 2, 9) * 0.28;
    }
    for (let i = 0; i < 1500; i++) stamp(h, S, R() * S, R() * S, 1.2 + R() * 3.2, -(0.25 + R() * 0.55));   // 细孔
    for (let i = 0; i < 520; i++) stamp(h, S, R() * S, R() * S, 1.5 + R() * 4.5, 0.22 + R() * 0.4);       // 碎屑凸起
    Tex.gingerN = canvasTex(normalFromHeight(h, S, 2.6));
    Tex.gingerC = canvasTex(paintField(S, (x, y, o) => {
      const n = pfbm(x / S * 5, y / S * 5, 5, 4, 21);
      const g = pfbm(x / S * 64, y / S * 64, 64, 2, 33);
      const hh = h[y * S + x];
      const toast = 0.80 + 0.34 * n;                 // 烘焙深浅
      const crumb = hh > 0.95 ? 1.14 : 1;             // 凸起碎屑略浅
      const pore = hh < 0.45 ? 0.80 : 1;              // 孔洞略深
      const k = toast * crumb * pore * (0.94 + 0.12 * g);
      o[0] = clamp(196 * k, 0, 255); o[1] = clamp(112 * k, 0, 255); o[2] = clamp(58 * k, 0, 255); o[3] = 255;
    }), true);
    Tex.gingerR = canvasTex(paintField(S, (x, y, o) => {
      const hh = h[y * S + x];
      const v = clamp(0.74 + (hh < 0.5 ? 0.2 : 0) + (pfbm(x / S * 24, y / S * 24, 24, 2, 5) - 0.5) * 0.16, 0, 1) * 255;
      o[0] = o[1] = o[2] = v; o[3] = 255;
    }));
  }

  /* ---- 糖霜：柔滑、厚度有细微起伏 ---- */
  {
    const S = 256, h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = pfbm(x / S * 4, y / S * 4, 4, 3, 41);
    Tex.icingN = canvasTex(normalFromHeight(h, S, 1.5));
  }

  /* ---- 毛线围巾：V 形线圈 + 红白条纹 ---- */
  {
    const S = 256, h = new Float32Array(S * S);
    const cw = 16, ch = 16;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x % cw) / cw - 0.5, v = (y % ch) / ch;
      const vv = v + Math.abs(u) * 1.1;               // V 形线圈
      const stitch = Math.abs(Math.sin(vv * Math.PI));
      const rib = 1 - Math.abs(u) * 1.6;
      h[y * S + x] = stitch * 0.7 + rib * 0.4 + pfbm(x / S * 40, y / S * 40, 40, 2, 51) * 0.25;
    }
    Tex.knitN = canvasTex(normalFromHeight(h, S, 2.2));
    Tex.knitC = canvasTex(paintField(S, (x, y, o) => {
      const stripe = ((y / S * 4) % 1) < 0.62;        // 红白条纹
      const sh = 0.80 + 0.3 * clamp(h[y * S + x], 0, 1);
      if (stripe) { o[0] = clamp(214 * sh, 0, 255); o[1] = clamp(38 * sh, 0, 255); o[2] = clamp(62 * sh, 0, 255); }
      else { o[0] = clamp(255 * sh, 0, 255); o[1] = clamp(246 * sh, 0, 255); o[2] = clamp(228 * sh, 0, 255); }
      o[3] = 255;
    }), true);
  }

  /* ---- 雪粉：柔和起伏 + 细颗粒 ---- */
  {
    const S = 512, h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      h[y * S + x] = pfbm(x / S * 5, y / S * 5, 5, 4, 61) * 1.0 + pfbm(x / S * 90, y / S * 90, 90, 2, 67) * 0.16;
    }
    Tex.snowN = canvasTex(normalFromHeight(h, S, 2.0));
  }

  /* ---- 针叶：沿枝条方向的细密条纹 ---- */
  {
    const S = 512, h = new Float32Array(S * S);
    for (let i = 0; i < 9000; i++) {
      const x = R() * S, y = R() * S, len = 14 + R() * 40, w = 1.0 + R() * 2.0, a = (R() - 0.5) * 0.7;
      const steps = Math.ceil(len);
      for (let k = 0; k < steps; k++) {
        const px = x + Math.sin(a) * k, py = y + Math.cos(a) * k;
        stamp(h, S, px, py, w, 0.34);
      }
    }
    Tex.needleN = canvasTex(normalFromHeight(h, S, 1.8));
    Tex.needleC = canvasTex(paintField(S, (x, y, o) => {
      const n = pfbm(x / S * 8, y / S * 8, 8, 3, 71), hh = clamp(h[y * S + x], 0, 1);
      const k = 0.62 + 0.5 * n + 0.28 * hh;
      o[0] = clamp(22 * k, 0, 255); o[1] = clamp(118 * k, 0, 255); o[2] = clamp(84 * k, 0, 255); o[3] = 255;
    }), true);
  }

  /* ---- 树皮 ---- */
  {
    const S = 256, h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = pfbm(x / S * 14, y / S * 2.5, 14, 3, 81);
    Tex.barkN = canvasTex(normalFromHeight(h, S, 3.0));
    Tex.barkC = canvasTex(paintField(S, (x, y, o) => {
      const k = 0.6 + 0.7 * h[y * S + x];
      o[0] = clamp(92 * k, 0, 255); o[1] = clamp(52 * k, 0, 255); o[2] = clamp(32 * k, 0, 255); o[3] = 255;
    }), true);
  }

  /* ---- 拐杖糖 / 糖果条纹 ---- */
  Tex.stripe = canvasTex(paintField(128, (x, y, o) => {
    const s = ((x + y) / 32) % 1;
    if (s < 0.5) { o[0] = 236; o[1] = 42; o[2] = 72; } else { o[0] = 255; o[1] = 250; o[2] = 244; }
    o[3] = 255;
  }), true);

  /* ---- 薄荷旋涡 / 棒棒糖 ---- */
  Tex.swirl = canvasTex(paintField(256, (x, y, o) => {
    const dx = x - 128, dy = y - 128, r = Math.hypot(dx, dy) / 128, a = Math.atan2(dy, dx);
    const s = (a / TAU * 3 + r * 2.6) % 1;
    if (s < 0.5) { o[0] = 240; o[1] = 48; o[2] = 82; } else { o[0] = 255; o[1] = 251; o[2] = 246; }
    o[3] = 255;
  }), true);

  /* ---- 礼物纸：斜纹 / 波点 ---- */
  Tex.wrapA = canvasTex(paintField(128, (x, y, o) => {
    const s = ((x + y) / 24) % 1;
    const k = s < 0.5 ? 255 : 205;
    o[0] = o[1] = o[2] = k; o[3] = 255;
  }), true);
  Tex.wrapB = canvasTex(paintField(128, (x, y, o) => {
    const cx = (x % 32) - 16, cy = (y % 32) - 16;
    const dot = Math.hypot(cx, cy) < 6.5;
    const k = dot ? 255 : 212;
    o[0] = o[1] = o[2] = k; o[3] = 255;
  }), true);

  /* ---- 威化 / 饼干墙：格纹 ---- */
  {
    const S = 256, h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const gx = Math.abs(((x % 32) / 32) - 0.5) * 2, gy = Math.abs(((y % 32) / 32) - 0.5) * 2;
      h[y * S + x] = Math.min(gx, gy) * 0.9 + pfbm(x / S * 40, y / S * 40, 40, 2, 91) * 0.2;
    }
    Tex.waferN = canvasTex(normalFromHeight(h, S, 2.4));
    Tex.waferC = canvasTex(paintField(S, (x, y, o) => {
      const k = 0.78 + 0.32 * clamp(h[y * S + x], 0, 1) + (pfbm(x / S * 6, y / S * 6, 6, 3, 93) - 0.5) * 0.16;
      o[0] = clamp(232 * k, 0, 255); o[1] = clamp(176 * k, 0, 255); o[2] = clamp(112 * k, 0, 255); o[3] = 255;
    }), true);
  }

  /* ---- 柔和圆点（光晕 / 烟 / 雪） ---- */
  Tex.dot = canvasTex(paintField(64, (x, y, o) => {
    const r = Math.hypot(x - 31.5, y - 31.5) / 32;
    const a = Math.pow(clamp(1 - r, 0, 1), 2.0);
    o[0] = o[1] = o[2] = 255; o[3] = a * 255;
  }), true);
  Tex.dot.wrapS = Tex.dot.wrapT = THREE.ClampToEdgeWrapping;
}
