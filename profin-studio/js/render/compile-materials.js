// PROFIN Render — material compile (materials phase).
// Three.js materials → material records (8 × vec4 each, layout in docs/PROFIN_RENDER.md) + texture list, followed
// by the BSDF table (bsdfTable(), LUT_VEC4 vec4) that bsdf.wgsl reads from the end of the same buffer.
//
// API used by compile.js (keep these names):
//   const mc = createMaterialCompiler();
//   const index = mc.add(threeMaterial, lightGroup);   // record index (dedupes material × light group)
//   const { data, count, textures } = mc.finish();     // data = count records, then the BSDF table
// textures[i] = { image, flipY, srgb } — image is anything copyExternalImageToTexture accepts
// (canvas, ImageBitmap, loaded HTMLImageElement); the engine scales every texture to one layer size.
//
// Physical presets: the library key of a Three.js material (see materialKey) names a preset
// (js/core/materials.js `physicalPreset`, js/render/material-presets.js) that overrides the physical parameters.
// Materials without a known key or preset keep the plain mapping below.

import { appearance, physicalPreset } from '../core/materials.js';
import { presetById, ROUGH_FROM_LUMA } from './material-presets.js';
import { BSDF_TABLE_B64 } from './bsdf-table.js';

export const MATERIAL_VEC4 = 8;
export const MATERIAL_FLOATS = MATERIAL_VEC4 * 4;
export const LUT_N = 32;
export const LUT_VEC4 = LUT_N * LUT_N + LUT_N;

/** Light group for emissive surfaces from the viewer's part role (doc: light groups). */
export function emissionGroupForRole(role) {
  if (role === 'LED') return 3;
  if (role === 'Lamp') return 4;
  if (role === 'Appliance') return 5;
  return 6;
}

const usable = (tex) => {
  const im = tex?.image;
  if (!im) return false;
  if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) return im.complete && im.naturalWidth > 0;
  return (im.width > 0 && im.height > 0) && !im.data; // DataTextures are not supported here
};

