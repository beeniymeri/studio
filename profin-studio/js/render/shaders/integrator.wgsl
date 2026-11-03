// PROFIN Render — unidirectional path tracer (megakernel, 8×8 workgroups, one sample per pixel per dispatch).
// Thin-lens camera, next-event estimation with MIS (power heuristic), Russian roulette, per-light-group
// accumulation (LightMix), first-non-specular-hit AOVs (albedo, normal, depth) and luminance moments.
//
// The path loop is a small state machine with ONE traversal call per iteration: an iteration traces either the
// path's extension ray or the pending shadow ray of the previous vertex. This keeps the kernel (compile time,
// registers) small on integrated GPUs.

#include "common.wgsl"
#include "bvh.wgsl"
#include "bsdf.wgsl"
#include "lights.wgsl"

struct FrameU {
  cam_pos: vec3f, tan_half_fov: f32,
  cam_right: vec3f, aspect: f32,
  cam_up: vec3f, lens_radius: f32,
  cam_fwd: vec3f, focus_dist: f32,
  width: u32, height: u32, frame: u32, tile_y0: u32,
  tile_rows: u32, max_bounces: u32, light_count: u32, slot_count: u32,
  clamp_indirect: f32, env_intensity: f32, env_rotation: f32, env_on: u32,
  bg_color: vec3f, bg_mode: u32,
  tex_size: f32, rr_depth: u32, block: u32, overwrite: u32, // block > 1: preview pass filling block×block pixels
  group_slot: array<vec4i, 2>,   // light group → accumulation slot (−1: none)
  lens_shift: vec2f, lens_pad: vec2f, // shift lens: optical axis offset in frame widths / heights (0 = centred)
}

@group(0) @binding(0) var<uniform> F: FrameU;
@group(0) @binding(1) var<storage, read_write> accum: array<vec4f>;      // slot-major: slot × W×H, rgb sum
@group(0) @binding(2) var<storage, read_write> aov_albedo: array<vec4f>; // albedo sum, sample count
@group(0) @binding(3) var<storage, read_write> aov_nd: array<vec4f>;     // normal sum, depth sum (m)
@group(0) @binding(4) var<storage, read_write> moments: array<vec2f>;    // Σ lum, Σ lum²
// frame state: [0] hidden cut-away groups (bit k − 1 = group k), [1] adaptive threshold (f32 bits), [2..3] unused,
// [ADAPT_BASE + tile] 1 = this 16×16 tile still samples, 0 = converged (written by adapt_main, reset by the host)
@group(0) @binding(5) var<storage, read_write> fstate: array<u32>;
const ADAPT_BASE: u32 = 4u;
const ADAPT_TILE: u32 = 16u;

var<private> PIX: u32;
var<private> NPIX: u32;
var<private> TOTAL: vec3f;

fn slot_of(group: u32) -> i32 {
  let g = min(group, 7u);
  return F.group_slot[g / 4u][g % 4u];
}

// segments = number of path segments from the camera to the light (2 = direct lighting)
fn contribute(group: u32, c_in: vec3f, segments: u32) {
  let s = slot_of(group);
  if (s < 0 || !finite3(c_in)) { return; }
  var c = max(c_in, vec3f(0.0));
  if (segments >= 3u && F.clamp_indirect > 0.0) {
    let m = max3(c);
    if (m > F.clamp_indirect) { c *= F.clamp_indirect / m; }
  }
  if (max3(c) <= 0.0) { return; }
  let i = u32(s) * NPIX + PIX;
  accum[i] = accum[i] + vec4f(c, 0.0);
  TOTAL += c;
}

fn offset_origin(p: vec3f, ng: vec3f, d: vec3f) -> vec3f {
  let e = RAY_EPS * (1.0 + max3(abs(p)) * 0.05);
  return p + ng * select(-e, e, dot(d, ng) > 0.0);
}

