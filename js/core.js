/* =========================================================
 *  core.js — 工具 / 数据 / 飞行航线 / 状态 / 音效 / DOM
 *  （3D 版：所有画面由 three.js 实时渲染，这里只放与渲染无关的东西）
 * ========================================================= */
'use strict';

/* 右上角「Github」按钮要跳转的仓库地址：部署后把这里换成你的 GitHub 仓库链接即可 */
const GITHUB_URL = 'https://github.com/Eddy-ning/assignment5';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function hexN(hex) { return parseInt(hex.slice(1), 16); }
function hexA(hex, a) {
  const n = hexN(hex);
  return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
}
function rng(seed) {
  let s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/* ---------- 调色盘：深靛蓝夜色 + 高饱和糖果色 + 暖金辉光 ---------- */
const COL = {
  indigo: '#0B0A2A', night: '#141447', haze: '#2A2468',
  gold: '#FFC24D', amber: '#FF9A3C', cream: '#FFF3D6', white: '#FFFFFF',
  teal: '#12A7A6', tealDeep: '#0B6E78', mint: '#58E0B0',
  red: '#E8324A', rose: '#FF5C8A', magenta: '#D43C9E', violet: '#8A5CF0',
  blue: '#3E7BFF', cyan: '#46D8F0', orange: '#FF7A2E',
  ginger: '#B8693A', gingerDark: '#8A4522', icing: '#FFFDF8',
  snow: '#EAF2FF', needle: '#0F5A43', needleDeep: '#083A30'
};
/* 圣诞彩球 / 灯串 / 礼物纸 / 糖果：都取高饱和 */
const BAUBLE_COLS = ['#FFC24D', '#E8324A', '#12A7A6', '#FF5C8A', '#8A5CF0', '#46D8F0', '#FF7A2E', '#58E0B0'];
const LIGHT_COLS = ['#FFE2A8', '#FFC36B', '#FFD98A', '#FFF2D2', '#FF8C5A', '#FF5C6A', '#7CF0C0', '#6AD8FF', '#FFC24D'];
const WRAP_COLS = ['#E8324A', '#12A7A6', '#FFC24D', '#FF5C8A', '#8A5CF0', '#3E7BFF', '#FF7A2E', '#58E0B0'];
const CANDY_COLS = ['#FF3D6E', '#22C7B8', '#FFB02E', '#B45CFF', '#3E9BFF', '#58E0B0', '#FF6FA8'];

/* ---------- 站点与作品：礼物盒里放的是真网页（works/ 目录下，双击打开即用） ---------- */
const STATIONS = [
  {
    anchor: [-50, 14, -106], title: '个人简历', en: 'PERSONAL RESUME', cat: '个人简历 · 网页',
    desc: '白梓涵的个人简历网页版：教育背景、校园实践与作品经历，一页看完。',
    tags: ['个人简历', '网页'], url: 'index01.html', accent: '#FF9A3C', accent2: '#FF4D8D'
  },
  {
    anchor: [8.7, 44, -65], title: '香农-韦弗传播模式 交互知识图解', en: 'SHANNON-WEAVER MODEL', cat: '知识图解 · 交互网页',
    desc: '一条讯息怎样从发送者走到接收者？用可以点、可以玩的图解，把编码、信道、噪声、解码这些环节讲清楚。',
    tags: ['传播学', '知识图解', '交互网页'], url: 'index02.html', accent: '#4FE3E8', accent2: '#7B5CFF'
  },
  {
    anchor: [12, 7.5, -214], title: '名著介绍', en: 'THE KITE RUNNER', cat: '名著介绍 · 视频网页',
    desc: '《追风筝的人》名著讲解：从时代背景、人物故事到现实意义，配 8 段 AI 生成画面与讲解视频，一只风筝牵起一条救赎之路。',
    tags: ['名著介绍', '追风筝的人', '讲解视频'], url: 'index03.html', accent: '#FF4D8D', accent2: '#FFD166'
  },
  {
    anchor: [6, 9, -330], title: '书籍介绍', en: 'BOOK DOSSIER', cat: '书籍介绍 · 3D 档案',
    desc: '四本书，两种观看方式：《人生海海》《你当像鸟飞往你的山》《茶花女》《追风筝的人》。可以平面纵向阅读，也可以进入图纸隧道，在低机位第一人称视角里连续驶过四个色段。',
    tags: ['书籍介绍', '3D', '书页档案'], url: 'index04.html', accent: '#52F0B4', accent2: '#4FE3E8'
  },
  {
    anchor: [-16, 6.5, -418], title: '喜鹊谋杀案PPT', en: 'MAGPIE MURDERS', cat: '喜鹊谋杀案PPT · 案卷式演示',
    desc: '一份喜鹊谋杀案风格的网页版 PPT：把「人设谋杀案」做成一册可翻阅的案卷，带着悬疑小说的氛围一页页推进。',
    tags: ['喜鹊谋杀案PPT', '演示网页', '悬疑'], url: 'index05.html', accent: '#FFD166', accent2: '#FF7A4D'
  }
];
STATIONS.forEach((s, i) => { s.i = i; });

/* ---------- 世界坐标 ---------- */
const TREE = { x: 0, z: -70, h: 98, r0: 34, trunk: 2.6 };
const VILLAGE = { z0: -168, z1: -244 };
const HOUSE = { x: 0, z: -488 };
function treeRadiusAt(y) { return TREE.r0 * Math.pow(Math.max(0, 1 - y / TREE.h), 0.85); }
/* 绕树螺旋：贴着树冠外缘飞行（枝条尖端会伸进航线，净空检查会自动让路） */
function helixPt(deg, y) {
  const r = treeRadiusAt(y) * 1.18 + 8;
  const t = deg * Math.PI / 180;
  return [TREE.x + Math.sin(t) * r, y, TREE.z + Math.cos(t) * r];
}

/* 飞行航线控制点：石板圣诞街 → 绕巨型圣诞树螺旋 → 大半径转弯/俯冲/爬升/360°回环 →
   糖果小镇结界拱门 → 糖果小镇 → 270°螺旋 → 极光雪原 → 姜饼屋
   站点间距刻意拉长：1→2、2→3、3→4 均显著加长，2→3 / 3→4 为过山车式立体路线 */
const PATH_PTS = [
  [10, 1.7, 46],
  [6, 3.2, 24],
  [-4, 6.5, 0],                 // 第 1 站
  [-30, 8, -16],
  [-56, 11, -44],
  [-64, 13, -78],
  [-50, 14, -106],
  helixPt(-150, 14), helixPt(-190, 20), helixPt(-230, 26),
  helixPt(-270, 32), helixPt(-310, 38), helixPt(-350, 44),   // 第 2 站附近
  helixPt(-390, 50), helixPt(-430, 56),
  [-44, 66, -46],
  [-16, 70, -26],
  [24, 62, -38],
  [48, 54, -58],                // 大半径压弯
  [66, 36, -90],                // 俯冲
  [66, 16, -126],
  [62, 12, -140],               // 俯冲改平，接一个贴着雪地的大半径左弯
  [48, 12, -152],
  [34, 12, -158],
  [21, 12, -161],
  [8, 12, -165],                // 大圆弧（半径约 35），把朝西的航向顺顺地拐成朝南
  [-2, 12, -172],
  [-8, 11.5, -182],
  [-10, 11, -193],              // 对准拱门法线，正面穿越
  [-10, 11, -198],              // 糖果小镇入口结界拱门
  [0, 9, -208],
  [12, 7.5, -214],              // 第 3 站
  [30, 7, -236],
  [40, 9, -268],
  [50, 10, -280],               // 进入 270° 大半径螺旋
  [50, 24, -304],
  [38, 40, -332],
  [10, 50, -344],
  [-18, 42, -332],
  [-30, 28, -304],
  [-18, 16, -276],
  [10, 10, -264],
  [10, 7, -296],                // 俯冲穿出螺旋
  [6, 9, -330],                 // 第 4 站
  [-12, 10, -354],
  [-28, 8.5, -388],
  [-16, 6.5, -418],             // 第 5 站
  [-6, 4.4, -440],
  [0, 3.3, -452]
];
/* 分区（按航线进度）：用于速度编排与场景生成。
   边界不写死数字，而是由航线上的标记点反算 —— 以后改航线时各分区会自动跟随 */
const ZONES = { gift: [0, 0], tree: [0, 0], dive: [0, 0], village: [0, 0], snow: [0, 0], house: [0, 1] };
const ZONE_MARK = {
  treeIn: [-56, 11, -44],      // 进入绕树大街
  treeOut: [-26, 56, -61],     // 离开树冠
  diveEnd: [-10, 11, -198],    // 结界拱门 / 石板街结束、进入糖果小镇
  villageEnd: [40, 9, -268],   // 离开小镇、进入雪原
  snowEnd: [-16, 6.5, -418]    // 雪原结束、接近姜饼屋
};
const ZP = { treeIn: 0, treeOut: 0, diveEnd: 0, villageEnd: 0, snowEnd: 0 };
let GATE_P = 0;                // 结界拱门所在进度（= ZP.diveEnd）

let CURVE = null, PATH_LEN = 1;
const _lut = [];
function buildPath() {
  CURVE = new THREE.CatmullRomCurve3(PATH_PTS.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  CURVE.arcLengthDivisions = 1200;
  PATH_LEN = CURVE.getLength();
  _lut.length = 0;
  for (let i = 0; i <= 1600; i++) _lut.push(CURVE.getPointAt(i / 1600));
  // 进度 = 离某个世界坐标最近的航线采样点
  const nearestP = pt => {
    let best = 0, bd = 1e12;
    for (let i = 0; i <= 1600; i++) {
      const q = _lut[i];
      const d = (q.x - pt[0]) ** 2 + (q.y - pt[1]) ** 2 + (q.z - pt[2]) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best / 1600;
  };
  STATIONS.forEach(st => { st.p = nearestP(st.anchor); });
  for (const k in ZONE_MARK) ZP[k] = nearestP(ZONE_MARK[k]);
  GATE_P = ZP.diveEnd;
  ZONES.gift = [0, ZP.treeIn]; ZONES.tree = [ZP.treeIn, ZP.treeOut]; ZONES.dive = [ZP.treeOut, GATE_P];
  ZONES.village = [ZP.diveEnd, ZP.villageEnd]; ZONES.snow = [ZP.villageEnd, ZP.snowEnd]; ZONES.house = [ZP.snowEnd, 1];
}
function trackPos(p) {
  p = clamp(p, 0, 1);
  const f = p * 1600;
  const i = Math.min(1599, Math.floor(f));
  const t = f - i, a = _lut[i], b = _lut[i + 1];
  return [lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)];
}
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vMul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function vNorm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

function frameAt(p) {
  p = clamp(p, 0, 1);
  const pos = trackPos(p);
  const a = trackPos(clamp(p - 0.003, 0, 1)), b = trackPos(clamp(p + 0.003, 0, 1));
  let fwd = vSub(b, a);
  if (Math.hypot(fwd[0], fwd[1], fwd[2]) < 1e-6) fwd = [0, 0, -1];
  fwd = vNorm(fwd);
  let right = vCross(fwd, [0, 1, 0]);
  if (Math.hypot(right[0], right[1], right[2]) < 1e-4) right = [1, 0, 0];
  right = vNorm(right);
  const up = vNorm(vCross(right, fwd));
  return { pos, fwd, right, up };
}
function at(p, lateral, height) {
  const f = frameAt(p);
  return [
    f.pos[0] + f.right[0] * lateral + f.up[0] * height,
    f.pos[1] + f.right[1] * lateral + f.up[1] * height,
    f.pos[2] + f.right[2] * lateral + f.up[2] * height
  ];
}
/* 曲率（每世界单位的转角，约等于 1/转弯半径）。
   采样跨度固定成 12.4 个世界单位，不随航线总长变化，改路线后弯道减速判定不会漂移 */
const CURV_SPAN = 12.4;
function curvatureAt(p) {
  const dp = Math.min(0.02, CURV_SPAN / Math.max(1, PATH_LEN));
  const f0 = frameAt(clamp(p - dp, 0, 1)), f1 = frameAt(clamp(p + dp, 0, 1));
  const fr = frameAt(p);
  const d = vSub(f1.fwd, f0.fwd);
  const den = 2 * dp * PATH_LEN;
  return den > 1e-6 ? vDot(d, fr.right) / den : 0;
}
function zoneAt(p) {
  for (const k in ZONES) if (p >= ZONES[k][0] && p <= ZONES[k][1]) return k;
  return 'house';
}

/* ---------- 地面高度（雪原起伏，其余为平地） ---------- */
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm2(x, y, oct) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < (oct || 4); i++) { s += a * vnoise(x * f, y * f); a *= 0.5; f *= 2.03; }
  return s;
}
function hillAmp(z) {
  return 3.8 * smoothstep(-236, -282, z) * (1 - smoothstep(-392, -432, z))
       + 0.5 * smoothstep(20, -20, z) * (1 - smoothstep(-40, -70, z));
}
function groundY(x, z) {
  const amp = hillAmp(z);
  if (amp <= 0.001) return 0;
  const n = fbm2(x * 0.021 + 3.1, z * 0.021 - 1.7, 3) - 0.5;
  const ridge = 0.35 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.038 + 0.4);
  return amp * (n * 1.9 + ridge);
}

