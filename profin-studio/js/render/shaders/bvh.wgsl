// PROFIN Render — scene geometry: BVH traversal (closest hit / transmittance shadow rays) and hit attributes.
// Needs common.wgsl. Calls shadow_transmittance(tri, dir) from bsdf.wgsl for shadow rays.

// (Measured on the reference GPU: storage buffers traverse faster than the same records in rgba32float textures.)
@group(1) @binding(0) var<storage, read> bvh_nodes: array<vec4f>;  // 2 records per node, see bvh.js
@group(1) @binding(1) var<storage, read> tri_pos: array<vec4f>;    // 3 records per triangle (xyz, w = cut-away group)
fn node_vec(i: u32) -> vec4f { return bvh_nodes[i]; }
fn pos_vec(i: u32) -> vec4f { return tri_pos[i]; }
@group(1) @binding(2) var<storage, read> tri_attr: array<vec4f>;   // 6 per triangle: (n.xyz, u), (t.xyz, v) per vertex
@group(1) @binding(3) var<storage, read> tri_mat: array<u32>;

const STACK_SIZE: u32 = 32u;
// hard cap on node visits per ray (a damaged or mismatched node buffer must never hang the GPU); then: no hit / blocked
const MAX_VISITS: u32 = 4096u;
// and on node visits summed over every ray of one path (camera, bounces, shadow rays) in one pass: the integrator ends
// the path once TRAV_USED exceeds it, so the worst case per pixel and dispatch is bounded
const MAX_PATH_VISITS: u32 = 32768u;
var<private> TRAV_USED: u32;
const WG_THREADS: u32 = 64u;  // the integrator's 8×8 workgroup
// traversal stacks live in workgroup memory (private arrays spill to scratch memory on integrated GPUs)
var<workgroup> trav_stack: array<u32, 2048>;   // WG_THREADS × STACK_SIZE
var<private> STACK_BASE: u32;

struct Hit { t: f32, tri: u32, b: vec2f, T: vec3f }

fn safe_inv(d: vec3f) -> vec3f {
  let s = select(vec3f(1e-12), vec3f(-1e-12), d < vec3f(0.0));
  return 1.0 / select(d, s, abs(d) < vec3f(1e-12));
}

// entry distance into an AABB, INF when missed or beyond tmax
// oid = origin × inv_d (precomputed per ray, so each slab is one multiply-add)
fn box_entry(oid: vec3f, inv_d: vec3f, bmin: vec3f, bmax: vec3f, tmax: f32) -> f32 {
  let t0 = bmin * inv_d - oid;
  let t1 = bmax * inv_d - oid;
  let tn = min(t0, t1);
  let tf = max(t0, t1);
  let a = max(max(tn.x, tn.y), max(tn.z, 0.0));
  let b = min(min(tf.x, tf.y), min(tf.z, tmax));
  return select(INF, a, a <= b);
}

// cut-away walls: bit k − 1 set → triangles of cut-away group k (tri_pos[3i].w = k, 0 = none) are skipped.
// Set per frame by the integrator (walls hidden by the camera position cost no BVH rebuild).
var<private> HIDE_MASK: u32;

// Möller–Trumbore; returns (t, u, v), t = INF on miss (also for triangles of a hidden cut-away group)
fn tri_intersect(o: vec3f, d: vec3f, i: u32) -> vec3f {
  let p0v = pos_vec(3u * i);
  if (p0v.w > 0.5 && ((HIDE_MASK >> (u32(p0v.w) - 1u)) & 1u) != 0u) { return vec3f(INF, 0.0, 0.0); }
  let p0 = p0v.xyz;
  let e1 = pos_vec(3u * i + 1u).xyz - p0;
  let e2 = pos_vec(3u * i + 2u).xyz - p0;
  let pv = cross(d, e2);
  let det = dot(e1, pv);
  if (abs(det) < 1e-14) { return vec3f(INF, 0.0, 0.0); }
  let inv = 1.0 / det;
  let tv = o - p0;
  let u = dot(tv, pv) * inv;
  if (u < 0.0 || u > 1.0) { return vec3f(INF, 0.0, 0.0); }
  let qv = cross(tv, e1);
  let v = dot(d, qv) * inv;
  if (v < 0.0 || u + v > 1.0) { return vec3f(INF, 0.0, 0.0); }
  let t = dot(e2, qv) * inv;
  return vec3f(select(INF, t, t > 1e-7), u, v);
}

