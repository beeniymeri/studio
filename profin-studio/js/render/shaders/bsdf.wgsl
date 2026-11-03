// PROFIN Render — materials and the layered BSDF (materials phase).
// Needs common.wgsl and bvh.wgsl (tri_mat).
//
// Layers, top to bottom, each one energy-conserving against what lies below (albedo scaling with tabulated
// directional albedos, so a white material in a white furnace keeps its energy):
//   clearcoat   isotropic GGX, F0 = 0.04, own roughness, follows the un-bumped normal (smooth over wood grain)
//   sheen       Charlie microfibre distribution with a Neubelt–Pettineo visibility term (fabrics)
//   specular    anisotropic GGX (height-correlated Smith, visible-normal sampling), dielectric Fresnel (Schlick
//               on F0, exact for glass) or conductor Fresnel (Schlick on the base colour), plus a
//               multiple-scattering compensation 1 + F0 (1/E(μo) − 1) that restores the energy single
//               scattering loses on rough surfaces
//   transmission  thin sheet or solid glass (refraction, Beer absorption over `absorption` metres)
//   diffuse     Lambert, or a rough-diffuse term (Fujii's qualitative Oren–Nayar with an energy-preserving
//               multiple-scattering term) when the material has a diffuse roughness
// Lobes are sampled in proportion to their estimated albedo at wo; bsdf_pdf is the matching mixture pdf.
//
// Conventions: wo and wi point away from the surface. Surface.n / Surface.ng are flipped to the side of wo.
// bsdf_eval returns f · |cos θi| (non-delta lobes only); bsdf_pdf the matching solid-angle pdf;
// bsdf_sample returns weight = f · |cos θi| / pdf (delta lobes included).
//
// The material buffer holds 8 vec4 per material followed by the BSDF table (LUT_VEC4 vec4, built by
// compile-materials.js): entry (μ, r) at y·32 + x with μ = x/31, r = y/31: (A, B, sheen albedo, rough-diffuse
// albedo); A + B = GGX albedo at α = r², split for Schlick (E_F = F0·A + B); row 32 holds the cosine-weighted
// averages over μ per r.

@group(1) @binding(4) var<storage, read> materials: array<vec4f>;  // 8 per material, then the BSDF table
@group(1) @binding(6) var tex_array: texture_2d_array<f32>;
@group(1) @binding(7) var tex_sampler: sampler;

const DELTA_ROUGHNESS: f32 = 0.04;  // below this, reflection/refraction are perfectly specular
const LUT_N: u32 = 32u;
const LUT_VEC4: u32 = 1056u;        // 32 × 32 + 32
const COAT_F0: f32 = 0.04;          // clearcoat: IOR 1.5
const GLASS_THICKNESS: f32 = 0.004; // nominal sheet thickness (m) for shadow rays through solid glass
const FON_C1: f32 = 0.28779344;     // 1/2 − 2/(3π)

struct Material {
  base: vec3f, base_tex: f32,
  roughness: f32, metallic: f32, ior: f32, transmission: f32,
  specular: f32, clearcoat: f32, clearcoat_roughness: f32, normal_tex: f32,
  sheen: vec3f, sheen_roughness: f32,
  anisotropy: f32, aniso_rotation: f32, rough_tex: f32, normal_scale: f32,
  emission: vec3f, group: f32,
  uv0: vec3f, thin: f32,       // flags: bit 0 thin sheet, bit 1 colour by absorption only, bits 2… diffuse roughness × 100
  uv1: vec3f, absorption: f32,
}

fn load_material(i: u32) -> Material {
  let o = 8u * i;
  let m0 = materials[o]; let m1 = materials[o + 1u]; let m2 = materials[o + 2u]; let m3 = materials[o + 3u];
  let m4 = materials[o + 4u]; let m5 = materials[o + 5u]; let m6 = materials[o + 6u]; let m7 = materials[o + 7u];
  return Material(m0.xyz, m0.w, m1.x, m1.y, m1.z, m1.w, m2.x, m2.y, m2.z, m2.w, m3.xyz, m3.w,
    m4.x, m4.y, m4.z, m4.w, m5.xyz, m5.w, m6.xyz, m6.w, m7.xyz, m7.w);
}

/** row 6.w → (thin 0/1, colour by absorption only 0/1, diffuse roughness 0–1) */
fn material_flags(w: f32) -> vec3f {
  let f = u32(max(w, 0.0) + 0.5);
  return vec3f(f32(f & 1u), f32((f >> 1u) & 1u), f32(f >> 2u) * 0.01);
}

