// PROFIN Render — bounding volume hierarchy builder (binned surface-area heuristic).
// Portable algorithm (no DOM, no Three.js) so the Windows app can port it 1:1.
//
// Node layout (GPU contract, see docs/PROFIN_RENDER.md): 8 floats per node
//   [min.x, min.y, min.z, leftOrFirst (u32 bits), max.x, max.y, max.z, count (u32 bits)]
// count == 0 → interior node, children at `left` and `left + 1`; count > 0 → leaf with triangles
// [first, first + count) in the reordered triangle order. Leaves hold at most MAX_LEAF triangles.

export const MAX_LEAF = 4;
const DEFAULT_BINS = 12;
const TRAVERSAL_COST = 1.0; // relative to one triangle test
const MAX_DEPTH = 32; // the WGSL traversal stack holds 32 entries

/**
 * @param {Float32Array} tri  9 floats per triangle (three xyz vertices)
 * @returns {{ nodes: Float32Array, nodeCount: number, order: Uint32Array, depth: number, ms: number }}
 */
export function buildBVH(tri, { bins = DEFAULT_BINS, maxLeaf = MAX_LEAF } = {}) {
  const t0 = performance.now();
  const BINS = bins;
  const n = (tri.length / 9) | 0;
  // per-triangle bounds and centroid
  const bmin = new Float32Array(n * 3), bmax = new Float32Array(n * 3), cen = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    for (let a = 0; a < 3; a++) {
      const v0 = tri[o + a], v1 = tri[o + 3 + a], v2 = tri[o + 6 + a];
      const lo = Math.min(v0, v1, v2), hi = Math.max(v0, v1, v2);
      bmin[i * 3 + a] = lo; bmax[i * 3 + a] = hi; cen[i * 3 + a] = (lo + hi) * 0.5;
    }
  }
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;

  const maxNodes = Math.max(1, 2 * n);
  const buf = new ArrayBuffer(maxNodes * 32);
  const nf = new Float32Array(buf), nu = new Uint32Array(buf);
  let nodeCount = 1, maxDepth = 0;

  // scratch for binning: per axis × bin → 6 bound floats and a count
  const binB = new Float32Array(3 * BINS * 6), binC = new Uint32Array(3 * BINS);
  const rightArea = new Float32Array(BINS), rightCnt = new Uint32Array(BINS);

  const area = (x0, y0, z0, x1, y1, z1) => {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    return dx < 0 ? 0 : 2 * (dx * dy + dy * dz + dz * dx);
  };

  if (n === 0) {
    nf.fill(0, 0, 8);
    return { nodes: new Float32Array(buf.slice(0, 32)), nodeCount: 1, order: idx, depth: 0, ms: 0 };
  }

  // explicit work stack: [node, first, count, depth]
  const stack = [0, 0, n, 0];
  const cmin = [0, 0, 0], cext = [0, 0, 0], scl = [0, 0, 0];
  while (stack.length) {
    const depth = stack.pop(), count = stack.pop(), first = stack.pop(), node = stack.pop();
    if (depth > maxDepth) maxDepth = depth;
    // node bounds and centroid bounds in one pass
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let c0x = Infinity, c0y = Infinity, c0z = Infinity, c1x = -Infinity, c1y = -Infinity, c1z = -Infinity;
    for (let k = first, e = first + count; k < e; k++) {
      const t = idx[k] * 3;
      const ax = bmin[t], ay = bmin[t + 1], az = bmin[t + 2], bx = bmax[t], by = bmax[t + 1], bz = bmax[t + 2];
      if (ax < x0) x0 = ax; if (ay < y0) y0 = ay; if (az < z0) z0 = az;
      if (bx > x1) x1 = bx; if (by > y1) y1 = by; if (bz > z1) z1 = bz;
      const cx = cen[t], cy = cen[t + 1], cz = cen[t + 2];
      if (cx < c0x) c0x = cx; if (cy < c0y) c0y = cy; if (cz < c0z) c0z = cz;
      if (cx > c1x) c1x = cx; if (cy > c1y) c1y = cy; if (cz > c1z) c1z = cz;
    }
    const o = node * 8;
    // pad slightly so flat boxes (a wall face) never lose a hit to rounding in the slab test
    const pad = (v) => 1e-6 + Math.abs(v) * 1e-6;
    nf[o] = x0 - pad(x0); nf[o + 1] = y0 - pad(y0); nf[o + 2] = z0 - pad(z0); nf[o + 4] = x1 + pad(x1); nf[o + 5] = y1 + pad(y1); nf[o + 6] = z1 + pad(z1);
    if (count <= maxLeaf) { nu[o + 3] = first; nu[o + 7] = count; continue; }

    cmin[0] = c0x; cmin[1] = c0y; cmin[2] = c0z;
    cext[0] = c1x - c0x; cext[1] = c1y - c0y; cext[2] = c1z - c0z;
    for (let q = 0; q < 3; q++) scl[q] = cext[q] > 1e-9 ? BINS / cext[q] : 0;
    const parentArea = area(x0, y0, z0, x1, y1, z1) || 1e-12;

    // bin all three axes in one pass over the triangles
    for (let i = 0; i < 3 * BINS; i++) {
      binC[i] = 0;
      const bo = i * 6;
      binB[bo] = binB[bo + 1] = binB[bo + 2] = Infinity; binB[bo + 3] = binB[bo + 4] = binB[bo + 5] = -Infinity;
    }
    for (let k = first, e = first + count; k < e; k++) {
      const t = idx[k] * 3;
      const ax = bmin[t], ay = bmin[t + 1], az = bmin[t + 2], bx = bmax[t], by = bmax[t + 1], bz = bmax[t + 2];
      for (let q = 0; q < 3; q++) {
        if (!scl[q]) continue;
        let b = ((cen[t + q] - cmin[q]) * scl[q]) | 0;
        if (b >= BINS) b = BINS - 1;
        const bi = q * BINS + b, bo = bi * 6;
        binC[bi]++;
        if (ax < binB[bo]) binB[bo] = ax; if (ay < binB[bo + 1]) binB[bo + 1] = ay; if (az < binB[bo + 2]) binB[bo + 2] = az;
        if (bx > binB[bo + 3]) binB[bo + 3] = bx; if (by > binB[bo + 4]) binB[bo + 4] = by; if (bz > binB[bo + 5]) binB[bo + 5] = bz;
      }
    }

    let bestCost = Infinity, bestAxis = -1, bestSplit = 0;
    for (let a = 0; a < 3; a++) {
      if (!scl[a]) continue;
      const base = a * BINS;
      // sweep from the right
      let rx0 = Infinity, ry0 = Infinity, rz0 = Infinity, rx1 = -Infinity, ry1 = -Infinity, rz1 = -Infinity, rc = 0;
      for (let b = BINS - 1; b > 0; b--) {
        const c = binC[base + b], bo = (base + b) * 6;
        rc += c;
        if (c) {
          if (binB[bo] < rx0) rx0 = binB[bo]; if (binB[bo + 1] < ry0) ry0 = binB[bo + 1]; if (binB[bo + 2] < rz0) rz0 = binB[bo + 2];
          if (binB[bo + 3] > rx1) rx1 = binB[bo + 3]; if (binB[bo + 4] > ry1) ry1 = binB[bo + 4]; if (binB[bo + 5] > rz1) rz1 = binB[bo + 5];
        }
        rightCnt[b] = rc;
        rightArea[b] = rc ? area(rx0, ry0, rz0, rx1, ry1, rz1) : 0;
      }
      // sweep from the left and evaluate the split after bin b-1
      let lx0 = Infinity, ly0 = Infinity, lz0 = Infinity, lx1 = -Infinity, ly1 = -Infinity, lz1 = -Infinity, lc = 0;
      for (let b = 1; b < BINS; b++) {
        const c = binC[base + b - 1], bo = (base + b - 1) * 6;
        lc += c;
        if (c) {
          if (binB[bo] < lx0) lx0 = binB[bo]; if (binB[bo + 1] < ly0) ly0 = binB[bo + 1]; if (binB[bo + 2] < lz0) lz0 = binB[bo + 2];
          if (binB[bo + 3] > lx1) lx1 = binB[bo + 3]; if (binB[bo + 4] > ly1) ly1 = binB[bo + 4]; if (binB[bo + 5] > lz1) lz1 = binB[bo + 5];
        }
        if (!lc || !rightCnt[b]) continue;
        const cost = TRAVERSAL_COST + (area(lx0, ly0, lz0, lx1, ly1, lz1) * lc + rightArea[b] * rightCnt[b]) / parentArea;
        if (cost < bestCost) { bestCost = cost; bestAxis = a; bestSplit = b; }
      }
    }

    let mid;
    if (bestAxis >= 0 && depth < MAX_DEPTH - 6) {
      // partition by bin
      const a = bestAxis, scale = scl[a], lo = cmin[a];
      let i = first, j = first + count - 1;
      while (i <= j) {
        let b = ((cen[idx[i] * 3 + a] - lo) * scale) | 0;
        if (b >= BINS) b = BINS - 1;
        if (b < bestSplit) i++;
        else { const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp; j--; }
      }
      mid = i;
    } else {
      // degenerate centroids (or too deep): split the range in half along the widest centroid axis
      const a = cext[0] >= cext[1] && cext[0] >= cext[2] ? 0 : cext[1] >= cext[2] ? 1 : 2;
      const sub = Array.from(idx.subarray(first, first + count)).sort((p, q) => cen[p * 3 + a] - cen[q * 3 + a]);
      idx.set(sub, first);
      mid = first + (count >> 1);
    }
    if (mid === first || mid === first + count) mid = first + (count >> 1);

    const left = nodeCount;
    nodeCount += 2;
    nu[o + 3] = left; nu[o + 7] = 0;
    stack.push(left + 1, mid, first + count - mid, depth + 1);
    stack.push(left, first, mid - first, depth + 1);
  }

  const nodes = new Float32Array(buf.slice(0, nodeCount * 32));
  validateBVH(nodes, nodeCount, n); // every build is checked before anyone can upload it
  return { nodes, nodeCount, order: idx, depth: maxDepth, ms: performance.now() - t0 };
}

