// PROFIN Render — display pipeline (runs on every present; LightMix and the whole "look" are display-only).
//   combine_main:    Σ slot weight × slot accumulation / samples → beauty (or an AOV for render elements)
//   (denoise.wgsl runs here on the beauty)
//   stats_main:      metering on the final (denoised) image: centre-weighted log-luminance histogram → trimmed
//                    mean between two percentiles (auto exposure, smoothed while samples accumulate), scene
//                    illuminant colour from the albedo-demodulated image (auto white balance), depth range
//   bloom_down_main / bloom_up_main: glare — bright energy spread by a multi-scale kernel (sum of blurs with a
//                    heavy tail, like a lens/eye point-spread function), energy conserving
//   vs_main/fs_main: exposure, white balance, glare, contrast, highlight compression, saturation, tone map
//                    (AgX, ACES, Neutral), natural vignetting (cos⁴), film grain, lens fringing (lateral chromatic
//                    aberration), sRGB + dither

#include "common.wgsl"

struct DisplayU {
  width: u32, height: u32, slot_count: u32, mode: u32,        // mode 0 beauty · 1 albedo · 2 normal · 3 depth
  exposure: f32, auto_exposure: u32, key: f32, tonemap: u32,   // tonemap 0 AgX · 1 ACES · 2 Neutral · 3 linear
  saturation: f32, contrast: f32, highlights: f32, glare: f32,
  vignette: f32, tan_half_fov: f32, aspect: f32, adapt: f32,   // adapt: exposure smoothing (1 = jump to the metered value)
  wb0: vec4f, wb1: vec4f, wb2: vec4f,                          // white-balance matrix rows; wb0.w = auto WB strength, wb1.w = film grain, wb2.w = lens fringing
  bloom_w: u32, bloom_h: u32, bloom_levels: u32, frame: u32,   // bloom level 0 = half resolution
  weights: array<vec4f, 8>,                                    // per accumulation slot: rgb weight (on × intensity × tint)
}

struct BloomU {
  src_w: u32, src_h: u32, src_off: u32, first: u32,            // first: read the image (full res) instead of a level
  dst_w: u32, dst_h: u32, dst_off: u32, pad: u32,
}

@group(0) @binding(0) var<uniform> D: DisplayU;
@group(0) @binding(1) var<storage, read> accum: array<vec4f>;
@group(0) @binding(2) var<storage, read> aov_albedo: array<vec4f>;
@group(0) @binding(3) var<storage, read> aov_nd: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> beauty: array<vec4f>;
// expo: 0 metered average luminance · 1 valid · 2–4 illuminant chroma (luminance 1) · 5–6 depth near/far (m)
@group(0) @binding(6) var<storage, read_write> expo: array<f32>;
@group(0) @binding(7) var<storage, read> final_img: array<vec4f>;
@group(0) @binding(8) var<storage, read> expo_ro: array<f32>;
@group(0) @binding(10) var<storage, read_write> bloom: array<vec4f>;
@group(0) @binding(11) var<uniform> BU: BloomU;
@group(0) @binding(12) var<storage, read> bloom_ro: array<vec4f>;

@compute @workgroup_size(256)
fn combine_main(@builtin(global_invocation_id) gid: vec3u) {
  let n = D.width * D.height;
  let p = gid.x;
  if (p >= n) { return; }
  let a = aov_albedo[p];
  let cnt = a.w;
  let inv = select(0.0, 1.0 / cnt, cnt > 0.0);
  var c = vec3f(0.0);
  if (D.mode == 1u) { c = a.rgb * inv; }
  else if (D.mode == 2u) { c = aov_nd[p].xyz * inv; }
  else if (D.mode == 3u) { c = vec3f(aov_nd[p].w * inv); }
  else {
    for (var k = 0u; k < D.slot_count; k++) { c += accum[k * n + p].rgb * D.weights[k].rgb; }
    c *= inv;
  }
  beauty[p] = vec4f(c, cnt);
}

