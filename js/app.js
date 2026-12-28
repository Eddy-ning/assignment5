/* =========================================================
 *  app.js — 状态机 / 站点流程 / 输入 / HUD / 三维渲染主循环
 *  （画面全部由 three.js 实时渲染：Hero + World + PostFX）
 * ========================================================= */
'use strict';

let hintTimer = 0;
function hint(text, ms) {
  DOM.hint.textContent = text;
  DOM.hint.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => DOM.hint.classList.remove('show'), ms || 2200);
}
function hideHint() {
  clearTimeout(hintTimer);
  DOM.hint.classList.remove('show');
}

/* ---------- 起点 → 第 1 站之间的乘车小指南 ---------- */
let introTimer = 0;
function showRideIntro() {
  if (!DOM.rideIntro) return;
  clearTimeout(introTimer);
  DOM.rideIntro.hidden = false;
  void DOM.rideIntro.offsetWidth;      // 先让浏览器认到 opacity:0，再加 show 触发淡入（同步执行，避免和到站收起打架）
  DOM.rideIntro.classList.add('show');
  introTimer = setTimeout(hideRideIntro, 14000);   // 最多停留 14 秒，到第 1 站也会自动收起
}
function hideRideIntro() {
  if (!DOM.rideIntro || DOM.rideIntro.hidden) return;
  clearTimeout(introTimer);
  DOM.rideIntro.classList.remove('show');
  setTimeout(() => { if (DOM.rideIntro && !DOM.rideIntro.classList.contains('show')) DOM.rideIntro.hidden = true; }, 500);
}

/* 顶部进度条：五个圆点按固定相对位置排布，小圆球在「起点 → 第 1 站 → … → 第 5 站 → 终点」之间分段插值。
   这样到第 i 站时小圆球正好落在第 i 个圆点上，在 2→3 站之间绝不会跑到第 4 个点去 */
const RAIL_DOT_F = [0.06, 0.28, 0.50, 0.72, 0.94];
function railFrac(p) {
  const n = STATIONS.length;
  if (n < 2) return clamp(p, 0, 1);
  const keysP = [0].concat(STATIONS.map(s => s.p)).concat([1]);
  const keysF = [0].concat(RAIL_DOT_F.slice(0, n)).concat([1]);
  for (let i = 0; i < keysP.length - 1; i++) {
    const a = keysP[i], b = keysP[i + 1];
    if (p <= b || i === keysP.length - 2) {
      const t = clamp((p - a) / Math.max(1e-6, b - a), 0, 1);
      return lerp(keysF[i], keysF[i + 1], t);
    }
  }
  return 1;
}
function blockers() {
  return !S.started || S.paused || S.signOpen || S.workOpen !== null || S.ending;
}

/* ================= 三维渲染：渲染器 / 相机 / 后期 ================= */
const R3D = { ok: false, renderer: null, post: null, scale: 1, w: 2, h: 2, cssW: 2, cssH: 2, msaa: 0 };
const camera = new THREE.PerspectiveCamera(38, 1, 0.3, 1500);
const camState = { p: START_P, lookP: START_P, roll: 0, init: false };
const heroPos = new THREE.Vector3();
const _pos = new THREE.Vector3(), _tgt = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/* 让浏览器先画一帧加载动画，再进行下一步构建 */
const nextPaint = () => new Promise(r => setTimeout(r, 40));
let loadNow = 0, loadTarget = 0, loadLast = performance.now();
function setLoadTarget(v) { loadTarget = Math.max(loadTarget, clamp(v, 0, 1)); }
function loadTick(now) {
  const dt = Math.min(0.5, Math.max(0.016, (now - loadLast) / 1000));
  loadLast = now;
  loadNow += (loadTarget - loadNow) * (1 - Math.exp(-dt * 9));
  if (loadTarget >= 1 && 1 - loadNow < 0.004) loadNow = 1;
  DOM.loader.style.setProperty('--lp', loadNow.toFixed(4));
  DOM.loadPct.textContent = Math.round(loadNow * 100) + '%';
  if (loadNow < 0.999 || loadTarget < 1) requestAnimationFrame(loadTick);
}
function finishLoader() {
  setLoadTarget(1);
  const wait = () => {
    if (loadNow >= 0.999) {
      DOM.loader.classList.add('done');
      DOM.loader.style.pointerEvents = 'none';
      setTimeout(() => { DOM.loader.hidden = true; }, 600);
    } else setTimeout(wait, 40);
  };
  wait();
}

async function init3D() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: DOM.canvas, antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'high-performance'
    });
  } catch (e) { return false; }
  const gl = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) return false;

  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // 色彩与色调映射都在后期里做
  renderer.transmissionResolutionScale = 0.6;               // 折射（糖果 / 水晶球）用半分辨率，省一半开销
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x05061a, 1);

  // 画质档位：核显 / 低端显卡自动降档
  let gpu = '';
  try { const e = gl.getExtension('WEBGL_debug_renderer_info'); if (e) gpu = String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL) || ''); } catch (e) {}
  const weak = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  R3D.msaa = weak ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
  R3D.scale = weak ? 0.6 : (mobile ? 0.8 : 1);

  setLoadTarget(0.12); await nextPaint();
  buildPath();
  setLoadTarget(0.24); await nextPaint();
  buildTextures();
  setLoadTarget(0.46); await nextPaint();
  Hero.build();
  setLoadTarget(0.62); await nextPaint();
  World.build(renderer);
  World.scene.add(Hero.root);
  setLoadTarget(0.88); await nextPaint();

  R3D.renderer = renderer;
  R3D.post = new PostFX(renderer, { msaa: R3D.msaa });
  R3D.ok = true;
  setLoadTarget(0.96);

  DOM.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); hint('图形环境暂时丢失，正在恢复…', 4000); }, false);
  DOM.canvas.addEventListener('webglcontextrestored', () => { location.reload(); }, false);
  return true;
}

function baseFov() {
  const a = camera.aspect;
  if (a >= 1.45) return 38;                                   // 35mm 电影镜头的自然视角
  const hMin = 46 * Math.PI / 180;                            // 竖屏 / 窄屏：保证水平视野
  return Math.min(70, Math.max(38, 2 * Math.atan(Math.tan(hMin / 2) / a) * 180 / Math.PI));
}