/* ---------- 自动巡航速度（单位：进度/秒） ----------
   规则：转弯明显减速不晕车，直行与俯冲才提速，爬升收速 */
const CRUISE = 0.0204;          // 基准巡航速度（进度/秒）：按航线总长折算，保持每秒约 26 个世界单位
const V_MAX = 0.062;
const MANUAL_STEP = 0.0022;     // 手动点一下前进/后退约 3.4 个世界单位
const MANUAL_SPEED = 0.020;     // 手动移动时的温和速度上限
function autoSpeedAt(p) {
  let k = 1;
  const Z = ZP;
  const fr = frameAt(p);
  // 起点缓入、临近姜饼屋收速
  k *= 0.55 + 0.45 * smoothstep(0.0, 0.035, p);
  k *= 1 - 0.45 * smoothstep(0.92, 0.99, p);
  // 曲率已经是「每世界单位」：数值约为 1/弯道半径，越大弯越急
  const cw = Math.abs(curvatureAt(p));
  const slope = -fr.fwd[1];     // >0 俯冲，<0 爬升
  // 平直路段提速
  k += 0.34 * (1 - smoothstep(0.012, 0.022, cw)) * (1 - smoothstep(0.10, 0.30, Math.abs(slope)));
  // 俯冲加速（急弯里不叠加太快）
  k += 0.70 * smoothstep(0.08, 0.42, slope) * (1 - 0.45 * smoothstep(0.020, 0.040, cw));
  // 爬升：平缓路段把原来的收速放宽一些（稍快），还在转弯里的爬升保持原来的收速，弯道速度不变
  const climb = smoothstep(0.08, 0.40, -slope);
  const straight = 1 - smoothstep(0.014, 0.046, cw);
  k -= (0.34 - 0.20 * straight) * climb;
  // 绕树螺旋稳速
  k += 0.12 * smoothstep(Z.treeIn, Z.treeIn + 0.03, p) * (1 - smoothstep(Z.treeOut - 0.02, Z.treeOut + 0.02, p));
  // 雪原平直滑行轻快一点
  k += 0.12 * smoothstep(Z.villageEnd + 0.01, Z.villageEnd + 0.06, p) * (1 - smoothstep(Z.snowEnd - 0.06, Z.snowEnd, p));
  // 关键：转弯越急越慢，保证访客不晕
  k *= 1 - 0.64 * smoothstep(0.014, 0.046, cw);
  return CRUISE * clamp(k, 0.34, 1.60);
}

