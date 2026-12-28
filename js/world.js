/* =========================================================
 *  world.js — 三维世界：巨型圣诞树与礼物世界 / 糖果小镇 / 极光雪原 / 姜饼屋
 *  材质：针叶、烤漆彩球、半透明糖果、玻璃水晶球、粉雪、饼屋糖霜……
 * ========================================================= */
'use strict';

const World = (function () {
  const scene = new THREE.Scene();
  const pscene = new THREE.Scene();          // 飘雪 / 光尘 / 星屑（景深之后单独绘制）
  const U = { time: { value: 0 }, aurora: { value: 0 }, streetFade: { value: 1 }, gateZ: { value: -198 } };
  const lights = {};
  const boxes = [];
  const M = {};
  let sky = null, gate = null;
  const sunDir = new THREE.Vector3(0.42, 0.30, -0.86).normalize(), keyDir = new THREE.Vector3(0.70, 0.62, 0.35).normalize();
  let pathSamples = [], camSamples = [];
  const smoke = [];
  let globe = null, burstPts = null, trailPts = null, snowPts = null, motePts = null;
  const V3 = THREE.Vector3;
  const _q = new THREE.Quaternion(), _c = new THREE.Color();
  const giftData = { A: [], B: [], r1: [], r2: [], bow: [], cA: [], cB: [], rc: [], bc: [] };

  /* ---------- 航线净空：保证主角与镜头不会撞进任何物体 ---------- */
  function pathDist(x, y, z) {
    let best = 1e12;
    for (let i = 0; i < pathSamples.length; i++) {
      const s = pathSamples[i], dx = s[0] - x, dy = s[1] - y, dz = s[2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    // 同时避开镜头走廊：过山车大弯时镜头会甩到航线外侧，避免店屋/树枝挡镜头
    for (let i = 0; i < camSamples.length; i++) {
      const s = camSamples[i], dx = s[0] - x, dy = s[1] - y, dz = s[2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  function scaleUV(geo, su, sv) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return geo;
  }
  function basisZ(dir, pos, sx, sy, sz) {
    const z = new V3(dir[0], dir[1], dir[2]).normalize();
    const x = new V3(0, 1, 0).cross(z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize();
    const y = z.clone().cross(x);
    return new THREE.Matrix4().makeBasis(x, y, z).scale(new V3(sx, sy, sz)).setPosition(pos[0], pos[1], pos[2]);
  }
  function instanced(geo, mat, mats, colors, o) {
    const oo = o || {};
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) { im.setMatrixAt(i, mats[i]); if (colors) im.setColorAt(i, _c.set(colors[i])); }
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = oo.cast !== false; im.receiveShadow = oo.receive !== false;
    im.computeBoundingSphere();
    return im;
  }
  /* 雪盖：朝上的面混入粉雪（用平滑噪声打散边缘，避免出现方块） */
  function snowPatch(mat, amount, key) {
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec3 vWN;\nvarying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp4 = vec4(transformed, 1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4; wn = mat3(instanceMatrix) * wn;
        #endif
        vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn);`);
      sh.fragmentShader = 'varying vec3 vWN;\nvarying vec3 vWP;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float snH = snoise2(vWP.xz * 1.7) * 0.6 + snoise2(vWP.xz * 5.3 + 7.0) * 0.4;
        float sn = smoothstep(0.26, 0.72, vWN.y + (snH - 0.5) * 0.42);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 1.0), sn * ${amount.toFixed(2)});`);
      sh.fragmentShader = 'float snoise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n'
        + '  float a = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }\n' + sh.fragmentShader;
    };
    mat.customProgramCacheKey = () => key;
    return mat;
  }
  /* 石板街专用材质：靠近结界拱门时平滑淡入夜雾，避免街店硬切消失 */
  function fadeMat(mat, key) {
    const m = mat.clone();
    const prev = mat.onBeforeCompile;
    m.onBeforeCompile = sh => {
      if (prev) prev(sh);
      sh.uniforms.uStreetFade = U.streetFade;
      sh.fragmentShader = 'uniform float uStreetFade;\n' + sh.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n gl_FragColor.rgb = mix(vec3(0.014, 0.012, 0.070), gl_FragColor.rgb, uStreetFade);');
    };
    m.customProgramCacheKey = () => 'streetFade_' + key;
    return m;
  }

  /* ================= 材质 ================= */
  function buildMaterials() {
    M.bark = new THREE.MeshStandardMaterial({ map: Tex.barkC, normalMap: Tex.barkN, roughness: 0.9 });
    M.needle = snowPatch(new THREE.MeshStandardMaterial({ map: Tex.needleC, normalMap: Tex.needleN, roughness: 0.68, envMapIntensity: 0.45 }), 0.42, 'needleSnow');
    M.bauble = new THREE.MeshPhysicalMaterial({ roughness: 0.16, metalness: 0.85, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.5 });
    M.bulb = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    M.bulb.onBeforeCompile = sh => {
      sh.uniforms.uTime = U.time;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].y * 2.3 + instanceMatrix[3].z * 1.1;
          vColor.rgb *= 0.74 + 0.26 * sin(uTime * 2.4 + ph) + 0.12 * sin(uTime * 6.1 + ph * 2.0);
        #endif`);
    };
    M.bulb.customProgramCacheKey = () => 'bulb';
    M.wrapA = new THREE.MeshPhysicalMaterial({ map: Tex.wrapA, roughness: 0.46, clearcoat: 0.4, clearcoatRoughness: 0.3 });
    M.wrapB = new THREE.MeshPhysicalMaterial({ map: Tex.wrapB, roughness: 0.46, clearcoat: 0.4, clearcoatRoughness: 0.3 });
    M.ribbon = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.65, envMapIntensity: 1.3 });
    M.wafer = new THREE.MeshStandardMaterial({ map: Tex.waferC, normalMap: Tex.waferN, roughness: 0.82 });
    M.candy = new THREE.MeshPhysicalMaterial({ roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 });
    M.icing = new THREE.MeshPhysicalMaterial({ color: '#FFFDF6', roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.1, normalMap: Tex.icingN, normalScale: new THREE.Vector2(0.4, 0.4) });
    M.choc = new THREE.MeshPhysicalMaterial({ color: '#3A1A0C', roughness: 0.35, clearcoat: 0.5 });
    M.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.2, 0.95), fog: false });
    M.cane = new THREE.MeshPhysicalMaterial({ map: Tex.stripe, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
    M.lolli = new THREE.MeshPhysicalMaterial({ map: Tex.swirl, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 });
    M.stick = new THREE.MeshStandardMaterial({ color: '#FFF8EC', roughness: 0.5 });
    M.gum = new THREE.MeshPhysicalMaterial({
      roughness: 0.1, transmission: 1, thickness: 0.9, ior: 1.45, attenuationDistance: 0.85,
      clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2
    });
    M.snow = new THREE.MeshStandardMaterial({ color: '#9FB2EA', roughness: 0.84, normalMap: Tex.snowN, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 0.5 });
    M.snowCap = new THREE.MeshStandardMaterial({ color: '#B2C2F0', roughness: 0.88, normalMap: Tex.snowN, normalScale: new THREE.Vector2(0.4, 0.4) });
    M.ginger = new THREE.MeshPhysicalMaterial({ map: Tex.gingerC, normalMap: Tex.gingerN, roughnessMap: Tex.gingerR, roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1), sheen: 0.35, sheenRoughness: 0.85, sheenColor: new THREE.Color('#FFD0A0'), envMapIntensity: 0.5 });
    M.gingerRoof = new THREE.MeshPhysicalMaterial({ map: Tex.gingerC, normalMap: Tex.gingerN, roughness: 1, color: '#D9A070', normalScale: new THREE.Vector2(1.3, 1.3), envMapIntensity: 0.45 });
    M.gold = new THREE.MeshStandardMaterial({ color: '#FFC24E', metalness: 1, roughness: 0.24, envMapIntensity: 1.5 });
    M.teal = new THREE.MeshPhysicalMaterial({ color: '#0C9DA6', roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
    M.glass = new THREE.MeshPhysicalMaterial({
      color: '#F2FBFF', roughness: 0, metalness: 0, transmission: 1, thickness: 3.2, ior: 1.5, attenuationColor: new THREE.Color('#CFF4FF'), attenuationDistance: 26,
      clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.7, specularIntensity: 1
    });
    M.pine = snowPatch(new THREE.MeshStandardMaterial({ map: Tex.needleC, normalMap: Tex.needleN, roughness: 0.7, envMapIntensity: 0.4 }), 0.9, 'pineSnow');
    M.mount = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
    // 铁道：亮金铜钢轨（自发光描边）+ 深巧克力棕枕木
    M.rail = new THREE.MeshStandardMaterial({
      color: '#FFC65A', metalness: 0.95, roughness: 0.18, envMapIntensity: 1.8,
      emissive: new THREE.Color('#C86A18'), emissiveIntensity: 0.72
    });
    M.railHalo = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.8, 1.05, 0.42), transparent: true, opacity: 0.26,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true
    });
    M.sleeper = new THREE.MeshStandardMaterial({ color: '#4A2716', roughness: 0.62, metalness: 0.06, envMapIntensity: 0.6 });
    // 石板街专用（可随进度淡出）
    M.street = {
      wafer: fadeMat(M.wafer, 'wafer'), icing: fadeMat(M.icing, 'icing'), glow: fadeMat(M.glow, 'glow'),
      cane: fadeMat(M.cane, 'cane'), ribbon: fadeMat(M.ribbon, 'ribbon'), candy: fadeMat(M.candy, 'candy'),
      needle: fadeMat(M.needle, 'needle'), snowCap: fadeMat(M.snowCap, 'snowCap'), gold: fadeMat(M.gold, 'gold'),
      choc: fadeMat(M.choc, 'choc'), wrapA: fadeMat(M.wrapA, 'wrapA'), wrapB: fadeMat(M.wrapB, 'wrapB'),
      bulb: fadeMat(M.bulb, 'bulb'), bauble: fadeMat(M.bauble, 'bauble'), bark: fadeMat(M.bark, 'bark')
    };
  }

  /* ================= 天空 ================= */
  function buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uLight: { value: sunDir }, uTime: U.time },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `
        uniform vec3 uLight; uniform float uTime; varying vec3 vDir;
        float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main(){
          vec3 d = normalize(vDir); float h = d.y;
          vec3 col = mix(vec3(0.030, 0.021, 0.090), vec3(0.013, 0.013, 0.070), smoothstep(-0.05, 0.30, h));
          col = mix(col, vec3(0.006, 0.007, 0.036), smoothstep(0.22, 0.88, h));
          float m = max(dot(d, normalize(uLight)), 0.0);
          vec3 warm = vec3(1.0, 0.55, 0.20);
          col += warm * (pow(m, 5.0) * 0.06 + pow(m, 30.0) * 0.17);
          col += warm * pow(m, 700.0) * 2.0 + vec3(1.0, 0.86, 0.62) * pow(m, 4200.0) * 3.6;
          col += vec3(0.15, 0.06, 0.19) * pow(1.0 - abs(h), 9.0) * 0.18;
          vec3 sp = d * 185.0; vec3 g = floor(sp); vec3 f = fract(sp) - 0.5;
          float s = hash3(g);
          float star = step(0.9970, s) * smoothstep(0.42, 0.0, length(f)) * smoothstep(0.02, 0.3, h);
          star *= 0.55 + 0.45 * sin(uTime * (1.0 + s * 3.0) + s * 40.0);
          col += mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), fract(s * 91.0)) * star * 2.6;
          col = mix(col, vec3(0.040, 0.036, 0.125), smoothstep(0.02, -0.22, h));
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 40, 20), mat);
    sky.frustumCulled = false; sky.renderOrder = -10;
    scene.add(sky);
  }

  /* ================= 灯光 ================= */
  function buildLights() {
    lights.key = new THREE.DirectionalLight(0xFFCB8E, 2.15);
    lights.key.castShadow = true;
    lights.key.shadow.mapSize.set(2048, 2048);
    const sc = lights.key.shadow.camera; sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 10; sc.far = 320;
    lights.key.shadow.bias = -0.0005; lights.key.shadow.normalBias = 0.05;
    scene.add(lights.key, lights.key.target);
    lights.sun = new THREE.DirectionalLight(0xFF9A4A, 0.75);     // 远处的金色天光（体积光来源）
    scene.add(lights.sun, lights.sun.target);
    lights.rim = new THREE.DirectionalLight(0x5E9BFF, 1.7);      // 冷蓝轮廓光（跟随镜头）
    scene.add(lights.rim, lights.rim.target);
    lights.fill = new THREE.DirectionalLight(0xFFD9B4, 0.5);     // 镜头方向的柔和补光
    scene.add(lights.fill, lights.fill.target);
    lights.hemi = new THREE.HemisphereLight(0x3C40A8, 0x221A42, 0.66);
    scene.add(lights.hemi);
  }

  /* ================= 雪地 ================= */
  function buildGround() {
    const geo = new THREE.PlaneGeometry(620, 760, 124, 152);
    geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -260);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundY(x, z));
      uv.setXY(i, x * 0.09, z * 0.09);
    }
    geo.computeVertexNormals();
    U.gateZ.value = trackPos(GATE_P)[2];
    const mat = M.snow;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uAurora = U.aurora;
      sh.uniforms.uGateZ = U.gateZ;
      sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = 'varying vec3 vWP; varying vec3 vWN;\nuniform float uAurora, uGateZ;\n'
        + 'float snoise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n'
        + '  float a = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);\n'
        + '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }\n'
        + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          // 结界前后一小段平滑过渡：石板街 → 粉雪
          float snMix = 1.0 - smoothstep(uGateZ - 9.0, uGateZ + 9.0, vWP.z + (snoise2(vWP.xz * 0.09) - 0.5) * 7.0);
          vec2 suv = vWP.xz * vec2(0.27, 0.19);
          float row = mod(floor(suv.y), 2.0) * 0.5;
          vec2 sf = fract(suv + vec2(row, 0.0));
          vec2 sc = floor(suv + vec2(row, 0.0));
          float joint = smoothstep(0.025, 0.075, min(min(sf.x, 1.0 - sf.x), min(sf.y, 1.0 - sf.y)));
          float tv = fract(sin(dot(sc, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 stoneCol = mix(vec3(0.105, 0.088, 0.082), vec3(0.195, 0.155, 0.128), tv);
          stoneCol *= mix(0.50, 1.0, joint);
          stoneCol *= 0.90 + 0.18 * snoise2(vWP.xz * 2.7);
          vec3 Vd = normalize(cameraPosition - vWP);
          vec3 rn = normalize(vec3(fract(tv * 7.13) - 0.5, 1.3, fract(tv * 13.7) - 0.5));
          float wet = pow(max(dot(normalize(Vd + normalize(vec3(0.70, 0.62, 0.35))), rn), 0.0), 30.0);
          stoneCol += vec3(1.0, 0.68, 0.30) * wet * 0.24 * joint;
          diffuseColor.rgb = mix(stoneCol, diffuseColor.rgb, snMix);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(0.24, roughnessFactor, snMix);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 sp = floor(vWP * 7.0);
          float sh1 = fract(sin(dot(sp, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 rn2 = normalize(vec3(fract(sh1 * 7.13) - 0.5, 1.2, fract(sh1 * 13.7) - 0.5));
          float gl = step(0.93, sh1) * pow(max(dot(normalize(Vd + vec3(0.70, 0.62, 0.35)), rn2), 0.0), 46.0);
          float dist = length(cameraPosition - vWP);
          totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * gl * 5.0 * (1.0 - smoothstep(10.0, 85.0, dist)) * snMix;
          float az = (1.0 - smoothstep(-290.0, -228.0, vWP.z)) * smoothstep(-470.0, -420.0, vWP.z);
          totalEmissiveRadiance += vec3(0.10, 0.55, 0.42) * uAurora * az * 0.085 * snMix;
          totalEmissiveRadiance += vec3(0.95, 0.62, 0.26) * wet * 0.55 * (1.0 - snMix) * joint;`);
    };
    mat.customProgramCacheKey = () => 'stoneSnowGround';
    const g = new THREE.Mesh(geo, mat); g.receiveShadow = true; g.name = 'ground';
    scene.add(g);
  }

  /* ================= 巨型圣诞树 ================= */
  function buildTree() {
    const r = rng(77);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(TREE.trunk * 0.5, TREE.trunk, TREE.h * 0.94, 18, 8), M.bark);
    trunk.position.set(TREE.x, TREE.h * 0.47, TREE.z); trunk.castShadow = true; trunk.receiveShadow = true;
    scene.add(trunk);

    const boughGeo = new THREE.ConeGeometry(1, 1, 14, 8, true); boughGeo.rotateX(Math.PI / 2); boughGeo.translate(0, 0, 0.5);
    {
      // 纺锤形枝条：两端收尖、没有平底，从树心往外看不会露出切面
      const bp = boughGeo.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const t = clamp(bp.getZ(i), 0, 1);
        const k = Math.pow(t, 0.5) * Math.pow(1 - t, 0.7) / 0.4426;
        bp.setXYZ(i, bp.getX(i) * k, bp.getY(i) * k, bp.getZ(i));
      }
      boughGeo.computeVertexNormals();
    }
    scaleUV(boughGeo, 4, 3);
    const mats = [], cols = [], ornM = [], ornC = [], bulbM = [], bulbC = [];
    const cA = new THREE.Color(COL.needleDeep), cB = new THREE.Color(COL.needle);
    for (let y = 6.5; y < TREE.h - 2; y += 2.0) {
      const R = treeRadiusAt(y);
      [0.30, 0.48, 0.66, 0.84, 1.0].forEach((f, fi) => {
        const count = Math.max(6, Math.round(f * R / 1.5));
        const a0 = r() * TAU;
        for (let k = 0; k < count; k++) {
          const a = a0 + (k / count) * TAU + (r() - 0.5) * 0.14;
          const rad = f * R * (0.9 + 0.18 * r());
          const len = (0.24 + 0.16 * r()) * R + 2.2, thick = len * (0.16 + 0.05 * r());
          const droop = 0.24 + 0.3 * r();
          const dir = [Math.sin(a), -Math.tan(droop), Math.cos(a)];
          const dl = Math.hypot(dir[0], dir[1], dir[2]); dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;
          const c = [TREE.x + Math.sin(a) * rad, y + (r() - 0.5) * 0.8, TREE.z + Math.cos(a) * rad];
          let ok = true;
          for (let q = 0.15; q <= 1.01 && ok; q += 0.15) {
            if (pathDist(c[0] + dir[0] * len * q, c[1] + dir[1] * len * q, c[2] + dir[2] * len * q) < 6.6 + thick * q) ok = false;
          }
          if (!ok) continue;
          mats.push(basisZ(dir, c, thick, thick, len));
          cols.push(_c.copy(cA).lerp(cB, 0.35 + 0.65 * r()).multiplyScalar(0.85 + 0.4 * r()).getHex());
          if (fi >= 3 && r() < 0.5) {
            const tip = [c[0] + dir[0] * len * 0.9, c[1] + dir[1] * len * 0.9 - 0.5, c[2] + dir[2] * len * 0.9];
            if (pathDist(tip[0], tip[1], tip[2]) > 10.5) {
              const s = 0.75 + r() * 0.85;
              ornM.push(new THREE.Matrix4().compose(new V3(tip[0], tip[1], tip[2]), _q.identity(), new V3(s, s, s)));
              ornC.push(BAUBLE_COLS[Math.floor(r() * BAUBLE_COLS.length)]);
            }
          }
        }
      });
    }
    scene.add(instanced(boughGeo, M.needle, mats, cols));
    scene.add(instanced(new THREE.SphereGeometry(1, 16, 12), M.bauble, ornM, ornC));

    // 螺旋灯串
    const N = 520;
    for (let k = 0; k < N; k++) {
      const y = 8 + (k / N) * 86, a = k * 0.44, rad = treeRadiusAt(y) * 0.97 + 0.9;
      const x = TREE.x + Math.sin(a) * rad, z = TREE.z + Math.cos(a) * rad;
      if (pathDist(x, y, z) < 4.6) continue;
      const s = 0.3 + r() * 0.16;
      bulbM.push(new THREE.Matrix4().compose(new V3(x, y, z), _q.identity(), new V3(s, s, s)));
      bulbC.push(new THREE.Color(LIGHT_COLS[Math.floor(r() * LIGHT_COLS.length)]).multiplyScalar(2.6 + r() * 1.2));
    }
    scene.add(instanced(new THREE.SphereGeometry(1, 8, 6), M.bulb, bulbM, bulbC, { cast: false, receive: false }));

    // 树顶金星
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, rad = i % 2 ? 2.1 : 5.0; if (i) sh.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); else sh.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); }
    sh.closePath();
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 3 }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.0, 1.15), fog: false }));
    star.position.set(TREE.x, TREE.h + 2.6, TREE.z);
    scene.add(star);
    const sl = new THREE.PointLight(0xFFD28A, 900, 130, 2); sl.position.set(TREE.x, TREE.h + 2.6, TREE.z); scene.add(sl);
    lights.star = sl;
  }

  /* ================= 礼物合批收集（石板街 + 树下礼物堆） ================= */
  function addGift(x, y, z, s, yaw, ci, rnd) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const m = new THREE.Matrix4().compose(new V3(x, y + s / 2, z), q, new V3(s, s, s));
    const a = giftData.A.length <= giftData.B.length;
    (a ? giftData.A : giftData.B).push(m);
    (a ? giftData.cA : giftData.cB).push(WRAP_COLS[ci % WRAP_COLS.length]);
    const rc = ['#FFC24D', '#FFF6E0', '#FF4D6D', '#12A7A6'][Math.floor(rnd() * 4)];
    giftData.r1.push(m); giftData.r2.push(m); giftData.rc.push(rc, rc);
    giftData.bow.push(new THREE.Matrix4().compose(new V3(x, y + s, z), q, new V3(s, s, s)));
    giftData.bc.push(rc);
  }
  function flushGifts() {
    const unit = rbox(1, 1, 1, 0.045, 3);
    const ribGeo = new THREE.BoxGeometry(1.03, 1.03, 0.15);
    const ribGeo2 = new THREE.BoxGeometry(0.15, 1.03, 1.03);
    const bowGeo = (() => {
      const parts = [];
      [-1, 1].forEach(s => { const t = new THREE.TorusGeometry(0.2, 0.065, 8, 18); t.rotateY(Math.PI / 2); t.rotateZ(s * 0.5); t.translate(s * 0.2, 0.12, 0); parts.push(t); });
      const k = new THREE.SphereGeometry(0.1, 10, 8); k.translate(0, 0.08, 0); parts.push(k);
      return THREE.mergeGeometries(parts.map(g => g.toNonIndexed()), false);
    })();
    const s = M.street;
    scene.add(instanced(unit, s.wrapA, giftData.A, giftData.cA));
    scene.add(instanced(unit, s.wrapB, giftData.B, giftData.cB));
    scene.add(instanced(ribGeo, s.ribbon, giftData.r1, giftData.rc));
    scene.add(instanced(ribGeo2, s.ribbon, giftData.r2, giftData.rc));
    scene.add(instanced(bowGeo, s.ribbon, giftData.bow, giftData.bc));
  }
  function buildGifts() {
    const r = rng(314);
    // 巨树下的礼物堆（树广场地面，固定环形间距，不做随机稀疏撒点）
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU, rad = 46 + (i % 2) * 3.5, s = 2.8 + (i % 3) * 0.9;
      const x = TREE.x + Math.sin(a) * rad, z = TREE.z + Math.cos(a) * rad;
      if (pathDist(x, s * 0.5, z) > s * 0.8 + 6) addGift(x, -0.1, z, s, a, i, r);
    }
    flushGifts();
  }

  /* ================= 石板圣诞街（起点 → 糖果小镇结界拱门） ================= */
  function buildStreet() {
    const r = rng(20261224);
    const S = M.street;
    const b = new Batch();
    const bulbM = [], bulbC = [], baubleM = [], baubleC = [];
    const gateZ = U.gateZ.value;
    // 固定间距排布，绝不随机稀疏撒点
    const dpShop = 0.014, dpDeco = 0.016, dpOver = 0.026;

    function shop(x, z, yaw, w, d, h, ci) {
      const gy = groundY(x, z) - 0.2;
      if (pathDist(x, h * 0.5, z) < 19.5) return false;
      if (Math.hypot(x - TREE.x, z - TREE.z) < 56) return false;
      if (z < gateZ + 10) return false;
      const base = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, gy, z);
      const add = (mat, geo, m, color) => b.add(mat, geo, m ? new THREE.Matrix4().multiplyMatrices(base, m) : base, color);
      const wallCols = ['#8A3340', '#26574D', '#B8784B', '#5C3C6E', '#A54834', '#2B6972', '#C7965D'];
      const col = wallCols[ci % wallCols.length];
      // 店屋主体
      add(S.wafer, rbox(w, h, d, 0.35, 3), mat4([0, h / 2, 0]), col);
      // 厚雪屋檐 + 积雪屋顶
      add(S.snowCap, rbox(w + 1.4, 0.95, d + 1.4, 0.42, 3), mat4([0, h + 0.65, 0]));
      add(S.icing, rbox(w + 1.0, 0.45, d + 0.9, 0.2, 2), mat4([0, h + 0.05, 0]));
      for (let i = 0; i < 5; i++) {
        const ex = (i / 4 - 0.5) * (w - 0.6);
        add(S.snowCap, new THREE.SphereGeometry(0.45 + (i % 2) * 0.14, 10, 8), mat4([ex, h - 0.15 - (i % 2) * 0.18, d / 2 + 0.72], null, [1.1, 1.3, 0.8]));
      }
      // 条纹遮阳篷
      const aw = rbox(w * 0.72, 0.26, 1.9, 0.1, 2); scaleUV(aw, 9, 1);
      add(S.cane, aw, mat4([0, h * 0.58, d / 2 + 0.9], [0.30, 0, 0]));
      // 亮灯橱窗（暖光）+ 窗框 + 糖果 / 铃铛 / 玩具剪影
      const ww = w * 0.58, wh = h * 0.32, wy = h * 0.35, wz = d / 2 + 0.06;
      add(S.glow, rbox(ww, wh, 0.22, 0.05, 2), mat4([0, wy, wz]));
      add(S.choc, rbox(ww + 0.36, 0.22, 0.28, 0.06, 2), mat4([0, wy + wh / 2 + 0.1, wz + 0.08]));
      add(S.choc, rbox(ww + 0.36, 0.22, 0.28, 0.06, 2), mat4([0, wy - wh / 2 - 0.1, wz + 0.08]));
      add(S.choc, rbox(0.18, wh + 0.3, 0.28, 0.05, 2), mat4([0, wy, wz + 0.08]));
      // 铃铛
      add(S.choc, new THREE.ConeGeometry(0.42, 0.72, 12), mat4([-ww * 0.28, wy - 0.15, wz + 0.2]));
      add(S.choc, new THREE.SphereGeometry(0.14, 8, 6), mat4([-ww * 0.28, wy - 0.52, wz + 0.2]));
      // 小拐杖糖
      const miniCane = tubeGeo(canePts(1.35, 0.22), 0.09, false, 18, 6); scaleUV(miniCane, 4, 1);
      add(S.cane, miniCane, mat4([ww * 0.26, wy - wh / 2 + 0.05, wz + 0.22], [0, 0, Math.PI]));
      // 玩具熊剪影
      add(S.choc, new THREE.SphereGeometry(0.28, 10, 8), mat4([ww * 0.05, wy - wh / 2 + 0.45, wz + 0.2]));
      add(S.choc, new THREE.SphereGeometry(0.18, 8, 6), mat4([ww * 0.05, wy - wh / 2 + 0.78, wz + 0.2]));
      // 门 + 冬青花环 + 红蝴蝶结
      const dx = w * 0.34;
      add(S.choc, rbox(1.9, 3.2, 0.28, 0.25, 2), mat4([dx, 1.6, d / 2 + 0.08]));
      add(S.needle, new THREE.TorusGeometry(0.62, 0.22, 8, 20), mat4([dx, 2.35, d / 2 + 0.28]));
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * TAU;
        add(S.candy, new THREE.SphereGeometry(0.11, 8, 6), mat4([dx + Math.cos(a) * 0.62, 2.35 + Math.sin(a) * 0.62, d / 2 + 0.46]), '#E8324A');
      }
      [-1, 1].forEach(sg => add(S.candy, new THREE.TorusGeometry(0.26, 0.09, 8, 14), mat4([dx + sg * 0.24, 1.58, d / 2 + 0.42], [0, 0, sg * 0.6]), '#E8324A'));
      // 墙根厚雪压边 + 松枝
      for (let k = 0; k < 3; k++) {
        add(S.snowCap, new THREE.SphereGeometry(0.9 + (k % 2) * 0.3, 12, 8), mat4([(k / 2 - 0.5) * w * 0.9, 0.18, d / 2 + 0.65], null, [1.4, 0.55, 0.9]));
      }
      add(S.needle, new THREE.ConeGeometry(0.7, 2.2, 9), mat4([-w * 0.44, 0.42, d / 2 + 0.9], [1.25, 0, 0.3]));
      // 门廊暖灯
      add(S.glow, new THREE.SphereGeometry(0.24, 10, 8), mat4([dx + 1.25, 3.5, d / 2 + 0.35]));
      return true;
    }

    // 沿路线两侧连续店屋墙
    let si = 0;
    for (let p = 0.008; p < GATE_P - 0.02; p += dpShop, si++) {
      const f = frameAt(p);
      [-1, 1].forEach(side => {
        const lat = side * (25.5 + (si % 3) * 0.9);
        const x = f.pos[0] + f.right[0] * lat, z = f.pos[2] + f.right[2] * lat;
        const dir = [-f.right[0] * side, 0, -f.right[2] * side];
        const yaw = Math.atan2(dir[0], dir[2]);
        shop(x, z, yaw, 17.5, 7.5, 9.5 + (si % 3) * 1.1, si + (side > 0 ? 3 : 0));
      });
    }
    // 巨树广场环形店屋（把中间空旷的树冠广场围成圣诞市集）
    for (let k = 0; k < 18; k++) {
      const a = k / 18 * TAU, rad = 64;
      const x = TREE.x + Math.sin(a) * rad, z = TREE.z + Math.cos(a) * rad;
      const yaw = Math.atan2(TREE.x - x, TREE.z - z);
      shop(x, z, yaw, 17, 7.5, 10 + (k % 3), k + 2);
    }

    // 头顶跨街冬青花环 + 悬空暖白灯串（复用会闪烁的 M.bulb）
    let oi = 0;
    for (let p = 0.018; p < GATE_P - 0.025; p += dpOver, oi++) {
      const f = frameAt(p);
      const hy = Math.max(f.pos[1] + 9.5, 12.5);
      const span = 19.5;
      const mkSpan = (height, sag) => {
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, lat = lerp(-span, span, t);
          const y = height - Math.sin(t * Math.PI) * sag;
          pts.push(new V3(f.pos[0] + f.right[0] * lat, y, f.pos[2] + f.right[2] * lat));
        }
        return pts;
      };
      // 花环本体
      const gp = mkSpan(hy, 2.0);
      let ok = true;
      for (const q of gp) if (pathDist(q.x, q.y, q.z) < 7.6) ok = false;
      if (ok && f.pos[2] > gateZ + 14) {
        b.add(S.needle, tubeGeo(gp, 0.40, false, 48, 7));
        for (let k = 2; k <= 10; k += 2) {
          const q = gp[k];
          b.add(S.candy, new THREE.SphereGeometry(0.16, 8, 6), mat4([q.x, q.y - 0.3, q.z]), '#E8324A');
          b.add(S.gold, new THREE.ConeGeometry(0.15, 0.34, 8), mat4([q.x, q.y - 0.55, q.z]));
          b.add(S.icing, new THREE.SphereGeometry(0.24, 8, 6), mat4([q.x, q.y + 0.28, q.z], null, [1.4, 0.5, 1.1]));
        }
      }
      // 两条暖白灯串
      [hy + 1.6, hy + 3.1].forEach((lh, li) => {
        const lp = mkSpan(lh, 1.4 + li * 0.4);
        b.add(S.choc, tubeGeo(lp, 0.045, false, 32, 5));
        for (let k = 1; k < lp.length; k++) {
          const q = lp[k];
          if (pathDist(q.x, q.y, q.z) < 6.6) continue;
          const sc = 0.22 + (k % 2) * 0.04;
          bulbM.push(new THREE.Matrix4().compose(q, _q.identity(), new V3(sc, sc, sc)));
          bulbC.push(new THREE.Color(li ? '#FFE9BC' : '#FFF4DC').multiplyScalar(2.6 + (k % 3) * 0.35));
        }
      });
    }

    // 路边大拐杖糖 / 成堆礼盒 / 松枝与厚雪堆（固定间距、左右交替连续排布）
    let di = 0;
    for (let p = 0.010; p < GATE_P - 0.012; p += dpDeco, di++) {
      const f = frameAt(p), side = di % 2 ? 1 : -1;
      const lat = side * 12.8;
      const cx = f.pos[0] + f.right[0] * lat, cz = f.pos[2] + f.right[2] * lat, cy = groundY(cx, cz);
      // 大拐杖糖
      if (pathDist(cx, 4, cz) > 10.5 && cz > gateZ + 16) {
        const cg = tubeGeo(canePts(7.6, 1.05), 0.36, false, 34, 10); scaleUV(cg, 10, 1);
        b.add(S.cane, cg, mat4([cx, cy - 0.1, cz], [0, Math.atan2(-f.right[0] * side, -f.right[2] * side), 0]));
        b.add(S.snowCap, new THREE.SphereGeometry(0.5, 10, 8), mat4([cx, cy + 0.1, cz], null, [1.5, 0.6, 1.5]));
      }
      // 成堆礼盒（两到三只堆叠）
      const gx = f.pos[0] + f.right[0] * side * 15.6, gz = f.pos[2] + f.right[2] * side * 15.6;
      const gs = 2.0 + (di % 3) * 0.45;
      if (pathDist(gx, gs * 0.5, gz) > gs + 9.0 && gz > gateZ + 16) {
        const gy = groundY(gx, gz);
        addGift(gx, gy - 0.1, gz, gs, di * 0.7, di, r);
        addGift(gx + side * 1.9, gy - 0.1, gz + 1.2, gs * 0.65, di * 1.1, di + 3, r);
        addGift(gx + 0.3, gy + gs - 0.2, gz - 0.2, gs * 0.5, di * 0.4, di + 5, r);
      }
      // 厚雪堆压边 + 松枝
      [-1, 1].forEach(sd => {
        const sx = f.pos[0] + f.right[0] * sd * 10.2, sz = f.pos[2] + f.right[2] * sd * 10.2;
        if (pathDist(sx, 0.6, sz) < 10.0) return;
        const sy = groundY(sx, sz);
        b.add(S.snowCap, new THREE.SphereGeometry(1.1, 10, 8), mat4([sx, sy + 0.05, sz], null, [1.6, 0.55, 1.3]));
        if ((di + (sd > 0 ? 1 : 0)) % 2 === 0) b.add(S.needle, new THREE.ConeGeometry(0.55, 1.8, 8), mat4([sx, sy + 0.35, sz], [1.15, di, sd * 0.3]));
      });
    }

    // 沿街 6 棵中小圣诞树（复用彩球与螺旋灯串）
    const treePs = [0.055, 0.145, 0.235, 0.365, 0.515, 0.600];
    treePs.forEach((p, ti) => {
      const f = frameAt(p), side = ti % 2 ? 1 : -1, lat = side * 17.5;
      const x = f.pos[0] + f.right[0] * lat, z = f.pos[2] + f.right[2] * lat;
      const sc = 0.85 + (ti % 3) * 0.16, H = 7.5 * sc, R = 2.7 * sc;
      if (pathDist(x, H * 0.6, z) < R + 10.5 || Math.hypot(x - TREE.x, z - TREE.z) < 56 || z < gateZ + 20) return;
      const gy = groundY(x, z) - 0.1;
      b.add(S.bark, new THREE.CylinderGeometry(0.26 * sc, 0.36 * sc, 1.5 * sc, 8), mat4([x, gy + 0.75 * sc, z]));
      for (let k = 0; k < 3; k++) {
        b.add(S.needle, new THREE.ConeGeometry(R * (1 - k * 0.25), H * 0.44, 10), mat4([x, gy + 2.0 * sc + k * 1.75 * sc, z]));
        b.add(S.snowCap, new THREE.SphereGeometry(0.5 * sc, 8, 6), mat4([x, gy + 3.4 * sc + k * 1.75 * sc, z], null, [1.4, 0.35, 1.4]));
      }
      b.add(S.gold, new THREE.OctahedronGeometry(0.42 * sc), mat4([x, gy + H + 0.35 * sc, z]));
      // 彩球
      for (let k = 0; k < 22; k++) {
        const yy = 1.4 + k / 22 * (H - 1.8), rr = treeRadiusAt(yy / H * TREE.h) / TREE.r0 * R * 0.85;
        const a = k * 2.4 + ti;
        const bx = x + Math.sin(a) * rr, bz = z + Math.cos(a) * rr, by = gy + yy;
        const s = (0.18 + (k % 3) * 0.05) * sc;
        baubleM.push(new THREE.Matrix4().compose(new V3(bx, by, bz), _q.identity(), new V3(s, s, s)));
        baubleC.push(BAUBLE_COLS[(k + ti * 2) % BAUBLE_COLS.length]);
      }
      // 螺旋灯串
      for (let k = 0; k < 54; k++) {
        const yy = 1.2 + k / 54 * (H - 1.5), rr = treeRadiusAt(yy / H * TREE.h) / TREE.r0 * R * 0.94;
        const a = k * 0.52 + ti;
        const bx = x + Math.sin(a) * rr, bz = z + Math.cos(a) * rr, by = gy + yy;
        const s = 0.11 * sc;
        bulbM.push(new THREE.Matrix4().compose(new V3(bx, by, bz), _q.identity(), new V3(s, s, s)));
        bulbC.push(new THREE.Color(LIGHT_COLS[(k + ti) % LIGHT_COLS.length]).multiplyScalar(2.4));
      }
    });

    b.flush(scene, { name: 'street' });
    scene.add(instanced(new THREE.SphereGeometry(1, 8, 6), S.bulb, bulbM, bulbC, { cast: false, receive: false }));
    scene.add(instanced(new THREE.SphereGeometry(1, 12, 10), S.bauble, baubleM, baubleC, { cast: false, receive: false }));
  }

  /* ================= 三维钢轨与枕木（沿 frameAt(p) 扫掠） ================= */
  function buildRails() {
    const b = new Batch();
    const N = 620;
    const railA = [], railB = [], haloA = [], haloB = [];
    const pStart = 0.002, pEnd = 0.998;
    for (let i = 0; i <= N; i++) {
      const p = lerp(pStart, pEnd, i / N);
      railA.push(new V3(...at(p, -1.32, -0.18)));
      railB.push(new V3(...at(p, 1.32, -0.18)));
      haloA.push(new V3(...at(p, -1.32, -0.18)));
      haloB.push(new V3(...at(p, 1.32, -0.18)));
    }
    b.add(M.railHalo, tubeGeo(haloA, 0.34, false, 1200, 6), null);
    b.add(M.railHalo, tubeGeo(haloB, 0.34, false, 1200, 6), null);
    b.add(M.rail, tubeGeo(railA, 0.155, false, 1200, 7), null);
    b.add(M.rail, tubeGeo(railB, 0.155, false, 1200, 7), null);
    // 等距枕木（深巧克力棕，约每 2.4 单位一根）
    const sleeperGeo = rbox(3.9, 0.24, 0.62, 0.06, 2);
    const total = PATH_LEN * (pEnd - pStart), count = Math.floor(total / 2.4);
    for (let i = 0; i <= count; i++) {
      const p = lerp(pStart, pEnd, i / count), f = frameAt(p);
      const right = new V3(...f.right), up = new V3(...f.up), fwd = new V3(...f.fwd).negate();
      const pos = new V3(...at(p, 0, -0.42));
      const m = new THREE.Matrix4().makeBasis(right, up, fwd).setPosition(pos);
      b.add(M.sleeper, sleeperGeo, m);
    }
    b.flush(scene, { name: 'railway' });
  }

  /* ================= 糖果小镇入口结界拱门（拐杖糖拱门 + 冰蓝淡金薄膜） ================= */
  const GATE_FRAG = `
    uniform float uTime, uRipple, uVis; varying vec2 vUv; varying vec3 vWN, vWP;
    float hexDist(vec2 p){ vec2 q = abs(p); return max(dot(q, normalize(vec2(1.0, 1.73205))), q.x); }
    void main(){
      float x = vUv.x * 2.0 - 1.0, y = vUv.y;
      float halfW = y <= 0.50 ? 1.0 : sqrt(max(0.0, 1.0 - pow((y - 0.50) / 0.50, 2.0)));
      float inside = 1.0 - smoothstep(halfW - 0.045, halfW + 0.01, abs(x));
      if (inside < 0.01 || uVis < 0.01) discard;
      // 六角雪晶纹路，缓慢流动
      vec2 p = (vUv - 0.5) * vec2(7.0, 6.0) + vec2(uTime * 0.07, -uTime * 0.045);
      vec2 rv = vec2(1.0, 1.73205), h = rv * 0.5;
      vec2 a = mod(p, rv) - h, b2 = mod(p - h, rv) - h;
      vec2 gv = dot(a, a) < dot(b2, b2) ? a : b2;
      float lattice = 1.0 - smoothstep(0.0, 0.045, abs(hexDist(gv) - 0.5));
      vec2 c = gv / max(length(gv), 0.001);
      float flake = smoothstep(0.22, 0.02, length(gv)) * abs(cos(atan(c.y, c.x) * 3.0));
      float fres = pow(1.0 - abs(dot(normalize(vWN), normalize(cameraPosition - vWP))), 2.0);
      float edge = smoothstep(halfW - 0.16, halfW, abs(x)) + smoothstep(0.86, 1.0, y);
      float rad = length(vec2(x * 0.85, (y - 0.48) * 1.45));
      float front = uRipple * 1.55;
      float ring = exp(-pow((rad - front) * 11.0, 2.0)) * (1.0 - uRipple);
      float opened = smoothstep(front - 0.09, front + 0.09, rad);
      vec3 ice = vec3(0.45, 0.86, 1.15), gold = vec3(1.15, 0.88, 0.52);
      vec3 col = mix(ice, gold, 0.22 + 0.18 * sin(vUv.y * 5.0 + uTime * 0.6));
      col += gold * fres * 0.85 + ice * (lattice * 0.35 + flake * 0.55 + edge * 0.55);
      col += vec3(0.95, 1.25, 1.50) * ring * 2.2;
      float alpha = inside * (0.26 + 0.42 * fres + 0.18 * lattice + 0.22 * edge + ring * 0.9);
      alpha *= opened * (1.0 - uRipple * 0.55) * uVis;
      gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
    }`;
  function buildGate() {
    const p = GATE_P, f = frameAt(p);
    const cx = f.pos[0] - f.right[0] * 0, cz = f.pos[2];
    const gy = groundY(cx, cz);
    const b = new Batch();
    const rx = f.right[0], rz = f.right[2];
    const halfW = 9.5, legH = 12.0;
    const pts = [];
    pts.push(new V3(cx - rx * halfW, gy - 0.3, cz - rz * halfW));
    pts.push(new V3(cx - rx * halfW, gy + legH * 0.55, cz - rz * halfW));
    for (let k = 0; k <= 18; k++) {
      const a = Math.PI - k / 18 * Math.PI;
      pts.push(new V3(cx + rx * Math.cos(a) * halfW, gy + legH + Math.sin(a) * halfW, cz + rz * Math.cos(a) * halfW));
    }
    pts.push(new V3(cx + rx * halfW, gy + legH * 0.55, cz + rz * halfW));
    pts.push(new V3(cx + rx * halfW, gy - 0.3, cz + rz * halfW));
    const arch = tubeGeo(pts, 1.12, false, 120, 12); scaleUV(arch, 36, 2);
    b.add(M.cane, arch);
    // 拱顶积雪 + 冬青花环 + 暖灯
    for (let k = 0; k <= 14; k++) {
      const q = pts[2 + k];
      b.add(M.snowCap, new THREE.SphereGeometry(0.7, 10, 8), mat4([q.x, q.y + 1.0, q.z], null, [1.5, 0.6, 1.3]));
      if (k % 2 === 0) b.add(M.needle, new THREE.TorusGeometry(0.55, 0.2, 8, 14), mat4([q.x, q.y - 0.9, q.z], [Math.PI / 2, 0, 0]));
    }
    const gb = new Batch();
    for (let k = -9; k <= 9; k++) {
      const lat = k / 9 * (halfW - 0.4);
      const yy = gy + legH + Math.sqrt(Math.max(0, halfW * halfW - lat * lat));
      gb.add(M.glow, new THREE.SphereGeometry(0.22, 8, 6), mat4([cx + rx * lat, yy + 1.55, cz + rz * lat]));
    }
    gb.flush(scene, { name: 'gateLights' });
    b.flush(scene, { name: 'gateArch' });

    // 半透明冰蓝偏淡金薄膜（正对航线）
    const W = halfW * 2, H = legH + halfW;
    const geo = new THREE.PlaneGeometry(W, H, 24, 24);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: U.time, uRipple: { value: 0 }, uVis: { value: 1 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vWN, vWP;\n void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vWN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: GATE_FRAG
    });
    const film = new THREE.Mesh(geo, mat);
    film.position.set(cx, gy + H / 2, cz);
    film.rotation.y = Math.atan2(f.fwd[0], f.fwd[2]);
    film.renderOrder = 3;
    scene.add(film);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.dot, color: new THREE.Color(0.8, 1.2, 1.5), transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.set(26, 26, 1); halo.position.set(cx, gy + H * 0.52, cz); scene.add(halo);
    gate = { film, mat, halo, pos: new V3(cx, gy + H * 0.5, cz), t: -1, active: true };
  }
  function triggerGate() {
    if (!gate) return;
    gate.active = false; gate.t = 0;
    gate.mat.uniforms.uRipple.value = 0;
    gate.mat.uniforms.uVis.value = 1;
    gate.halo.material.opacity = 0.55;
    const r = rng(Math.floor(S.p * 100000) + 7);
    for (let k = 0; k < 110; k++) {
      const a = r() * TAU, e = (r() - 0.5) * 1.4, sp = 4 + r() * 12;
      const ice = r() < 0.55;
      emit(burstPts, gate.pos,
        { x: Math.cos(a) * Math.cos(e) * sp, y: Math.sin(e) * sp + 2.0, z: Math.sin(a) * Math.cos(e) * sp },
        ice ? [0.55 + r() * 0.4, 1.05 + r() * 0.45, 1.55 + r() * 0.4] : [1.7, 1.25, 0.7],
        0.06 + r() * 0.09, 0.60 + r() * 0.65, 3.2);
    }
  }
  function resetGate() {
    if (!gate) return;
    gate.active = true; gate.t = -1;
    gate.film.visible = true;
    gate.mat.uniforms.uRipple.value = 0;
    gate.mat.uniforms.uVis.value = 1;
    gate.halo.material.opacity = 0.18;
  }
  function updateGate(dt) {
    if (!gate) return;
    if (gate.t >= 0) {
      gate.t += dt;
      const k = clamp(gate.t / 0.68, 0, 1);
      gate.mat.uniforms.uRipple.value = easeOutCubic(k);
      gate.halo.material.opacity = 0.18 + 0.5 * Math.exp(-gate.t * 5.5);
      if (k >= 1) { gate.film.visible = false; gate.t = -1; }
    } else if (gate.active) {
      gate.halo.material.opacity = 0.16 + 0.06 * Math.sin(U.time.value * 1.8);
    }
  }

  /* ================= 糖果小镇 ================= */
  function canePts(h, hr) {
    const pts = [new V3(0, 0, 0), new V3(0, h * 0.5, 0), new V3(0, h - hr, 0)];
    for (let i = 1; i <= 6; i++) { const a = Math.PI - i / 6 * Math.PI; pts.push(new V3(hr + hr * Math.cos(a), h - hr + hr * Math.sin(a), 0)); }
    pts.push(new V3(2 * hr, h - hr * 1.7, 0));
    return pts;
  }
  function buildVillage() {
    const r = rng(909);
    const b = new Batch();
    const p0 = lerp(ZP.diveEnd, ZP.villageEnd, 0.125), p1 = ZP.villageEnd + 0.002;
    function house(p, side, lat, w, d, h, ci) {
      const f = frameAt(p);
      const x = f.pos[0] + f.right[0] * lat * side, z = f.pos[2] + f.right[2] * lat * side;
      if (pathDist(x, h * 0.6, z) < Math.max(w, d) * 0.8 + 4.5) return;
      const yaw = Math.atan2(-f.right[0] * side, -f.right[2] * side);   // 正面朝向航线
      const base = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, groundY(x, z) - 0.2, z);
      const add = (mat, geo, m, color) => b.add(mat, geo, m ? new THREE.Matrix4().multiplyMatrices(base, m) : base, color);
      const col = CANDY_COLS[ci % CANDY_COLS.length];
      add(M.wafer, rbox(w, h, d, 0.6, 4), mat4([0, h / 2, 0]));
      if (ci % 2 === 0) {
        add(M.candy, new THREE.SphereGeometry(0.5, 28, 14, 0, TAU, 0, Math.PI / 2), mat4([0, h - 0.25, 0], null, [w * 1.28, h * 0.78, d * 1.28]), col);
      } else {
        const tri = new THREE.Shape(); tri.moveTo(-w * 0.66, 0); tri.lineTo(w * 0.66, 0); tri.lineTo(0, h * 0.8); tri.closePath();
        add(M.candy, new THREE.ExtrudeGeometry(tri, { depth: d * 1.2, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 3 }), mat4([0, h - 0.2, -d * 0.6]), col);
      }
      // 屋檐糖霜花边 + 滴落
      const edge = [], n = 44;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU, ca = Math.cos(a), sa = Math.sin(a), k = 1 / Math.max(Math.abs(ca), Math.abs(sa));
        const ex = clamp(ca * k, -1, 1) * w * 0.62, ez = clamp(sa * k, -1, 1) * d * 0.62;
        edge.push(new V3(ex, h + 0.1 + Math.sin(a * 9) * 0.16, ez));
        if (i % 3 === 0) add(M.icing, new THREE.SphereGeometry(0.3 + r() * 0.22, 10, 8), mat4([ex, h - 0.25 - r() * 0.4, ez], null, [1, 1.5 + r(), 1]));
      }
      add(M.icing, tubeGeo(edge, 0.34, true, 120, 8));
      add(M.choc, rbox(w * 0.22, h * 0.5, 0.4, 0.3, 3), mat4([0, h * 0.25, d / 2 + 0.02]));
      [-1, 1].forEach(s => {
        const wg = new THREE.CylinderGeometry(0.78, 0.78, 0.3, 20); wg.rotateX(Math.PI / 2);
        add(M.glow, wg, mat4([s * w * 0.3, h * 0.62, d / 2 + 0.02]));
        add(M.icing, new THREE.TorusGeometry(0.86, 0.13, 8, 22), mat4([s * w * 0.3, h * 0.62, d / 2 + 0.14]));
        add(M.icing, rbox(1.5, 0.1, 0.1, 0.04, 1), mat4([s * w * 0.3, h * 0.62, d / 2 + 0.2]));
        add(M.icing, rbox(0.1, 1.5, 0.1, 0.04, 1), mat4([s * w * 0.3, h * 0.62, d / 2 + 0.2]));
        const cg = tubeGeo(canePts(h * 0.86, 0.55), 0.26, false, 30, 10); scaleUV(cg, 7, 1);
        add(M.cane, cg, mat4([s * w * 0.44, 0, d / 2 + 0.35], [0, s > 0 ? Math.PI : 0, 0]));
      });
      add(M.wafer, rbox(1.3, 2.4, 1.3, 0.2, 2), mat4([w * 0.22, h + h * 0.45, -d * 0.15]));
      add(M.snowCap, new THREE.SphereGeometry(0.95, 14, 10), mat4([w * 0.22, h + h * 0.45 + 1.25, -d * 0.15], null, [1, 0.5, 1]));
      // 雪景：厚雪压屋顶 + 墙根雪堆（拱门之后全雪景）
      add(M.snowCap, new THREE.SphereGeometry(1, 14, 10), mat4([-w * 0.25, h + 0.9, -d * 0.2], null, [w * 0.46, 0.55, d * 0.48]));
      add(M.snowCap, new THREE.SphereGeometry(1, 14, 10), mat4([w * 0.25, h + 0.9, d * 0.15], null, [w * 0.42, 0.5, d * 0.42]));
      [-1, 1].forEach(sg => add(M.snowCap, new THREE.SphereGeometry(1, 12, 8), mat4([sg * w * 0.42, 0.15, d * 0.55], null, [2.4, 0.9, 1.6])));
    }
    const ps = [];
    for (let i = 0; i < 9; i++) ps.push(lerp(p0, p1, (i + 0.5) / 9));
    ps.forEach((p, i) => {
      house(p, i % 2 ? 1 : -1, 15 + r() * 6, 7 + r() * 2.5, 6.5 + r() * 2, 5.6 + r() * 1.8, i);
      house(p + 0.006, i % 2 ? -1 : 1, 17 + r() * 8, 6.5 + r() * 3, 6 + r() * 2, 5 + r() * 2, i + 4);
      if (r() < 0.6) house(p + 0.012, i % 2 ? 1 : -1, 32 + r() * 10, 8 + r() * 3, 7 + r() * 2, 6 + r() * 2.5, i + 2);
    });
    // 小镇内部的装饰性拐杖糖拱门（入口结界拱门由 buildGate 单独构建）
    [0.42, 0.82].forEach(k => {
      const p = lerp(p0, p1, k);
      const pts = [];
      for (let j = 0; j <= 18; j++) { const a = j / 18 * Math.PI; pts.push(new V3(...at(p, Math.cos(a) * 11.5, 0))); }
      const H = pts[9].y + 6.2;
      pts.forEach((q, j) => { q.y = Math.sin(j / 18 * Math.PI) * H - 0.4; });
      const g = tubeGeo(pts, 0.65, false, 90, 10); scaleUV(g, 26, 2);
      b.add(M.cane, g);
    });
    b.flush(scene, { name: 'village' });

    // 棒棒糖树
    const lm = [], lc = [], sm = [];
    const disc = new THREE.CylinderGeometry(1, 1, 0.3, 30); disc.rotateX(Math.PI / 2);
    const stick = new THREE.CylinderGeometry(0.2, 0.2, 1, 10); stick.translate(0, -0.5, 0);
    for (let i = 0; i < 30; i++) {
      const p = lerp(p0 - 0.01, p1 + 0.01, r()), f = frameAt(p);
      const side = r() < 0.5 ? -1 : 1, lat = side * (8.5 + r() * 9), rad = 1.7 + r() * 1.6, hgt = 6 + r() * 6;
      const x = f.pos[0] + f.right[0] * lat, z = f.pos[2] + f.right[2] * lat, y = groundY(x, z);
      if (pathDist(x, y + hgt, z) < rad + 4.6) continue;
      const yaw = Math.atan2(f.right[0] * side, f.right[2] * side) + (r() - 0.5) * 0.8;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
      lm.push(new THREE.Matrix4().compose(new V3(x, y + hgt, z), q, new V3(rad, rad, rad)));
      lc.push(['#FFFFFF', '#FFE9F2', '#E8FFF6', '#FFF6DA'][Math.floor(r() * 4)]);
      sm.push(new THREE.Matrix4().compose(new V3(x, y + hgt, z), q, new V3(1, hgt, 1)));
    }
    scene.add(instanced(disc, M.lolli, lm, lc));
    scene.add(instanced(stick, M.stick, sm, null));

    // 半透明软糖（折射）
    const gm = [], gc = [];
    const gum = new THREE.SphereGeometry(0.5, 20, 12, 0, TAU, 0, Math.PI * 0.56);
    for (let i = 0; i < 84; i++) {
      const p = lerp(p0 - 0.02, p1 + 0.02, r()), f = frameAt(p);
      const side = r() < 0.5 ? -1 : 1, lat = side * (5.2 + r() * 12), s = 1.1 + r() * 1.7;
      const x = f.pos[0] + f.right[0] * lat, z = f.pos[2] + f.right[2] * lat, y = groundY(x, z);
      if (pathDist(x, y + s * 0.3, z) < s + 3.8) continue;
      gm.push(new THREE.Matrix4().compose(new V3(x, y - s * 0.06, z), _q.identity(), new V3(s, s * 1.15, s)));
      gc.push(CANDY_COLS[Math.floor(r() * CANDY_COLS.length)]);
    }
    const gumIM = instanced(gum, M.gum, gm, gc, { cast: true });
    gumIM.name = 'gumdrops';
    scene.add(gumIM);
  }

  /* ================= 水晶球（站 3） ================= */
  function buildGlobe() {
    const st = STATIONS[2], f = frameAt(st.p);
    const x = f.pos[0] - f.right[0] * 15, z = f.pos[2] - f.right[2] * 15, R = 6.4;
    const g = new THREE.Group(); g.position.set(x, groundY(x, z), z);
    const b = new Batch();
    b.add(M.gold, new THREE.CylinderGeometry(7.0, 8.0, 2.0, 48), mat4([0, 1.0, 0]));
    b.add(M.teal, new THREE.CylinderGeometry(7.25, 7.25, 0.7, 48), mat4([0, 1.25, 0]));
    b.add(M.icing, new THREE.TorusGeometry(7.2, 0.32, 10, 60), mat4([0, 2.05, 0], [Math.PI / 2, 0, 0]));
    b.add(M.gold, new THREE.TorusGeometry(6.6, 0.22, 10, 60), mat4([0, 2.3, 0], [Math.PI / 2, 0, 0]));
    // 球里的小镇
    const r = rng(55);
    b.add(M.snowCap, new THREE.CylinderGeometry(5.5, 5.2, 0.8, 40), mat4([0, 3.0, 0]));
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + 0.3, rad = 1.4 + r() * 2.4, hx = Math.sin(a) * rad, hz = Math.cos(a) * rad, hh = 0.8 + r() * 0.5;
      b.add(M.wafer, rbox(1.0, hh, 1.0, 0.12, 2), mat4([hx, 3.4 + hh / 2, hz], [0, r() * TAU, 0]));
      b.add(M.candy, new THREE.ConeGeometry(0.85, 0.8, 16), mat4([hx, 3.4 + hh + 0.38, hz]), CANDY_COLS[i % CANDY_COLS.length]);
      b.add(M.glow, new THREE.SphereGeometry(0.1, 8, 6), mat4([hx + 0.55, 3.7, hz]));
    }
    for (let k = 0; k < 3; k++) b.add(M.needle, new THREE.ConeGeometry(1.1 - k * 0.28, 1.3, 14), mat4([0, 4.2 + k * 0.85, 0]));
    b.flush(g, { name: 'globe' });
    const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 36), M.glass);
    glass.position.y = 2.3 + R; glass.castShadow = false; glass.receiveShadow = false; g.add(glass);
    // 球内飘雪
    const n = 240, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, rad = Math.sqrt(r()) * (R - 0.8), y = (r() - 0.35) * (R - 1.6), rr = Math.sqrt(Math.max(0, rad * rad - y * y * 0.6));
      pos[i * 3] = Math.sin(a) * rr; pos[i * 3 + 1] = y; pos[i * 3 + 2] = Math.cos(a) * rr;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const snowIn = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, map: Tex.dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    snowIn.position.y = 2.3 + R; g.add(snowIn);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.dot, color: new THREE.Color(1.0, 0.72, 0.36), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.set(17, 17, 1); halo.position.y = 2.3 + R; g.add(halo);
    const pl = new THREE.PointLight(0xFFC98A, 300, 70, 2); pl.position.set(0, 2.3 + R, 0); g.add(pl);
    scene.add(g); globe = { group: g, snow: snowIn, halo };
  }

  /* ================= 极光雪原 ================= */
  function buildSnowfield() {
    const r = rng(1234);
    // 雪松
    const parts = [];
    for (let k = 0; k < 3; k++) { const c = new THREE.ConeGeometry(2.6 - k * 0.7, 4.2, 12, 2); c.translate(0, 3.6 + k * 2.5, 0); parts.push(c); }
    const tr = new THREE.CylinderGeometry(0.5, 0.7, 2.4, 8); tr.translate(0, 1.2, 0);
    const cone = THREE.mergeGeometries(parts.map(g => g.toNonIndexed()), false);
    const pm = [], pc = [], tm = [];
    const cA = new THREE.Color(COL.needleDeep), cB = new THREE.Color(COL.needle);
    function pine(x, z, s) {
      if (pathDist(x, 6 * s, z) < 12 + 3 * s) return;
      const m = new THREE.Matrix4().compose(new V3(x, groundY(x, z) - 0.3, z), _q.setFromEuler(new THREE.Euler(0, r() * TAU, 0)), new V3(s, s, s));
      pm.push(m); pc.push(_c.copy(cA).lerp(cB, 0.3 + 0.7 * r()).getHex()); tm.push(m);
    }
    // 拱门之后（糖果小镇 → 雪原）雪松渐密；石板街段不再放雪松
    for (let i = 0; i < 220; i++) {
      const q = r(), p = lerp(GATE_P + 0.003, ZP.snowEnd, q * q * 0.45 + q * 0.55);
      const f = frameAt(p);
      const lat = (r() < 0.5 ? -1 : 1) * (14 + r() * 88);
      pine(f.pos[0] + f.right[0] * lat, f.pos[2] + f.right[2] * lat, 0.75 + r() * 1.1);
    }
    for (let i = 0; i < 26; i++) {
      const side = r() < 0.5 ? -1 : 1;
      pine(HOUSE.x + side * (26 + r() * 60), HOUSE.z + 30 - r() * 90, 0.9 + r() * 1.2);
    }
    scene.add(instanced(cone, M.pine, pm, pc));
    scene.add(instanced(tr, M.bark, tm, null));

    // 极光帘幕
    const aurora = (len, amp, phase, y0, y1, zc, xc, ca, cb, inten) => {
      const N = 110, pos = new Float32Array((N + 1) * 6), uv = new Float32Array((N + 1) * 4), idx = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, x = (t - 0.5) * len, z = Math.sin(t * Math.PI * 2.4 + phase) * amp + Math.sin(t * Math.PI * 5.1 + phase * 2.0) * amp * 0.35;
        pos.set([x, y0, z, x, y1, z], i * 6); uv.set([t, 0, t, 1], i * 4);
        if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uTime: U.time, uAurora: U.aurora, uA: { value: new THREE.Color(ca) }, uB: { value: new THREE.Color(cb) }, uI: { value: inten }, uPh: { value: phase } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          uniform float uTime, uI, uPh, uAurora; uniform vec3 uA, uB; varying vec2 vUv;
          void main(){
            float x = vUv.x, y = vUv.y;
            float st = 0.5 + 0.5 * sin(x * 150.0 + sin(x * 17.0 + uTime * 0.35 + uPh) * 4.0 + uTime * 0.9);
            st = mix(0.35, 1.0, st * st);
            float fold = 0.55 + 0.45 * sin(x * 23.0 - uTime * 0.6 + y * 2.4 + uPh);
            float vert = pow(1.0 - y, 1.7) * smoothstep(0.0, 0.07, y);
            float ends = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x);
            float a = vert * ends * st * fold * uI * uAurora;
            vec3 c = mix(uA, uB, smoothstep(0.05, 0.85, y + 0.12 * sin(x * 9.0 + uTime * 0.4)));
            gl_FragColor = vec4(c * a, 1.0);
          }`
      });
      const m = new THREE.Mesh(geo, mat); m.position.set(xc, 0, zc); m.frustumCulled = false; m.renderOrder = -5;
      scene.add(m);
    };
    aurora(520, 42, 0.0, 62, 190, -520, 0, '#35FFB0', '#7A4CFF', 0.9);
    aurora(460, 36, 1.7, 70, 210, -430, 60, '#2CE6D8', '#D44CFF', 0.66);
    aurora(420, 30, 3.1, 58, 170, -350, -70, '#4CFF9A', '#4C8CFF', 0.55);
    aurora(380, 26, 4.4, 80, 200, -600, -40, '#3CFFD0', '#FF4CC8', 0.48);
  }

  /* ================= 姜饼屋（终点） ================= */
  const RIDGE_Y = 11 - 0.6 + (11 + 1.7) * Math.tan(38 * Math.PI / 180);
  function buildHouse() {
    const r = rng(2026);
    const g = new THREE.Group(); g.position.set(HOUSE.x, 0, HOUSE.z);
    const b = new Batch();
    const W = 22, H = 11, D = 17, ov = 1.7, ang = 38 * Math.PI / 180;
    const eaveX = W / 2 + ov, ridgeY = RIDGE_Y, slope = eaveX / Math.cos(ang);
    b.add(M.ginger, rbox(W, H, D, 0.7, 5), mat4([0, H / 2, 0]));
    const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, (W / 2) * Math.tan(ang)); tri.closePath();
    b.add(M.ginger, new THREE.ExtrudeGeometry(tri, { depth: D - 1.2, bevelEnabled: false }), mat4([0, H - 0.6, -(D - 1.2) / 2]));
    [-1, 1].forEach(s => {
      b.add(M.gingerRoof, rbox(slope, 0.95, D + 3.2, 0.4, 5), mat4([s * eaveX / 2, H - 0.6 + eaveX * Math.tan(ang) / 2 + 0.35, 0], [0, 0, -s * ang]));
      // 屋檐糖霜 + 滴落
      const pts = [];
      for (let i = 0; i <= 26; i++) pts.push(new V3(s * (eaveX + 0.25), H - 0.55 + Math.sin(i * 1.3) * 0.18, (i / 26 - 0.5) * (D + 3.0)));
      b.add(M.icing, tubeGeo(pts, 0.55, false, 110, 10));
      for (let i = 0; i < 11; i++) b.add(M.icing, new THREE.SphereGeometry(0.34 + r() * 0.26, 10, 8), mat4([s * (eaveX + 0.25), H - 1.05 - r() * 0.7, (i / 10 - 0.5) * (D + 2.4)], null, [1, 1.6 + r() * 1.2, 1]));
      // 屋顶积雪
      for (let i = 0; i < 6; i++) {
        const t = 0.18 + r() * 0.5, zz = (r() - 0.5) * (D + 1);
        b.add(M.snowCap, new THREE.SphereGeometry(1, 16, 10), mat4([s * eaveX * (1 - t), H - 0.6 + eaveX * Math.tan(ang) * t + 0.95, zz], [0, 0, -s * ang], [2.2 + r() * 2.2, 0.42, 1.8 + r() * 1.8]));
      }
    });
    // 屋脊糖霜
    const ridge = [];
    for (let i = 0; i <= 20; i++) ridge.push(new V3(Math.sin(i * 0.9) * 0.22, ridgeY + 0.55 + Math.sin(i * 1.7) * 0.12, (i / 20 - 0.5) * (D + 3.2)));
    b.add(M.icing, tubeGeo(ridge, 0.72, false, 90, 10));
    // 山墙前沿糖霜
    const front = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, x = (t - 0.5) * 2 * eaveX; front.push(new V3(x, ridgeY - Math.abs(x) * Math.tan(ang) + 0.45 + Math.sin(i * 1.5) * 0.12, D / 2 + 1.65)); }
    b.add(M.icing, tubeGeo(front, 0.5, false, 100, 10));
    // 烟囱
    b.add(M.ginger, rbox(2.6, 6, 2.6, 0.3, 3), mat4([6.6, ridgeY - 1.5, -3.2]));
    b.add(M.icing, tubeGeo(wavyRingPts(1.75, 0.12, 6, 30, 0.1), 0.42, true, 70, 8), mat4([6.6, ridgeY + 1.45, -3.2]));
    b.add(M.snowCap, new THREE.SphereGeometry(1.5, 14, 10), mat4([6.6, ridgeY + 1.9, -3.2], null, [1, 0.55, 1]));
    // 门
    const fz = D / 2 + 0.05;
    b.add(M.choc, rbox(3.7, 5.8, 0.5, 0.6, 4), mat4([0, 2.9, fz]));
    const arch = [];
    for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI; arch.push(new V3(Math.cos(a) * 2.15, 4.6 + Math.sin(a) * 1.7, fz + 0.3)); }
    arch.unshift(new V3(2.15, 0.1, fz + 0.3)); arch.push(new V3(-2.15, 0.1, fz + 0.3));
    b.add(M.icing, tubeGeo(arch, 0.3, false, 80, 8));
    b.add(M.gold, new THREE.SphereGeometry(0.24, 12, 10), mat4([1.2, 2.7, fz + 0.36]));
    // 花环
    b.add(M.needle, new THREE.TorusGeometry(0.95, 0.34, 10, 26), mat4([0, 3.9, fz + 0.42]));
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; b.add(M.candy, new THREE.SphereGeometry(0.17, 10, 8), mat4([Math.cos(a) * 0.95, 3.9 + Math.sin(a) * 0.95, fz + 0.72]), '#FF2D4F'); }
    b.add(M.gold, new THREE.TorusGeometry(0.26, 0.09, 8, 14), mat4([0.24, 3.05, fz + 0.72], [0, 0, 0.5]));
    b.add(M.gold, new THREE.TorusGeometry(0.26, 0.09, 8, 14), mat4([-0.24, 3.05, fz + 0.72], [0, 0, -0.5]));
    // 窗
    [-1, 1].forEach(s => {
      b.add(M.glow, rbox(3.5, 3.5, 0.4, 0.5, 3), mat4([s * 6.3, 5.6, fz]));
      const fr = [];
      for (let i = 0; i <= 32; i++) { const a = i / 32 * TAU, ca = Math.cos(a), sa = Math.sin(a), k = 1 / Math.max(Math.abs(ca), Math.abs(sa)); fr.push(new V3(s * 6.3 + clamp(ca * k, -1, 1) * 1.95, 5.6 + clamp(sa * k, -1, 1) * 1.95, fz + 0.26 + Math.sin(a * 8) * 0.05)); }
      b.add(M.icing, tubeGeo(fr, 0.26, true, 100, 8));
      b.add(M.choc, rbox(3.4, 0.2, 0.2, 0.06, 1), mat4([s * 6.3, 5.6, fz + 0.22]));
      b.add(M.choc, rbox(0.2, 3.4, 0.2, 0.06, 1), mat4([s * 6.3, 5.6, fz + 0.22]));
      const pm = new THREE.CylinderGeometry(1.15, 1.15, 0.3, 26); pm.rotateX(Math.PI / 2);
      b.add(M.lolli, pm, mat4([s * 9.7, 2.5, fz + 0.1]));
      const cg = tubeGeo(canePts(7.6, 0.7), 0.34, false, 34, 10); scaleUV(cg, 9, 1);
      b.add(M.cane, cg, mat4([s * 2.9, 0, fz + 1.2], [0, s > 0 ? Math.PI : 0, 0]));
    });
    const rw = new THREE.CylinderGeometry(1.8, 1.8, 0.4, 30); rw.rotateX(Math.PI / 2);
    b.add(M.glow, rw, mat4([0, 14.6, fz]));
    b.add(M.icing, new THREE.TorusGeometry(1.95, 0.28, 10, 34), mat4([0, 14.6, fz + 0.24]));
    b.add(M.choc, rbox(3.5, 0.2, 0.2, 0.06, 1), mat4([0, 14.6, fz + 0.24]));
    b.add(M.choc, rbox(0.2, 3.5, 0.2, 0.06, 1), mat4([0, 14.6, fz + 0.24]));
    // 饼干踏脚石 + 拐杖糖栅栏 + 灯柱
    for (let k = 0; k < 7; k++) b.add(M.ginger, new THREE.CylinderGeometry(1.5, 1.65, 0.34, 22), mat4([Math.sin(k * 1.3) * 1.3, 0.14, D / 2 + 3.2 + k * 3.3]));
    for (let x = -21; x <= 21; x += 3) {
      if (Math.abs(x) < 4) continue;
      const cg = tubeGeo(canePts(2.9, 0.42), 0.22, false, 24, 8); scaleUV(cg, 5, 1);
      b.add(M.cane, cg, mat4([x, 0, D / 2 + 13], [0, r() < 0.5 ? 0 : Math.PI, 0]));
    }
    [-5.2, 5.2].forEach(x => {
      b.add(M.stick, new THREE.CylinderGeometry(0.16, 0.2, 4.4, 10), mat4([x, 2.2, D / 2 + 8]));
      b.add(M.glow, new THREE.SphereGeometry(0.6, 16, 12), mat4([x, 4.7, D / 2 + 8]));
      b.add(M.gold, new THREE.TorusGeometry(0.62, 0.09, 8, 20), mat4([x, 4.7, D / 2 + 8], [Math.PI / 2, 0, 0]));
      b.add(M.snowCap, new THREE.SphereGeometry(0.62, 12, 8), mat4([x, 5.2, D / 2 + 8], null, [1, 0.45, 1]));
    });
    // 墙根雪堆
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.add(M.snowCap, new THREE.SphereGeometry(1, 14, 10), mat4([Math.cos(a) * (W / 2 + 1.5), 0.2, Math.sin(a) * (D / 2 + 1.5)], null, [3.4, 1.5, 3.4])); }
    b.flush(g, { name: 'house' });
    // 屋檐与屋脊的半透明软糖
    const gm = [], gc = [];
    const gum = new THREE.SphereGeometry(0.5, 18, 12, 0, TAU, 0, Math.PI * 0.56);
    for (let i = 0; i < 12; i++) {
      const z = (i / 11 - 0.5) * (D + 2.4);
      [-1, 1].forEach(s => { gm.push(new THREE.Matrix4().compose(new V3(s * (eaveX - 1.6), H + 0.15 + 0.2, z), _q.identity(), new V3(1.25, 1.4, 1.25))); gc.push(CANDY_COLS[(i + (s > 0 ? 3 : 0)) % CANDY_COLS.length]); });
      gm.push(new THREE.Matrix4().compose(new V3(0, ridgeY + 1.2, z), _q.identity(), new V3(1.3, 1.5, 1.3))); gc.push(CANDY_COLS[(i + 5) % CANDY_COLS.length]);
    }
    g.add(instanced(gum, M.gum, gm, gc));
    // 暖光
    const dl = new THREE.PointLight(0xFFA850, 520, 75, 2); dl.position.set(0, 4.2, D / 2 + 4.5); g.add(dl);
    const wl = new THREE.PointLight(0xFFB868, 260, 55, 2); wl.position.set(0, 8, D / 2 + 14); g.add(wl);
    lights.door = dl;
    // 炊烟
    const sm = new THREE.SpriteMaterial({ map: Tex.dot, color: 0xdfe6ff, transparent: true, opacity: 0.2, depthWrite: false, fog: true });
    for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(sm.clone()); g.add(s); smoke.push({ s, t: i / 7 }); }
    scene.add(g);
  }

  /* ================= 远山 ================= */
  function buildMountains() {
    const N = 96, pos = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = i / N * TAU, rad = 560 + Math.sin(a * 3) * 60;
      const hgt = 60 + 150 * fbm2(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 9, 4);
      const x = Math.sin(a) * rad, z = -250 + Math.cos(a) * rad;
      pos.push(x, -20, z, x * 0.94, hgt, (z + 250) * 0.94 - 250);
      const c0 = new THREE.Color('#14144A'), c1 = new THREE.Color('#4A4A9A');
      col.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
      if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, M.mount); m.frustumCulled = false; scene.add(m);
  }

  /* ================= 站点礼物盒 ================= */
  function buildBoxes() {
    STATIONS.forEach((st, i) => {
      const f = frameAt(st.p);
      const g = new THREE.Group();
      // 礼物盒按「到站时镜头会看到什么」来摆：位于画面右上方、主角前方，不会被姜饼人挡住
      const cp = new V3(), ct = new V3();
      camPoseAt(st.p, cp, ct);
      const v = ct.clone().sub(cp).normalize();
      const r = new V3().crossVectors(v, new V3(0, 1, 0)).normalize();
      const u = new V3().crossVectors(r, v);
      const D = 15.5, RX = 2.9, UY = 1.25;
      const p = [cp.x + v.x * D + r.x * RX + u.x * UY,
                 cp.y + v.y * D + r.y * RX + u.y * UY,
                 cp.z + v.z * D + r.z * RX + u.z * UY];
      g.position.set(p[0], p[1], p[2]);
      const body = new THREE.Mesh(rbox(1.5, 1.2, 1.5, 0.12, 3), new THREE.MeshPhysicalMaterial({ color: st.accent, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
      const lid = new THREE.Group();
      const lidM = new THREE.Mesh(rbox(1.64, 0.44, 1.64, 0.12, 3), new THREE.MeshPhysicalMaterial({ color: st.accent2, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
      lidM.position.y = 0.2; lid.add(lidM);
      const bb = new Batch();
      bb.add(Hero.M.gold, new THREE.TorusGeometry(0.3, 0.09, 8, 20), mat4([0.3, 0.55, 0], [0, 0, 0.55]));
      bb.add(Hero.M.gold, new THREE.TorusGeometry(0.3, 0.09, 8, 20), mat4([-0.3, 0.55, 0], [0, 0, -0.55]));
      bb.add(Hero.M.gold, new THREE.SphereGeometry(0.16, 12, 10), mat4([0, 0.46, 0]));
      bb.flush(lid);
      const rb = new Batch();
      rb.add(Hero.M.gold, new THREE.BoxGeometry(1.53, 1.22, 0.26), mat4([0, 0, 0]));
      rb.add(Hero.M.gold, new THREE.BoxGeometry(0.26, 1.22, 1.53), mat4([0, 0, 0]));
      rb.flush(g);
      lid.position.y = 0.6; g.add(body, lid);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.dot, color: new THREE.Color(1.0, 0.74, 0.34), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      halo.scale.set(7, 7, 1); g.add(halo);
      g.traverse(o => { if (o.isMesh) o.castShadow = true; });
      scene.add(g);
      boxes.push({ g, body, lid, halo, base: new V3(p[0], p[1], p[2]), t: i * 1.37, state: 'idle' });
    });
  }

  /* ================= 飘雪 / 光尘 / 星屑 ================= */
  const P_VERT = `
    attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
    uniform float uTime, uPx, uMaxR, uFocus, uFall; uniform vec3 uBox, uCam, uWind;
    varying vec3 vCol; varying float vA; varying float vZ;
    void main(){
      vec3 world;
      #ifdef WRAP
        vec3 p = position * uBox;
        p.y -= uTime * uFall * (0.7 + 0.6 * fract(position.x * 91.7));
        p.x += uTime * uWind.x + sin(uTime * 0.7 + position.y * 31.0) * 0.7;
        p.z += uTime * uWind.z + cos(uTime * 0.5 + position.x * 27.0) * 0.7;
        world = uCam + mod(p - uCam, uBox) - uBox * 0.5;
      #else
        world = position;
      #endif
      vec4 mv = viewMatrix * vec4(world, 1.0);
      gl_Position = projectionMatrix * mv;
      float dist = max(-mv.z, 0.05);
      float px = aSize * uPx / dist;
      float coc = clamp((dist - uFocus) / dist, -1.0, 1.0);
      float fp = px + abs(coc) * uMaxR * 2.0;
      gl_PointSize = clamp(fp, 1.5, 190.0);
      float e = clamp(pow(px / fp, 1.45), 0.035, 1.0);
      vA = aAlpha * e * smoothstep(0.25, 1.4, dist);
      #ifdef WRAP
        vA *= 1.0 - smoothstep(uBox.x * 0.40, uBox.x * 0.5, length(world - uCam));
      #endif
      vCol = aColor; vZ = dist;
    }`;
  const P_FRAG = `
    uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear, uFar, uAdd;
    varying vec3 vCol; varying float vA; varying float vZ;
    void main(){
      vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard;
      float d = texture2D(tDepth, gl_FragCoord.xy / uRes).x;
      float sceneZ = (uNear * uFar) / (uFar - d * (uFar - uNear));
      if (vZ > sceneZ + 0.02) discard;
      float a = smoothstep(1.0, 0.5, r) * vA;
      gl_FragColor = vec4(vCol * a, a * (1.0 - uAdd));
    }`;
  function pMat(wrap, additive, pu) {
    return new THREE.ShaderMaterial({
      defines: wrap ? { WRAP: 1 } : {}, vertexShader: P_VERT, fragmentShader: P_FRAG, transparent: true, depthTest: false, depthWrite: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: Object.assign({
        uTime: U.time, uPx: { value: 800 }, uMaxR: { value: 10 }, uFocus: { value: 8 }, uFall: { value: 1.2 }, uAdd: { value: additive ? 1 : 0 },
        uBox: { value: new V3(70, 46, 70) }, uCam: { value: new V3() }, uWind: { value: new V3(0.9, 0, 0.35) },
        tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.3 }, uFar: { value: 1500 }
      }, pu || {})
    });
  }
  function buildParticles() {
    const r = rng(606);
    const n = 2600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), al = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r();
      const k = 0.8 + r() * 0.2; col[i * 3] = 0.92 * k; col[i * 3 + 1] = 0.96 * k; col[i * 3 + 2] = 1.0; size[i] = 0.07 + r() * 0.11; al[i] = 0.55 + r() * 0.45;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    snowPts = new THREE.Points(g, pMat(true, false, { uFall: { value: 1.5 } })); snowPts.frustumCulled = false; pscene.add(snowPts);

    const m = 520, mp = new Float32Array(m * 3), mc = new Float32Array(m * 3), ms = new Float32Array(m), ma = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      mp[i * 3] = r(); mp[i * 3 + 1] = r(); mp[i * 3 + 2] = r();
      const warm = r() < 0.7; mc[i * 3] = warm ? 1.6 : 0.5; mc[i * 3 + 1] = warm ? 1.05 : 1.2; mc[i * 3 + 2] = warm ? 0.45 : 1.5; ms[i] = 0.045 + r() * 0.07; ma[i] = 0.35 + r() * 0.65;
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(mp, 3)); g2.setAttribute('aColor', new THREE.BufferAttribute(mc, 3));
    g2.setAttribute('aSize', new THREE.BufferAttribute(ms, 1)); g2.setAttribute('aAlpha', new THREE.BufferAttribute(ma, 1));
    motePts = new THREE.Points(g2, pMat(true, true, { uFall: { value: 0.12 }, uBox: { value: new V3(44, 30, 44) }, uWind: { value: new V3(0.25, 0, 0.1) } }));
    motePts.frustumCulled = false; pscene.add(motePts);

    const mkDyn = count => {
      const dg = new THREE.BufferGeometry();
      dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      dg.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      dg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
      dg.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
      const pts = new THREE.Points(dg, pMat(false, true)); pts.frustumCulled = false; pscene.add(pts);
      return pts;
    };
    trailPts = mkDyn(140); trailPts.userData = { n: 140, i: 0, life: new Float32Array(140), vel: new Float32Array(140 * 3), grav: new Float32Array(140) };
    burstPts = mkDyn(200); burstPts.userData = { n: 200, i: 0, life: new Float32Array(200), vel: new Float32Array(200 * 3), grav: new Float32Array(200) };
  }
  function emit(pts, p, v, color, size, life, grav) {
    const u = pts.userData, i = u.i; u.i = (i + 1) % u.n;
    const a = pts.geometry.attributes;
    a.position.setXYZ(i, p.x, p.y, p.z); a.aColor.setXYZ(i, color[0], color[1], color[2]); a.aSize.setX(i, size); a.aAlpha.setX(i, 1);
    u.vel[i * 3] = v.x; u.vel[i * 3 + 1] = v.y; u.vel[i * 3 + 2] = v.z; u.life[i] = life; u.grav[i] = grav || 0;
  }
  function stepDyn(pts, dt) {
    const u = pts.userData, a = pts.geometry.attributes, L = u.life;
    for (let i = 0; i < u.n; i++) {
      if (L[i] <= 0) { if (a.aAlpha.getX(i) !== 0) a.aAlpha.setX(i, 0); continue; }
      L[i] -= dt;
      a.position.setXYZ(i, a.position.getX(i) + u.vel[i * 3] * dt, a.position.getY(i) + u.vel[i * 3 + 1] * dt, a.position.getZ(i) + u.vel[i * 3 + 2] * dt);
      u.vel[i * 3 + 1] -= u.grav[i] * dt;
      a.aAlpha.setX(i, clamp(L[i] * 1.6, 0, 1));
    }
    a.position.needsUpdate = true; a.aAlpha.needsUpdate = true; a.aColor.needsUpdate = true; a.aSize.needsUpdate = true;
  }

  /* ================= 站点礼物盒：开盒爆开 ================= */
  function burstBox(i) {
    const bx = boxes[i]; if (!bx) return;
    bx.state = 'bursting'; bx.t = 0;
    S.burst = { i, t: 0, opened: false };
    const r = rng(1000 + i), p = bx.g.position;
    for (let k = 0; k < 150; k++) {
      const a = r() * TAU, e = (r() - 0.3) * 1.6, sp = 3 + r() * 8;
      const c = new THREE.Color(CANDY_COLS[Math.floor(r() * CANDY_COLS.length)]);
      emit(burstPts, p, { x: Math.cos(a) * Math.cos(e) * sp, y: Math.sin(e) * sp + 3, z: Math.sin(a) * Math.cos(e) * sp },
        r() < 0.5 ? [c.r * 3.2 + 0.4, c.g * 3.2 + 0.4, c.b * 3.2 + 0.4] : [3.0, 2.4, 1.2], 0.1 + r() * 0.16, 0.9 + r() * 0.9, 6);
    }
  }
  function resetBoxes() {
    boxes.forEach(b => { b.state = 'idle'; b.g.visible = true; b.t = 0; b.lid.position.set(0, 0.6, 0); b.lid.rotation.set(0, 0, 0); b.lid.scale.setScalar(1); b.body.scale.setScalar(1); });
    S.burst = null;
  }

  /* ================= 每帧更新 ================= */
  function update(t, dt, camera, heroPos, post) {
    U.time.value = t;
    sky.position.copy(camera.position);
    // 主光跟随主角（阴影相机对准）
    const snap = 46 / 2048 * 4;
    const hx = Math.round(heroPos.x / snap) * snap, hy = Math.round(heroPos.y / snap) * snap, hz = Math.round(heroPos.z / snap) * snap;
    lights.key.target.position.set(hx, hy, hz);
    lights.key.position.set(hx + keyDir.x * 160, hy + keyDir.y * 160, hz + keyDir.z * 160);
    lights.sun.target.position.copy(heroPos);
    lights.sun.position.copy(heroPos).addScaledVector(sunDir, 160);
    // 冷蓝轮廓光：从镜头对面打回来
    const fwd = new V3(); camera.getWorldDirection(fwd);
    const right = new V3().crossVectors(fwd, camera.up).normalize();
    const rd = fwd.clone().multiplyScalar(0.85).addScaledVector(right, -0.6).add(new V3(0, 0.42, 0)).normalize();
    lights.rim.target.position.copy(heroPos); lights.rim.position.copy(heroPos).addScaledVector(rd, 100);
    lights.fill.target.position.copy(heroPos);
    lights.fill.position.copy(camera.position).addScaledVector(right, -3).add(new V3(0, 2, 0));
    // 石板街装饰在结界前后平滑淡出；极光在拱门之后渐强
    const p = S.p;
    U.streetFade.value = 1 - smoothstep(GATE_P - 0.028, GATE_P + 0.018, p);
    U.aurora.value = (0.02 + 0.98 * smoothstep(GATE_P, lerp(ZP.villageEnd, ZP.snowEnd, 0.3), p) * (1 - 0.5 * smoothstep(0.9, 1, p))) * (0.85 + 0.15 * Math.sin(t * 0.7));
    updateGate(dt);

    // 站点礼物盒
    for (let i = 0; i < boxes.length; i++) {
      const bx = boxes[i];
      if (bx.state === 'gone') { bx.g.visible = false; continue; }
      if (bx.state === 'bursting') {
        bx.t += dt;
        const k = clamp(bx.t / 0.9, 0, 1);
        bx.lid.position.y = 0.6 + easeOutCubic(k) * 3.6; bx.lid.rotation.z = k * 2.2; bx.lid.rotation.x = k * 1.3;
        bx.lid.scale.setScalar(1 - 0.6 * smoothstep(0.35, 1, k));
        bx.body.scale.setScalar(1 - smoothstep(0.25, 0.85, k));
        bx.halo.material.opacity = 0.55 + 0.9 * Math.sin(Math.min(1, bx.t / 0.5) * Math.PI);
        if (k >= 1) { bx.g.visible = false; bx.state = 'gone'; }
      } else {
        bx.t += dt;
        const hov = (S.waiting === i) ? S.boxHover : 0;
        bx.g.position.set(bx.base.x, bx.base.y + Math.sin(t * 1.6 + i) * 0.22, bx.base.z);
        bx.g.rotation.y = t * 0.6 + i;
        bx.g.scale.setScalar(1 + hov * 0.14 + 0.03 * Math.sin(t * 3 + i));
        bx.halo.material.opacity = 0.42 + 0.2 * Math.sin(t * 2.6 + i) + hov * 0.35;
      }
    }
    if (S.burst) {
      S.burst.t += dt;
      if (!S.burst.opened && S.burst.t > 0.62) { S.burst.opened = true; openSign(S.burst.i); }
      if (S.burst.t > 1.9) S.burst = null;
    }
    stepDyn(burstPts, dt); stepDyn(trailPts, dt);

    if (globe) { globe.snow.rotation.y = t * 0.25; globe.halo.material.opacity = 0.42 + 0.1 * Math.sin(t * 1.3); }
    for (let i = 0; i < smoke.length; i++) {
      const k = smoke[i]; k.t = (k.t + dt * 0.16) % 1;
      k.s.position.set(6.6 + Math.sin(k.t * 5 + i) * 0.8 + k.t * 2.4, RIDGE_Y + 2.2 + k.t * 9, -3.2 + k.t * 1.2);
      const sc = 1.6 + k.t * 4.2; k.s.scale.set(sc, sc, 1); k.s.material.opacity = 0.22 * Math.sin(k.t * Math.PI);
    }
    // 粒子参数
    const h = post.h, P = post.P;
    [snowPts, motePts, trailPts, burstPts].forEach(pt => {
      const u = pt.material.uniforms;
      u.uPx.value = h / (2 * Math.tan(camera.fov * Math.PI / 360)); u.uMaxR.value = P.maxR * 2; u.uFocus.value = P.focus;
      u.uCam.value.copy(camera.position); u.tDepth.value = post.rtScene.depthTexture; u.uRes.value.set(post.w, post.h);
      u.uNear.value = camera.near; u.uFar.value = camera.far;
    });
  }

  function build(renderer) {
    for (let i = 0; i <= 1500; i++) pathSamples.push(trackPos(i / 1500));
    const _cp = new V3(), _ct = new V3();
    for (let i = 0; i <= 600; i++) {
      camPoseAt(i / 600, _cp, _ct);
      camSamples.push([_cp.x, _cp.y, _cp.z]);
    }
    scene.fog = new THREE.FogExp2(0x16153F, 0.0042);
    buildMaterials();
    buildSky(); buildLights(); buildGround(); buildTree(); buildStreet(); buildGifts();
    buildVillage(); buildGate(); buildRails(); buildGlobe(); buildSnowfield();
    buildHouse(); buildMountains(); buildBoxes(); buildParticles();
    // 环境反射：把夜空烘成一张环境贴图
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { uLight: { value: sunDir } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uLight;
        void main(){ vec3 d = normalize(vD); float h = d.y;
          vec3 c = mix(vec3(0.10, 0.07, 0.22), vec3(0.03, 0.03, 0.13), smoothstep(-0.1, 0.4, h));
          c = mix(c, vec3(0.012, 0.014, 0.06), smoothstep(0.3, 0.9, h));
          float m = max(dot(d, normalize(uLight)), 0.0);
          c += vec3(1.0, 0.6, 0.25) * (pow(m, 6.0) * 1.2 + pow(m, 60.0) * 8.0);
          c += vec3(0.7, 0.78, 1.0) * pow(max(dot(d, normalize(vec3(-0.6, 0.5, 0.5))), 0.0), 12.0) * 1.4;
          c = mix(c, vec3(0.22, 0.22, 0.36), smoothstep(0.0, -0.4, h));
          gl_FragColor = vec4(c, 1.0); }`
    })));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(es, 0.02, 0.1, 100).texture;
    pm.dispose();
  }

  return {
    scene, pscene, build, update, boxes, lights, burstBox, resetBoxes, emit, keyDir, sunDir, U,
    triggerGate, resetGate, get gate() { return gate; },
    get trailPts() { return trailPts; }, get burstPts() { return burstPts; }
  };
})();