function resize() {
  const cssW = Math.max(1, DOM.canvas.clientWidth || window.innerWidth);
  const cssH = Math.max(1, DOM.canvas.clientHeight || window.innerHeight);
  R3D.cssW = cssW; R3D.cssH = cssH;
  camera.aspect = cssW / cssH;
  if (!R3D.ok) return;
  const s = Math.min(window.devicePixelRatio || 1, 2) * R3D.scale;
  const w = Math.max(16, Math.round(cssW * s)), h = Math.max(16, Math.round(cssH * s));
  if (w === R3D.w && h === R3D.h) return;
  R3D.w = w; R3D.h = h;
  R3D.renderer.setSize(w, h, false);
  R3D.post.setSize(w, h);
}

/* ---------- 镜头：紧跟车后、与姜饼人齐平、正对姜饼人 ---------- */
/* 镜头姿态（纯函数）：给定镜头进度与主角进度，算出机位与注视点 */
function computeCamPose(pc, ph, spd, idle, lean, t, pos, tgt) {
  const fc = frameAt(pc), fh = frameAt(ph);
  // 绕树段：略微退向树冠外侧，避免树冠贴脸，但不拉远机位
  const treeW = smoothstep(ZP.treeIn - 0.01, ZP.treeIn + 0.05, ph) * (1 - smoothstep(ZP.treeOut - 0.04, ZP.treeOut + 0.02, ph));
  const ox = fc.pos[0] - TREE.x, oz = fc.pos[2] - TREE.z, ol = Math.hypot(ox, oz) || 1;
  const outX = ox / ol, outZ = oz / ol, outD = 3.6 * treeW;
  const back = (8.5 + 0.8 * spd - idle * 0.5) * (1 - 0.06 * treeW);
  const low = 2.45 + 0.04 * Math.sin(t * 0.5) + idle * 0.12;   // 与姜饼人齐平、略高于头顶，能看向前路
  const side = 0.10 + lean * 0.12 + idle * Math.sin(t * 0.22) * 0.15;

  pos.set(
    fc.pos[0] - fc.fwd[0] * back + fc.up[0] * low + fc.right[0] * side + outX * outD,
    fc.pos[1] - fc.fwd[1] * back + fc.up[1] * low + fc.right[1] * side,
    fc.pos[2] - fc.fwd[2] * back + fc.up[2] * low + fc.right[2] * side + outZ * outD
  );
  const gy = groundY(pos.x, pos.z) + 0.9;
  if (pos.y < gy) pos.y = gy;

  // 注视点居中对齐姜饼人、略向前看，前路清楚、不低头盯轨道
  const la = 1.6;
  tgt.set(
    fh.pos[0] + fh.fwd[0] * la + fh.up[0] * 1.90,
    fh.pos[1] + fh.fwd[1] * la + fh.up[1] * 1.90,
    fh.pos[2] + fh.fwd[2] * la + fh.up[2] * 1.90
  );
  return treeW;
}
/* 供场景摆放使用：停在某个进度时镜头会看到什么 */
function camPoseAt(p, pos, tgt) { return computeCamPose(p, p, 0, 0, 0, 0, pos, tgt); }

function updateCamera(t, dt) {
  // 贴身跟拍：跟得紧、不大幅甩尾，画面稳定、前路清楚
  const lag = 1 - Math.exp(-dt * 5.2);
  camState.p += (S.p - camState.p) * lag;
  if (Math.abs(S.p - camState.p) > 0.005) camState.p = S.p - Math.sign(S.p - camState.p) * 0.005;
  camState.lookP += (S.p - camState.lookP) * (1 - Math.exp(-dt * 5.8));
  if (Math.abs(S.p - camState.lookP) > 0.006) camState.lookP = S.p - Math.sign(S.p - camState.lookP) * 0.006;

  computeCamPose(camState.p, camState.lookP, S.spd, S.started ? 0 : 1, S.lean, t, _pos, _tgt);

  // S.shake 已关闭；保留极轻微的手持呼吸感
  if (!RM) {
    const a = S.shake * 0.008;
    _pos.x += Math.sin(t * 61.0) * a;
    _pos.y += Math.sin(t * 47.0 + 1.3) * a;
    _pos.z += Math.sin(t * 53.0 + 2.1) * a;
  }

  const rollT = RM ? 0 : clamp(-S.bank * 0.20 + S.lean * -0.015, -0.045, 0.045);
  camState.roll += (rollT - camState.roll) * (1 - Math.exp(-dt * 2.6));

  camera.position.copy(_pos);
  camera.up.copy(UP);
  if (Math.abs(camState.roll) > 1e-4) {
    _v.subVectors(_tgt, _pos).normalize();
    _v2.crossVectors(_v, UP).normalize();
    camera.up.copy(UP).multiplyScalar(Math.cos(camState.roll)).addScaledVector(_v2, Math.sin(camState.roll));
  }
  camera.lookAt(_tgt);
  camera.fov = baseFov() + 2 * S.spd;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  camState.init = true;
}

/* ---------- 后期参数：景深对焦主角、体积光朝向金色天光 ---------- */
function updatePost(t) {
  const P = R3D.post.P;
  P.focus = Math.max(2, camera.position.distanceTo(heroPos));
  P.maxR = clamp(5.2 * R3D.h / 900, 2.5, 9);
  P.aperture = 0.72;
  P.shutter = RM ? 0 : 0.5;
  P.exposure = 0.96;
  P.bloom = 0.42;
  P.saturation = 1.12;
  P.vignette = 0.32;
  camera.getWorldDirection(_v2);
  const facing = _v2.dot(World.sunDir);
  _v.copy(camera.position).addScaledVector(World.sunDir, 900).project(camera);
  P.lightUv.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
  const inTree = smoothstep(ZP.treeIn - 0.02, ZP.treeIn + 0.03, S.p) * (1 - smoothstep(ZP.treeOut - 0.01, ZP.treeOut + 0.06, S.p));
  P.godI = smoothstep(0.12, 0.7, facing) * (0.16 + 0.34 * inTree);
  const F = R3D.post.mFinal.uniforms;
  F.uGateFx.value = S.gateFx;
  F.uAspect.value = R3D.cssW / Math.max(1, R3D.cssH);
  if (World.gate && S.gateFx > 0.001) {
    _v.copy(World.gate.pos).project(camera);
    F.uGateUv.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
  }
}

