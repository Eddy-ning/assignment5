/* =========================================================
 *  hero.js — 主角：Q 版姜饼人 + 青绿镶金玩具车
 *  材质：烘焙姜饼（细孔/碎屑）、厚糖霜、半透明糖果、毛绒围巾、烤漆车壳、金属金
 * ========================================================= */
'use strict';

const Hero = (function () {
  const M = {};
  const tailU = [];
  const root = new THREE.Group(); root.name = 'hero';
  const car = new THREE.Group(); root.add(car);
  const man = new THREE.Group(); man.position.set(0, 0.95, 0.32); car.add(man);
  const upper = new THREE.Group(); man.add(upper);
  const wheels = [], wings = [], ex = [];
  let armR = null, armL = null, headMark = null;
  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m = new THREE.Matrix4();

  /* 主角像素不参与相机运动模糊：alpha 通道写 0 作为遮罩 */
  function mask(mat) {
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = 0.0;');
    };
    mat.customProgramCacheKey = () => 'heroMask';
    return mat;
  }
  function candyMat(color, thick) {
    return mask(new THREE.MeshPhysicalMaterial({
      color: color, roughness: 0.08, metalness: 0, transmission: 1, thickness: thick || 0.32, ior: 1.46,
      attenuationColor: new THREE.Color(color), attenuationDistance: 0.28, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.25
    }));
  }
  function starShape(R, r, n) {
    const s = new THREE.Shape();
    for (let i = 0; i < n * 2; i++) {
      const a = i / (n * 2) * TAU + Math.PI / 2, rad = i % 2 ? r : R;
      if (i) s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); else s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    s.closePath(); return s;
  }
  function onEllipsoid(c, r, dir, lift) {
    const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
    const t = 1 / Math.sqrt((d.x / r[0]) ** 2 + (d.y / r[1]) ** 2 + (d.z / r[2]) ** 2);
    const p = d.clone().multiplyScalar(t);
    const n = new THREE.Vector3(p.x / (r[0] * r[0]), p.y / (r[1] * r[1]), p.z / (r[2] * r[2])).normalize();
    p.add(c).addScaledVector(n, lift || 0);
    return { p: [p.x, p.y, p.z], n: [n.x, n.y, n.z] };
  }

  function build() {
    Tex.gingerC.repeat.set(3, 2); Tex.gingerN.repeat.set(3, 2); Tex.gingerR.repeat.set(3, 2);
    Tex.knitC.repeat.set(2, 1); Tex.knitN.repeat.set(2, 1);

    M.ginger = mask(new THREE.MeshPhysicalMaterial({
      map: Tex.gingerC, normalMap: Tex.gingerN, roughnessMap: Tex.gingerR, roughness: 1, metalness: 0,
      normalScale: new THREE.Vector2(1.15, 1.15), sheen: 0.4, sheenRoughness: 0.85, sheenColor: new THREE.Color('#FFD0A0'), envMapIntensity: 0.5
    }));
    M.icing = mask(new THREE.MeshPhysicalMaterial({
      color: '#FFFDF6', roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.1, normalMap: Tex.icingN,
      normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 0.95
    }));
    M.choc = mask(new THREE.MeshPhysicalMaterial({ color: '#2A1208', roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.2 }));
    M.knit = mask(new THREE.MeshPhysicalMaterial({
      map: Tex.knitC, normalMap: Tex.knitN, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.96,
      sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#FFC0C0'), side: THREE.DoubleSide, envMapIntensity: 0.4
    }));
    M.teal = mask(new THREE.MeshPhysicalMaterial({ color: '#0C9DA6', roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3 }));
    M.gold = mask(new THREE.MeshStandardMaterial({ color: '#FFC24E', metalness: 1, roughness: 0.22, envMapIntensity: 1.6 }));
    M.tire = mask(new THREE.MeshStandardMaterial({ color: '#14141A', roughness: 0.7 }));
    M.seat = mask(new THREE.MeshPhysicalMaterial({ color: '#B51E38', roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color('#FF8FA0') }));
    M.lamp = mask(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.6, 1.3), fog: false }));
    M.tail = mask(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.32, 0.4), fog: false }));
    M.glass = new THREE.MeshPhysicalMaterial({
      color: '#D8F7FF', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.26, envMapIntensity: 1.8,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false
    });
    M.candyRed = candyMat('#FF2D4F', 0.3);
    M.candyGreen = candyMat('#2BE08A', 0.3);
    M.candyPink = candyMat('#FF7FAE', 0.22);

    /* ================= 玩具车 ================= */
    const b = new Batch();
    const sph = (w, h) => new THREE.SphereGeometry(0.5, w, h);
    // 青绿烤漆车壳
    b.add(M.teal, rbox(1.66, 0.62, 3.0, 0.24, 6), mat4([0, 0.64, 0]));
    b.add(M.teal, sph(26, 18), mat4([0, 0.9, -0.78], null, [1.52, 0.5, 1.55]));
    b.add(M.teal, sph(26, 18), mat4([0, 0.92, 1.02], null, [1.56, 0.56, 1.2]));
    [[0.86, -0.98], [-0.86, -0.98], [0.86, 0.98], [-0.86, 0.98]].forEach(f => b.add(M.teal, sph(18, 12), mat4([f[0], 0.66, f[1]], null, [0.52, 0.56, 1.12])));
    // 金属金饰
    const tor = (R, t, a, c) => new THREE.TorusGeometry(R, t, a || 10, c || 28);
    b.add(M.gold, tor(0.62, 0.06), mat4([0, 1.0, 0.18], [Math.PI / 2, 0, 0], [1, 1, 1.15]));
    b.add(M.gold, new THREE.CapsuleGeometry(0.075, 1.5, 6, 12), mat4([0, 0.42, -1.56], [0, 0, Math.PI / 2]));
    b.add(M.gold, new THREE.CapsuleGeometry(0.075, 1.5, 6, 12), mat4([0, 0.42, 1.56], [0, 0, Math.PI / 2]));
    [0.86, -0.86].forEach(x => b.add(M.gold, rbox(0.06, 0.08, 2.1, 0.025, 2), mat4([x, 0.66, 0])));
    [0.5, -0.5].forEach(x => b.add(M.gold, tor(0.165, 0.036, 8, 20), mat4([x, 0.74, -1.5])));
    b.add(M.gold, rbox(0.62, 0.2, 0.07, 0.03, 2), mat4([0, 0.6, -1.52]));
    b.add(M.gold, new THREE.ExtrudeGeometry(starShape(0.3, 0.13, 5), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }),
      mat4([0, 1.15, -0.95], [-Math.PI / 2, 0, 0]));
    b.add(M.gold, tor(0.2, 0.036, 8, 22), mat4([0, 1.14, -0.24], [-0.95, 0, 0]));
    b.add(M.gold, new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), mat4([0, 1.02, -0.36], [-0.95, 0, 0]));
    [0.38, -0.38].forEach(x => {
      b.add(M.gold, new THREE.CylinderGeometry(0.095, 0.075, 0.42, 14), mat4([x, 0.42, 1.6], [Math.PI / 2, 0, 0]));
      b.add(M.gold, sph(10, 8), mat4([x * 2.35, 0.42, 1.56], null, [0.2, 0.2, 0.2]));
    });
    b.add(M.seat, rbox(0.98, 0.52, 0.2, 0.09, 3), mat4([0, 1.14, 0.74]));
    b.flush(car);

    // 车轮（独立网格，转起来）
    const tireGeo = new THREE.TorusGeometry(0.3, 0.135, 12, 28); tireGeo.rotateY(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.17, 20); hubGeo.rotateZ(Math.PI / 2);
    [[0.95, -0.98], [-0.95, -0.98], [0.95, 0.98], [-0.95, 0.98]].forEach(w => {
      const g = new THREE.Group(); g.position.set(w[0], 0.42, w[1]);
      g.add(new THREE.Mesh(tireGeo, M.tire));
      const hb = new Batch();
      hb.add(M.gold, hubGeo);
      for (let k = 0; k < 3; k++) hb.add(M.gold, rbox(0.19, 0.07, 0.42, 0.02, 2), mat4([0, 0, 0], [k * Math.PI / 3, 0, 0]));
      hb.add(M.gold, sph(10, 8), mat4([w[0] > 0 ? 0.09 : -0.09, 0, 0], null, [0.16, 0.22, 0.22]));
      hb.flush(g);
      car.add(g); wheels.push(g);
    });
    // 金色小翅膀
    [1, -1].forEach(side => {
      const g = new THREE.Group(); g.position.set(side * 0.86, 0.98, 0.6);
      const wb = new Batch();
      [[0.92, 0.09, 0.34, 0.44, 0.0, 0.04, -0.25], [0.72, 0.08, 0.28, 0.38, 0.02, 0.27, -0.5], [0.52, 0.07, 0.22, 0.3, 0.03, 0.46, -0.75]].forEach(f => {
        wb.add(M.gold, sph(16, 10), mat4([side * f[3], f[4], f[5]], [0, side * f[6], 0], [f[0], f[1], f[2]]));
      });
      wb.flush(g); car.add(g); wings.push(g);
    });
    // 车灯
    [0.5, -0.5].forEach(x => {
      const l = new THREE.Mesh(sph(14, 10), M.lamp); l.position.set(x, 0.74, -1.46); l.scale.set(0.27, 0.27, 0.2); car.add(l);
      const t = new THREE.Mesh(sph(10, 8), M.tail); t.position.set(x * 1.12, 0.72, 1.5); t.scale.set(0.16, 0.16, 0.1); car.add(t);
    });
    // 挡风玻璃
    const ws = new THREE.Mesh(rbox(1.06, 0.36, 0.05, 0.02, 2), M.glass); ws.position.set(0, 1.2, -0.46); ws.rotation.x = -0.5; car.add(ws);
    // 车底暖光
    const gl = new THREE.PointLight(0xFFC878, 9, 9, 2); gl.position.set(0, 0.2, 0.2); car.add(gl);
    // 尾气口（喷金色星屑）
    [0.38, -0.38].forEach(x => { const o = new THREE.Object3D(); o.position.set(x, 0.42, 1.84); car.add(o); ex.push(o); });

    /* ================= 姜饼人 ================= */
    const HEAD = { c: new THREE.Vector3(0, 1.16, 0), r: [0.48, 0.456, 0.422] };
    const TORSO = { c: new THREE.Vector3(0, 0.44, 0), r: [0.42, 0.47, 0.353] };
    // 腿（不随上身转动）
    const lb = new Batch();
    [0.17, -0.17].forEach(x => {
      lb.add(M.ginger, new THREE.CapsuleGeometry(0.14, 0.3, 6, 16), mat4([x, 0.15, -0.22], [Math.PI / 2, 0, 0]));
      lb.add(M.ginger, sph(16, 12), mat4([x, 0.17, -0.5], null, [0.33, 0.27, 0.36]));
      lb.add(M.icing, tubeGeo(wavyRingPts(0.146, 0.012, 5, 26, 0.012, x * 9), 0.03, true, 64, 8), mat4([x, 0.15, -0.4], [Math.PI / 2, 0, 0]));
    });
    lb.flush(man);

    // 上身：躯干 + 头 + 脸 + 糖霜 + 纽扣
    const ub = new Batch();
    ub.add(M.ginger, sph(30, 22), mat4([0, 0.44, 0], null, [0.84, 0.94, 0.706]));
    ub.add(M.ginger, sph(36, 26), mat4([0, 1.16, 0], null, [0.96, 0.912, 0.844]));
    [-1, 1].forEach(s => {
      const e = onEllipsoid(HEAD.c, HEAD.r, [s * 0.36, 0.15, -1], 0.0);
      ub.add(M.icing, orientZ(sph(18, 12), e.p, e.n, [0.175, 0.2, 0.07]));
      const pu = onEllipsoid(HEAD.c, HEAD.r, [s * 0.345, 0.14, -1], 0.034);
      ub.add(M.choc, orientZ(sph(16, 12), pu.p, pu.n, [0.1, 0.115, 0.05]));
      const hl = onEllipsoid(HEAD.c, HEAD.r, [s * 0.345 - 0.035, 0.185, -1], 0.064);
      ub.add(M.icing, orientZ(sph(8, 6), hl.p, hl.n, [0.034, 0.034, 0.02]));
      const ck = onEllipsoid(HEAD.c, HEAD.r, [s * 0.62, -0.17, -1], 0.0);
      ub.add(M.candyPink, orientZ(sph(14, 10), ck.p, ck.n, [0.15, 0.12, 0.05]));
    });
    const smile = [];
    for (let i = 0; i <= 10; i++) { const x = -0.36 + 0.72 * i / 10; smile.push(new THREE.Vector3(...onEllipsoid(HEAD.c, HEAD.r, [x, -0.34 + 0.9 * x * x, -1], 0.012).p)); }
    ub.add(M.icing, tubeGeo(smile, 0.028, false, 40, 8));
    [[0.15, '#FF2D4F'], [-0.13, '#2BE08A']].forEach(bt => {
      const q = onEllipsoid(TORSO.c, TORSO.r, [0, bt[0], -1], 0.0);
      ub.add(bt[1] === '#FF2D4F' ? M.candyRed : M.candyGreen, orientZ(sph(16, 12), q.p, q.n, [0.15, 0.15, 0.1]));
    });
    ub.flush(upper);

    // 手臂（独立网格：右手挥手）
    const armGeo = new THREE.CapsuleGeometry(0.125, 0.38, 6, 16); armGeo.translate(0, 0.19, 0);
    const bandGeo = tubeGeo(wavyRingPts(0.136, 0.012, 5, 26, 0.012, 0.7), 0.03, true, 64, 8); bandGeo.translate(0, 0.38, 0);
    [1, -1].forEach(s => {
      const g = new THREE.Group(); g.position.set(s * 0.38, 0.66, 0); g.rotation.order = 'YXZ';
      const a = new THREE.Mesh(armGeo, M.ginger); a.castShadow = true; g.add(a);
      const ic = new THREE.Mesh(bandGeo, M.icing); ic.castShadow = true; g.add(ic);
      upper.add(g);
      if (s > 0) armR = g; else armL = g;
    });

    // 毛绒围巾：颈部一圈 + 两条随风飘动的尾巴（带绒毛壳层）
    const neck = new THREE.TorusGeometry(0.3, 0.118, 16, 36); neck.rotateX(Math.PI / 2);
    const fuzz = makeFuzzTex();
    const neckMat = M.knit;
    const n0 = new THREE.Mesh(neck, neckMat); n0.position.set(0, 0.85, 0); n0.scale.set(1, 0.82, 0.94); n0.castShadow = true; upper.add(n0);
    for (let k = 1; k <= 4; k++) {
      const shell = new THREE.Mesh(neck, shellMat(fuzz, null));
      shell.position.copy(n0.position); shell.scale.set(1 + k * 0.035, 0.82 + k * 0.05, 0.94 + k * 0.035); upper.add(shell);
    }
    [[-0.13, 0.87, 0.25, -1, 1.05], [0.15, 0.85, 0.26, 1, 0.86]].forEach(tt => {
      const tg = new THREE.PlaneGeometry(0.27, 1, 5, 18); tg.rotateX(-Math.PI / 2);
      const p = tg.attributes.position, sArr = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) { const s = p.getZ(i) + 0.5; sArr[i] = s; p.setY(i, 0); p.setZ(i, s); }
      tg.setAttribute('aS', new THREE.BufferAttribute(sArr, 1));
      for (let k = 0; k <= 4; k++) {
        const u = { uTime: { value: 0 }, uAmp: { value: 1 }, uShell: { value: k * 0.013 }, uLen: { value: tt[4] }, uSide: { value: tt[3] } };
        const m = tailMat(u, k === 0 ? null : fuzz);
        const mesh = new THREE.Mesh(tg, m); mesh.position.set(tt[0], tt[1], tt[2]); mesh.frustumCulled = false;
        if (k === 0) mesh.castShadow = true;
        upper.add(mesh); tailU.push(u);
      }
    });
    headMark = new THREE.Object3D(); headMark.position.set(0, 1.16, 0); upper.add(headMark);

    root.traverse(o => { if (o.isMesh && o.material !== M.glass) { o.castShadow = true; o.receiveShadow = true; } });
  }

  function makeFuzzTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
    const r = rng(4242); g.fillStyle = '#fff';
    for (let i = 0; i < 1500; i++) { g.beginPath(); g.arc(r() * 128, r() * 128, 0.9 + r() * 2.2, 0, TAU); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
    t.colorSpace = THREE.NoColorSpace; return t;
  }
  function shellMat(fuzz, _u) {
    const m = M.knit.clone();
    m.alphaMap = fuzz; m.alphaTest = 0.5; m.side = THREE.DoubleSide; m.sheen = 1;
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = 0.0;'); };
    m.customProgramCacheKey = () => 'heroShell';
    return m;
  }
  function tailMat(u, fuzz) {
    const m = M.knit.clone();
    if (fuzz) { m.alphaMap = fuzz; m.alphaTest = 0.5; }
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'attribute float aS;\nuniform float uTime, uAmp, uShell, uLen, uSide;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
        vec3 p = position; float s = aS; float w = s * s;
        p.z = s * uLen;
        p.y = -0.20 * w * uLen + (sin(uTime * 5.2 + s * 6.5 + uSide * 2.0) * 0.11 + sin(uTime * 8.7 + s * 12.0) * 0.045) * w * uAmp;
        p.x = position.x * (1.0 - 0.22 * s) + sin(uTime * 3.9 + s * 4.6 + uSide) * 0.09 * w * uAmp + uSide * 0.20 * s;
        vec3 transformed = p + normal * uShell;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = 0.0;');
    };
    m.customProgramCacheKey = () => 'heroTail';
    return m;
  }

  /* st: { spd 0..1, vWorld, bank, lean, boyAng, boyWave, pitch } */
  function update(t, dt, fr, st) {
    const bob = Math.sin(t * 1.9) * 0.10 + Math.sin(t * 3.3 + 1.0) * 0.035;
    root.position.set(fr.pos[0], fr.pos[1] + bob, fr.pos[2]);
    _v1.set(fr.right[0], fr.right[1], fr.right[2]); _v2.set(fr.up[0], fr.up[1], fr.up[2]); _v3.set(-fr.fwd[0], -fr.fwd[1], -fr.fwd[2]);
    _m.makeBasis(_v1, _v2, _v3); root.quaternion.setFromRotationMatrix(_m);
    car.rotation.set(Math.sin(t * 1.3) * 0.03 + (st.pitch || 0), st.lean * 0.16, -st.bank + st.lean * -0.10, 'YXZ');
    const spin = st.vWorld * dt / 0.42;
    for (let i = 0; i < wheels.length; i++) wheels[i].rotation.x -= spin;
    const flap = Math.sin(t * 7.0) * 0.10 + Math.sin(t * 11.3) * 0.04;
    wings[0].rotation.z = 0.30 + flap; wings[1].rotation.z = -0.30 - flap;
    upper.rotation.y = st.boyAng;
    const wv = st.boyWave, osc = Math.sin(t * 9.5) * 0.34;
    armR.rotation.set(lerp(-2.0, 0.12, wv), lerp(0.5, 0, wv), lerp(0, -0.55 + osc, wv), 'YXZ');
    armL.rotation.set(-2.0, -0.5, 0, 'YXZ');
    for (let i = 0; i < tailU.length; i++) { tailU[i].uTime.value = t; tailU[i].uAmp.value = 0.45 + 1.0 * st.spd; }
  }

  return { root, build, update, headMark: () => headMark, exhausts: ex, M };
})();