// ---------------------------------------------------------------- BSDF table
fn lut_base() -> u32 { return arrayLength(&materials) - LUT_VEC4; }
fn lut(mu: f32, r: f32) -> vec4f {
  let x = clamp(mu, 0.0, 1.0) * 31.0;
  let y = clamp(r, 0.0, 1.0) * 31.0;
  let x0 = min(u32(x), 30u);
  let y0 = min(u32(y), 30u);
  let fx = x - f32(x0);
  let fy = y - f32(y0);
  let b = lut_base() + y0 * LUT_N + x0;
  return mix(mix(materials[b], materials[b + 1u], fx), mix(materials[b + LUT_N], materials[b + LUT_N + 1u], fx), fy);
}
fn lut_avg(r: f32) -> vec4f {
  let y = clamp(r, 0.0, 1.0) * 31.0;
  let y0 = min(u32(y), 30u);
  let b = lut_base() + LUT_N * LUT_N + y0;
  return mix(materials[b], materials[b + 1u], y - f32(y0));
}

struct Surface {
  base: vec3f,
  alpha: vec2f,        // GGX alpha along frame.t / frame.b (anisotropic)
  metallic: f32,
  transmission: f32,
  ior: f32,
  f0: f32,             // dielectric reflectance at normal incidence
  thin: bool,
  beer: bool,          // solid glass coloured by absorption only (no tint at the interfaces)
  delta: bool,        // specular lobes are perfect mirrors / refractors
  emission: vec3f,
  group: i32,
  absorption: f32,
  n: vec3f,            // shading normal on the side of wo
  ng: vec3f,           // geometric normal on the side of wo
  frame: Frame3,       // tangent frame around n (t = anisotropy direction)
  front: bool,         // wo is on the outside of the surface
  eta: f32,            // η(wo side) / η(other side)
  wol: vec3f,          // wo in the local frame
  // layers
  cc: f32,             // clearcoat weight (0: none)
  cc_alpha: f32,
  cc_n: vec3f,         // coat normal (un-bumped, on the side of wo)
  cc_co: f32,          // cos(coat normal, wo)
  cc_lam_o: f32,       // coat Smith Λ(wo)
  lam_o: f32,          // specular Smith Λ(wo) (anisotropic)
  sheen: vec3f,        // sheen colour × coat attenuation
  sheen_alpha: f32,
  sigma: f32,          // diffuse roughness (0: Lambert)
  diff_ms: vec3f,      // rough diffuse: multiple-scattering part ρ_ms (1 − E(μo)) (constant in wi)
  ms_k: f32,           // multiple-scattering compensation of the specular: × (1 + F0 · ms_k), ms_k = 1/E(μo) − 1
  k_spec: f32,         // energy left for the specular/transmission layers (below coat and sheen)
  k_diff: f32,         // diffuse weight (without the base colour)
  p_diff: f32,         // lobe selection probabilities (diffuse + sheen, coat, specular, transmission)
  p_cc: f32,
  p_spec: f32,
  p_trans: f32,
}

fn texture_lookup(layer: f32, uv: vec2f, lod: f32) -> vec4f {
  return textureSampleLevel(tex_array, tex_sampler, uv, i32(layer), lod);
}

// ---------------------------------------------------------------- Fresnel & microfacet terms
fn schlick3(f0: vec3f, c: f32) -> vec3f { let k = pow(1.0 - clamp(c, 0.0, 1.0), 5.0); return f0 + (1.0 - f0) * k; }
fn schlick1(f0: f32, c: f32) -> f32 { let k = pow(1.0 - clamp(c, 0.0, 1.0), 5.0); return f0 + (1.0 - f0) * k; }

// exact unpolarised dielectric Fresnel; eta = η_incident / η_transmitted
fn fresnel_dielectric(cos_i: f32, eta: f32) -> f32 {
  let ci = clamp(cos_i, 0.0, 1.0);
  let s2 = eta * eta * (1.0 - ci * ci);
  if (s2 >= 1.0) { return 1.0; }
  let ct = sqrt(1.0 - s2);
  let rs = (eta * ci - ct) / (eta * ci + ct);
  let rp = (ci - eta * ct) / (ci + eta * ct);
  return 0.5 * (rs * rs + rp * rp);
}