/**
 * Safety net before any upload: every interior node's children lie after it and inside the array (so the tree has
 * no cycles), every leaf range lies inside the triangle array with ≤ 8 triangles, and no bound is NaN.
 * Throws an Error on the first problem (the caller falls back instead of hanging the GPU on a broken tree).
 */
export function validateBVH(nodes, nodeCount, triCount) {
  const fail = (why) => { throw new Error(`PROFIN Render: damaged BVH (${why})`); };
  if (!(nodes instanceof Float32Array) || !Number.isInteger(nodeCount) || nodeCount < 1 || nodes.length < nodeCount * 8) fail('node array size');
  const u = new Uint32Array(nodes.buffer, nodes.byteOffset, nodeCount * 8);
  if (triCount === 0) return true; // a single empty node
  for (let i = 0; i < nodeCount; i++) {
    const o = i * 8;
    for (const k of [0, 1, 2, 4, 5, 6]) if (Number.isNaN(nodes[o + k])) fail(`NaN bound in node ${i}`);
    const count = u[o + 7], ref = u[o + 3];
    if (count > 0) {
      if (count > 8 || ref + count > triCount) fail(`leaf ${i} range ${ref}+${count} of ${triCount}`);
    } else if (ref <= i || ref + 1 >= nodeCount) fail(`node ${i} children ${ref}, ${ref + 1} of ${nodeCount}`);
  }
  return true;
}