@compute @workgroup_size(8, 8)
fn trace_main(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) lid: u32) {
  STACK_BASE = lid;  // stacks interleaved by lane (no shared-memory bank conflicts)
  let B = clamp(F.block, 1u, 8u);
  if (gid.x * B >= F.width || gid.y * B >= F.tile_rows) { return; }
  let x = gid.x * B;
  let y = gid.y * B + F.tile_y0;
  if (y >= F.height) { return; }
  // adaptive sampling: converged 16×16 tiles are skipped (never in the first pass after a reset or a preview)
  if (B == 1u && F.overwrite == 0u && fstate[ADAPT_BASE + (y / ADAPT_TILE) * ((F.width + ADAPT_TILE - 1u) / ADAPT_TILE) + x / ADAPT_TILE] == 0u) { return; }
  HIDE_MASK = fstate[0];
  PIX = y * F.width + x;
  NPIX = F.width * F.height;
  TOTAL = vec3f(0.0);
  rng_seed(PIX, F.frame);
  LP = LightParams(F.light_count, F.env_on, F.env_intensity, F.env_rotation);
  if (F.overwrite == 1u) { for (var k = 0u; k < min(F.slot_count, 8u); k++) { accum[k * NPIX + PIX] = vec4f(0.0); } }

  // ---- thin-lens camera (focus measured along the ray, like the classic engine)
  let jit = rand2();
  let fb = f32(B);
  // shift lens (two-point perspective): the image window slides on the film plane, the camera stays level
  let sx = (2.0 * (f32(x) + jit.x * fb) / f32(F.width) - 1.0 + 2.0 * F.lens_shift.x) * F.tan_half_fov * F.aspect;
  let sy = (1.0 - 2.0 * (f32(y) + jit.y * fb) / f32(F.height) + 2.0 * F.lens_shift.y) * F.tan_half_fov;
  var dir = normalize(F.cam_fwd + sx * F.cam_right + sy * F.cam_up);
  var org = F.cam_pos;
  if (F.lens_radius > 0.0) {
    let fp = org + dir * F.focus_dist;
    let lens = sample_disk_concentric(rand2()) * F.lens_radius;
    org += lens.x * F.cam_right + lens.y * F.cam_up;
    dir = normalize(fp - org);
  }

  var ray = Ray(org, dir);          // the path's extension ray
  var thr = vec3f(1.0);
  var bounce = 0u;
  var glass_free = 0u;              // glass pass-throughs not counted as bounces (≤ 8 per path)
  var cam_chain = true;             // only perfectly specular events since the camera
  var mis_ok = false;               // NEE at the last non-specular vertex could have sampled what this ray finds
  var prev_pdf = 0.0;
  var prev_n = vec3f(0.0, 1.0, 0.0);
  var prev_p = vec3f(0.0);          // last non-specular vertex (portal pdfs depend on it)
  var aov_set = false;
  var albedo = vec3f(1.0);
  var nrm = vec3f(0.0);
  var depth = 1000.0;
  var path_len = 0.0;
  var cone_w = 0.0;
  var cone_s = 2.0 * F.tan_half_fov / f32(F.height);
  let choices = light_choices();
  let sel_pdf = 1.0; // the light pdfs from lights.wgsl already include the (power-based) selection probability

  // pending shadow ray (next-event estimation of the previous vertex)
  var shadow_pending = false;
  var shadow_ray = Ray(vec3f(0.0), vec3f(0.0, 1.0, 0.0));
  var shadow_tmax = 0.0;
  var shadow_c = vec3f(0.0);
  var shadow_group = 0u;
  var shadow_seg = 2u;
  var alive = true;                 // the extension ray still has to be traced

  for (var it = 0u; it < 160u; it++) {
    let is_shadow = shadow_pending;
    let cur = Ray(select(ray.o, shadow_ray.o, is_shadow), select(ray.d, shadow_ray.d, is_shadow));
    let hit = traverse(cur, select(INF, shadow_tmax, is_shadow), is_shadow);
    if (TRAV_USED > MAX_PATH_VISITS) { break; } // traversal budget of this path spent (bvh.wgsl)
    if (is_shadow) {
      shadow_pending = false;
      if (max3(hit.T) > 0.0) { contribute(shadow_group, shadow_c * hit.T, shadow_seg); }
      if (!alive) { break; }
      continue;
    }

    // ---- extension ray: area lights in front of the surface (BSDF-sampled emission, MIS against NEE)
    alive = false;
    var lt = hit.t;
    var li = NO_HIT;
    for (var i = 0u; i < LP.count; i++) {
      let t = light_hit(i, ray, lt);
      if (t < lt) { lt = t; li = i; }
    }
    if (li != NO_HIT) {
      let l = load_light(li);
      var w = 1.0;
      if (mis_ok) { w = power_heuristic(prev_pdf, sel_pdf * light_pdf(li, ray.o, ray.d, lt)); }
      contribute(l.group, thr * light_emit(li, ray.d) * w, bounce + 1u);
      if (!aov_set) { aov_set = true; albedo = vec3f(1.0); nrm = -ray.d; depth = path_len + lt; }
      break;
    }

    if (hit.tri == NO_HIT) {
      var Le: vec3f;
      if (cam_chain && F.bg_mode == 1u) { Le = F.bg_color; } else { Le = env_radiance(ray.d); }
      var w = 1.0;
      if (mis_ok && F.env_on == 1u) { w = power_heuristic(prev_pdf, env_light_pdf(prev_p, ray.d)); }
      contribute(0u, thr * Le * w, bounce + 1u);
      let sun = sun_along(ray.d);
      if (sun.hit) {
        var ws = 1.0;
        if (mis_ok) { ws = power_heuristic(prev_pdf, sel_pdf * sun.pdf); }
        contribute(sun.group, thr * sun.L * ws, bounce + 1u);
      }
      if (!aov_set) { aov_set = true; albedo = vec3f(1.0); nrm = vec3f(0.0); depth = 1000.0; }
      break;
    }

    let g = hit_geometry(ray, hit);
    path_len += hit.t;
    cone_w += cone_s * hit.t;
    let wo = -ray.d;
    let footprint = cone_w * inverseSqrt(max(abs(dot(ray.d, g.ng)), 0.05));
    let s = make_surface(g, wo, footprint, F.tex_size);

    // absorption inside solid glass (Beer–Lambert, tinted by the base colour over `absorption` metres)
    if (!s.front && s.transmission > 0.0 && !s.thin && s.absorption > 0.0) {
      thr *= exp(log(max(s.base, vec3f(1e-4))) * (hit.t / s.absorption));
    }

    // emission (front faces); no triangle-light NEE yet, so no MIS here
    if (s.front && max3(s.emission) > 0.0) {
      contribute(select(6u, u32(s.group), s.group >= 0), thr * s.emission, bounce + 1u);
    }

    let smooth_lobes = has_smooth_lobes(s, wo);
    if (!aov_set && (smooth_lobes || bounce >= 3u)) {
      aov_set = true; albedo = s.base; nrm = s.n; depth = path_len;
    }
    if (bounce >= F.max_bounces) { break; }

    // ---- next-event estimation: one light, window portal or the environment, chosen by power; traced next iteration
    if (smooth_lobes && choices > 0u) {
      let k = select_light(rand());
      let ls = sample_nee(k, g.p, s.n, rand2());
      if (ls.pdf > 0.0 && max3(ls.L) > 0.0) {
        let fp = bsdf_eval_pdf(s, wo, ls.wi); // f · cos and the BSDF pdf in one pass (shared terms)
        let f = fp.xyz;
        if (max3(f) > 0.0) {
          var w = 1.0;
          if (!ls.delta) { w = power_heuristic(sel_pdf * ls.pdf, fp.w); }
          shadow_pending = true;
          shadow_ray = Ray(offset_origin(g.p, s.ng, ls.wi), ls.wi);
          shadow_tmax = select(ls.dist * (1.0 - 1e-4) - 1e-4, INF, ls.dist >= INF);
          shadow_c = thr * f * ls.L * (w / (sel_pdf * ls.pdf));
          shadow_group = ls.group;
          shadow_seg = bounce + 2u;
        }
      }
    }

    // ---- continue the path
    let bs = bsdf_sample(s, wo, vec3f(rand(), rand(), rand()));
    if (!bs.ok) { if (shadow_pending) { continue; } break; }
    thr *= bs.weight;
    if (bs.delta) {
      if (!bs.transmit) { mis_ok = false; }
    } else {
      mis_ok = true; prev_pdf = bs.pdf; prev_n = s.n; prev_p = g.p;
      cone_s = max(cone_s, min(1.0, inverseSqrt(max(bs.pdf, 1e-4))));
    }
    cam_chain = cam_chain && bs.delta;
    // leaving solid glass (pass-through from inside, phase M) does not use up the bounce budget: a pane then costs
    // one bounce, not two (cabinet interiors behind glass doors were dark at 5 bounces); at most 8 free per path
    if (bs.delta && bs.transmit && !s.front && !s.thin && glass_free < 8u) { glass_free++; } else { bounce++; }
    var survive = finite3(thr) && max3(thr) > 0.0;
    if (survive && bounce > F.rr_depth) {
      let q = clamp(max3(thr), 0.05, 0.95);
      survive = rand() < q;
      thr /= q;
    }
    if (survive) { alive = true; ray = Ray(offset_origin(g.p, s.ng, bs.wi), bs.wi); }
    else if (!shadow_pending) { break; }
  }

  // ---- per-pixel statistics (overwrite on the first pass after a reset and for block previews)
  let l = luminance(TOTAL);
  if (F.overwrite == 1u) {
    moments[PIX] = vec2f(l, l * l);
    aov_albedo[PIX] = vec4f(albedo, 1.0);
    aov_nd[PIX] = vec4f(nrm, depth);
  } else {
    moments[PIX] += vec2f(l, l * l);
    aov_albedo[PIX] += vec4f(albedo, 1.0);
    aov_nd[PIX] += vec4f(nrm, depth);
  }
  if (B > 1u) {
    // preview: replicate into the rest of the block
    for (var by = 0u; by < B; by++) {
      for (var bx = 0u; bx < B; bx++) {
        if ((bx == 0u && by == 0u) || x + bx >= F.width || y + by >= F.height) { continue; }
        let q = (y + by) * F.width + x + bx;
        for (var k = 0u; k < min(F.slot_count, 8u); k++) { accum[k * NPIX + q] = accum[k * NPIX + PIX]; }
        moments[q] = moments[PIX];
        aov_albedo[q] = aov_albedo[PIX];
        aov_nd[q] = aov_nd[PIX];
      }
    }
  }
}