// dielectric reflectance of the surface (transmissive: exact; opaque: Schlick on f0)
fn surface_fresnel(s: Surface, c: f32) -> f32 {
  if (s.transmission > 0.0) { return fresnel_dielectric(c, select(s.eta, 1.0 / s.ior, s.thin)); }
  return schlick1(s.f0, c);
}

fn ggx_d(nh: f32, a: f32) -> f32 {
  let a2 = a * a;
  let d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}
fn smith_lambda(c: f32, a: f32) -> f32 {
  let c2 = max(c * c, 1e-8);
  let t2 = max(0.0, 1.0 - c2) / c2;
  return 0.5 * (-1.0 + sqrt(1.0 + a * a * t2));
}
// anisotropic versions, local frame (z = normal)
fn ggx_d_aniso(h: vec3f, a: vec2f) -> f32 {
  let x = h.x / a.x;
  let y = h.y / a.y;
  let d = x * x + y * y + h.z * h.z;
  return 1.0 / (PI * a.x * a.y * d * d);
}
fn smith_lambda_aniso(w: vec3f, a: vec2f) -> f32 {
  let z2 = max(w.z * w.z, 1e-8);
  let t = (a.x * a.x * w.x * w.x + a.y * a.y * w.y * w.y) / z2;
  return 0.5 * (-1.0 + sqrt(1.0 + t));
}

// visible-normal sampling of GGX (Heitz 2018); wo in the local frame (z up), returns the micro-normal
fn sample_vndf(wo: vec3f, a: vec2f, u: vec2f) -> vec3f {
  let vh = normalize(vec3f(a.x * wo.x, a.y * wo.y, max(wo.z, 1e-6)));
  let l2 = vh.x * vh.x + vh.y * vh.y;
  let t1 = select(vec3f(1.0, 0.0, 0.0), vec3f(-vh.y, vh.x, 0.0) * inverseSqrt(l2), l2 > 1e-12);
  let t2 = cross(vh, t1);
  let r = sqrt(u.x);
  let ph = TWO_PI * u.y;
  let p1 = r * cos(ph);
  let s = 0.5 * (1.0 + vh.z);
  let p2 = (1.0 - s) * sqrt(max(0.0, 1.0 - p1 * p1)) + s * r * sin(ph);
  let nh = p1 * t1 + p2 * t2 + sqrt(max(0.0, 1.0 - p1 * p1 - p2 * p2)) * vh;
  return normalize(vec3f(a.x * nh.x, a.y * nh.y, max(nh.z, 1e-6)));
}