/* ---------- 屏幕拾取：礼物盒 / 姜饼人 ---------- */
function focalPx() { return R3D.cssH / (2 * Math.tan(camera.fov * Math.PI / 360)); }
function toScreen(v3, out) {
  _v.copy(v3).project(camera);
  out.x = (_v.x * 0.5 + 0.5) * R3D.cssW;
  out.y = (-_v.y * 0.5 + 0.5) * R3D.cssH;
  out.z = _v.z;
  return out;
}
const _scr = { x: 0, y: 0, z: 0 };
function updatePicking() {
  // 礼物盒
  S.boxScreen = null; S.boxHovering = false;
  if (S.waiting !== null && S.boxState[S.waiting] === 'idle') {
    const bx = World.boxes[S.waiting];
    if (bx && bx.g.visible) {
      toScreen(bx.g.position, _scr);
      if (_scr.z < 1) {
        const dist = camera.position.distanceTo(bx.g.position);
        const r = 1.25 * focalPx() / Math.max(dist, 0.5);
        S.boxScreen = { x: _scr.x, y: _scr.y, r: r };
        const dx = S.pointer.x - _scr.x, dy = S.pointer.y - _scr.y;
        S.boxHovering = dx * dx + dy * dy <= r * r;
      }
    }
  }
  // 姜饼人
  S.boyScreen = null;
  const hm = Hero.headMark();
  if (hm) {
    hm.getWorldPosition(_v2);
    toScreen(_v2, _scr);
    if (_scr.z < 1) {
      const dist = camera.position.distanceTo(_v2);
      const k = focalPx() / Math.max(dist, 0.5);
      S.boyScreen = { x: _scr.x, y: _scr.y + 0.25 * k, rx: 1.05 * k, ry: 1.35 * k };
    }
  }
}

/* ---------- 礼物盒上的名字牌：把盒顶位置投到屏幕上，文字始终清晰可读 ---------- */
const boxLabelEls = [];
const _lblV = new THREE.Vector3();
function buildBoxLabels() {
  if (!DOM.boxLabels) return;
  DOM.boxLabels.innerHTML = '';
  boxLabelEls.length = 0;
  STATIONS.forEach(st => {
    const el = document.createElement('div');
    el.className = 'box-label';
    el.textContent = st.title;
    DOM.boxLabels.appendChild(el);
    el._w = el.offsetWidth || 96;          // 基准字号 13px 时的宽度，后面按字号等比缩放
    boxLabelEls.push(el);
  });
}
function updateBoxLabels() {
  if (!boxLabelEls.length) return;
  const hideAll = !R3D.ok || S.workOpen !== null || S.ending || S.signOpen;
  const maxFs = R3D.cssW < 760 ? 15 : 19;
  for (let i = 0; i < boxLabelEls.length; i++) {
    const el = boxLabelEls[i], bx = World.boxes && World.boxes[i];
    if (hideAll || !bx || !bx.g.visible || bx.state !== 'idle') { el.classList.remove('show', 'current'); continue; }
    const dist = camera.position.distanceTo(bx.g.position);
    if (dist > 32) { el.classList.remove('show', 'current'); continue; }   // 远处的礼物盒不显示名牌，免得串到别的站
    _lblV.set(bx.g.position.x, bx.g.position.y + 1.55, bx.g.position.z);
    _scr.z = 0; toScreen(_lblV, _scr);
    if (_scr.z >= 1 || _scr.x < -80 || _scr.x > R3D.cssW + 80 || _scr.y < -20 || _scr.y > R3D.cssH + 60) {
      el.classList.remove('show', 'current'); continue;
    }
    const fs = clamp(focalPx() * 0.42 / Math.max(dist, 1), 11, maxFs);
    const w = el._w * fs / 13;             // 当前字号下的大致宽度，用来避免名牌跑出屏幕
    const x = clamp(_scr.x, Math.min(w / 2 + 8, R3D.cssW / 2), Math.max(R3D.cssW - w / 2 - 8, R3D.cssW / 2));
    el.style.fontSize = fs.toFixed(1) + 'px';
    el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + _scr.y.toFixed(1) + 'px) translate(-50%,-100%)';
    el.classList.add('show');
    el.classList.toggle('current', S.waiting === i);
  }
}

/* ---------- 车尾星屑 ---------- */
let trailAcc = 0;
function emitTrail(dt) {
  const sp = clamp(Math.abs(S.v) / 0.025, 0, 1);
  trailAcc += dt * (16 + 74 * sp);
  const n = Math.floor(trailAcc); trailAcc -= n;
  if (n <= 0) return;
  for (let i = 0; i < Hero.exhausts.length; i++) {
    Hero.exhausts[i].getWorldPosition(_v);
    for (let k = 0; k < n; k++) {
      World.emit(World.trailPts, _v,
        { x: (Math.random() - 0.5) * 1.6, y: 0.3 + Math.random() * 1.2, z: (Math.random() - 0.5) * 1.6 },
        Math.random() < 0.7 ? [2.8, 2.0, 0.9] : [1.0, 1.9, 2.6], 0.06 + Math.random() * 0.09, 0.45 + Math.random() * 0.6, 1.4);
    }
  }
}

/* ---------- 自适应画质：帧率不足时自动降低渲染分辨率 ---------- */
const perf = { acc: 0, n: 0, cool: 3 };
function adaptQuality(rawDt) {
  if (document.hidden || !R3D.ok) return;
  perf.acc += rawDt; perf.n++;
  if (perf.n < 45) return;
  const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
  if (perf.cool > 0) { perf.cool--; return; }
  if (avg > 0.030 && R3D.scale > 0.55) {
    R3D.scale = Math.max(0.55, R3D.scale * 0.85);
    perf.cool = 2;
    resize();
  }
}

