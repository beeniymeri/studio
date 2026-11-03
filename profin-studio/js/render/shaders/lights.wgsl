// PROFIN Render — lights and environment (lighting phase).
// Power-based light selection, environment importance sampling (marginal/conditional CDFs), window portals,
// IES photometric webs, physical sun. Needs common.wgsl. The integrator fills `LP` at the start of each invocation.
//
// Lights buffer (array<vec4f>): LP.count records of 8 vec4 (layout in docs/PROFIN_RENDER.md), portals first;
// then 2 global vec4 (G0 = env selection pmf, portal count, IES base (vec4 index), IES count); then the IES tables
// (IES_VEC4 vec4 each: IES_NH rows of IES_NV floats, θ from the axis 0…180°, φ from the U axis 0…360°,
// normalised so that ∫ I dω = 1).
//
// All pdfs returned here INCLUDE the selection probability (so the integrator uses sel_pdf = 1). Escaped rays,
// environment samples and portal samples all use the same mixture pdf `env_light_pdf(p, d)` (env CDF + every
// portal through which d leaves from p), so the sky is never counted twice.

@group(1) @binding(5) var<storage, read> lights: array<vec4f>;
@group(1) @binding(8) var env_tex: texture_2d<f32>;             // equirect rgba16float, row 0 = +Y
@group(1) @binding(9) var env_sampler: sampler;
@group(1) @binding(10) var<storage, read> env_marginal: array<f32>;     // H entries (row CDF)
@group(1) @binding(11) var<storage, read> env_conditional: array<f32>;  // W×H entries (column CDF per row)

const LIGHT_RECT: u32 = 0u;
const LIGHT_DISK: u32 = 1u;
const LIGHT_SPHERE: u32 = 2u;
const LIGHT_SPOT: u32 = 3u;
const LIGHT_POINT: u32 = 4u;
const LIGHT_SUN: u32 = 5u;
const LIGHT_PORTAL: u32 = 6u;
const LIGHT_STRIDE: u32 = 8u;
const IES_NV: u32 = 32u;
const IES_NH: u32 = 16u;
const IES_VEC4: u32 = 128u;
const MAX_PORTALS: u32 = 64u;       // hard loop caps (no unbounded loops on the GPU)
const MAX_LIGHT_LOOP: u32 = 4096u;

struct LightParams { count: u32, env_on: u32, env_intensity: f32, env_rotation: f32 }
var<private> LP: LightParams;

struct LightRec {
  kind: u32, group: u32, ies: i32, two_sided: bool,
  pos: vec3f, radius: f32,
  u: vec3f, cos_outer: f32,
  v: vec3f, cos_inner: f32,
  radiance: vec3f, area: f32,
  dir: vec3f, sun_radius: f32,
  pmf: f32,            // selection probability
}

fn load_light(i: u32) -> LightRec {
  let o = LIGHT_STRIDE * i;
  let l0 = lights[o]; let l1 = lights[o + 1u]; let l2 = lights[o + 2u];
  let l3 = lights[o + 3u]; let l4 = lights[o + 4u]; let l5 = lights[o + 5u];
  return LightRec(u32(l0.x), u32(l0.y), i32(l0.z), l0.w > 0.5, l1.xyz, l1.w, l2.xyz, l2.w, l3.xyz, l3.w, l4.xyz, l4.w, l5.xyz, l5.w, lights[o + 6u].x);
}
fn light_globals() -> vec4f { return lights[LIGHT_STRIDE * LP.count]; }

/** Number of NEE choices: every light plus the environment (when it emits). */
fn light_choices() -> u32 { return LP.count + LP.env_on; }

