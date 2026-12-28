/* =========================================================
 *  geo.js — 几何体小工具：圆角盒 / 软管 / 合批
 * ========================================================= */
'use strict';

/* 圆角盒：边缘全部倒圆，法线解析计算（没有硬边） */
function rbox(w, h, d, r, seg) {
  const s = seg || 4;
  const g = new THREE.BoxGeometry(w, h, d, s, s, s);
  const p = g.attributes.position, n = g.attributes.normal;
  const hw = Math.max(0, w / 2 - r), hh = Math.max(0, h / 2 - r), hd = Math.max(0, d / 2 - r);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const qx = clamp(x, -hw, hw), qy = clamp(y, -hh, hh), qz = clamp(z, -hd, hd);
    let dx = x - qx, dy = y - qy, dz = z - qz;
    const l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) {
      dx /= l; dy /= l; dz /= l;
      p.setXYZ(i, qx + dx * r, qy + dy * r, qz + dz * r);
      n.setXYZ(i, dx, dy, dz);
    }
  }
  return g;
}
/* 沿一串点生成软管 */
function tubeGeo(pts, radius, closed, tubular, radial) {
  const c = new THREE.CatmullRomCurve3(pts, !!closed, 'centripetal');
  return new THREE.TubeGeometry(c, tubular || pts.length * 4, radius, radial || 8, !!closed);
}
/* 波浪圈（糖霜花边） */
function wavyRingPts(radius, amp, waves, n, yAmp, phase) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const r = radius + Math.sin(a * waves + (phase || 0)) * amp;
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a * waves * 0.5 + 1.0 + (phase || 0)) * (yAmp || 0), Math.sin(a) * r));
  }
  return pts;
}
function mat4(pos, rot, scl) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ'));
  const s = scl ? (typeof scl === 'number' ? new THREE.Vector3(scl, scl, scl) : new THREE.Vector3(scl[0], scl[1], scl[2])) : new THREE.Vector3(1, 1, 1);
  return m.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, s);
}
/* 让几何体朝某个方向（+Z 对准 dir） */
function orientZ(geo, pos, dir, scl) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
  const s = scl ? new THREE.Vector3(scl[0], scl[1], scl[2]) : new THREE.Vector3(1, 1, 1);
  geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, s));
  return geo;
}

/* 合批：同材质的大量零件合并成一个网格，顶点色区分颜色 */
function Batch() { this.items = new Map(); }
Batch.prototype.add = function (mat, geo, m4, color) {
  let it = this.items.get(mat);
  if (!it) { it = { geos: [], colored: false }; this.items.set(mat, it); }
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (m4) g.applyMatrix4(m4);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
  if (color !== undefined) it.colored = true;
  it.geos.push({ g, color });
  return this;
};
Batch.prototype.flush = function (parent, opts) {
  const o = opts || {};
  const out = [];
  this.items.forEach((it, mat) => {
    if (!it.geos.length) return;
    const geos = it.geos.map(e => {
      const g = e.g;
      if (it.colored) {
        const c = new THREE.Color(e.color !== undefined ? e.color : 0xffffff);
        const arr = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      return g;
    });
    const merged = geos.length === 1 ? geos[0] : THREE.mergeGeometries(geos, false);
    if (!merged) return;
    let m = mat;
    if (it.colored && !mat.vertexColors) { m = mat.clone(); m.vertexColors = true; }
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = o.cast !== false; mesh.receiveShadow = o.receive !== false;
    if (o.name) mesh.name = o.name;
    parent.add(mesh); out.push(mesh);
  });
  this.items.clear();
  return out;
};