// ---------------------------------------------------------------- BSDF table (directional albedos)
// Entry (x, y) = (μ = x/31, r = y/31), vec4: A, B = GGX albedo split for Schlick (E = F0·A + B, α = r², height-
// correlated Smith), sheen albedo (Charlie, α = max(r², 0.01), Neubelt visibility), rough-diffuse albedo (Fujii
// qualitative Oren–Nayar, σ = r). Row 32: cosine-weighted averages 2∫E(μ)μ dμ of the bilinear table per r.
// Integrated numerically (stratified, 32 × 32 samples per entry) once per page.
let TABLE = null;
/** The table: precomputed (bsdf-table.js, 64 × 64 samples per entry) or computed here when that file is missing. */
export function bsdfTable() {
  if (!TABLE) TABLE = BSDF_TABLE_B64 ? decodeTable(BSDF_TABLE_B64) : computeBsdfTable(32);
  return TABLE;
}
function decodeTable(b64) {
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Float32Array(u8.buffer);
}
/** Integrate the table numerically with S × S stratified samples per entry (≈ 0.5 s at S = 32). */
export function computeBsdfTable(S = 32) {
  const N = LUT_N, out = new Float32Array(LUT_VEC4 * 4);
  const lam = (wx, wy, wz, a) => { const z2 = Math.max(wz * wz, 1e-8); return 0.5 * (-1 + Math.sqrt(1 + (a * a * (wx * wx + wy * wy)) / z2)); };
  const C1 = 0.5 - 2 / (3 * Math.PI);
  for (let y = 0; y < N; y++) {
    const r = y / (N - 1), a = Math.max(r * r, 1e-4), as = Math.max(r * r, 0.01), sig = r;
    const af = 1 / (1 + C1 * sig), bf = sig * af;
    for (let x = 0; x < N; x++) {
      const mu = Math.max(x / (N - 1), 0.02), st = Math.sqrt(1 - mu * mu);
      const wo = [st, 0, mu];
      // stretched view direction for the visible-normal sampler
      const vl = Math.hypot(a * wo[0], a * wo[1], wo[2]), vh = [(a * wo[0]) / vl, (a * wo[1]) / vl, wo[2] / vl];
      const l2 = vh[0] * vh[0] + vh[1] * vh[1];
      const t1 = l2 > 1e-12 ? [-vh[1] / Math.sqrt(l2), vh[0] / Math.sqrt(l2), 0] : [1, 0, 0];
      const t2 = [vh[1] * t1[2] - vh[2] * t1[1], vh[2] * t1[0] - vh[0] * t1[2], vh[0] * t1[1] - vh[1] * t1[0]];
      const lo = lam(wo[0], wo[1], wo[2], a);
      let A = 0, B = 0, SH = 0, FON = 0;
      for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
        const u1 = (i + 0.5) / S, u2 = (j + 0.5) / S;
        // ---- GGX (VNDF): weight G2 / G1
        {
          const rr = Math.sqrt(u1), ph = 2 * Math.PI * u2, p1 = rr * Math.cos(ph), s = 0.5 * (1 + vh[2]);
          const p2 = (1 - s) * Math.sqrt(Math.max(0, 1 - p1 * p1)) + s * rr * Math.sin(ph);
          const pz = Math.sqrt(Math.max(0, 1 - p1 * p1 - p2 * p2));
          let hx = p1 * t1[0] + p2 * t2[0] + pz * vh[0], hy = p1 * t1[1] + p2 * t2[1] + pz * vh[1], hz = p1 * t1[2] + p2 * t2[2] + pz * vh[2];
          hx *= a; hy *= a; hz = Math.max(hz, 1e-6);
          const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
          const oh = wo[0] * hx + wo[1] * hy + wo[2] * hz;
          const wi = [2 * oh * hx - wo[0], 2 * oh * hy - wo[1], 2 * oh * hz - wo[2]];
          if (wi[2] > 0) {
            const w = (1 + lo) / (1 + lo + lam(wi[0], wi[1], wi[2], a));
            const k = (1 - Math.min(1, Math.max(0, oh))) ** 5;
            A += w * (1 - k); B += w * k;
          }
        }
        // ---- cosine-sampled wi for sheen and rough diffuse (weight = π f)
        {
          const rr = Math.sqrt(u1), ph = 2 * Math.PI * u2;
          const wi = [rr * Math.cos(ph), rr * Math.sin(ph), Math.sqrt(Math.max(0, 1 - u1))];
          const ni = wi[2];
          let hx = wo[0] + wi[0], hy = wo[1] + wi[1], hz = wo[2] + wi[2];
          const hl = Math.hypot(hx, hy, hz); hz /= hl;
          const sinh = Math.sqrt(Math.max(1 - hz * hz, 1e-8));
          const D = ((2 + 1 / as) * sinh ** (1 / as)) / (2 * Math.PI);
          SH += (Math.PI * D) / (4 * (ni + mu - ni * mu));
          const sv = wi[0] * wo[0] + wi[1] * wo[1] + wi[2] * wo[2] - ni * mu;
          const tv = sv > 0 ? Math.max(ni, mu) : 1;
          FON += af + (bf * sv) / tv;
        }
      }
      const o = (y * N + x) * 4, n = S * S;
      out[o] = A / n; out[o + 1] = B / n; out[o + 2] = Math.min(1, SH / n); out[o + 3] = Math.min(1, FON / n);
    }
  }
  // averages over μ of the bilinear (in μ) table: 2∫E(μ) μ dμ
  for (let y = 0; y < N; y++) {
    const avg = [0, 0, 0, 0], M = 512;
    for (let k = 0; k < M; k++) {
      const mu = (k + 0.5) / M, fx = mu * (N - 1), x0 = Math.min(Math.floor(fx), N - 2), f = fx - x0;
      for (let c = 0; c < 4; c++) avg[c] += 2 * mu * (out[(y * N + x0) * 4 + c] * (1 - f) + out[(y * N + x0 + 1) * 4 + c] * f) / M;
    }
    out.set(avg, (N * N + y) * 4);
  }
  return out;
}

// ---------------------------------------------------------------- library key of a Three.js material
// The viewer caches its materials under `key|darken|tex|mode|textures` (js/view/viewer.js material()); double-sided
// clones are cached under `<uuid>ds`. A material may also carry userData.matKey (+ userData.matTex) directly.
let keyIndex = null, keyIndexSize = -1, keyIndexCache = null;
function materialKey(m) {
  if (m.userData?.matKey) return { key: m.userData.matKey, tex: m.userData.matTex || appearance(m.userData.matKey).tex, mode: 'shaded' };
  const cache = globalThis.app?.viewer?.matCache;
  if (!(cache instanceof Map)) return null;
  if (cache !== keyIndexCache || cache.size !== keyIndexSize) {
    keyIndex = new Map();
    const byUuid = new Map();
    for (const [ck, mat] of cache) {
      if (!mat?.uuid || ck.endsWith('ds')) continue;
      const [key, , tex, mode] = ck.split('|');
      const e = { key, tex: tex || appearance(key).tex, mode };
      keyIndex.set(mat.uuid, e); byUuid.set(mat.uuid, e);
    }
    for (const [ck, mat] of cache) if (mat?.uuid && ck.endsWith('ds') && byUuid.has(ck.slice(0, -2))) keyIndex.set(mat.uuid, byUuid.get(ck.slice(0, -2)));
    keyIndexCache = cache; keyIndexSize = cache.size;
  }
  return keyIndex.get(m.uuid) || null;
}