/** Pick a light by the cumulative selection pmfs (index LP.count = the environment map). */
fn select_light(u: f32) -> u32 {
  var lo = 0u;
  var hi = LP.count;
  for (var it = 0u; it < 32u && lo < hi; it++) { // hard cap: 32 halvings
    let mid = (lo + hi) / 2u;
    if (lights[LIGHT_STRIDE * mid + 6u].y > u) { hi = mid; } else { lo = mid + 1u; }
  }
  if (lo >= LP.count && LP.env_on == 0u) { return max(LP.count, 1u) - 1u; }
  return lo;
}
fn light_select_pmf(i: u32) -> f32 {
  if (i >= LP.count) { return select(0.0, light_globals().x, LP.env_on == 1u); }
  return lights[LIGHT_STRIDE * i + 6u].x;
}

struct LightSample {
  wi: vec3f,       // direction from the shading point to the light
  dist: f32,       // distance to the sampled point (INF for sun / environment / portals)
  L: vec3f,        // radiance arriving along wi (delta lights: intensity / d² already applied)
  pdf: f32,        // solid-angle pdf incl. the selection probability (pmf only for delta lights); 0 = no sample
  delta: bool,     // cannot be hit by BSDF rays (no MIS)
  group: u32,
}

// ---------------------------------------------------------------- IES
fn ies_f(k: u32) -> f32 { return lights[k / 4u][k % 4u]; }
/** Relative intensity (per sr, ∫ = 1) of IES table `id` towards `w` (unit, from the light outwards). */
fn ies_eval(id: i32, l: LightRec, w: vec3f) -> f32 {
  let th = acos(clamp(dot(w, l.dir), -1.0, 1.0));
  let ph = atan2(dot(w, l.v), dot(w, l.u));
  let x = th * INV_PI * f32(IES_NV - 1u);
  let v0 = min(u32(x), IES_NV - 2u);
  let fv = clamp(x - f32(v0), 0.0, 1.0);
  var y = ph * (0.5 * INV_PI);
  y = (y - floor(y)) * f32(IES_NH);
  let h0 = min(u32(y), IES_NH - 1u);
  let h1 = (h0 + 1u) % IES_NH;
  let fh = clamp(y - f32(h0), 0.0, 1.0);
  let base = (u32(light_globals().z) + u32(id) * IES_VEC4) * 4u;
  let r0 = mix(ies_f(base + h0 * IES_NV + v0), ies_f(base + h0 * IES_NV + v0 + 1u), fv);
  let r1 = mix(ies_f(base + h1 * IES_NV + v0), ies_f(base + h1 * IES_NV + v0 + 1u), fv);
  return max(mix(r0, r1, fh), 0.0);
}

// ---------------------------------------------------------------- environment
fn env_uv(d: vec3f) -> vec2f {
  let c = cos(LP.env_rotation); let s = sin(LP.env_rotation);
  let x = d.x * c - d.z * s;
  let z = d.x * s + d.z * c;
  return vec2f(atan2(z, x) * (0.5 * INV_PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) * INV_PI);
}
fn env_radiance(d: vec3f) -> vec3f {
  return textureSampleLevel(env_tex, env_sampler, env_uv(d), 0.0).rgb * LP.env_intensity;
}