/* ---------- 模式 ---------- */
function setMode(mode, silent) {
  if (S.mode === mode) return;
  S.mode = mode;
  if (mode === 'auto') {
    // 手→自：位置不回弹、速度平滑接续（指数收敛 + 0.9s 缓入）
    S.blendT = 0.9; S.tv = 0; S.upHeld = false;
    if (!silent && S.started) hint('自动巡航已接管 · 位置与速度平滑接续，按编排前进', 2400);
  } else {
    // 自→手：立刻停稳，之后只按点击一步一步走
    S.tv = 0; S.stepTarget = S.p;
    if (!silent && S.started) hint('手动驾驶 · 点一下 ↑ 走一小步，连点持续向前，←→ 压弯', 2600);
  }
  if (!silent) AudioFX.click();
  updateHud();
}

function updateHud() {
  DOM.modeAuto.setAttribute('aria-pressed', S.mode === 'auto' ? 'true' : 'false');
  DOM.modeManual.setAttribute('aria-pressed', S.mode === 'manual' ? 'true' : 'false');
  DOM.railDots.forEach((d, i) => {
    let cls = 'rail-dot';
    if (S.waiting === i) cls += ' current';
    if (S.visited[i] === 'enter') cls += ' done';
    else if (S.visited[i] === 'skip') cls += ' skipped';
    d.className = cls;
    d.title = (i + 1) + '. ' + STATIONS[i].title + (S.visited[i] === 'enter' ? '（已看）' : S.visited[i] === 'skip' ? '（已跳过）' : '');
  });
  syncMusicUi();
}

/* 左侧背景音乐控制条的显示状态（喇叭图标 / 滑块 / 百分比） */
function syncMusicUi() {
  const on = !S.muted;
  DOM.soundBtn.classList.toggle('muted', !on);
  DOM.soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  DOM.soundBtn.setAttribute('aria-label', '背景音乐开关：' + (on ? '已开启' : '已关闭'));
  DOM.soundBtn.title = on ? '背景音乐：开（点击关闭）' : '背景音乐：关（点击打开）';
  const pct = Math.round(clamp(S.bgmVol, 0, 1) * 100);
  DOM.musicVol.value = String(pct);
  DOM.musicVol.style.setProperty('--v', pct + '%');
  DOM.musicPct.textContent = pct + '%';
  DOM.musicDock.classList.toggle('is-muted', !on);
}

/* ================= 站点流程 ================= */
function hideBox(i) { const b = World.boxes[i]; if (b) { b.state = 'gone'; b.g.visible = false; } }
function restoreBox(i) {
  const b = World.boxes[i]; if (!b) return;
  b.state = 'idle'; b.t = 0; b.g.visible = true;
  b.lid.position.set(0, 0.6, 0); b.lid.rotation.set(0, 0, 0); b.lid.scale.setScalar(1); b.body.scale.setScalar(1);
}

function arrive(st) {
  if (S.waiting === st.i) return;
  S.waiting = st.i;
  S.p = st.p; S.v = 0; S.tv = 0; S.stepTarget = st.p; S.push = 0; S.skipTaps = [];
  S.upHeld = false; S.leanHold = 0;
  if (st.i === 0) hideRideIntro();
  BGM.duck(2.6);                       // 到站汽笛响起时，背景音乐先让一让
  AudioFX.arrivalWhistle();
  S.shake = 0;
  updateHud();
  hint('呜——第 ' + (st.i + 1) + ' 站到啦！点击前方的礼物盒，打开「' + STATIONS[st.i].title + '」', 3400);
}

function resolveStation(i, how) {
  S.resolved[i] = true;
  S.visited[i] = how;
  S.boxState[i] = 'gone';
  hideBox(i);
  S.waiting = null;
  S.skipTaps = [];
  S.boxHover = 0;
  if (S.mode === 'auto') { S.v = Math.max(S.v, 0.012); S.blendT = 0.55; }
  else { S.tv = 0; S.stepTarget = S.p; }
  updateHud();
}

function openSign(i) {
  const st = STATIONS[i];
  S.signOpen = true; S.workOpen = null;
  hideHint();
  releaseAllHolds();
  DOM.signCat.textContent = '第 ' + (i + 1) + ' 站 · ' + st.cat.split(' · ')[0];
  // 标题里有空格且较长（如「香农-韦弗传播模式 交互知识图解」）时，在空格处分成两行，避免从词中间生硬断开
  DOM.signTitle.innerHTML = '';
  const parts = st.title.split(/\s+/).filter(Boolean);
  parts.forEach((part, k) => {
    if (k) DOM.signTitle.appendChild(document.createElement('br'));
    DOM.signTitle.appendChild(document.createTextNode(part));
  });
  DOM.signEn.textContent = st.en;
  DOM.signLayer.querySelector('.placard').style.setProperty('--accent', st.accent);
  DOM.signLayer.hidden = false;
  DOM.signLayer.classList.remove('in');
  void DOM.signLayer.offsetWidth;
  DOM.signLayer.classList.add('in');
  AudioFX.chime();
  setTimeout(() => { if (S.signOpen) DOM.signEnter.focus({ preventScroll: true }); }, 80);
}
function closeSign() {
  if (!S.signOpen) return;
  S.signOpen = false;
  DOM.signLayer.classList.remove('in');
  DOM.signLayer.hidden = true;
  if (document.activeElement && DOM.signLayer.contains(document.activeElement)) document.activeElement.blur();
}

/* 打开礼物盒里的网页：全屏 iframe 直接显示该站的网页（works/ 目录） */
let workLoadTimer = 0;
function openWork(i) {
  const st = STATIONS[i];
  S.workOpen = i;
  hideHint();
  DOM.workBadge.textContent = '第 ' + (i + 1) + ' 站 · 已抵达';
  DOM.workTitle.textContent = st.title;
  DOM.workEn.textContent = st.en;
  DOM.workLoading.hidden = false;
  DOM.workFrame.src = st.url;
  DOM.workView.hidden = false;
  clearTimeout(workLoadTimer);
  // 兜底：万一某台电脑上 load 事件没触发，8 秒后也收起「正在打开」的遮罩
  workLoadTimer = setTimeout(() => { DOM.workLoading.hidden = true; }, 8000);
  setTimeout(() => { if (S.workOpen !== null) DOM.workBack.focus({ preventScroll: true }); }, 80);
}
function closeWork() {
  if (S.workOpen === null) return;
  S.workOpen = null;
  clearTimeout(workLoadTimer);
  DOM.workView.hidden = true;
  DOM.workFrame.src = 'about:blank';   // 清空网页：停掉里面的视频 / 声音 / 3D，不干扰回到航线后的背景音乐
  DOM.workLoading.hidden = true;
  if (S.mode === 'auto') { S.blendT = 0.6; S.v = Math.max(S.v, 0.01); }
  else { S.tv = 0; S.stepTarget = S.p; }
  hint(S.mode === 'auto' ? '回到航线，自动巡航继续出发～' : '回到航线，点 ↑ 走一小步继续出发～', 2200);
  AudioFX.click();
}