// ---------------------------------------------------------------- metering
const HBINS: u32 = 128u;
const HMIN: f32 = -20.0;     // log2 luminance of bin 0
const HSCALE: f32 = 4.0;     // bins per stop
var<workgroup> wg_hist: array<atomic<u32>, 128>;
var<workgroup> wg_wb: array<vec4f, 256>;
var<workgroup> wg_z: array<vec2f, 256>;

@compute @workgroup_size(256)
fn stats_main(@builtin(local_invocation_index) li: u32) {
  // 128 × 128 sample grid over the image
  var wb = vec4f(0.0);
  var zr = vec2f(1e9, 0.0);
  for (var j = 0u; j < 64u; j++) {
    let i = li + j * 256u;
    let gx = i % 128u;
    let gy = i / 128u;
    let x = min(D.width - 1u, (gx * D.width + D.width / 2u) / 128u);
    let y = min(D.height - 1u, (gy * D.height + D.height / 2u) / 128u);
    let p = y * D.width + x;
    let a = aov_albedo[p];
    let nd = aov_nd[p] / max(a.w, 1e-6);
    let surface = a.w > 0.0 && length(nd.xyz) > 0.1 && nd.w < 900.0;
    if (surface && nd.w < 30.0) { zr = vec2f(min(zr.x, nd.w), max(zr.y, nd.w)); } // depth range of the room (views through windows excluded)
    if (a.w <= 0.0 || D.mode != 0u) { continue; }
    let b = final_img[p].rgb;
    let l = luminance(b);
    // centre-weighted metering (weights 1…4)
    let u = vec2f(f32(gx), f32(gy)) / 63.5 - 1.0;
    let w = 1u + u32(3.0 * clamp(1.0 - dot(u, u), 0.0, 1.0));
    let bin = u32(clamp((log2(max(l, 1e-9)) - HMIN) * HSCALE, 0.0, f32(HBINS - 1u)));
    atomicAdd(&wg_hist[bin], w);
    // illuminant colour: image / albedo on surfaces (geometric mean, robust to bright outliers)
    if (surface && l > 1e-6) {
      let il = max(b / max(a.rgb / a.w, vec3f(0.03)), vec3f(1e-6));
      wb += vec4f(log(il), 1.0);
    }
  }
  wg_wb[li] = wb;
  wg_z[li] = zr;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) {
    if (li < k) {
      wg_wb[li] += wg_wb[li + k];
      wg_z[li] = vec2f(min(wg_z[li].x, wg_z[li + k].x), max(wg_z[li].y, wg_z[li + k].y));
    }
    workgroupBarrier();
  }
  if (li != 0u) { return; }
  let z = wg_z[0];
  expo[5] = select(0.1, z.x, z.x < 1e8);
  expo[6] = select(10.0, z.y, z.y > 0.0);
  if (D.mode != 0u) { return; }
  // trimmed mean of log2 luminance between the 10th and 90th percentile (ignores noise specks, black voids,
  // windows and lamps), so the exposure stays put while samples accumulate
  var total = 0.0;
  for (var b = 0u; b < HBINS; b++) { total += f32(atomicLoad(&wg_hist[b])); }
  if (total <= 0.0) { return; }
  let lo = 0.10 * total;
  let hi = 0.90 * total;
  var acc = 0.0;
  var s = 0.0;
  var sw = 0.0;
  for (var b = 0u; b < HBINS; b++) {
    let h = f32(atomicLoad(&wg_hist[b]));
    let a0 = max(acc, lo);
    let a1 = min(acc + h, hi);
    if (a1 > a0) { s += (a1 - a0) * ((f32(b) + 0.5) / HSCALE + HMIN); sw += a1 - a0; }
    acc += h;
  }
  let avg = exp2(s / max(sw, 1e-6));
  let first = expo[1] < 0.5 || D.adapt >= 1.0;
  // smooth in the log domain
  expo[0] = select(exp2(mix(log2(max(expo[0], 1e-9)), log2(avg), D.adapt)), avg, first);
  expo[1] = 1.0;
  let g = wg_wb[0];
  if (g.w > 0.0) {
    let il = exp(g.xyz / g.w);
    expo[2] = il.x / luminance(il); expo[3] = il.y / luminance(il); expo[4] = il.z / luminance(il);
  } else { expo[2] = 1.0; expo[3] = 1.0; expo[4] = 1.0; }
}

