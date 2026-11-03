// PROFIN Render — shared constants, RNG and sampling helpers. No bindings in this file.

const PI: f32 = 3.14159265358979;
const TWO_PI: f32 = 6.28318530717959;
const INV_PI: f32 = 0.31830988618379;
const INF: f32 = 1e30;
const RAY_EPS: f32 = 2e-4;          // metres; origin offset along the geometric normal
const MAX_GROUPS: u32 = 8u;
const NO_HIT: u32 = 0xffffffffu;

struct Ray { o: vec3f, d: vec3f }

// ---------------------------------------------------------------- random numbers (PCG hash)
var<private> rng_state: u32;

fn pcg_hash(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rng_seed(pixel: u32, frame: u32) {
  rng_state = pcg_hash(pixel ^ pcg_hash(frame * 0x9e3779b9u + 0x632be5abu));
}
fn rand() -> f32 {
  rng_state = pcg_hash(rng_state);
  return f32(rng_state >> 8u) * (1.0 / 16777216.0);
}
fn rand2() -> vec2f { return vec2f(rand(), rand()); }

// ---------------------------------------------------------------- small helpers
fn luminance(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn max3(c: vec3f) -> f32 { return max(c.x, max(c.y, c.z)); }
fn sqr(x: f32) -> f32 { return x * x; }
fn power_heuristic(a: f32, b: f32) -> f32 { let a2 = a * a; let b2 = b * b; return select(a2 / (a2 + b2), 0.0, a2 + b2 <= 0.0); }
fn finite3(c: vec3f) -> bool {
  let b = bitcast<vec3u>(c) & vec3u(0x7f800000u);
  return all(b != vec3u(0x7f800000u));
}
fn srgb_to_linear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}
fn linear_to_srgb(c: vec3f) -> vec3f {
  let x = clamp(c, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}

// orthonormal basis around n (Duff et al. 2017)
struct Frame3 { t: vec3f, b: vec3f, n: vec3f }
fn make_frame(n: vec3f) -> Frame3 {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return Frame3(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn to_world(f: Frame3, v: vec3f) -> vec3f { return f.t * v.x + f.b * v.y + f.n * v.z; }
fn to_local(f: Frame3, v: vec3f) -> vec3f { return vec3f(dot(v, f.t), dot(v, f.b), dot(v, f.n)); }

// ---------------------------------------------------------------- sampling
fn sample_disk_concentric(u: vec2f) -> vec2f {
  let o = 2.0 * u - 1.0;
  if (o.x == 0.0 && o.y == 0.0) { return vec2f(0.0); }
  var r: f32; var th: f32;
  if (abs(o.x) > abs(o.y)) { r = o.x; th = (PI / 4.0) * (o.y / o.x); }
  else { r = o.y; th = PI / 2.0 - (PI / 4.0) * (o.x / o.y); }
  return r * vec2f(cos(th), sin(th));
}
fn sample_cosine_hemisphere(u: vec2f) -> vec3f {
  let d = sample_disk_concentric(u);
  return vec3f(d, sqrt(max(0.0, 1.0 - dot(d, d))));
}
fn sample_uniform_cone(u: vec2f, cos_max: f32) -> vec3f { return sample_cone_omc(u, 1.0 - cos_max); }
// cone given 1 − cos(θmax): stays accurate for tiny cones (the sun)
fn sample_cone_omc(u: vec2f, omc: f32) -> vec3f {
  let k = u.x * omc;          // 1 − cos θ
  let s = sqrt(max(0.0, k * (2.0 - k)));
  let ph = TWO_PI * u.y;
  return vec3f(cos(ph) * s, sin(ph) * s, 1.0 - k);
}
// 1 − cos(a) without cancellation
fn one_minus_cos(a: f32) -> f32 { let h = sin(0.5 * a); return 2.0 * h * h; }
fn sample_uniform_sphere(u: vec2f) -> vec3f {
  let z = 1.0 - 2.0 * u.x;
  let r = sqrt(max(0.0, 1.0 - z * z));
  let ph = TWO_PI * u.y;
  return vec3f(r * cos(ph), r * sin(ph), z);
}