function triggerEnding() {
  if (S.ending) return;
  S.ending = true;
  S.p = 1; S.v = 0; S.tv = 0; S.stepTarget = 1; S.push = 0;
  hideHint();
  releaseAllHolds();
  // 先让姜饼屋在眼前亮一会儿，再浮现终点卡片
  setTimeout(() => {
    if (!S.ending) return;
    DOM.endList.innerHTML = '';
    STATIONS.forEach((st, i) => {
      const sp = document.createElement('span');
      if (S.visited[i] === 'enter') { sp.className = 'seen'; sp.textContent = '已看 · ' + st.title; }
      else { sp.textContent = '路过 · ' + st.title; }
      DOM.endList.appendChild(sp);
    });
    DOM.ending.hidden = false;
    AudioFX.chime();
    setTimeout(() => { if (S.ending) DOM.restart.focus({ preventScroll: true }); }, 100);
  }, 1500);
}

function resetJourney() {
  S.p = START_P; S.v = 0; S.tv = 0; S.stepTarget = START_P; S.push = 0; S.blendT = 0;
  S.paused = false; setPauseUi(false);
  S.waiting = null; S.signOpen = false; S.workOpen = null; S.ending = false;
  S.resolved = [false, false, false, false, false];
  S.visited = [null, null, null, null, null];
  S.boxState = ['idle', 'idle', 'idle', 'idle', 'idle'];
  S.burst = null; S.shake = 0; S.stepBounce = 0; S.skipTaps = []; S.boxHover = 0;
  S.gateSide = false; S.gateFx = 0; World.resetGate();
  S.lean = 0; S.leanVel = 0; S.leanHold = 0;
  S.boyAng = 0; S.boyAngVel = 0; S.boyFaceT = 0; S.boyWave = 0; S.boyHover = 0;
  World.resetBoxes();
  camState.p = START_P; camState.lookP = START_P;
  DOM.ending.hidden = true; DOM.workView.hidden = true; DOM.signLayer.hidden = true; DOM.signLayer.classList.remove('in');
  clearTimeout(workLoadTimer);
  DOM.workFrame.src = 'about:blank'; DOM.workLoading.hidden = true;
  updateHud();
  BGM.play();                          // 暂停中重开时把音乐一起唤回来
  if (S.started) showRideIntro();      // 从头再出发，乘车小指南重新出现
}

function setPauseUi(paused) {
  if (DOM.pauseBtn) {
    DOM.pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    const ico = DOM.pauseBtn.querySelector('.ico'), lbl = DOM.pauseBtn.querySelector('.lbl');
    if (ico) ico.textContent = paused ? '▶' : '⏸';
    if (lbl) lbl.textContent = paused ? '继续' : '暂停';
    DOM.pauseBtn.title = paused ? '继续旅程' : '暂停旅程';
  }
}
function togglePause() {
  if (!S.started || S.ending) return;
  S.paused = !S.paused;
  setPauseUi(S.paused);
  if (S.paused) BGM.pause(); else BGM.play();
  AudioFX.click();
  if (S.paused) hint('已暂停 · 点右上角「继续」回到旅程', 2200);
  else hint('继续出发～', 1400);
}
function restartFromTop() {
  AudioFX.click();
  resetJourney();
  if (S.mode === 'auto') { S.v = 0.02; S.blendT = 0.4; }
  hint('重新发车！再逛一遍圣诞之行～', 2000);
}

function startJourney(mode) {
  if (!R3D.ok) return;
  AudioFX.ensure();
  S.started = true;
  S.paused = false; setPauseUi(false);
  S.mode = mode;
  DOM.startScreen.classList.add('is-hidden');
  setTimeout(() => { DOM.startScreen.hidden = true; }, 540);
  updateHud();
  if (mode === 'auto') {
    S.v = 0.02; S.blendT = 0.5;
    hint('自动巡航发车！到站会自己停下，记得点击礼物盒打开作品', 3200);
  } else {
    S.v = 0; S.tv = 0;
    hint('手动驾驶出发：点一下 ↑ 走一小步，连点持续向前；到站连点 ↑ 三次可跳过', 3600);
  }
  S.gateSide = S.p >= GATE_P; S.gateFx = 0; World.resetGate();
  BGM.duck(1.0);                       // 发车汽笛时先压低音乐，随后淡入
  BGM.play();
  showRideIntro();                     // 起点到第 1 站之间展示功能简介
  AudioFX.whistle(0.34, 0);
}

/* ---------- 点击礼物盒 ---------- */
function clickBox() {
  const i = S.waiting;
  if (i === null || S.boxState[i] !== 'idle' || !S.boxScreen || S.signOpen) return;
  AudioFX.ensure();
  AudioFX.pop();
  S.shake = 0;
  S.boxState[i] = 'bursting';
  S.boxScreen = null;
  hideHint();
  releaseAllHolds();
  World.burstBox(i);
}

/* ---------- 点击姜饼人：回头招手 ---------- */
function boyHit(x, y) {
  const b = S.boyScreen;
  if (!b || x < -9000) return false;
  const dx = (x - b.x) / b.rx, dy = (y - b.y) / b.ry;
  return dx * dx + dy * dy <= 1;
}
function clickBoy() {
  AudioFX.ensure();
  S.boyFaceT = 4.8;
  if (S.boyAng < 0.6) {
    AudioFX.tone(520, 0.14, 'sine', 0.045, 760);
    AudioFX.tone(780, 0.2, 'triangle', 0.028, 1120, 0.09);
  } else {
    AudioFX.tick();
  }
}