fn exposure_scale() -> f32 {
  var k = D.exposure;
  if (D.auto_exposure == 1u) { k *= clamp(D.key / max(expo_ro[0], 1e-6), 1.0 / 4096.0, 4096.0); }
  return k;
}

// ---------------------------------------------------------------- glare
// energy of the pixel that scatters: only bright pixels (in exposed units) contribute visibly
fn glare_source(c: vec3f, k: f32) -> vec3f {
  let l = luminance(c) * k;
  return c * smoothstep(0.9, 4.0, l);
}

fn src_tap(x: i32, y: i32, k: f32) -> vec3f {
  if (BU.first == 1u) {
    let xx = u32(clamp(x, 0, i32(D.width) - 1));
    let yy = u32(clamp(y, 0, i32(D.height) - 1));
    return glare_source(max(final_img[yy * D.width + xx].rgb, vec3f(0.0)), k);
  }
  let xx = u32(clamp(x, 0, i32(BU.src_w) - 1));
  let yy = u32(clamp(y, 0, i32(BU.src_h) - 1));
  return bloom[BU.src_off + yy * BU.src_w + xx].rgb;
}

@compute @workgroup_size(8, 8)
fn bloom_down_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= BU.dst_w || gid.y >= BU.dst_h) { return; }
  let k = exposure_scale();
  // 4 × 4 tent (1 3 3 1) around the 2 × 2 source footprint: smooth, alias-free halving
  let x0 = i32(gid.x) * 2 - 1;
  let y0 = i32(gid.y) * 2 - 1;
  var s = vec3f(0.0);
  for (var j = 0; j < 4; j++) {
    let wy = select(3.0, 1.0, j == 0 || j == 3);
    for (var i = 0; i < 4; i++) {
      let wx = select(3.0, 1.0, i == 0 || i == 3);
      s += src_tap(x0 + i, y0 + j, k) * (wx * wy);
    }
  }
  bloom[BU.dst_off + gid.y * BU.dst_w + gid.x] = vec4f(s / 64.0, 1.0);
}

fn level_bilinear(off: u32, w: u32, h: u32, uv: vec2f) -> vec3f {
  let f = uv * vec2f(f32(w), f32(h)) - 0.5;
  let i = vec2i(floor(f));
  let t = f - floor(f);
  let x0 = u32(clamp(i.x, 0, i32(w) - 1)); let x1 = u32(clamp(i.x + 1, 0, i32(w) - 1));
  let y0 = u32(clamp(i.y, 0, i32(h) - 1)); let y1 = u32(clamp(i.y + 1, 0, i32(h) - 1));
  let a = mix(bloom[off + y0 * w + x0].rgb, bloom[off + y0 * w + x1].rgb, t.x);
  let b = mix(bloom[off + y1 * w + x0].rgb, bloom[off + y1 * w + x1].rgb, t.x);
  return mix(a, b, t.y);
}

// level(dst) = mix(level(dst), tent-upsampled level(src), 0.62): a weighted sum of all blur radii (heavy tail)
@compute @workgroup_size(8, 8)
fn bloom_up_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= BU.dst_w || gid.y >= BU.dst_h) { return; }
  let uv = (vec2f(gid.xy) + 0.5) / vec2f(f32(BU.dst_w), f32(BU.dst_h));
  let px = 1.0 / vec2f(f32(BU.src_w), f32(BU.src_h));
  var s = vec3f(0.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let w = select(2.0, 1.0, i != 0) * select(2.0, 1.0, j != 0);
      s += level_bilinear(BU.src_off, BU.src_w, BU.src_h, uv + vec2f(f32(i), f32(j)) * px) * w;
    }
  }
  let o = BU.dst_off + gid.y * BU.dst_w + gid.x;
  bloom[o] = vec4f(mix(bloom[o].rgb, s / 16.0, 0.62), 1.0);
}

