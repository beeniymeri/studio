// PROFIN Render — denoiser.
//
// Spatial variance-guided filter for progressive path tracing, written for PROFIN from the published method
// "Spatiotemporal Variance-Guided Filtering" (Schied et al., HPG 2017) — here without the temporal part, because
// the progressive accumulation already is the "history" — on top of the edge-avoiding à-trous wavelet transform
// (Dammertz et al., HPG 2010):
//   1. demodulate the beauty by the first-rough-hit albedo (texture detail is put back afterwards untouched);
//   2. per-pixel variance of the mean from the luminance moments (spatial 3×3 estimate while samples are few),
//      corrected for the LightMix weights (the moments are taken of the unmixed total);
//   3. k à-trous iterations (step 1, 2, 4, …) with edge stops on normal (relaxed where the pixel's normals
//      disagree, e.g. on edges), plane-predicted depth (depth gradient per pixel) and luminance relative to the
//      filtered standard deviation; the variance is filtered along (Σw²·var / (Σw)²);
//   4. depth-of-field aware: where the circle of confusion is larger than the filter step, geometric edges are
//      blurred in the image anyway, so only the luminance stop applies there (cleans bokeh areas);
//   5. firefly guard: a pixel far brighter than all 8 neighbours is clamped before filtering.
// "Final" mode (render done, snapshots, elements) uses the 5×5 B3-spline kernel instead of 3×3.
//
// Working data is packed: colour 2 × u32 (half rgb + half std-dev), guide 4 × u32
// (oct normal, depth f32, depth gradient, normal confidence + circle of confusion in pixels).
//   demod_main:  beauty / albedo → col_out (packed) + guide_out
//   atrous_main: col_in → col_out (one iteration, step U.step)
//   remod_main:  col_in × albedo → out (vec4f, read by the display pass)

#include "common.wgsl"

struct DenoiseU {
  width: u32, height: u32, step: u32, iteration: u32,
  sigma_l: f32, sigma_n: f32, sigma_z: f32, kernel: u32,       // kernel: 3 (interactive) or 5 (final)
  coc_scale: f32, focus_dist: f32, firefly: f32, spp: f32,     // coc_scale = lens radius × H / (2 tan(fov/2)), metres
  y0: u32, pad1: u32, pad2: u32, pad3: u32,                    // y0: first row of this band
}

@group(0) @binding(0) var<uniform> U: DenoiseU;
@group(0) @binding(1) var<storage, read> beauty: array<vec4f>;
@group(0) @binding(2) var<storage, read> aov_albedo: array<vec4f>;
@group(0) @binding(3) var<storage, read> aov_nd: array<vec4f>;
@group(0) @binding(4) var<storage, read> moments: array<vec2f>;
@group(0) @binding(5) var<storage, read> col_in: array<vec2u>;
@group(0) @binding(6) var<storage, read_write> col_out: array<vec2u>;
@group(0) @binding(7) var<storage, read_write> guide_out: array<vec4u>;
@group(0) @binding(8) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(9) var<storage, read> guide: array<vec4u>;

fn albedo_at(p: u32) -> vec3f {
  let a = aov_albedo[p];
  return select(vec3f(1.0), max(a.rgb / a.w, vec3f(0.02)), a.w > 0.0);
}
fn oct_encode(n: vec3f) -> vec2f {
  let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  return select(p, (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), n.z < 0.0);
}
fn oct_decode(e: vec2f) -> vec3f {
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  n = vec3f(n.xy + select(vec2f(t), vec2f(-t), n.xy >= vec2f(0.0)), n.z);
  return normalize(n);
}
fn pack_col(c: vec3f, sd: f32) -> vec2u { return vec2u(pack2x16float(c.xy), pack2x16float(vec2f(c.z, sd))); }
fn unpack_col(v: vec2u) -> vec4f { return vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); }

// mean depth of a pixel (metres), −1 when it has no sample
fn depth_at(q: u32) -> f32 {
  let c = aov_albedo[q].w;
  return select(-1.0, aov_nd[q].w / c, c > 0.0);
}
// one-sided differences: take the smaller one, so the gradient does not jump across an edge
fn grad1(zm: f32, z0: f32, zp: f32) -> f32 {
  let a = select(1e9, z0 - zm, zm >= 0.0);
  let b = select(1e9, zp - z0, zp >= 0.0);
  let g = select(b, a, abs(a) < abs(b));
  return select(g, 0.0, abs(g) > 1e8);
}