/* ---------- 方向控制 ---------- */
const DPAD_BTN = { up: DOM.btnUp, down: DOM.btnDown, left: DOM.btnLeft, right: DOM.btnRight };
let lastAutoHint = 0, lastWheelHint = 0;

function releaseAllHolds() {
  ['up', 'down', 'left', 'right'].forEach(n => {
    S.holds[n] = 0;
    if (DPAD_BTN[n]) DPAD_BTN[n].classList.remove('active');
  });
  S.upHeld = false;
  S.leanHold = 0;
}
function setHold(name, on) {
  const h = S.holds;
  if (on) h[name] = Math.min(3, h[name] + 1); else h[name] = Math.max(0, h[name] - 1);
  const held = h[name] > 0;
  if (DPAD_BTN[name]) DPAD_BTN[name].classList.toggle('active', held);
  if (name === 'up') {
    if (held && !S.upHeld) { S.upHeld = true; S.holdT = 0; onUpPress(); }
    else if (!held && S.upHeld) S.upHeld = false;
  } else if (name === 'down') {
    if (held) onDownPress();
  } else {
    S.leanHold = clamp((h.right > 0 ? 1 : 0) - (h.left > 0 ? 1 : 0), -1, 1);
  }
}
function onUpPress() {
  if (blockers()) return;
  if (S.mode === 'manual') manualTapUp();
  else hintAutoThrottled();
}
function onDownPress() {
  if (blockers()) return;
  if (S.mode === 'manual') manualTapDown();
  else hintAutoThrottled();
}
function hintAutoThrottled() {
  const now = performance.now();
  if (now - lastAutoHint > 2800) {
    lastAutoHint = now;
    hint('自动巡航中 · 想亲自开就点「手动驾驶」，按 ←→ 也可以压弯', 2200);
  }
}
function manualTapUp() {
  if (S.waiting !== null) {
    if (S.boxState[S.waiting] === 'idle' && !S.signOpen) {
      const now = performance.now();
      S.skipTaps = S.skipTaps.filter(ts => now - ts < 1200);
      S.skipTaps.push(now);
      if (S.skipTaps.length >= 3) {
        S.skipTaps = [];
        skipByKeys(S.waiting);
      } else {
        hint('点礼物盒打开作品 · 连续快速点 ↑ ' + (3 - S.skipTaps.length) + ' 次可跳过本站', 1600);
        AudioFX.tick();
      }
    }
    return;
  }
  // 点一下只走一小步，连点/按住则目标不断累加，持续平稳向前
  S.stepTarget = clamp(Math.max(S.stepTarget, S.p) + MANUAL_STEP, START_P, 1);
  S.tv = 0;
  S.stepBounce = Math.min(46, S.stepBounce + 16);
  AudioFX.tick();
}
function manualTapDown() {
  if (S.waiting !== null) {
    hint('已到站：点礼物盒选择「进入」或「跳过」', 1800);
    return;
  }
  S.stepTarget = clamp(Math.min(S.stepTarget, S.p) - MANUAL_STEP, START_P, 1);
  S.tv = 0;
  S.stepBounce = Math.min(30, S.stepBounce + 8);
  AudioFX.tickDown();
}
function skipByKeys(i) {
  if (S.waiting !== i || S.boxState[i] !== 'idle' || S.signOpen) return;
  AudioFX.click();
  resolveStation(i, 'skip');
  hint('连点跳过本站——不展示作品，直接飞向下一站！', 2400);
}

/* ---------- 事件绑定 ---------- */
(function bindDpad() {
  Object.keys(DPAD_BTN).forEach(name => {
    const btn = DPAD_BTN[name];
    btn._held = false;
    const down = e => {
      e.preventDefault();
      if (btn._held) return;
      btn._held = true;
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      setHold(name, true);
    };
    const up = e => {
      if (!btn._held) return;
      btn._held = false;
      setHold(name, false);
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  });
})();

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
};
window.addEventListener('keydown', e => {
  if (e.code === 'Escape') { if (S.workOpen !== null) closeWork(); return; }
  if (e.code === 'Enter' || e.code === 'Space') return;
  const name = KEYMAP[e.code];
  if (!name) return;
  e.preventDefault();
  if (e.repeat) return;
  const ae = document.activeElement;
  if (ae && ae.tagName === 'BUTTON') ae.blur();
  setHold(name, true);
});
window.addEventListener('keyup', e => {
  const name = KEYMAP[e.code];
  if (!name) return;
  e.preventDefault();
  setHold(name, false);
});
window.addEventListener('blur', releaseAllHolds);

window.addEventListener('wheel', e => {
  if (blockers()) return;
  if (S.mode === 'auto') {
    S.push = clamp(S.push + (-e.deltaY) * 0.00005, -0.02, 0.05);
  } else {
    const now = performance.now();
    if (now - lastWheelHint > 3200) { lastWheelHint = now; hint('手动驾驶中：用方向键控制小车，滚轮不参与驾驶', 2000); }
  }
}, { passive: true });

DOM.canvas.addEventListener('pointermove', e => {
  const r = DOM.canvas.getBoundingClientRect();
  S.pointer.x = e.clientX - r.left;
  S.pointer.y = e.clientY - r.top;
});
DOM.canvas.addEventListener('pointerleave', () => { S.pointer.x = -9999; S.pointer.y = -9999; });
DOM.canvas.addEventListener('pointerdown', e => {
  const r = DOM.canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  S.pointer.x = x; S.pointer.y = y;
  if (blockers()) return;
  if (S.waiting !== null && S.boxState[S.waiting] === 'idle' && S.boxScreen) {
    const dx = x - S.boxScreen.x, dy = y - S.boxScreen.y;
    const rad = S.boxScreen.r * 0.98;
    if (dx * dx + dy * dy <= rad * rad) { clickBox(); return; }
  }
  if (boyHit(x, y)) clickBoy();
});