const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const hexLinear = (hex) => {
  const n = parseInt(String(hex || '#cccccc').slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => srgbToLinear(v / 255));
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ---------------------------------------------------------------- derived roughness (packed in the normal map's alpha)
// alpha = 1 − w/2, w = roughness weight from the colour texture (material-presets.js ROUGH_FROM_LUMA) × strength.
// Built once per (normal image, colour image, type, strength) and cached; the viewer's own textures stay untouched.
const packedCache = new WeakMap();
function pixels(image, w, h) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}
function packedNormalRough(nimg, cimg, type, strength) {
  const fn = ROUGH_FROM_LUMA[type];
  if (!fn || typeof document === 'undefined') return null;
  let per = packedCache.get(nimg);
  if (!per) packedCache.set(nimg, (per = new Map()));
  const k = `${type}|${strength}`;
  const hit = per.get(k);
  if (hit && hit.cimg === cimg) return hit.canvas;
  try {
    const w = nimg.width || nimg.naturalWidth, h = nimg.height || nimg.naturalHeight;
    const N = pixels(nimg, w, h), C = pixels(cimg, w, h);
    const n = w * h, L = new Float32Array(n);
    let mean = 0;
    for (let i = 0; i < n; i++) { L[i] = 0.2126 * C.data[4 * i] + 0.7152 * C.data[4 * i + 1] + 0.0722 * C.data[4 * i + 2]; mean += L[i]; }
    mean = Math.max(1, mean / n);
    for (let i = 0; i < n; i++) {
      const wgt = Math.min(1, Math.max(0, fn(L[i] / mean) * strength));
      N.data[4 * i + 3] = Math.round(255 * (1 - 0.5 * wgt));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').putImageData(N, 0, 0);
    per.set(k, { cimg, canvas });
    return canvas;
  } catch { return null; } // tainted / unreadable image: no roughness map
}

export function createMaterialCompiler({ scale = 0.001 } = {}) {
  const records = [];
  const keys = new Map();
  const textures = [];
  const texIndex = new Map();

  const layerOf = (image, flipY, srgb) => {
    let i = texIndex.get(image);
    if (i === undefined) {
      i = textures.length;
      textures.push({ image, flipY, srgb });
      texIndex.set(image, i);
    }
    return i;
  };
  const texLayer = (tex, srgb) => (usable(tex) ? layerOf(tex.image, tex.flipY !== false, srgb) : -1);

  const uvRows = (tex) => {
    if (!tex) return [1, 0, 0, 0, 1, 0];
    if (tex.matrixAutoUpdate) tex.updateMatrix();
    const e = tex.matrix.elements; // column-major 3×3
    return [e[0], e[3], e[6], e[1], e[4], e[7]];
  };

  /** Apply the material's physical preset to record r (in place). */
  const applyPreset = (r, m) => {
    const K = materialKey(m);
    if (!K || K.mode === 'mono') return;
    const P = presetById(physicalPreset(K.key));
    if (!P) return;
    const a = appearance(K.key);
    const lib = hexLinear(a.color);
    const darken = m.map ? m.color.r : Math.min(1.5, lum([m.color.r, m.color.g, m.color.b]) / Math.max(lum(lib), 1e-4));
    if (P.color) { r[0] = P.color[0] * darken; r[1] = P.color[1] * darken; r[2] = P.color[2] * darken; }
    if (P.roughness !== undefined) r[4] = P.roughness;
    if (P.metallic !== undefined) r[5] = P.metallic;
    if (P.ior !== undefined) r[6] = P.ior;
    if (P.transmission !== undefined) r[7] = P.transmission;
    if (P.specular !== undefined) r[8] = P.specular;
    if (P.clearcoat !== undefined) r[9] = P.clearcoat;
    if (P.clearcoatRoughness !== undefined) r[10] = P.clearcoatRoughness;
    if (P.sheen !== undefined) {
      const tint = Array.isArray(P.sheen) ? P.sheen : lib.map((v) => P.sheen * (0.5 + 0.5 * v)); // fibres: lighter than the dye
      r[12] = tint[0]; r[13] = tint[1]; r[14] = tint[2];
      r[15] = P.sheenRoughness ?? 0.5;
    }
    if (P.anisotropy !== undefined) r[16] = P.anisotropy;
    if (P.anisotropyRotation !== undefined) r[17] = P.anisotropyRotation;
    if (P.normalScale !== undefined && r[11] >= 0) r[19] *= P.normalScale;
    if (m.userData.photo) { // photographic set (js/render/photo-materials.js): its own normal and roughness maps; the map averages ~0.5
      if (r[18] >= 0) r[4] = Math.min(1, r[4] / 0.5);
    } else if (P.roughMap && m.map && m.normalMap && usable(m.map) && usable(m.normalMap)) {
      const canvas = packedNormalRough(m.normalMap.image, m.map.image, K.tex, P.roughMap);
      if (canvas) { const L = layerOf(canvas, m.normalMap.flipY !== false, false); r[11] = L; r[18] = L + 0.5; }
    }
    const thin = P.thin !== undefined ? (P.thin ? 1 : 0) : r[27] % 2;
    const beer = P.absorption !== undefined && r[7] > 0 ? 1 : 0; // glass coloured by absorption only
    if (P.absorption !== undefined) r[31] = beer ? P.absorption : 0;
    r[27] = thin + 2 * beer + 4 * Math.round(Math.min(1, Math.max(0, P.diffuseRoughness ?? 0)) * 100);
  };

  return {
    add(m, lightGroup = 6) {
      const key = m.uuid + '|' + lightGroup;
      if (keys.has(key)) return keys.get(key);
      const r = new Float32Array(MATERIAL_FLOATS);
      const color = m.color || { r: 0.8, g: 0.8, b: 0.8 };
      const std = !!m.isMeshStandardMaterial;
      const phys = !!m.isMeshPhysicalMaterial;
      const map = m.map || null, nmap = m.normalMap || null;
      r[0] = color.r; r[1] = color.g; r[2] = color.b; r[3] = texLayer(map, true);
      r[4] = std ? Math.max(0, Math.min(1, m.roughness ?? 1)) : 1;
      r[5] = std ? Math.max(0, Math.min(1, m.metalness ?? 0)) : 0;
      r[6] = phys ? m.ior ?? 1.5 : 1.5;
      r[7] = phys ? m.transmission ?? 0 : 0;
      r[8] = phys ? m.specularIntensity ?? 1 : 1;
      r[9] = phys ? m.clearcoat ?? 0 : 0;
      r[10] = phys ? m.clearcoatRoughness ?? 0 : 0;
      r[11] = std ? texLayer(nmap, false) : -1;
      const sh = phys ? m.sheen ?? 0 : 0;
      r[12] = phys ? m.sheenColor.r * sh : 0; r[13] = phys ? m.sheenColor.g * sh : 0; r[14] = phys ? m.sheenColor.b * sh : 0;
      r[15] = phys ? m.sheenRoughness ?? 1 : 1;
      r[16] = phys ? m.anisotropy ?? 0 : 0; r[17] = phys ? m.anisotropyRotation ?? 0 : 0;
      r[18] = std && m.roughnessMap ? texLayer(m.roughnessMap, false) : -1; // glTF convention: roughness × G
      r[19] = nmap ? (m.normalScale?.x ?? 1) : 0;
      const em = m.emissive, ei = m.emissiveIntensity ?? 1;
      const emit = em && (em.r + em.g + em.b) * ei > 0;
      r[20] = emit ? em.r * ei : 0; r[21] = emit ? em.g * ei : 0; r[22] = emit ? em.b * ei : 0;
      r[23] = emit ? lightGroup : -1;
      const uv = uvRows(map || nmap);
      r[24] = uv[0]; r[25] = uv[1]; r[26] = uv[2];
      r[27] = phys && r[7] > 0 && (m.thickness ?? 0) === 0 ? 1 : 0; // flags: bit 0 thin-walled (no thickness), bit 1 colour by absorption only, bits 2… diffuse roughness × 100
      r[28] = uv[3]; r[29] = uv[4]; r[30] = uv[5];
      const ad = phys ? m.attenuationDistance : Infinity;
      r[31] = phys && r[7] > 0 && isFinite(ad) && ad > 0 ? ad * scale : 0; // scene units → m
      applyPreset(r, m);
      const i = records.length;
      records.push(r);
      keys.set(key, i);
      return i;
    },
    finish() {
      const n = Math.max(1, records.length);
      const data = new Float32Array(n * MATERIAL_FLOATS + LUT_VEC4 * 4);
      records.forEach((r, i) => data.set(r, i * MATERIAL_FLOATS));
      data.set(bsdfTable(), n * MATERIAL_FLOATS);
      return { data, count: records.length, textures };
    },
  };
}