@compute @workgroup_size(8, 8)
fn demod_main(@builtin(global_invocation_id) gid: vec3u) {
  let g = vec2u(gid.x, gid.y + U.y0); // row bands: heavy passes are split into several submits
  if (g.x >= U.width || g.y >= U.height) { return; }
  let p = g.y * U.width + g.x;
  let b = beauty[p];
  let cnt = b.w;
  if (cnt <= 0.0) {
    col_out[p] = vec2u(0u);
    guide_out[p] = vec4u(0u, bitcast<u32>(-1.0), 0u, 0u); // no sample: never matches anything
    return;
  }
  let alb = albedo_at(p);
  var c = min(b.rgb / alb, vec3f(60000.0));
  let lp = luminance(c);

  // 3×3 neighbourhood: sample variance (Gaussian-prefiltered), spatial variance, firefly bound
  var vsum = 0.0;
  var wsum = 0.0;
  var s1 = 0.0;
  var s2 = 0.0;
  var sn = 0.0;
  var nmax = 0.0;
  var n1 = 0.0;
  var n2 = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let qx = i32(g.x) + dx;
      let qy = i32(g.y) + dy;
      if (qx < 0 || qy < 0 || qx >= i32(U.width) || qy >= i32(U.height)) { continue; }
      let q = u32(qy) * U.width + u32(qx);
      let bq = beauty[q];
      if (bq.w <= 0.0) { continue; }
      let la = max(luminance(albedo_at(q)), 0.02);
      let lb = luminance(bq.rgb);
      let lq = lb / la;
      s1 += lq; s2 += lq * lq; sn += 1.0;
      if (dx != 0 || dy != 0) { nmax = max(nmax, lq); n1 += lq; n2 += lq * lq; }
      // variance of the pixel mean, in demodulated units; moments are of the unmixed total → scale by the mix ratio
      let m = moments[q] / bq.w;
      let r = select(1.0, clamp(lb / m.x, 0.0, 64.0), m.x > 1e-8);
      let k = select(0.25, 0.5, dx == 0 || dy == 0) * select(0.5, 1.0, dx == 0 && dy == 0);
      vsum += k * max(0.0, m.y - m.x * m.x) / bq.w * r * r / (la * la);
      wsum += k;
    }
  }
  var v = vsum / max(wsum, 1e-6);
  // few samples: the per-pixel estimate is unreliable (zero at 1 spp) → blend in the spatial variance
  let sv = max(0.0, s2 / max(sn, 1.0) - sqr(s1 / max(sn, 1.0)));
  v = mix(sv, v, clamp((cnt - 1.0) / 4.0, 0.0, 1.0));

  // outlier guard (fireflies): clamp to min(k × brightest neighbour, mean + k·σ + 25 % of the 8 neighbours);
  // light sources and highlight lines come in clusters and are kept
  if (U.firefly > 0.0 && sn >= 6.0) {
    let mu = n1 / (sn - 1.0);
    let sdn = sqrt(max(0.0, n2 / (sn - 1.0) - mu * mu));
    var bound = U.firefly * nmax;
    if (cnt >= 2.0) { bound = min(bound, mu * 1.25 + U.firefly * sdn); }
    bound += 1e-4;
    if (lp > bound) { c *= bound / lp; }
  }

  // guide: normal, depth, depth gradient, normal confidence, circle of confusion
  let nd = aov_nd[p] / cnt;
  let nl = length(nd.xyz);
  // pure sky (every sample escaped): impossible oct value, matches only other pure sky
  let e = select(vec2f(4.0, 4.0), oct_encode(nd.xyz / max(nl, 1e-6)), nl > 1e-3 || nd.w < 999.0);
  let z = nd.w;
  let x = i32(g.x);
  let y = i32(g.y);
  let zl = select(-1.0, depth_at(p - 1u), x > 0);
  let zr = select(-1.0, depth_at(p + 1u), x + 1 < i32(U.width));
  let zu = select(-1.0, depth_at(p - U.width), y > 0);
  let zd = select(-1.0, depth_at(p + U.width), y + 1 < i32(U.height));
  let gz = vec2f(grad1(zl, z, zr), grad1(zu, z, zd));
  var coc = 0.0;
  if (U.coc_scale > 0.0) { coc = U.coc_scale * abs(z - U.focus_dist) / (U.focus_dist * max(z, 1e-3)); }
  col_out[p] = pack_col(c, min(sqrt(v), 60000.0));
  // w: circle of confusion (1/16 px, 16 bits) · normal confidence (8 bits) · log2 albedo luminance −8…0 (8 bits)
  let a8 = u32(clamp((log2(max(luminance(alb), 1.0 / 256.0)) + 8.0) / 8.0, 0.0, 1.0) * 255.0 + 0.5);
  let gw = u32(clamp(coc * 16.0, 0.0, 65535.0)) | (u32(clamp(nl, 0.0, 1.0) * 255.0 + 0.5) << 16u) | (a8 << 24u);
  guide_out[p] = vec4u(pack2x16float(e), bitcast<u32>(z), pack2x16float(clamp(gz, vec2f(-60000.0), vec2f(60000.0))), gw);
}

// guide.w → (normal confidence, circle of confusion px, log2 albedo luminance)
fn unpack_aux(w: u32) -> vec3f {
  return vec3f(f32((w >> 16u) & 255u) / 255.0, f32(w & 0xffffu) / 16.0, f32(w >> 24u) / 255.0 * 8.0 - 8.0);
}