DOM.modeAuto.addEventListener('click', () => { if (S.started) setMode('auto'); });
DOM.modeManual.addEventListener('click', () => { if (S.started) setMode('manual'); });
DOM.soundBtn.addEventListener('click', () => {
  S.muted = !S.muted;
  AudioFX.ensure();
  updateHud();
  if (S.muted) BGM.pause();
  else { AudioFX.click(); BGM.play(); }
});
DOM.musicVol.addEventListener('input', () => {
  S.bgmVol = clamp((parseFloat(DOM.musicVol.value) || 0) / 100, 0, 1);
  syncMusicUi();
  if (S.bgmVol > 0) BGM.play();       // 拖动滑块时若尚未播放，顺手开始放
});
/* 滑块上的滚轮也能调音量（停在 HUD 上时不至于去滚页面） */
DOM.musicVol.addEventListener('wheel', e => {
  e.preventDefault();
  e.stopPropagation();               // 别让滚轮调音量时顺带触发驾驶加速
  const dir = e.deltaY < 0 ? 1 : -1;
  S.bgmVol = clamp(Math.round((S.bgmVol + dir * 0.05) * 100) / 100, 0, 1);
  syncMusicUi();
  if (S.bgmVol > 0) BGM.play();
}, { passive: false });
DOM.startAuto.addEventListener('click', () => startJourney('auto'));
DOM.startManual.addEventListener('click', () => startJourney('manual'));

DOM.signEnter.addEventListener('click', () => {
  const i = S.waiting;
  if (i === null || !S.signOpen) return;
  AudioFX.click();
  closeSign();
  resolveStation(i, 'enter');
  openWork(i);
});
DOM.signSkip.addEventListener('click', () => {
  const i = S.waiting;
  if (i === null || !S.signOpen) return;
  AudioFX.click();
  closeSign();
  resolveStation(i, 'skip');
  hint('好，这站略过——礼物盒已收起，继续出发！', 2400);
});
DOM.workBack.addEventListener('click', closeWork);
DOM.workBlank.addEventListener('click', () => {
  if (S.workOpen === null) return;
  AudioFX.click();
  window.open(STATIONS[S.workOpen].url, '_blank', 'noopener');
});
DOM.workFrame.addEventListener('load', () => {
  if (S.workOpen === null || DOM.workFrame.src === 'about:blank') return;
  clearTimeout(workLoadTimer);
  DOM.workLoading.hidden = true;
});
DOM.restart.addEventListener('click', () => {
  AudioFX.click();
  resetJourney();
  if (S.mode === 'auto') { S.v = 0.02; S.blendT = 0.4; }
  hint('重新发车！再逛一遍圣诞之行～', 2000);
});
DOM.pauseBtn.addEventListener('click', togglePause);
DOM.restartTopBtn.addEventListener('click', restartFromTop);
DOM.introClose.addEventListener('click', () => { AudioFX.click(); hideRideIntro(); });
DOM.githubBtn.addEventListener('click', () => {
  AudioFX.click();
  window.open(GITHUB_URL, '_blank', 'noopener,noreferrer');
  if (GITHUB_URL === 'https://github.com/') hint('把 js/core.js 里的 GITHUB_URL 换成你的仓库地址，按钮就会直接跳过去～', 3600);
});

/* ---------- 模拟更新 ---------- */
function nextStationAhead() {
  for (let i = 0; i < 5; i++) {
    if (!S.resolved[i] && STATIONS[i].p >= S.p - 1e-6) return { i, p: STATIONS[i].p };
  }
  return null;
}