/** Direction (xyz) and solid-angle pdf (w) of a sample from the environment map's luminance CDFs. */
fn sample_env_map(u: vec2f) -> vec4f {
  let dim = textureDimensions(env_tex);
  let W = dim.x; let H = dim.y;
  var lo = 0u; var hi = H - 1u;
  for (var it = 0u; it < 32u && lo < hi; it++) { let mid = (lo + hi) / 2u; if (env_marginal[mid] > u.y) { hi = mid; } else { lo = mid + 1u; } }
  let y = lo;
  let m0 = select(0.0, env_marginal[max(y, 1u) - 1u], y > 0u);
  let pm = env_marginal[y] - m0;
  let fy = clamp((u.y - m0) / max(pm, 1e-12), 0.0, 1.0);
  let rb = y * W;
  lo = 0u; hi = W - 1u;
  for (var it = 0u; it < 32u && lo < hi; it++) { let mid = (lo + hi) / 2u; if (env_conditional[rb + mid] > u.x) { hi = mid; } else { lo = mid + 1u; } }
  let x = lo;
  let c0 = select(0.0, env_conditional[rb + max(x, 1u) - 1u], x > 0u);
  let pc = env_conditional[rb + x] - c0;
  let fx = clamp((u.x - c0) / max(pc, 1e-12), 0.0, 1.0);
  let th = (f32(y) + fy) / f32(H) * PI;
  let ph = ((f32(x) + fx) / f32(W) - 0.5) * TWO_PI;
  let st = sin(th);
  let lx = st * cos(ph); let lz = st * sin(ph);
  let c = cos(LP.env_rotation); let s = sin(LP.env_rotation);
  let d = vec3f(lx * c + lz * s, cos(th), -lx * s + lz * c);
  let pdf = pm * pc * f32(W * H) / (2.0 * PI * PI * max(st, 1e-6));
  return vec4f(d, select(pdf, 0.0, pm <= 0.0 || pc <= 0.0));
}
/** Solid-angle pdf of sample_env_map producing d. */
fn env_map_pdf(d: vec3f) -> f32 {
  let dim = textureDimensions(env_tex);
  let W = dim.x; let H = dim.y;
  let uv = env_uv(d);
  let x = min(u32(uv.x * f32(W)), W - 1u);
  let y = min(u32(uv.y * f32(H)), H - 1u);
  let pm = env_marginal[y] - select(0.0, env_marginal[max(y, 1u) - 1u], y > 0u);
  let rb = y * W;
  let pc = env_conditional[rb + x] - select(0.0, env_conditional[rb + max(x, 1u) - 1u], x > 0u);
  let st = sqrt(max(0.0, 1.0 - d.y * d.y));
  return pm * pc * f32(W * H) / (2.0 * PI * PI * max(st, 1e-6));
}

/** Pdf (incl. its pmf) of portal j producing direction d from p: d must leave the room through the portal. */
fn portal_pdf(j: u32, p: vec3f, d: vec3f) -> f32 {
  let o = LIGHT_STRIDE * j;
  let l1 = lights[o + 1u]; let U = lights[o + 2u].xyz; let V = lights[o + 3u].xyz;
  let A = lights[o + 4u].w; let n = lights[o + 5u].xyz;
  let dn = dot(d, n);
  if (dn >= -1e-6) { return 0.0; }
  let t = dot(l1.xyz - p, n) / dn;
  if (t <= 0.0) { return 0.0; }
  let q = p + d * t - l1.xyz;
  if (abs(dot(q, U)) > dot(U, U) || abs(dot(q, V)) > dot(V, V)) { return 0.0; }
  return lights[o + 6u].x * t * t / (A * -dn);
}
/** Mixture pdf (incl. selection) with which NEE produces the environment direction d from p. */
fn env_light_pdf(p: vec3f, d: vec3f) -> f32 {
  if (LP.env_on == 0u) { return 0.0; }
  let G = light_globals();
  var pdf = G.x * env_map_pdf(d);
  let np = min(min(u32(G.y), LP.count), MAX_PORTALS);
  for (var j = 0u; j < np; j++) { pdf += portal_pdf(j, p, d); }
  return pdf;
}
// compatibility (core-phase signatures): environment-map strategy only, incl. its selection pmf
fn sample_env(n: vec3f, u: vec2f) -> vec4f {
  let e = sample_env_map(u);
  return vec4f(e.xyz, e.w * light_globals().x);
}
fn env_pdf(n: vec3f, d: vec3f) -> f32 { return light_globals().x * env_map_pdf(d); }