// ---------------------------------------------------------------- surface set-up
// footprint: ray-cone width at the hit (m); tex_size: texture layer size (texels)
fn make_surface(g: HitGeom, wo: vec3f, footprint: f32, tex_size: f32) -> Surface {
  let m = load_material(g.mat);
  var s: Surface;
  let uv = vec2f(dot(m.uv0, vec3f(g.uv, 1.0)), dot(m.uv1, vec3f(g.uv, 1.0)));
  let uv_det = abs(m.uv0.x * m.uv1.y - m.uv0.y * m.uv1.x);
  let texels_per_m = tex_size * sqrt(g.uv_area * uv_det / max(g.area, 1e-12));
  let lod = max(0.0, log2(max(footprint * texels_per_m, 1e-6)));
  var base = m.base;
  if (m.base_tex >= 0.0) { base *= srgb_to_linear(texture_lookup(m.base_tex, uv, lod).rgb); }
  var r = clamp(m.roughness, 0.0, 1.0);
  var cc = clamp(m.clearcoat, 0.0, 1.0);
  var n = g.n;
  var nvar = 0.0;  // normal-map variance at this mip level (Toksvig): widens the specular lobe far away
  if (m.normal_tex >= 0.0) {
    let tx = texture_lookup(m.normal_tex, uv, lod);
    var tn = tx.xyz * 2.0 - 1.0;
    let len = length(tn);
    nvar = clamp((1.0 - len) / max(len, 0.05) - 0.01, 0.0, 1.0) * m.normal_scale * m.normal_scale;
    tn = vec3f(tn.xy * m.normal_scale, max(tn.z, 1e-3));
    let b = g.bsign * cross(g.n, g.t);
    n = normalize(g.t * tn.x + b * tn.y + g.n * tn.z);
    // roughness packed in the normal map's alpha (rough_tex = layer + 0.5): rough, uncoated grout / seams / pores
    if (m.rough_tex >= 0.0 && fract(m.rough_tex) > 0.25) {
      let w = clamp(2.0 - 2.0 * tx.w, 0.0, 1.0);
      r = mix(r, 1.0, w);
      cc *= 1.0 - w;
    }
  }
  if (m.rough_tex >= 0.0 && fract(m.rough_tex) <= 0.25) { r *= texture_lookup(m.rough_tex, uv, lod).g; }
  s.front = dot(wo, g.ng) >= 0.0;
  s.ng = select(-g.ng, g.ng, s.front);
  n = select(-n, n, s.front);
  // keep the shading normal facing wo (normal maps at grazing angles)
  let c = dot(n, wo);
  if (c < 0.02) { n = normalize(n + wo * (0.02 - c)); }
  s.n = n;
  // tangent frame: anisotropy runs along the uv tangent (rotated by the material's rotation)
  var t = g.t - n * dot(n, g.t);
  let tl = length(t);
  if (tl > 1e-4) { t = t / tl; } else { t = make_frame(n).t; }
  if (m.aniso_rotation != 0.0) { t = cos(m.aniso_rotation) * t + sin(m.aniso_rotation) * cross(n, t); }
  s.frame = Frame3(t, cross(n, t), n);
  s.wol = to_local(s.frame, wo);
  let no = max(s.wol.z, 1e-4);

  s.base = clamp(base, vec3f(0.0), vec3f(1.0));
  s.delta = r < DELTA_ROUGHNESS;
  let a = max(r * r, 1e-4);
  let aspect = sqrt(1.0 - 0.9 * clamp(m.anisotropy, 0.0, 1.0));
  s.alpha = min(sqrt(vec2f(a / aspect, a * aspect) * vec2f(a / aspect, a * aspect) + nvar), vec2f(1.0));
  s.metallic = clamp(m.metallic, 0.0, 1.0);
  s.transmission = clamp(m.transmission, 0.0, 1.0);
  s.ior = max(m.ior, 1.0001);
  s.f0 = min(1.0, sqr((s.ior - 1.0) / (s.ior + 1.0)) * m.specular);
  let fl = material_flags(m.thin);
  s.thin = fl.x > 0.5;
  s.eta = select(select(s.ior, 1.0 / s.ior, s.front), 1.0, s.thin);
  s.emission = m.emission;
  s.group = i32(m.group);
  s.absorption = m.absorption;
  s.beer = fl.y > 0.5 && s.absorption > 0.0;

  // ---- layer albedos at wo → energy bookkeeping and lobe probabilities
  let L = lut(no, sqrt(length(s.alpha) * 0.70710678)); // anisotropic: the table at the RMS alpha (within ≈ 4 %)
  let ess = max(L.x + L.y, 1e-3);
  s.lam_o = smith_lambda_aniso(s.wol, s.alpha);
  s.ms_k = 1.0 / ess - 1.0;
  let e_d = min(1.0, (s.f0 * L.x + L.y) * (1.0 + s.f0 * s.ms_k));
  let e_m = min(vec3f(1.0), (s.base * L.x + L.y) * (1.0 + s.base * s.ms_k));
  var k = 1.0;
  s.cc = 0.0;
  s.cc_alpha = 1.0;
  s.cc_n = n;
  s.cc_co = 1.0;
  s.cc_lam_o = 0.0;
  var e_cc = 0.0;
  if (cc > 0.0) {
    var nc = select(-g.n, g.n, s.front);
    let cc0 = dot(nc, wo);
    if (cc0 < 0.02) { nc = normalize(nc + wo * (0.02 - cc0)); }
    let rc = clamp(m.clearcoat_roughness, 0.02, 1.0);
    s.cc = cc;
    s.cc_alpha = rc * rc;
    s.cc_n = nc;
    s.cc_co = max(dot(nc, wo), 1e-4);
    s.cc_lam_o = smith_lambda(s.cc_co, s.cc_alpha);
    let Lc = lut(s.cc_co, rc);
    e_cc = cc * (COAT_F0 * Lc.x + Lc.y);
    k = 1.0 - e_cc;
  }
  s.sheen = vec3f(0.0);
  s.sheen_alpha = 1.0;
  var e_sh = 0.0;
  let sh = clamp(m.sheen, vec3f(0.0), vec3f(1.0));
  if (max3(sh) > 0.0) {
    let rs = clamp(m.sheen_roughness, 0.0, 1.0);
    s.sheen_alpha = max(rs * rs, 0.01);
    s.sheen = sh * k;
    let es = lut(no, rs).z;
    e_sh = k * es * luminance(sh);
    k *= 1.0 - max3(sh) * es;
  }
  s.sigma = fl.z;
  s.diff_ms = vec3f(0.0);
  if (s.sigma > 0.0) {
    // energy-preserving rough diffuse: the single-scattering loss 1 − E(μo) comes back as a uniform lobe with the
    // multiple-scattering colour ρ² Ē / (1 − ρ (1 − Ē)) (exact energy for ρ = 1; one table read per vertex)
    // E(μ, σ) = (1 + σ G(μ)) / (1 + c1 σ) exactly (the model is linear in σ); G fitted to the table (≤ 0.007)
    let inv = 1.0 / (1.0 + FON_C1 * s.sigma);
    let gmu = 0.275244 + no * (-0.226762 + no * (-0.325043 + no * 0.277265));
    let ea = (1.0 + s.sigma * 0.0724528) * inv;
    s.diff_ms = s.base * s.base * ea / max(vec3f(1e-4), 1.0 - s.base * (1.0 - ea)) * max(0.0, 1.0 - (1.0 + s.sigma * gmu) * inv);
  }
  s.k_spec = k;
  s.k_diff = k * (1.0 - s.metallic) * (1.0 - s.transmission) * (1.0 - e_d);

  let pd = s.k_diff * max(luminance(s.base), 0.03) + e_sh;
  var ps: f32;
  var pt = 0.0;
  if (s.transmission > 0.0) {
    let fd = surface_fresnel(s, no);
    ps = k * ((1.0 - s.metallic) * fd + s.metallic * luminance(e_m));
    pt = k * (1.0 - s.metallic) * s.transmission * (1.0 - fd);
  } else {
    ps = k * ((1.0 - s.metallic) * e_d + s.metallic * luminance(e_m));
  }
  let sum = max(pd + e_cc + ps + pt, 1e-8);
  s.p_diff = pd / sum;
  s.p_cc = e_cc / sum;
  s.p_spec = ps / sum;
  s.p_trans = pt / sum;
  return s;
}