/* ---------- 状态 ---------- */
const START_P = 0.012;
const S = {
  started: false, mode: 'auto', paused: false,
  p: START_P, v: 0, tv: 0, stepTarget: START_P, push: 0, blendT: 0,
  lean: 0, leanVel: 0, leanHold: 0, holds: { up: 0, down: 0, left: 0, right: 0 },
  upHeld: false, holdT: 0, stepBounce: 0,
  bank: 0, spd: 0, camPhase: 0,
  waiting: null, signOpen: false, workOpen: null, ending: false,
  resolved: [false, false, false, false, false],
  visited: [null, null, null, null, null],
  boxState: ['idle', 'idle', 'idle', 'idle', 'idle'],
  boxHover: 0, boxHovering: false, boxScreen: null,
  boyAng: 0, boyAngVel: 0, boyFaceT: 0, boyWave: 0,
  boyHover: 0, boyHovering: false, boyScreen: null,
  burst: null, shake: 0, skipTaps: [],
  gateSide: false, gateFx: 0,
  pointer: { x: -9999, y: -9999 },
  muted: false, bgmVol: 0.55, hintUntil: 0
};

/* ---------- 音效（Web Audio 合成，零素材） ---------- */
const AudioFX = {
  ctx: null, master: null,
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) { this.ctx = null; }
  },
  ok() { return this.ctx && !S.muted; },
  tone(freq, dur, type, gain, slideTo, delay) {
    if (!this.ok()) return;
    const c = this.ctx, t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.06), t0 + Math.min(0.025, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.06);
  },
  noise(dur, gain, freq, delay) {
    if (!this.ok()) return;
    const c = this.ctx, t0 = c.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1200; f.Q.value = 0.9;
    const g = c.createGain(); g.gain.setValueAtTime(gain || 0.05, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0);
  },
  tick() { this.tone(560, 0.055, 'triangle', 0.035, 430); },
  click() { this.tone(1100, 0.045, 'square', 0.018, 900); },
  tickDown() { this.tone(360, 0.07, 'triangle', 0.035, 250); },
  /* 蒸汽机车和弦汽笛：3 根固定音管齐鸣，不滑音，仅尾音略下滑 + 气压渐强 + 排气噪声 */
  whistle(dur, delay) {
    if (!this.ok()) return;
    const c = this.ctx, t0 = c.currentTime + (delay || 0), D = dur || 0.82;
    const bus = c.createGain();
    bus.gain.setValueAtTime(0.0001, t0);
    bus.gain.linearRampToValueAtTime(1.0, t0 + 0.06);              // 0.06s 气压渐强
    bus.gain.setValueAtTime(0.96, t0 + D * 0.70);
    bus.gain.linearRampToValueAtTime(0.58, t0 + D * 0.94);
    bus.gain.exponentialRampToValueAtTime(0.0001, t0 + D + 0.14); // 尾段排气淡出
    const toneFilter = c.createBiquadFilter(); toneFilter.type = 'lowpass'; toneFilter.frequency.value = 2400; toneFilter.Q.value = 0.6;
    bus.connect(toneFilter); toneFilter.connect(this.master);

    const lfo = c.createOscillator(); lfo.frequency.setValueAtTime(5.4, t0);
    const lfoG = c.createGain(); lfoG.gain.setValueAtTime(0, t0);
    lfoG.gain.linearRampToValueAtTime(2.2, t0 + D * 0.72);         // 尾段轻微颤音
    lfo.connect(lfoG); lfo.start(t0); lfo.stop(t0 + D + 0.18);

    [349, 440, 523].forEach((f, idx) => {                         // F4 / A4 / C5 三音管和弦
      const layers = [['sine', 1, 0.052 - idx * 0.006], ['triangle', 2, 0.013], ['sawtooth', 1, 0.006]];
      layers.forEach(([type, mul, gain]) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f * mul, t0);
        o.frequency.setValueAtTime(f * mul, t0 + D * 0.74);
        o.frequency.linearRampToValueAtTime(f * mul * 0.968, t0 + D + 0.10); // 仅尾音略微下滑
        if (mul === 1) lfoG.connect(o.detune);
        g.gain.value = gain;
        o.connect(g); g.connect(bus);
        o.start(t0); o.stop(t0 + D + 0.18);
      });
    });
    // 带通蒸汽噪声：起音随气压上来，尾段排气更明显
    const len = Math.max(1, Math.floor(c.sampleRate * (D + 0.16)));
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1750; bp.Q.value = 0.85;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.linearRampToValueAtTime(0.020, t0 + 0.06);
    ng.gain.setValueAtTime(0.017, t0 + D * 0.72);
    ng.gain.linearRampToValueAtTime(0.032, t0 + D * 0.96);         // 排气声
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + D + 0.15);
    src.connect(bp); bp.connect(ng); ng.connect(this.master);
    src.start(t0); src.stop(t0 + D + 0.17);
  },
  /* 到站：短—短—长 */
  arrivalWhistle() {
    this.whistle(0.22, 0);
    this.whistle(0.22, 0.32);
    this.whistle(0.88, 0.64);
  },
  pop() {
    this.noise(0.2, 0.12, 900);
    this.tone(330, 0.22, 'sine', 0.08, 82);
    this.tone(880, 0.12, 'triangle', 0.03, 1320, 0.02);
  },
  chime() {
    this.tone(659, 0.5, 'sine', 0.055, null, 0);
    this.tone(880, 0.5, 'sine', 0.045, null, 0.09);
    this.tone(1318, 0.62, 'sine', 0.028, null, 0.18);
  },
  whoosh() { this.noise(0.9, 0.05, 500, 0); }
};