fn bloom_at(x: f32, y: f32) -> vec3f {
  // bilinear sample of level 0 (half resolution, read-only view)
  let w = D.bloom_w;
  let h = D.bloom_h;
  let f = vec2f(x / f32(D.width) * f32(w), y / f32(D.height) * f32(h)) - 0.5;
  let i = vec2i(floor(f));
  let t = f - floor(f);
  let x0 = u32(clamp(i.x, 0, i32(w) - 1)); let x1 = u32(clamp(i.x + 1, 0, i32(w) - 1));
  let y0 = u32(clamp(i.y, 0, i32(h) - 1)); let y1 = u32(clamp(i.y + 1, 0, i32(h) - 1));
  let a = mix(bloom_ro[y0 * w + x0].rgb, bloom_ro[y0 * w + x1].rgb, t.x);
  let b = mix(bloom_ro[y1 * w + x0].rgb, bloom_ro[y1 * w + x1].rgb, t.x);
  return mix(a, b, t.y);
}

// ---------------------------------------------------------------- tone mapping
fn agx_curve(x: vec3f) -> vec3f {
  // 6th-order polynomial fit of the AgX base contrast curve on the log-encoded range
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
fn tonemap_agx(c: vec3f) -> vec3f {
  let inset = mat3x3f(
    vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
    vec3f(0.0784335999999992, 0.878468636469772, 0.0784336),
    vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  let outset = mat3x3f(
    vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116));
  let lo = -12.47393;
  let hi = 4.026069;
  var v = log2(max(inset * c, vec3f(1e-10)));
  v = clamp((v - lo) / (hi - lo), vec3f(0.0), vec3f(1.0));
  v = agx_curve(v);
  v = outset * v;
  return pow(max(v, vec3f(0.0)), vec3f(2.2)); // back to linear for the sRGB encode
}
fn tonemap_aces(c: vec3f) -> vec3f {
  // Narkowicz fit of the ACES filmic curve (same curve the classic engine's display uses)
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
fn tonemap_neutral(c_in: vec3f) -> vec3f {
  // Khronos PBR Neutral
  var c = c_in;
  let x = min(c.r, min(c.g, c.b));
  let off = select(0.04, x - 6.25 * x * x, x < 0.08);
  c -= off;
  let peak = max3(c);
  let start = 0.76;
  if (peak < start) { return c; }
  let d = 1.0 - start;
  let np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  let g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c, vec3f(np), g);
}

// bilinear read of the final (denoised) image at pixel coordinates (pixel centres at +0.5)
fn img_at(p: vec2f) -> vec3f {
  let f = p - 0.5;
  let i = vec2i(floor(f));
  let t = f - floor(f);
  let x0 = u32(clamp(i.x, 0, i32(D.width) - 1)); let x1 = u32(clamp(i.x + 1, 0, i32(D.width) - 1));
  let y0 = u32(clamp(i.y, 0, i32(D.height) - 1)); let y1 = u32(clamp(i.y + 1, 0, i32(D.height) - 1));
  let a = mix(final_img[y0 * D.width + x0].rgb, final_img[y0 * D.width + x1].rgb, t.x);
  let b = mix(final_img[y1 * D.width + x0].rgb, final_img[y1 * D.width + x1].rgb, t.x);
  return mix(a, b, t.y);
}

struct VSOut { @builtin(position) pos: vec4f }

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VSOut {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return VSOut(vec4f(uv * 2.0 - 1.0, 0.0, 1.0));
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4f {
  let x = min(u32(in.pos.x), D.width - 1u);
  let y = min(u32(in.pos.y), D.height - 1u);
  let b = final_img[y * D.width + x];
  if (D.mode == 1u) { return vec4f(linear_to_srgb(b.rgb), 1.0); }
  if (D.mode == 2u) { return vec4f(clamp(b.rgb * 0.5 + 0.5, vec3f(0.0), vec3f(1.0)), 1.0); }
  if (D.mode == 3u) {
    // depth: near = white, far = black (linear over the room's depth range); sky black
    let n = max(expo_ro[5], 0.05);
    let f = max(expo_ro[6], n * 1.01);
    let v = select(1.0 - clamp((b.r - n) / (f - n), 0.0, 1.0), 0.0, b.r > 900.0 || b.w <= 0.0);
    return vec4f(vec3f(v), 1.0);
  }
  let k = exposure_scale();
  var src = b.rgb;
  // lens fringing (lateral chromatic aberration): red a touch larger, blue a touch smaller than green, growing
  // towards the edges — strength 1 shifts the corners by ~0.5 % of the frame
  let fringe = D.wb2.w;
  if (fringe > 0.0) {
    let ctr = vec2f(f32(D.width), f32(D.height)) * 0.5;
    let d = in.pos.xy - ctr;
    let s = fringe * 0.006;
    src = vec3f(img_at(ctr + d * (1.0 + s)).r, src.g, img_at(ctr + d * (1.0 - s)).b);
  }
  var c = max(src, vec3f(0.0));
  // glare (energy conserving: the scattered part moves from the pixel into the halo)
  if (D.glare > 0.0 && D.bloom_w > 0u) {
    let g = 0.12 * D.glare;
    c = max(c - g * glare_source(c, k) + g * bloom_at(in.pos.x, in.pos.y), vec3f(0.0));
  }
  c *= k;
  // white balance: manual (matrix) and/or auto (towards the metered illuminant)
  c = max(vec3f(dot(D.wb0.xyz, c), dot(D.wb1.xyz, c), dot(D.wb2.xyz, c)), vec3f(0.0));
  if (D.wb0.w > 0.0) {
    let il = max(vec3f(expo_ro[2], expo_ro[3], expo_ro[4]), vec3f(0.05));
    var gain = pow(1.0 / il, vec3f(D.wb0.w));
    gain /= max(luminance(gain * il), 1e-3);
    c *= clamp(gain, vec3f(0.33), vec3f(3.0));
  }
  // contrast around middle grey (on luminance, so hues are kept)
  let l0 = luminance(c);
  if (D.contrast != 1.0 && l0 > 1e-6) { c *= 0.18 * pow(l0 / 0.18, D.contrast) / l0; }
  // highlight compression: soft shoulder above 1.0 before the tone curve
  let m = max3(c);
  if (D.highlights > 0.0 && m > 1.0) { c *= (1.0 + (m - 1.0) / (1.0 + D.highlights * (m - 1.0))) / m; }
  let l = luminance(c);
  c = max(mix(vec3f(l), c, D.saturation), vec3f(0.0));
  // natural vignetting: cos⁴ of the off-axis angle, blended by the amount
  if (D.vignette > 0.0) {
    let sx = (2.0 * in.pos.x / f32(D.width) - 1.0) * D.tan_half_fov * D.aspect;
    let sy = (2.0 * in.pos.y / f32(D.height) - 1.0) * D.tan_half_fov;
    let c2 = 1.0 / (1.0 + sx * sx + sy * sy);
    c *= mix(1.0, c2 * c2, D.vignette);
  }
  // film grain: monochrome, multiplicative, stronger in the shadows (like a photo), refreshed every frame
  let grain = D.wb1.w;
  if (grain > 0.0) {
    let g1 = f32(pcg_hash((x * 2654435u) ^ (y * 40503u + D.frame * 7177u)) & 0xffffu) / 65535.0;
    let g2 = f32(pcg_hash((x * 9781u) ^ (y * 6271u + D.frame * 3301u + 7u)) & 0xffffu) / 65535.0;
    let n = g1 + g2 - 1.0; // triangular, −1…1
    let lg = luminance(c);
    let amt = grain * 0.5 * (1.0 - 0.7 * smoothstep(0.0, 0.8, sqrt(max(lg, 0.0))));
    c = max(c * (1.0 + amt * n), vec3f(0.0));
  }
  if (D.tonemap == 0u) { c = tonemap_agx(c); }
  else if (D.tonemap == 1u) { c = tonemap_aces(c); }
  else if (D.tonemap == 2u) { c = tonemap_neutral(c); }
  // triangular dither (±1 LSB) against banding on smooth walls
  let h1 = f32(pcg_hash(x * 1973u + y * 9277u + D.frame * 26699u) & 0xffffu) / 65535.0;
  let h2 = f32(pcg_hash(x * 7919u + y * 4513u + D.frame * 15731u + 1u) & 0xffffu) / 65535.0;
  return vec4f(linear_to_srgb(c) + (h1 - h2) / 255.0, 1.0);
}
