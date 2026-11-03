// PROFIN Render — geometry compile: Three.js meshes → flat triangle arrays in world space, metres.
//
// Output (before BVH reordering, see compile.js):
//   pos  Float32Array, 12 floats per triangle  (3 × vec4: xyz + cut-away group: mesh.userData.profinCut, 0 = none)
//   attr Float32Array, 24 floats per triangle  (per vertex 2 × vec4: normal.xyz, u | tangent.xyz, v)
//   mat  Uint32Array, material record index per triangle
// Tangent convention: tangent.xyz is the unit direction of increasing u, orthogonal to the normal.
// Its LENGTH carries the bitangent sign: |t| = 1 → bitangent = cross(n, t); |t| = 2 → −cross(n, t).

import * as THREE from 'three';

const _m = new THREE.Matrix4(), _n = new THREE.Matrix3();

/**
 * @param {Array<{ mesh: THREE.Mesh, materialIndex: (groupMaterial: THREE.Material) => number }>} entries
 * @param {{ scale?: number }} opts  scale: world units → metres (viewer is in mm → 0.001)
 */
export function compileGeometry(entries, { scale = 0.001 } = {}) {
  // count first so the arrays are allocated once
  let triCount = 0;
  const plans = [];
  for (const e of entries) {
    const g = e.mesh.geometry;
    const pa = g?.attributes?.position;
    if (!pa) continue;
    const index = g.index;
    const total = index ? index.count : pa.count;
    const mats = Array.isArray(e.mesh.material) ? e.mesh.material : null;
    const groups = mats && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const ranges = [];
    for (const gr of groups) {
      const start = Math.max(0, gr.start), end = Math.min(total, gr.start + gr.count);
      const m = mats ? mats[gr.materialIndex] : e.mesh.material;
      const mi = m ? e.materialIndex(m) : -1;
      if (mi < 0 || end <= start) continue;
      const n = Math.floor((end - start) / 3);
      ranges.push({ start, n, mi });
      triCount += n;
    }
    if (ranges.length) plans.push({ e, ranges });
  }

  const pos = new Float32Array(triCount * 12);
  const attr = new Float32Array(triCount * 24);
  const mat = new Uint32Array(triCount);
  const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
  let t = 0;
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const N = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const UV = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
  const T = new THREE.Vector3(), B = new THREE.Vector3(), tv = new THREE.Vector3(), cr = new THREE.Vector3();

  let wp = new Float32Array(0), wn = new Float32Array(0);
  for (const { e, ranges } of plans) {
    const mesh = e.mesh, g = mesh.geometry;
    // cut-away group (walls the camera can hide): 1…32, stored as the w of every vertex record (0 = always shown)
    const cut = Math.max(0, Math.min(32, mesh.userData?.profinCut | 0));
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, index = g.index;
    _m.copy(mesh.matrixWorld);
    _n.getNormalMatrix(_m);
    // transform every vertex once (indexed meshes share vertices between triangles)
    const vc = pa.count;
    if (wp.length < vc * 3) { wp = new Float32Array(vc * 3 * 2); wn = new Float32Array(vc * 3 * 2); }
    const m = _m.elements, nm = _n.elements;
    for (let i = 0; i < vc; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
      wp[i * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w * scale;
      wp[i * 3 + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w * scale;
      wp[i * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w * scale;
      if (na) {
        const a = na.getX(i), b = na.getY(i), c = na.getZ(i);
        const nx = nm[0] * a + nm[3] * b + nm[6] * c, ny = nm[1] * a + nm[4] * b + nm[7] * c, nz = nm[2] * a + nm[5] * b + nm[8] * c;
        const l = Math.hypot(nx, ny, nz) || 1;
        wn[i * 3] = nx / l; wn[i * 3 + 1] = ny / l; wn[i * 3 + 2] = nz / l;
      }
    }
    const ia = index ? index.array : null;
    for (const r of ranges) {
      for (let k = 0; k < r.n; k++, t++) {
        for (let v = 0; v < 3; v++) {
          const i = ia ? ia[r.start + k * 3 + v] : r.start + k * 3 + v;
          P[v].set(wp[i * 3], wp[i * 3 + 1], wp[i * 3 + 2]);
          if (na) N[v].set(wn[i * 3], wn[i * 3 + 1], wn[i * 3 + 2]); else N[v].set(0, 0, 0);
          if (ua) UV[v].set(ua.getX(i), ua.getY(i)); else UV[v].set(0, 0);
        }
        // a vertex with NaN/Inf (broken geometry) would poison the BVH bounds: make the triangle a degenerate point
        if (!P.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z))) for (const q of P) q.set(0, 0, 0);
        e1.subVectors(P[1], P[0]); e2.subVectors(P[2], P[0]);
        fn.crossVectors(e1, e2);
        const fl = fn.length();
        if (fl > 0) fn.multiplyScalar(1 / fl); else fn.set(0, 1, 0);
        // triangle tangent frame from the uv gradients
        const du1 = UV[1].x - UV[0].x, dv1 = UV[1].y - UV[0].y, du2 = UV[2].x - UV[0].x, dv2 = UV[2].y - UV[0].y;
        const det = du1 * dv2 - du2 * dv1;
        let haveT = Math.abs(det) > 1e-12;
        if (haveT) {
          const inv = 1 / det;
          T.copy(e1).multiplyScalar(dv2 * inv).addScaledVector(e2, -dv1 * inv);
          B.copy(e2).multiplyScalar(du1 * inv).addScaledVector(e1, -du2 * inv);
          haveT = T.lengthSq() > 1e-20;
        }
        const po = t * 12, ao = t * 24;
        for (let v = 0; v < 3; v++) {
          const p = P[v];
          pos[po + v * 4] = p.x; pos[po + v * 4 + 1] = p.y; pos[po + v * 4 + 2] = p.z; pos[po + v * 4 + 3] = cut;
          if (p.x < bmin[0]) bmin[0] = p.x; if (p.y < bmin[1]) bmin[1] = p.y; if (p.z < bmin[2]) bmin[2] = p.z;
          if (p.x > bmax[0]) bmax[0] = p.x; if (p.y > bmax[1]) bmax[1] = p.y; if (p.z > bmax[2]) bmax[2] = p.z;
          const nn = N[v].lengthSq() > 0.5 ? N[v] : fn;
          // tangent: Gram-Schmidt against the vertex normal; sign of the bitangent in the length
          let sign = 1;
          if (haveT) {
            tv.copy(T).addScaledVector(nn, -nn.dot(T));
            if (tv.lengthSq() < 1e-20) haveT = false;
            else { tv.normalize(); cr.crossVectors(nn, tv); sign = cr.dot(B) < 0 ? 2 : 1; }
          }
          if (!haveT) {
            // any unit vector orthogonal to the normal
            tv.set(Math.abs(nn.x) > 0.9 ? 0 : 1, Math.abs(nn.x) > 0.9 ? 1 : 0, 0);
            tv.addScaledVector(nn, -nn.dot(tv)).normalize();
          }
          const o = ao + v * 8;
          attr[o] = nn.x; attr[o + 1] = nn.y; attr[o + 2] = nn.z; attr[o + 3] = UV[v].x;
          attr[o + 4] = tv.x * sign; attr[o + 5] = tv.y * sign; attr[o + 6] = tv.z * sign; attr[o + 7] = UV[v].y;
        }
        mat[t] = r.mi;
      }
    }
  }
  return { pos, attr, mat, triCount, bounds: { min: bmin, max: bmax } };
}

/** Reorder the triangle arrays into BVH leaf order. */
export function reorderTriangles(geo, order) {
  const n = geo.triCount;
  const pos = new Float32Array(n * 12), attr = new Float32Array(n * 24), mat = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const s = order[i];
    pos.set(geo.pos.subarray(s * 12, s * 12 + 12), i * 12);
    attr.set(geo.attr.subarray(s * 24, s * 24 + 24), i * 24);
    mat[i] = geo.mat[s];
  }
  return { ...geo, pos, attr, mat };
}

/** Packed xyz × 3 per triangle for the BVH builder. */
export function trianglePositions(geo) {
  const n = geo.triCount, out = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) out[i * 9 + v * 3 + a] = geo.pos[i * 12 + v * 4 + a];
  return out;
}