// ---------------------------------------------------------------- lobe selection (kept for callers)
struct Lobes { diff: f32, refl: f32, trans: f32 }
fn lobe_probs(s: Surface, wo: vec3f) -> Lobes { return Lobes(s.p_diff, s.p_cc + s.p_spec, s.p_trans); }

fn transmission_tint(s: Surface) -> vec3f {
  if (s.thin) { return s.base; }
  if (s.beer) { return vec3f(1.0); } // solid glass coloured by Beer's law inside
  return sqrt(s.base);
}


// ---------------------------------------------------------------- evaluation
// One routine for f · |cos θi| (xyz) and the sampling pdf (w): the shared terms (half vector, D, Λ) are computed
// once; bsdf_eval / bsdf_pdf use one half each (the compiler drops the unused part after inlining).
fn bsdf_eval_pdf(s: Surface, wo: vec3f, wi: vec3f) -> vec4f {
  let gi = dot(s.ng, wi);
  var f = vec3f(0.0);
  var p = 0.0;
  let no = max(s.wol.z, 1e-4);
  if (gi > 0.0) {
    // clearcoat
    if (s.cc > 0.0) {
      let ci = dot(s.cc_n, wi);
      if (ci > 0.0) {
        let h = normalize(wo + wi);
        let D = ggx_d(max(dot(s.cc_n, h), 0.0), s.cc_alpha);
        let G = 1.0 / (1.0 + s.cc_lam_o + smith_lambda(ci, s.cc_alpha));
        f += vec3f(s.cc * schlick1(COAT_F0, dot(wo, h)) * D * G / (4.0 * s.cc_co));
        p += s.p_cc * D / ((1.0 + s.cc_lam_o) * 4.0 * s.cc_co);
      }
    }
    let wil = to_local(s.frame, wi);
    let ni = wil.z;
    if (ni <= 0.0) { return vec4f(f, p); }
    p += s.p_diff * ni * INV_PI;
    // diffuse (Lambert or rough diffuse)
    if (s.k_diff > 0.0) {
      var fd = s.base;
      if (s.sigma > 0.0) {
        let af = 1.0 / (1.0 + FON_C1 * s.sigma);
        let sv = dot(wil, s.wol) - ni * no;
        let tv = select(1.0, max(ni, no), sv > 0.0);
        fd = s.base * (af + s.sigma * af * sv / tv) + s.diff_ms;
      }
      f += s.k_diff * fd * (INV_PI * ni);
    }
    let h = normalize(s.wol + wil);
    // sheen
    if (max3(s.sheen) > 0.0) {
      let sin_h = sqrt(max(1.0 - h.z * h.z, 1e-8));
      let inv = 1.0 / s.sheen_alpha;
      let D = (2.0 + inv) * pow(sin_h, inv) * (0.5 * INV_PI);
      let V = 1.0 / (4.0 * (ni + no - ni * no));
      f += s.sheen * (D * V * ni);
    }
    // specular
    if (!s.delta) {
      let oh = max(dot(s.wol, h), 1e-4);
      let F = (1.0 - s.metallic) * surface_fresnel(s, oh) * (1.0 + s.f0 * s.ms_k) + s.metallic * schlick3(s.base, oh) * (1.0 + s.base * s.ms_k);
      let D = ggx_d_aniso(h, s.alpha);
      let G = 1.0 / (1.0 + s.lam_o + smith_lambda_aniso(wil, s.alpha));
      f += s.k_spec * F * (D * G / (4.0 * no));
      p += s.p_spec * D / ((1.0 + s.lam_o) * 4.0 * no);
    }
  }
  return vec4f(f, p);
}