// ---------------------------------------------------------------- adaptive sampling (one workgroup per 16×16 tile)
// Tile error = Σ standard error of the pixel means / Σ pixel means (luminance, from the moments). A tile below the
// threshold (fstate[1]) stops sampling; the host runs this every few passes once the minimum sample count is reached.
var<workgroup> adapt_red: array<vec2f, 256>;

@compute @workgroup_size(16, 16)
fn adapt_main(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) li: u32) {
  let x = wid.x * ADAPT_TILE + lid.x;
  let y = wid.y * ADAPT_TILE + lid.y;
  var e = vec2f(0.0);
  if (x < F.width && y < F.height) {
    let p = y * F.width + x;
    let n = aov_albedo[p].w;
    if (n > 0.0) {
      let m = moments[p] / n;
      let v = max(m.y - m.x * m.x, 0.0) / n;   // variance of the mean
      e = vec2f(sqrt(v), max(m.x, 0.0));
      if (!(e.x < INF && e.y < INF)) { e = vec2f(INF, 1.0); }
    } else { e = vec2f(INF, 1.0); }
  }
  adapt_red[li] = e;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) { adapt_red[li] += adapt_red[li + s]; }
    workgroupBarrier();
  }
  if (li == 0u) {
    let r = adapt_red[0];
    let err = r.x / max(r.y, 1e-6);
    let tiles_x = (F.width + ADAPT_TILE - 1u) / ADAPT_TILE;
    fstate[ADAPT_BASE + wid.y * tiles_x + wid.x] = select(1u, 0u, err < bitcast<f32>(fstate[1]));
  }
}