/* ---------- 背景音乐：audio/bgm.mp3（循环播放 + 平滑淡入淡出 + 汽笛闪避） ---------- */
const BGM_URL = 'audio/bgm.mp3';
const BGM = {
  el: null, cur: 0, failed: false, duckUntil: 0, duckMix: 1,
  init() {
    if (this.el) return true;
    if (this.failed) return false;
    try {
      const a = new Audio();
      a.src = BGM_URL;
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      a.addEventListener('error', () => { this.failed = true; });
      this.el = a;
      return true;
    } catch (e) { this.failed = true; this.el = null; return false; }
  },
  /* 开始 / 继续播放（需在用户点击后调用，避开浏览器自动播放限制） */
  play() {
    if (!this.init() || this.failed) return;
    if (!S.started || S.muted || S.paused || document.hidden) return;
    if (this.el.paused) {
      const p = this.el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  },
  pause() {
    if (this.el && !this.el.paused) { try { this.el.pause(); } catch (e) {} }
  },
  /* 闪避：汽笛响起时短暂压低背景音乐，让汽笛听清楚 */
  duck(sec) { this.duckUntil = Math.max(this.duckUntil, performance.now() + (sec || 1.5) * 1000); },
  /* 每帧平滑音量（用真实时间步长，暂停时也照常收声） */
  tick(dt) {
    if (!this.el) return;
    const d = Math.min(0.1, Math.max(0, dt));
    if (!(d > 0)) return;
    const on = S.started && !S.muted && !S.paused && !this.failed;
    const duckTarget = performance.now() < this.duckUntil ? 0.38 : 1;
    const dr = duckTarget < this.duckMix ? 10 : 1.6;
    this.duckMix += (duckTarget - this.duckMix) * (1 - Math.exp(-d * dr));
    const target = on ? clamp(S.bgmVol, 0, 1) * this.duckMix : 0;
    this.cur += (target - this.cur) * (1 - Math.exp(-d * 2.8));
    if (Math.abs(target - this.cur) < 0.001) this.cur = target;
    // 轻微曲线，小音量段更好调
    try { this.el.volume = clamp(Math.pow(this.cur, 1.35), 0, 1); } catch (e) {}
  }
};

/* ---------- DOM ---------- */
const $ = id => document.getElementById(id);
const DOM = {
  canvas: $('scene'), stage: $('stage'), hint: $('hint'),
  loader: $('loader'), loadFill: $('load-fill'), loadRider: $('load-rider'), loadPct: $('load-pct'),
  pauseBtn: $('pause-btn'), restartTopBtn: $('restart-top-btn'), githubBtn: $('github-btn'),
  modeAuto: $('mode-auto'), modeManual: $('mode-manual'),
  btnUp: $('btn-up'), btnDown: $('btn-down'), btnLeft: $('btn-left'), btnRight: $('btn-right'),
  soundBtn: $('sound-btn'), musicDock: $('music-dock'), musicVol: $('music-vol'), musicPct: $('music-pct'),
  rideIntro: $('ride-intro'), introClose: $('intro-close'),
  railProgress: $('rail-progress'), railDots: Array.from(document.querySelectorAll('.rail-dot')),
  boxLabels: $('box-labels'),
  startScreen: $('start-screen'), startAuto: $('start-auto'), startManual: $('start-manual'),
  signLayer: $('sign-layer'), signCat: $('sign-cat'), signTitle: $('sign-title'), signEn: $('sign-en'),
  signEnter: $('sign-enter'), signSkip: $('sign-skip'),
  workView: $('work-view'), workBadge: $('work-badge'), workTitle: $('work-title'), workEn: $('work-en'),
  workFrame: $('work-frame'), workLoading: $('work-loading'), workBlank: $('work-blank'), workBack: $('work-back'),
  ending: $('ending'), endList: $('end-list'), restart: $('restart')
};