fn kernel_w(i: i32, five: bool) -> f32 {
  // 3-tap: 1/4 1/2 1/4 · 5-tap B3 spline: 1/16 1/4 3/8 1/4 1/16
  let a = abs(i);
  if (five) { return select(select(0.0625, 0.25, a == 1), 0.375, a == 0); }
  return select(0.25, 0.5, a == 0);
}

@compute @workgroup_size(8, 8)
fn atrous_main(@builtin(global_invocation_id) gid: vec3u) {
  let g = vec2u(gid.x, gid.y + U.y0); // row bands: heavy passes are split into several submits
  if (g.x >= U.width || g.y >= U.height) { return; }
  let p = g.y * U.width + g.x;
  let c = unpack_col(col_in[p]);
  let gp = guide[p];
  let zp = bitcast<f32>(gp.y);
  if (zp < 0.0) { col_out[p] = col_in[p]; return; }
  let ep = unpack2x16float(gp.x);
  let sky_p = ep.x > 2.0;
  let np = select(oct_decode(ep), vec3f(0.0), sky_p);
  let gzp = unpack2x16float(gp.z);
  let cfp = unpack_aux(gp.w);
  let lp = luminance(c.rgb);
  let eps_l = 1e-4 + 1e-3 * lp;
  let sig_l = U.sigma_l * (1.0 + 8.0 / max(U.spp, 1.0)); // few samples: the variance estimate itself is noisy → be more permissive
  let st = i32(U.step);
  let fst = f32(st);
  let five = U.kernel == 5u;
  let R = select(1, 2, five);
  let k0 = kernel_w(0, five);
  var sum = c.rgb * (k0 * k0);
  var wsum = k0 * k0;
  var vsum = c.w * c.w * (k0 * k0 * k0 * k0);
  for (var dy = -R; dy <= R; dy++) {
    for (var dx = -R; dx <= R; dx++) {
      if (dx == 0 && dy == 0) { continue; }
      let qx = i32(g.x) + dx * st;
      let qy = i32(g.y) + dy * st;
      if (qx < 0 || qy < 0 || qx >= i32(U.width) || qy >= i32(U.height)) { continue; }
      let q = u32(qy) * U.width + u32(qx);
      let gq = guide[q];
      let zq = bitcast<f32>(gq.y);
      if (zq < 0.0) { continue; }
      let eq = unpack2x16float(gq.x);
      let sky_q = eq.x > 2.0;
      let cfq = unpack_aux(gq.w);
      // confidence = mean normal length: < 1 where the pixel's samples saw different surfaces (edges, glass that
      // shows both a reflection and what is behind it, defocus) — there the normal and depth stops are relaxed
      let conf = min(cfp.x, cfq.x);
      // normals: exp(−σn (1 − n·n')); pure sky only matches pure sky
      var wn = select(0.0, 1.0, sky_p && sky_q);
      var wz = wn;
      if (!sky_p && !sky_q) {
        wn = exp(-U.sigma_n * pow(conf, 8.0) * max(0.0, 1.0 - dot(np, oct_decode(eq))));
        // depth: distance from the depth predicted by p's gradient (planes stay connected at grazing angles)
        let dz_pred = dot(gzp, vec2f(f32(dx), f32(dy)) * fst);
        let tol = (0.5 * abs(dz_pred) + U.sigma_z * zp * sqrt(fst) + 1e-4) / max(conf * conf, 0.01);
        wz = exp(-abs(zq - zp - dz_pred) / tol);
      }
      // albedo: demodulation divides by the albedo; where it jumps by stops (white print on black glass, grout
      // vs tile) a specular-dominated pixel would bleed across → soft stop on the log-albedo difference
      let wa = exp(-abs(cfp.z - cfq.z) * 0.5);
      var wg = wn * wz * wa;
      // depth of field: blur larger than this step → geometric edges are not sharp in the image anyway
      let blur = smoothstep(0.75, 2.0, min(cfp.y, cfq.y) / fst);
      wg = mix(wg, 1.0, blur);
      let s = unpack_col(col_in[q]);
      // luminance: symmetric (larger of both std-devs), so an outlier is spread over the whole footprint instead of
      // being gathered only by its noisy neighbours (which makes blotches)
      let wl = exp(-abs(lp - luminance(s.rgb)) / (sig_l * max(c.w, s.w) + eps_l));
      let k = kernel_w(dx, five) * kernel_w(dy, five);
      let w = k * wg * wl;
      sum += s.rgb * w;
      wsum += w;
      vsum += w * w * s.w * s.w;
    }
  }
  col_out[p] = pack_col(sum / wsum, sqrt(vsum) / wsum);
}

@compute @workgroup_size(8, 8)
fn remod_main(@builtin(global_invocation_id) gid: vec3u) {
  let g = vec2u(gid.x, gid.y + U.y0); // row bands: heavy passes are split into several submits
  if (g.x >= U.width || g.y >= U.height) { return; }
  let p = g.y * U.width + g.x;
  let a = aov_albedo[p];
  out[p] = vec4f(max(unpack_col(col_in[p]).rgb, vec3f(0.0)) * albedo_at(p), a.w);
}