function updateSim(dt, t) {
  // 压弯弹簧（手动/自动都可用）
  const lt = blockers() ? 0 : S.leanHold;
  S.leanVel += ((lt - S.lean) * 150 - S.leanVel * 17) * dt;
  S.lean += S.leanVel * dt;
  S.lean = clamp(S.lean, -1.15, 1.15);

  S.stepBounce *= Math.exp(-dt * 6.5);
  S.shake *= Math.exp(-dt * 5.2);
  if (S.shake < 0.04) S.shake = 0;

  if (S.started && !blockers()) {
    if (S.waiting === null) {
      if (S.mode === 'auto') {
        /* —— 自动巡航：位置连续、手→自平滑接续 —— */
        let target = autoSpeedAt(S.p);
        const st = nextStationAhead();
        if (st) {
          const dist = st.p - S.p;
          if (dist < 0.034) {
            const f = 0.16 + 0.84 * smoothstep(0, 0.034, dist);
            target = Math.min(target, target * f + Math.max(0, dist) * 0.45);
            if (dist < 0.0022) target = 0;
          }
        }
        target += S.push;
        S.push *= Math.exp(-dt * 1.6);
        const rate = S.blendT > 0 ? 1.7 : 3.4;
        if (S.blendT > 0) S.blendT -= dt;
        S.v += (target - S.v) * (1 - Math.exp(-dt * rate));
        let np = S.p + S.v * dt;
        if (st && np >= st.p - 0.0022) arrive(st);
        else if (np >= 1) { S.p = 1; S.v = 0; triggerEnding(); }
        else S.p = np;
      } else {
        /* —— 手动驾驶：点一下走一小步，到达目标立刻停稳，不点不自动走 —— */
        const diff = S.stepTarget - S.p;
        const wantV = clamp(diff * 7.5, -MANUAL_SPEED, MANUAL_SPEED);
        S.v += (wantV - S.v) * (1 - Math.exp(-dt * 14));
        let np = S.p + S.v * dt;
        const st = nextStationAhead();
        if (st && np >= st.p && diff > 0) { S.p = st.p; arrive(st); }
        else if (np >= 1) { S.p = 1; S.v = 0; S.tv = 0; S.stepTarget = 1; triggerEnding(); }
        else {
          if (np <= START_P) { np = START_P; S.v = 0; S.stepTarget = START_P; }
          // 后退越过已处理站点 → 礼物盒重置，可回访
          if (S.v < -0.0005) {
            for (let i = 0; i < 5; i++) {
              const sp = STATIONS[i].p;
              if (S.resolved[i] && S.boxState[i] === 'gone' && S.p >= sp - 0.001 && np < sp - 0.007) {
                S.resolved[i] = false; S.visited[i] = null; S.boxState[i] = 'idle';
                restoreBox(i);
                S.stepTarget = Math.min(S.stepTarget, np);   // 退回后别再自己往前飘
                updateHud();
                hint('退回第 ' + (i + 1) + ' 站了，礼物盒重新出现', 1800);
                break;
              }
            }
          }
          if ((diff > 0 && np >= S.stepTarget) || (diff < 0 && np <= S.stepTarget) || Math.abs(diff) < 0.00008) {
            np = S.stepTarget; S.v = 0;
          }
          S.p = np;
        }
      }
    } else {
      // 等待访客处理礼物盒：制动停稳，世界继续呼吸
      S.v *= Math.exp(-dt * 9);
      if (S.v < 0.0008) S.v = 0;
      S.push = 0;
    }
    // 手动按住 ↑ 自动连续小步前进
    if (S.mode === 'manual' && S.upHeld && S.waiting === null) {
      S.holdT += dt;
      if (S.holdT >= 0.16) { S.holdT = 0; manualTapUp(); }
    }
  } else {
    S.v *= Math.exp(-dt * 10);
    if (S.v < 0.001) S.v = 0;
    S.push = 0;
  }

  // 结界穿越检测：前进扩散涟漪，倒退则薄膜复原，可反复触发
  const nowSide = S.p >= GATE_P;
  if (nowSide !== S.gateSide) {
    S.gateSide = nowSide;
    if (nowSide) { S.gateFx = 1; World.triggerGate(); }
    else { S.gateFx = 0; World.resetGate(); }
  }
  if (S.gateFx > 0) S.gateFx = Math.max(0, S.gateFx - dt / 0.46);

  // 视觉量
  const spdRaw = clamp(Math.abs(S.v) / 0.025, 0, 1);
  S.spd += (spdRaw - S.spd) * (1 - Math.exp(-dt * 4.5));
  const curv = curvatureAt(S.p);   // 已经是「每世界单位」的曲率
  const bankTarget = clamp(curv * 5.5, -0.10, 0.10) * (0.4 + 0.6 * S.spd);
  S.bank += (bankTarget - S.bank) * (1 - Math.exp(-dt * 3.0));
  S.camPhase += dt * (1.5 + S.spd * 4.2 + Math.abs(S.v) * 4);
  const hoverTarget = (S.boxHovering && S.waiting !== null && S.boxState[S.waiting] === 'idle') ? 1 : 0;
  S.boxHover += (hoverTarget - S.boxHover) * (1 - Math.exp(-dt * 12));

  // 姜饼人转身（0=背对，π=面向镜头）与挥手
  if (S.boyFaceT > 0) S.boyFaceT = Math.max(0, S.boyFaceT - dt);
  const boyTarget = S.boyFaceT > 0 ? Math.PI : 0;
  S.boyAngVel += ((boyTarget - S.boyAng) * 120 - S.boyAngVel * 15) * dt;
  S.boyAng += S.boyAngVel * dt;
  if (S.boyAng < 0) { S.boyAng = 0; if (S.boyAngVel < 0) S.boyAngVel = 0; }
  if (S.boyAng > Math.PI) { S.boyAng = Math.PI; if (S.boyAngVel > 0) S.boyAngVel = 0; }
  const wantWave = S.boyFaceT > 0 && S.boyAng > Math.PI * 0.5 + 0.25;
  S.boyWave += ((wantWave ? 1 : 0) - S.boyWave) * (1 - Math.exp(-dt * 9));
  S.boyHover += ((S.boyHovering ? 1 : 0) - S.boyHover) * (1 - Math.exp(-dt * 12));
}

/* ---------- 渲染一帧 ---------- */
function renderAll(t, dt) {
  const fr = frameAt(S.p);
  heroPos.set(fr.pos[0], fr.pos[1], fr.pos[2]);
  Hero.update(t, dt, fr, {
    spd: S.spd, vWorld: S.v * PATH_LEN, bank: S.bank, lean: S.lean,
    boyAng: S.boyAng, boyWave: S.boyWave, pitch: -0.05 * S.spd
  });
  updateCamera(t, dt);
  World.update(t, dt, camera, heroPos, R3D.post);
  emitTrail(dt);
  updatePost(t);
  updatePicking();
  updateBoxLabels();
  R3D.post.render(World.scene, camera, World.pscene);
}

/* ---------- 主循环 ---------- */
let lastT = performance.now();
let tAbs = 0;
function frame(now) {
  let raw = (now - lastT) / 1000;
  lastT = now;
  if (!(raw > 0)) raw = 0.016;
  BGM.tick(raw);
  let dt = Math.min(raw, 0.05);
  if (document.hidden || S.paused) dt = 0;
  if (!S.paused) tAbs += dt;
  if (!S.paused) adaptQuality(raw);
  updateSim(dt, tAbs);
  renderAll(tAbs, dt);
  DOM.railProgress.style.setProperty('--p', railFrac(S.p).toFixed(4));
  S.boyHovering = !blockers() && boyHit(S.pointer.x, S.pointer.y);
  DOM.canvas.style.cursor = ((S.boxHovering && !blockers()) || S.boyHovering) ? 'pointer' : 'default';
  requestAnimationFrame(frame);
}

/* ---------- 启动 ---------- */
function fail3D() {
  DOM.startAuto.disabled = true; DOM.startManual.disabled = true;
  const foot = DOM.startScreen.querySelector('.start-foot');
  if (foot) foot.textContent = '这台设备的浏览器没有开启 WebGL 2，三维画面无法渲染。请换用最新版 Chrome / Edge，或在浏览器设置里打开「硬件加速」后刷新。';
  DOM.stage.classList.add('no-webgl');
}

async function boot() {
  BGM.init();                          // 加载页阶段就预载背景音乐，点「发车」时立刻能响
  buildBoxLabels();                    // 礼物盒名字牌（DOM 标签，随三维盒顶位置移动）
  DOM.railDots.forEach((d, i) => { if (RAIL_DOT_F[i] != null) d.style.setProperty('--f', RAIL_DOT_F[i]); });
  requestAnimationFrame(loadTick);
  await nextPaint();
  const ok = await init3D();
  if (!ok) { finishLoader(); fail3D(); return; }
  resize();
  updateHud();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    lastT = performance.now();
    if (document.hidden) BGM.pause();
    else if (S.started && !S.muted && !S.paused) BGM.play();
  });
  setTimeout(() => { try { DOM.startAuto.focus({ preventScroll: true }); } catch (e) {} }, 150);
  requestAnimationFrame(t => { lastT = t; requestAnimationFrame(frame); });
  finishLoader();
}
boot();