// One traversal routine for both ray kinds (a single call site keeps the megakernel small):
// any_hit = false → closest hit before tmax (Hit.tri = NO_HIT if none)
// any_hit = true  → shadow ray: Hit.T = product of the transmittances of everything before tmax (0 = blocked);
//                   order-independent, so clear glass multiplies its tint and anything opaque ends the walk.
fn traverse(r: Ray, tmax_in: f32, any_hit: bool) -> Hit {
  var hit = Hit(tmax_in, NO_HIT, vec2f(0.0), vec3f(1.0));
  let inv_d = safe_inv(r.d);
  let oid = r.o * inv_d;
  if (box_entry(oid, inv_d, node_vec(0).xyz, node_vec(1).xyz, hit.t) >= INF) { return hit; }
  var sp = 0u;
  var node = 0u;
  var visits = 0u;
  loop {
    visits++;
    TRAV_USED++;
    if (visits > MAX_VISITS || TRAV_USED > MAX_PATH_VISITS) { hit.tri = NO_HIT; hit.t = tmax_in; hit.T = vec3f(0.0); break; }
    let a = node_vec(2u * node);
    let b = node_vec(2u * node + 1u);
    let cnt = bitcast<u32>(b.w);
    let first = bitcast<u32>(a.w);
    var next = NO_HIT;
    if (cnt > 0u) {
      let last = first + min(cnt, 8u);
      for (var i = first; i < last; i++) {
        let h = tri_intersect(r.o, r.d, i);
        if (h.x < hit.t) {
          if (any_hit) {
            hit.T *= shadow_transmittance(i, r.d);
            if (max3(hit.T) < 1e-4) { hit.T = vec3f(0.0); return hit; }
          } else { hit.t = h.x; hit.tri = i; hit.b = h.yz; }
        }
      }
    } else {
      let dl = box_entry(oid, inv_d, node_vec(2u * first).xyz, node_vec(2u * first + 1u).xyz, hit.t);
      let dr = box_entry(oid, inv_d, node_vec(2u * first + 2u).xyz, node_vec(2u * first + 3u).xyz, hit.t);
      if (dl < INF) {
        if (dr < INF) {
          let near_left = dl <= dr;
          next = select(first + 1u, first, near_left);
          if (sp < STACK_SIZE) { trav_stack[sp * WG_THREADS + STACK_BASE] = select(first, first + 1u, near_left); sp++; }
        } else { next = first; }
      } else if (dr < INF) { next = first + 1u; }
    }
    if (next == NO_HIT) {
      loop {
        if (sp == 0u) { break; }
        sp--;
        let c = trav_stack[sp * WG_THREADS + STACK_BASE];
        // skip subtrees that start beyond the closest hit found meanwhile
        if (any_hit || box_entry(oid, inv_d, node_vec(2u * c).xyz, node_vec(2u * c + 1u).xyz, hit.t) < INF) { next = c; break; }
      }
      if (next == NO_HIT) { break; }
    }
    node = next;
  }
  return hit;
}

// ---------------------------------------------------------------- hit attributes
struct HitGeom {
  p: vec3f,       // world position (m)
  ng: vec3f,      // geometric normal, on the side of the interpolated normal
  n: vec3f,       // interpolated shading normal (not yet normal-mapped)
  t: vec3f,       // unit tangent (direction of +u)
  bsign: f32,     // bitangent = bsign * cross(n, t)
  uv: vec2f,
  mat: u32,
  area: f32,      // triangle area (m²) and uv-space area, for texture LOD
  uv_area: f32,
}

fn hit_geometry(r: Ray, h: Hit) -> HitGeom {
  var g: HitGeom;
  let i = h.tri;
  let p0 = pos_vec(3u * i).xyz;
  let p1 = pos_vec(3u * i + 1u).xyz;
  let p2 = pos_vec(3u * i + 2u).xyz;
  let w = vec3f(1.0 - h.b.x - h.b.y, h.b.x, h.b.y);
  let a0 = tri_attr[6u * i]; let b0 = tri_attr[6u * i + 1u];
  let a1 = tri_attr[6u * i + 2u]; let b1 = tri_attr[6u * i + 3u];
  let a2 = tri_attr[6u * i + 4u]; let b2 = tri_attr[6u * i + 5u];
  g.p = r.o + r.d * h.t;
  let c = cross(p1 - p0, p2 - p0);
  let cl = length(c);
  g.area = 0.5 * cl;
  var n = a0.xyz * w.x + a1.xyz * w.y + a2.xyz * w.z;
  var ng = select(vec3f(0.0, 1.0, 0.0), c / cl, cl > 0.0);
  let nl = length(n);
  n = select(ng, n / nl, nl > 1e-6);
  if (dot(ng, n) < 0.0) { ng = -ng; }
  g.ng = ng;
  g.n = n;
  let tr = b0.xyz * w.x + b1.xyz * w.y + b2.xyz * w.z;
  g.bsign = select(1.0, -1.0, length(b0.xyz) > 1.5);
  var t = tr - n * dot(n, tr);
  let tl = length(t);
  t = select(make_frame(n).t, t / tl, tl > 1e-6);
  g.t = t;
  let uv0 = vec2f(a0.w, b0.w); let uv1 = vec2f(a1.w, b1.w); let uv2 = vec2f(a2.w, b2.w);
  g.uv = uv0 * w.x + uv1 * w.y + uv2 * w.z;
  let du = uv1 - uv0; let dv = uv2 - uv0;
  g.uv_area = 0.5 * abs(du.x * dv.y - du.y * dv.x);
  g.mat = tri_mat[i];
  return g;
}