// Rough transmission (frosted / satin glass): f · |cos θi| (xyz) and the lobe pdf (w) for wi below the surface.
// It is sampled as a "pass-through" event (BsdfSample.delta = true, like smooth glass): next-event estimation does
// not evaluate it, shadow rays pass rough glass instead (straight, tinted), and light found by a path that went
// through the glass is weighted against the NEE of the last vertex before the glass. Interiors behind frosted doors
// are then lit like behind clear glass, while the view through the glass is blurred by the sampled refraction.
fn rough_transmission(s: Surface, wo: vec3f, wi: vec3f) -> vec4f {
  let no = max(s.wol.z, 1e-4);
  let ni = dot(s.n, wi);
  let a = s.alpha.x;
  let w = s.k_spec * (1.0 - s.metallic) * s.transmission;
  let lo = smith_lambda(no, a);
  if (s.thin) {
    // thin rough sheet: the reflection lobe mirrored through the surface
    let wm = wi - 2.0 * s.n * ni;
    let nm = dot(s.n, wm);
    if (nm <= 0.0) { return vec4f(0.0); }
    let h = normalize(wo + wm);
    let oh = max(dot(wo, h), 1e-4);
    let D = ggx_d(max(dot(s.n, h), 0.0), a);
    let G = 1.0 / (1.0 + lo + smith_lambda(nm, a));
    return vec4f(w * (1.0 - surface_fresnel(s, oh)) * transmission_tint(s) * (D * G / (4.0 * no)), D / ((1.0 + lo) * 4.0 * no));
  } else {
    if (ni >= 0.0) { return vec4f(0.0); }
    var h = -normalize(s.eta * wo + wi);
    if (dot(h, s.n) < 0.0) { h = -h; }
    let oh = dot(wo, h);
    let ih = dot(wi, h);
    if (oh <= 0.0 || ih >= 0.0) { return vec4f(0.0); }
    let D = ggx_d(dot(s.n, h), a);
    let G = 1.0 / (1.0 + lo + smith_lambda(-ni, a));
    let den = ih + s.eta * oh;
    let F = fresnel_dielectric(oh, s.eta);
    return vec4f(w * (1.0 - F) * transmission_tint(s) * (abs(ih) * oh * s.eta * s.eta * D * G / (no * den * den)), (oh * D / ((1.0 + lo) * no)) * abs(ih) / (den * den));
  }
}

fn bsdf_eval(s: Surface, wo: vec3f, wi: vec3f) -> vec3f { return bsdf_eval_pdf(s, wo, wi).xyz; }
fn bsdf_pdf(s: Surface, wo: vec3f, wi: vec3f) -> f32 { return bsdf_eval_pdf(s, wo, wi).w; }


// ---------------------------------------------------------------- sampling
struct BsdfSample { wi: vec3f, weight: vec3f, pdf: f32, delta: bool, transmit: bool, ok: bool }