// ---------------------------------------------------------------- lights
fn sample_light(i: u32, p: vec3f, u: vec2f) -> LightSample {
  var s: LightSample;
  s.pdf = 0.0; s.delta = false; s.L = vec3f(0.0); s.dist = INF; s.wi = vec3f(0.0, 1.0, 0.0);
  let l = load_light(i);
  s.group = l.group;
  if (l.kind == LIGHT_RECT || l.kind == LIGHT_DISK || l.kind == LIGHT_PORTAL) {
    var q: vec3f;
    if (l.kind == LIGHT_DISK) { let d = sample_disk_concentric(u) * l.radius; q = l.pos + d.x * l.u + d.y * l.v; }
    else { q = l.pos + (2.0 * u.x - 1.0) * l.u + (2.0 * u.y - 1.0) * l.v; }
    let dv = q - p;
    let d2 = dot(dv, dv);
    let d = sqrt(d2);
    s.wi = dv / d;
    var c = -dot(s.wi, l.dir);
    if (l.kind == LIGHT_PORTAL) {
      // window portal: the sky seen through the opening (the shadow ray goes on to infinity, through the glass)
      if (c <= 1e-6) { return s; }
      s.L = env_radiance(s.wi); s.pdf = env_light_pdf(p, s.wi); s.group = 0u;
      return s;
    }
    if (l.two_sided) { c = abs(c); }
    if (c <= 1e-6 || l.area <= 0.0) { return s; }
    s.dist = d; s.L = l.radiance; s.pdf = l.pmf * d2 / (l.area * c);
    if (l.ies >= 0) { s.L = l.radiance * (ies_eval(l.ies, l, -s.wi) / (l.area * max(c, 0.05))); }
  } else if (l.kind == LIGHT_SPHERE) {
    let dc = l.pos - p;
    let d2 = dot(dc, dc);
    let r2 = l.radius * l.radius;
    if (d2 <= r2) { return s; }
    let cos_max = sqrt(max(0.0, 1.0 - r2 / d2));
    let f = make_frame(dc / sqrt(d2));
    s.wi = to_world(f, sample_uniform_cone(u, cos_max));
    let b = dot(dc, s.wi);
    s.dist = b - sqrt(max(0.0, r2 - (d2 - b * b)));
    s.L = l.radiance; s.pdf = l.pmf / (TWO_PI * max(1.0 - cos_max, 1e-9));
  } else if (l.kind == LIGHT_SPOT || l.kind == LIGHT_POINT) {
    var q = l.pos;
    if (l.kind == LIGHT_SPOT) { let d = sample_disk_concentric(u) * l.radius; q += d.x * l.u + d.y * l.v; }
    else { q += sample_uniform_sphere(u) * l.radius; }
    let dv = q - p;
    let d2 = max(dot(dv, dv), 1e-8);
    s.dist = sqrt(d2);
    s.wi = dv / s.dist;
    var k = 1.0;
    if (l.ies >= 0) { k = ies_eval(l.ies, l, -s.wi); }
    else if (l.kind == LIGHT_SPOT) { k = smoothstep(l.cos_outer, l.cos_inner, dot(-s.wi, l.dir)); }
    if (k <= 0.0) { return s; }
    s.L = l.radiance * (k / d2); s.pdf = l.pmf; s.delta = true;
  } else if (l.kind == LIGHT_SUN) {
    let omc = one_minus_cos(l.sun_radius);
    s.wi = to_world(make_frame(l.dir), sample_cone_omc(u, omc));
    s.L = l.radiance; s.pdf = l.pmf / (TWO_PI * omc);
  }
  return s;
}

/** Next-event sample for choice k of select_light: a light, or (k == LP.count) the environment map. */
fn sample_nee(k: u32, p: vec3f, n: vec3f, u: vec2f) -> LightSample {
  if (k < LP.count) { return sample_light(k, p, u); }
  var s: LightSample;
  s.delta = false; s.group = 0u; s.dist = INF;
  let e = sample_env_map(u);
  s.wi = e.xyz;
  s.L = env_radiance(e.xyz);
  s.pdf = select(env_light_pdf(p, e.xyz), 0.0, e.w <= 0.0);
  return s;
}

