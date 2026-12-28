/* =========================================================
 *  post.js — 电影感后期：景深散景 / 体积光 / 运动模糊 / 柔光 / 调色
 *  全部用自写着色器，不依赖任何外部后期库
 * ========================================================= */
'use strict';

const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const GLSL_COMMON = `
uniform float uNear, uFar, uFocus, uAperture;
float linZ(float d){ return (uNear * uFar) / (uFar - d * (uFar - uNear)); }
float cocOf(float dist){
  float c = (dist - uFocus) / max(dist, 0.001);
  c = c > 0.0 ? pow(c, 1.35) : c;
  return clamp(c * uAperture, -1.0, 1.0);
}`;

function PostFX(renderer, opts) {
  this.r = renderer;
  this.msaa = opts.msaa;
  this.w = 2; this.h = 2;
  this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  this.quad.frustumCulled = false;
  this.qscene = new THREE.Scene(); this.qscene.add(this.quad);
  this.qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  this.P = {
    focus: 8, aperture: 1, maxR: 6, exposure: 1.0, bloom: 0.55, vignette: 0.3, saturation: 1.1,
    shutter: 0.55, godI: 0, lightUv: new THREE.Vector2(0.5, 0.5), sharp: 0.22
  };
  this.prevView = new THREE.Matrix4();
  this.hasPrev = false;
  this.mCopy = this._copyMat();
  this._m1 = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._m3 = new THREE.Matrix4();
  this._mk();
}
PostFX.prototype._mk = function () {
  const U = v => ({ value: v });
  const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const cam = () => ({ uNear: U(0.3), uFar: U(1500), uFocus: U(8), uAperture: U(1) });

  /* 1. 半分辨率预滤：颜色 + 弥散圆 */
  this.mPre = mk(GLSL_COMMON + `
    uniform sampler2D tColor, tDepth; uniform vec2 uTexel; varying vec2 vUv;
    void main(){
      vec3 c = vec3(0.0);
      c += texture2D(tColor, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
      c += texture2D(tColor, vUv + uTexel * vec2( 0.5, -0.5)).rgb;
      c += texture2D(tColor, vUv + uTexel * vec2(-0.5,  0.5)).rgb;
      c += texture2D(tColor, vUv + uTexel * vec2( 0.5,  0.5)).rgb;
      c = min(c * 0.25, vec3(24.0));
      float d = texture2D(tDepth, vUv).x;
      gl_FragColor = vec4(c, cocOf(linZ(d)));
    }`, Object.assign({ tColor: U(null), tDepth: U(null), uTexel: U(new THREE.Vector2()) }, cam()));

  /* 2. 散景采集：黄金角螺旋，奶油般的光斑 */
  this.mGather = mk(`
    uniform sampler2D tHalf; uniform vec2 uTexel; uniform float uMaxR; varying vec2 vUv;
    void main(){
      vec4 c0 = texture2D(tHalf, vUv);
      float centerCoc = c0.a, centerSize = abs(centerCoc) * uMaxR;
      vec3 acc = c0.rgb; float tot = 1.0; float fg = 0.0;
      float radius = 0.7;
      for (int i = 0; i < 72; i++) {
        if (radius >= uMaxR) break;
        float ang = float(i) * 2.39996323;
        vec4 s = texture2D(tHalf, vUv + vec2(cos(ang), sin(ang)) * uTexel * radius);
        float sSize = abs(s.a) * uMaxR;
        if (s.a < centerCoc) { sSize = clamp(sSize, 0.0, centerSize * 2.0); fg = max(fg, sSize >= radius ? -s.a : 0.0); }
        float m = smoothstep(radius - 0.5, radius + 0.5, sSize);
        acc += mix(acc / tot, s.rgb, m); tot += 1.0;
        radius += 0.62 / radius;
      }
      gl_FragColor = vec4(acc / tot, fg);
    }`, { tHalf: U(null), uTexel: U(new THREE.Vector2()), uMaxR: U(6) });

  /* 3. 体积光遮罩：只取天空（未被遮挡的光源） */
  this.mGodMask = mk(`
    uniform sampler2D tColor, tDepth; uniform vec2 uLightUv; uniform float uGodI; varying vec2 vUv;
    void main(){
      float d = texture2D(tDepth, vUv).x;
      float sky = step(0.99995, d);
      vec3 c = min(texture2D(tColor, vUv).rgb, vec3(3.5));
      float fall = pow(clamp(1.0 - distance(vUv, uLightUv) * 1.55, 0.0, 1.0), 3.0);
      gl_FragColor = vec4(c * sky * fall * uGodI, 1.0);
    }`, { tColor: U(null), tDepth: U(null), uLightUv: U(new THREE.Vector2(0.5, 0.5)), uGodI: U(0) });

  /* 4. 体积光：朝光源方向做径向模糊 */
  this.mGodBlur = mk(`
    uniform sampler2D tMask; uniform vec2 uLightUv; varying vec2 vUv;
    void main(){
      const int N = 40;
      vec2 delta = (vUv - uLightUv) * (0.92 / float(N));
      vec2 uv = vUv; vec3 acc = vec3(0.0); float w = 1.0, tot = 0.0;
      for (int i = 0; i < N; i++) { acc += texture2D(tMask, uv).rgb * w; tot += w; w *= 0.965; uv -= delta; }
      gl_FragColor = vec4(acc / tot, 1.0);
    }`, { tMask: U(null), uLightUv: U(new THREE.Vector2(0.5, 0.5)) });

  /* 5. 景深合成 + 体积光叠加 */
  this.mComp = mk(GLSL_COMMON + `
    uniform sampler2D tColor, tDepth, tBlur, tGod; varying vec2 vUv;
    void main(){
      vec4 sharp = texture2D(tColor, vUv);
      float coc = cocOf(linZ(texture2D(tDepth, vUv).x));
      vec4 blur = texture2D(tBlur, vUv);
      float k = smoothstep(0.06, 0.55, max(abs(coc), blur.a));
      vec3 col = mix(sharp.rgb, blur.rgb, k);
      col += texture2D(tGod, vUv).rgb;
      gl_FragColor = vec4(col, sharp.a);
    }`, Object.assign({ tColor: U(null), tDepth: U(null), tBlur: U(null), tGod: U(null) }, cam()));

  /* 6. 运动模糊：按上一帧相机矩阵重投影（主角被遮罩保护，保持清晰） */
  this.mMB = mk(`
    uniform sampler2D tColor, tDepth; uniform mat4 uReproj; uniform float uShutter; uniform vec2 uRes; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tColor, vUv);
      float d = texture2D(tDepth, vUv).x;
      vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 prev = uReproj * ndc; prev.xy /= prev.w;
      vec2 vel = (ndc.xy - prev.xy) * 0.5 * uShutter * (1.0 - step(c.a, 0.5));
      float len = length(vel * uRes);
      if (len < 0.6) { gl_FragColor = vec4(c.rgb, 1.0); return; }
      float k = min(1.0, 26.0 / len);
      vel *= k;
      vec3 acc = c.rgb;
      for (int i = 1; i <= 8; i++) { float f = float(i) / 8.0 - 0.5; acc += texture2D(tColor, vUv + vel * f).rgb; }
      gl_FragColor = vec4(acc / 9.0, 1.0);
    }`, { tColor: U(null), tDepth: U(null), uReproj: U(new THREE.Matrix4()), uShutter: U(0.5), uRes: U(new THREE.Vector2()) });

  /* 7. 柔光：高亮提取 + 逐级降采样 / 升采样 */
  this.mBloomPre = mk(`
    uniform sampler2D tColor; uniform vec2 uTexel; uniform float uThresh, uKnee; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tColor, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, -1.0)).rgb
             + texture2D(tColor, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, 1.0)).rgb;
      c = min(c * 0.25, vec3(30.0));
      float br = max(c.r, max(c.g, c.b));
      float soft = clamp(br - uThresh + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4);
      float k = max(soft, br - uThresh) / max(br, 1e-4);
      gl_FragColor = vec4(c * k, 1.0);
    }`, { tColor: U(null), uTexel: U(new THREE.Vector2()), uThresh: U(1.0), uKnee: U(0.7) });
  this.mDown = mk(`
    uniform sampler2D tColor; uniform vec2 uTexel; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tColor, vUv).rgb * 4.0;
      c += texture2D(tColor, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, -1.0)).rgb;
      c += texture2D(tColor, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, 1.0)).rgb;
      gl_FragColor = vec4(c / 8.0, 1.0);
    }`, { tColor: U(null), uTexel: U(new THREE.Vector2()) });
  this.mUp = mk(`
    uniform sampler2D tColor, tAdd; uniform vec2 uTexel; uniform float uMix; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tColor, vUv + uTexel * vec2(-1.0, 0.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, 0.0)).rgb
             + texture2D(tColor, vUv + uTexel * vec2(0.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(0.0, 1.0)).rgb;
      c = c * 0.166 + texture2D(tColor, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 0.083 + texture2D(tColor, vUv + uTexel * vec2(1.0, -1.0)).rgb * 0.083
        + texture2D(tColor, vUv + uTexel * vec2(-1.0, 1.0)).rgb * 0.083 + texture2D(tColor, vUv + uTexel * vec2(1.0, 1.0)).rgb * 0.083;
      gl_FragColor = vec4(c * uMix + texture2D(tAdd, vUv).rgb, 1.0);
    }`, { tColor: U(null), tAdd: U(null), uTexel: U(new THREE.Vector2()), uMix: U(1.0) });

  /* 8. 成片：锐化 + 曝光 + 电影曲线 + 饱和度 + 暗角 + sRGB */
  this.mFinal = mk(`
    uniform sampler2D tColor, tBloom; uniform vec2 uTexel, uGateUv;
    uniform float uExposure, uBloom, uVig, uSat, uSharp, uGateFx, uAspect; varying vec2 vUv;
    vec3 curve(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      // 穿越结界：短促径向折射扭曲（0.4–0.5 秒衰减）
      vec2 off = vec2(0.0);
      float gRing = 0.0;
      if (uGateFx > 0.001) {
        vec2 q = (vUv - uGateUv) * vec2(uAspect, 1.0);
        float r = length(q);
        float front = (1.0 - uGateFx) * 0.85;
        gRing = sin((r - front) * 38.0) * exp(-abs(r - front) * 14.0) * uGateFx;
        off = (q / max(r, 0.001)) * gRing * 0.014 / vec2(uAspect, 1.0);
      }
      vec3 c = texture2D(tColor, clamp(vUv + off, vec2(0.0), vec2(1.0))).rgb;
      vec3 nb = texture2D(tColor, clamp(vUv + off + vec2(uTexel.x, 0.0), vec2(0.0), vec2(1.0))).rgb
              + texture2D(tColor, clamp(vUv + off - vec2(uTexel.x, 0.0), vec2(0.0), vec2(1.0))).rgb
              + texture2D(tColor, clamp(vUv + off + vec2(0.0, uTexel.y), vec2(0.0), vec2(1.0))).rgb
              + texture2D(tColor, clamp(vUv + off - vec2(0.0, uTexel.y), vec2(0.0), vec2(1.0))).rgb;
      c = max(c + (c - nb * 0.25) * uSharp, vec3(0.0));
      c += texture2D(tBloom, vUv).rgb * uBloom;
      c += (vec3(0.55, 0.90, 1.20) * abs(gRing) * 0.30 + vec3(1.10, 0.85, 0.55) * max(gRing, 0.0) * 0.20) * uGateFx;
      c *= uExposure;
      float m = max(c.r, max(c.g, c.b));
      vec3 hue = c * (curve(vec3(m)).r / max(m, 1e-4));      // 保色相：糖果色不被洗白
      c = mix(hue, curve(c), 0.42);                           // 高光仍柔和滚向白
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      c += (1.0 - smoothstep(0.0, 0.42, l)) * vec3(0.006, 0.004, 0.026);   // 暗部偏靛蓝
      vec2 q = (vUv - 0.5) * vec2(1.0, 0.92);
      c *= mix(1.0 - uVig, 1.0, smoothstep(0.86, 0.28, length(q)));
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0);
    }`, { tColor: U(null), tBloom: U(null), uTexel: U(new THREE.Vector2()), uExposure: U(1), uBloom: U(0.5), uVig: U(0.3), uSat: U(1.1), uSharp: U(0.2),
      uGateFx: U(0), uGateUv: U(new THREE.Vector2(0.5, 0.5)), uAspect: U(1.6) });
};
PostFX.prototype._rt = function (w, h, o) {
  return new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), Object.assign({
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false
  }, o || {}));
};
PostFX.prototype.setSize = function (w, h) {
  w = Math.max(8, w | 0); h = Math.max(8, h | 0);
  if (w === this.w && h === this.h) return;
  this.w = w; this.h = h;
  const old = [this.rtScene, this.rtHalfA, this.rtHalfB, this.rtGodA, this.rtGodB, this.rtComp, this.rtMB].concat(this.mips || [], this.ups || []);
  old.forEach(t => { if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } });
  this.rtScene = this._rt(w, h, { depthBuffer: true, samples: this.msaa });
  this.rtScene.depthTexture = new THREE.DepthTexture(w, h);
  const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
  this.rtHalfA = this._rt(hw, hh); this.rtHalfB = this._rt(hw, hh);
  this.rtGodA = this._rt(hw / 2, hh / 2); this.rtGodB = this._rt(hw / 2, hh / 2);
  this.rtComp = this._rt(w, h); this.rtMB = this._rt(w, h);
  this.mips = []; this.ups = [];
  let mw = hw, mh = hh;
  for (let i = 0; i < 6 && mw >= 6 && mh >= 6; i++) {
    this.mips.push(this._rt(mw, mh)); this.ups.push(this._rt(mw, mh));
    mw = Math.ceil(mw / 2); mh = Math.ceil(mh / 2);
  }
  this.hasPrev = false;
};
PostFX.prototype._pass = function (mat, target) {
  this.quad.material = mat;
  this.r.setRenderTarget(target);
  this.r.render(this.qscene, this.qcam);
};
PostFX.prototype.render = function (scene, camera, particleScene) {
  const r = this.r, P = this.P, w = this.w, h = this.h;
  const setCam = m => { m.uniforms.uNear.value = camera.near; m.uniforms.uFar.value = camera.far; m.uniforms.uFocus.value = P.focus; m.uniforms.uAperture.value = P.aperture; };

  /* 1. 场景 → HDR */
  r.setRenderTarget(this.rtScene);
  r.clear();
  r.render(scene, camera);

  /* 2. 景深 */
  const hw = this.rtHalfA.width, hh = this.rtHalfA.height;
  setCam(this.mPre);
  this.mPre.uniforms.tColor.value = this.rtScene.texture;
  this.mPre.uniforms.tDepth.value = this.rtScene.depthTexture;
  this.mPre.uniforms.uTexel.value.set(1 / w, 1 / h);
  this._pass(this.mPre, this.rtHalfA);
  this.mGather.uniforms.tHalf.value = this.rtHalfA.texture;
  this.mGather.uniforms.uTexel.value.set(1 / hw, 1 / hh);
  this.mGather.uniforms.uMaxR.value = P.maxR;
  this._pass(this.mGather, this.rtHalfB);

  /* 3. 体积光 */
  if (P.godI > 0.01) {
    this.mGodMask.uniforms.tColor.value = this.rtScene.texture;
    this.mGodMask.uniforms.tDepth.value = this.rtScene.depthTexture;
    this.mGodMask.uniforms.uLightUv.value.copy(P.lightUv);
    this.mGodMask.uniforms.uGodI.value = P.godI;
    this._pass(this.mGodMask, this.rtGodA);
    this.mGodBlur.uniforms.tMask.value = this.rtGodA.texture;
    this.mGodBlur.uniforms.uLightUv.value.copy(P.lightUv);
    this._pass(this.mGodBlur, this.rtGodB);
  }

  /* 4. 合成 + 实时飘雪 / 光尘（自带散景与深度遮挡） */
  setCam(this.mComp);
  this.mComp.uniforms.tColor.value = this.rtScene.texture;
  this.mComp.uniforms.tDepth.value = this.rtScene.depthTexture;
  this.mComp.uniforms.tBlur.value = this.rtHalfB.texture;
  this.mComp.uniforms.tGod.value = this.rtGodB.texture;
  this._pass(this.mComp, this.rtComp);
  if (particleScene) {
    const ac = r.autoClear; r.autoClear = false;
    r.setRenderTarget(this.rtComp);
    r.render(particleScene, camera);
    r.autoClear = ac;
  }

  /* 5. 运动模糊 */
  if (P.shutter > 0.01) {
    if (this.hasPrev) {
      this._m1.multiplyMatrices(camera.projectionMatrix, this.prevView);
      this._m2.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      this._m3.multiplyMatrices(this._m1, this._m2);
      this.mMB.uniforms.uReproj.value.copy(this._m3);
      this.mMB.uniforms.tColor.value = this.rtComp.texture;
      this.mMB.uniforms.tDepth.value = this.rtScene.depthTexture;
      this.mMB.uniforms.uShutter.value = P.shutter;
      this.mMB.uniforms.uRes.value.set(w, h);
      this._pass(this.mMB, this.rtMB);
    } else {
      this.mCopy.uniforms.tColor.value = this.rtComp.texture;
      this._pass(this.mCopy, this.rtMB);
    }
  } else {
    this.mCopy.uniforms.tColor.value = this.rtComp.texture;
    this._pass(this.mCopy, this.rtMB);
  }
  this.prevView.copy(camera.matrixWorldInverse); this.hasPrev = true;

  /* 6. 柔光 */
  this.mBloomPre.uniforms.tColor.value = this.rtMB.texture;
  this.mBloomPre.uniforms.uTexel.value.set(0.5 / w, 0.5 / h);
  this._pass(this.mBloomPre, this.mips[0]);
  for (let i = 1; i < this.mips.length; i++) {
    this.mDown.uniforms.tColor.value = this.mips[i - 1].texture;
    this.mDown.uniforms.uTexel.value.set(1 / this.mips[i - 1].width, 1 / this.mips[i - 1].height);
    this._pass(this.mDown, this.mips[i]);
  }
  let src = this.mips[this.mips.length - 1];
  for (let i = this.mips.length - 2; i >= 0; i--) {
    this.mUp.uniforms.tColor.value = src.texture;
    this.mUp.uniforms.tAdd.value = this.mips[i].texture;
    this.mUp.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
    this.mUp.uniforms.uMix.value = 0.9;
    this._pass(this.mUp, this.ups[i]);
    src = this.ups[i];
  }

  /* 7. 成片 */
  const F = this.mFinal.uniforms;
  F.tColor.value = this.rtMB.texture; F.tBloom.value = src.texture;
  F.uTexel.value.set(1 / w, 1 / h);
  F.uExposure.value = P.exposure; F.uBloom.value = P.bloom / this.mips.length;
  F.uVig.value = P.vignette; F.uSat.value = P.saturation; F.uSharp.value = P.sharp;
  this._pass(this.mFinal, null);
};
PostFX.prototype._copyMat = function () {
  return new THREE.ShaderMaterial({
    vertexShader: FS_VERT, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tColor: { value: null } },
    fragmentShader: 'uniform sampler2D tColor; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tColor, vUv).rgb, 1.0); }'
  });
};
/* _pass 的可选第三参数：给拷贝材质喂贴图 */
PostFX.prototype._passTex = function (mat, target, tex) { mat.uniforms.tColor.value = tex; this._pass(mat, target); };