fn bsdf_sample(s: Surface, wo: vec3f, u: vec3f) -> BsdfSample {
  var r: BsdfSample;
  r.ok = false; r.delta = false; r.transmit = false; r.pdf = 0.0; r.weight = vec3f(0.0);
  let no = max(s.wol.z, 1e-4);
  let p1 = s.p_diff;
  let p2 = p1 + s.p_cc;
  let p3 = p2 + s.p_spec;
  if (u.z < p1) {
    r.wi = to_world(s.frame, sample_cosine_hemisphere(u.xy));
    if (dot(r.wi, s.ng) <= 0.0) { return r; }
  } else if (u.z < p2) {
    let cf = make_frame(s.cc_n);
    let h = to_world(cf, sample_vndf(to_local(cf, wo), vec2f(s.cc_alpha), u.xy));
    r.wi = reflect(-wo, h);
    if (dot(r.wi, s.ng) <= 0.0 || dot(r.wi, s.cc_n) <= 0.0) { return r; }
  } else if (u.z < p3) {
    if (s.delta) {
      r.wi = reflect(-wo, s.n);
      if (dot(r.wi, s.ng) <= 0.0) { return r; }
      let F = (1.0 - s.metallic) * vec3f(surface_fresnel(s, no)) + s.metallic * schlick3(s.base, no);
      r.weight = F * (s.k_spec / s.p_spec); r.pdf = s.p_spec; r.delta = true; r.ok = true;
      return r;
    }
    let h = to_world(s.frame, sample_vndf(s.wol, s.alpha, u.xy));
    r.wi = reflect(-wo, h);
    if (dot(r.wi, s.ng) <= 0.0 || dot(r.wi, s.n) <= 0.0) { return r; }
  } else {
    r.transmit = true;
    if (s.delta) {
      let w = s.k_spec * (1.0 - s.metallic) * s.transmission * (1.0 - surface_fresnel(s, no));
      if (s.thin) { r.wi = -wo; }
      else {
        r.wi = refract(-wo, s.n, s.eta);
        if (dot(r.wi, r.wi) < 0.5) { return r; } // total internal reflection: lobe has zero weight
      }
      if (dot(r.wi, s.ng) >= 0.0) { return r; }
      r.weight = transmission_tint(s) * (w / max(s.p_trans, 1e-8)); r.pdf = s.p_trans; r.delta = true; r.ok = true;
      return r;
    }
    let h = to_world(s.frame, sample_vndf(vec3f(s.wol.xy, max(s.wol.z, 1e-6)), vec2f(s.alpha.x), u.xy));
    if (s.thin) { let wr = reflect(-wo, h); r.wi = wr - 2.0 * s.n * dot(s.n, wr); }
    else {
      r.wi = refract(-wo, h, s.eta);
      if (dot(r.wi, r.wi) < 0.5) { return r; }
    }
    if (dot(r.wi, s.ng) >= 0.0) { return r; }
    let ft = rough_transmission(s, wo, r.wi);
    r.pdf = s.p_trans * ft.w;
    if (r.pdf <= 1e-8) { return r; }
    r.weight = ft.xyz / r.pdf; r.delta = true;
    r.ok = finite3(r.weight);
    return r;
  }
  let fp = bsdf_eval_pdf(s, wo, r.wi);
  r.pdf = fp.w;
  if (r.pdf <= 1e-8) { return r; }
  r.weight = fp.xyz / r.pdf;
  r.ok = finite3(r.weight);
  return r;
}

/** Does the surface have lobes next-event estimation can evaluate? */
fn has_smooth_lobes(s: Surface, wo: vec3f) -> bool {
  return !s.delta || s.p_diff > 0.0 || s.p_cc > 0.0;
}

/** Shadow rays pass glass (smooth or rough: see rough_transmission), tinted; everything else blocks. */
fn shadow_transmittance(tri: u32, d: vec3f) -> vec3f {
  let m = load_material(tri_mat[tri]);
  if (m.transmission <= 0.0) { return vec3f(0.0); }
  let f0 = sqr((m.ior - 1.0) / (m.ior + 1.0));
  let c = clamp(m.base, vec3f(1e-4), vec3f(1.0));
  var tint = sqrt(c);
  let fl = material_flags(m.thin);
  if (fl.x > 0.5) { tint = c; }
  else if (fl.y > 0.5 && m.absorption > 0.0) { tint = exp(log(c) * (0.5 * GLASS_THICKNESS / m.absorption)); } // per face, half a sheet
  return tint * (m.transmission * (1.0 - m.metallic) * (1.0 - f0));
}