/** Distance along the ray to an area light's emitting surface (INF if missed or not hittable). */
fn light_hit(i: u32, r: Ray, tmax: f32) -> f32 {
  let l = load_light(i);
  if (l.kind == LIGHT_RECT || l.kind == LIGHT_DISK) {
    let dn = dot(r.d, l.dir);
    if (!l.two_sided && dn >= 0.0) { return INF; }
    if (abs(dn) < 1e-8) { return INF; }
    let t = dot(l.pos - r.o, l.dir) / dn;
    if (t <= 1e-6 || t >= tmax) { return INF; }
    let q = r.o + r.d * t - l.pos;
    if (l.kind == LIGHT_RECT) {
      let a = dot(q, l.u) / dot(l.u, l.u);
      let b = dot(q, l.v) / dot(l.v, l.v);
      return select(INF, t, abs(a) <= 1.0 && abs(b) <= 1.0);
    }
    return select(INF, t, dot(q, q) <= l.radius * l.radius);
  }
  if (l.kind == LIGHT_SPHERE) {
    let oc = r.o - l.pos;
    let b = dot(oc, r.d);
    let c = dot(oc, oc) - l.radius * l.radius;
    let h = b * b - c;
    if (h < 0.0 || c < 0.0) { return INF; }
    let t = -b - sqrt(h);
    return select(INF, t, t > 1e-6 && t < tmax);
  }
  return INF;
}

/** Radiance a BSDF ray travelling along d sees on area light i (direction-dependent for IES lights). */
fn light_emit(i: u32, d: vec3f) -> vec3f {
  let l = load_light(i);
  if (l.ies >= 0 && (l.kind == LIGHT_RECT || l.kind == LIGHT_DISK)) {
    var c = -dot(d, l.dir);
    if (l.two_sided) { c = abs(c); }
    return l.radiance * (ies_eval(l.ies, l, -d) / (l.area * max(c, 0.05)));
  }
  return l.radiance;
}

/** Solid-angle pdf (incl. selection) with which sample_light(i) would produce wi hitting the light at distance t. */
fn light_pdf(i: u32, p: vec3f, wi: vec3f, t: f32) -> f32 {
  let l = load_light(i);
  if (l.kind == LIGHT_RECT || l.kind == LIGHT_DISK) {
    let c = abs(dot(wi, l.dir));
    return select(0.0, l.pmf * t * t / (l.area * c), c > 1e-6 && l.area > 0.0);
  }
  if (l.kind == LIGHT_SPHERE) {
    let dc = l.pos - p;
    let cos_max = sqrt(max(0.0, 1.0 - l.radius * l.radius / max(dot(dc, dc), 1e-12)));
    return l.pmf / (TWO_PI * max(1.0 - cos_max, 1e-9));
  }
  if (l.kind == LIGHT_SUN) { return l.pmf / (TWO_PI * one_minus_cos(l.sun_radius)); }
  return 0.0;
}

/** Sun disks seen along an escaping ray: radiance, MIS pdf (incl. selection) and group of the first sun containing dir. */
struct SunHit { L: vec3f, pdf: f32, group: u32, hit: bool }
fn sun_along(d: vec3f) -> SunHit {
  var h = SunHit(vec3f(0.0), 0.0, 1u, false);
  for (var i = 0u; i < min(LP.count, MAX_LIGHT_LOOP); i++) {
    if (u32(lights[LIGHT_STRIDE * i].x) != LIGHT_SUN) { continue; }
    let l = load_light(i);
    let omc = one_minus_cos(l.sun_radius);
    if (1.0 - dot(d, l.dir) <= omc) { h.L = l.radiance; h.pdf = l.pmf / (TWO_PI * omc); h.group = l.group; h.hit = true; return h; }
  }
  return h;
}
