// PROFIN — material from a swatch image ("use exactly the board / stone / paint the client picked").
//
// The designer copies a swatch picture from a manufacturer's website (or photographs a sample) and pastes it
// (Ctrl+V anywhere), drops it on the Materials tab or on a part in the 3D view, or picks the file. The swatch
// dialog crops it (auto-trims white margins and text/logo bands), sets the real size by kind, evens out the
// lighting, makes it seamless, derives a subtle normal + roughness map and saves a normal PROFIN material
// (model.materials, code U-…) whose full-size picture lives in the project asset store (model.assets).
//
// Everything image-related here is plain JS on typed arrays (Node-testable). All processing is in linear light:
// the picture is sRGB, it is decoded with the sRGB curve, processed linearly and encoded back to sRGB, the way the
// viewer (SRGBColorSpace map) and PROFIN Render (srgb_to_linear on the base texture) read it. Normal and roughness
// maps are linear data.
//
// Contract (docs/PRESENTATION.md, Team C):
//   material: { code, name, group, mm, roughness, t, color, image (small preview), physical: 'swatch-<kind>-<finish>',
//               grain, asset, swatch: { v: 1, kind, finish, aspect, relief, grainDir, tile?, variety, flatten, wb } }
//   asset:    { id, type: 'swatch', data (JPEG data URL, seamless tile), px: [w, h], name, created }
//   PROFIN Render presets 'swatch-<kind>-<finish>' are added to PRESETS (material-presets.js) without a roughness, so the
//   record's roughness (× the derived roughness map) is what the path tracer uses.

import { REGISTRY, register } from '../core/registry.js';
import { CUSTOM_GROUPS } from '../core/materials.js';
import { PRESETS } from '../render/material-presets.js';

const HAS_DOM = typeof document !== 'undefined';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;

// ================================================================ kinds, finishes, physical looks
export const KINDS = {
  board: { label: 'Board / veneer', mm: 300, group: 'Fronts', finish: 'matt', t: 18, sigma: 2, slope: 0.35, rgain: 3, ramp: 0.5 },
  stone: { label: 'Stone / quartz', mm: 1000, group: 'Worktops', finish: 'gloss', t: 20, sigma: 5, slope: 0.08, rgain: 2.5, ramp: 0.3 },
  tile: { label: 'Tile', mm: 300, group: 'Walls', finish: 'gloss', t: 10, sigma: 3, slope: 0.08, rgain: 2, ramp: 0 },
  paint: { label: 'Paint / solid colour', mm: 0, group: 'Walls', finish: 'matt', t: 18 },
  metal: { label: 'Metal finish', mm: 200, group: 'Fronts', finish: 'satin', t: 18, sigma: 0.6, slope: 0.15, rgain: 1.5, ramp: 0.25 },
};
export const FINISH_IDS = ['supermatt', 'matt', 'satin', 'gloss'];
const FINISH_LABEL = { supermatt: 'Super-matt', matt: 'Matt', satin: 'Satin', gloss: 'Gloss' };
// [target roughness, PROFIN Render preset fields] per kind × finish. Gloss lacquer / veneer and polished stone get a
// clear coat; honed stone and matt boards none. Presets carry no roughness on purpose (see the header).
export const LOOK = {
  board: {
    supermatt: [0.85, { specular: 0.5, clearcoat: 0, diffuseRoughness: 0.4 }],
    matt: [0.6, { specular: 0.85, clearcoat: 0, diffuseRoughness: 0.15 }],
    satin: [0.55, { specular: 0.8, clearcoat: 0.9, clearcoatRoughness: 0.25, diffuseRoughness: 0.15 }],
    gloss: [0.3, { specular: 1, clearcoat: 1, clearcoatRoughness: 0.03, diffuseRoughness: 0 }],
  },
  stone: { // super-matt = leathered, matt = honed, gloss = polished
    supermatt: [0.75, { specular: 0.7, clearcoat: 0, diffuseRoughness: 0.3 }],
    matt: [0.55, { specular: 0.9, clearcoat: 0, diffuseRoughness: 0.15 }],
    satin: [0.45, { specular: 1, clearcoat: 0.5, clearcoatRoughness: 0.15, diffuseRoughness: 0.05 }],
    gloss: [0.35, { specular: 1, clearcoat: 1, clearcoatRoughness: 0.05, diffuseRoughness: 0 }],
  },
  tile: {
    supermatt: [0.75, { specular: 0.7, clearcoat: 0, diffuseRoughness: 0.3 }],
    matt: [0.5, { specular: 0.9, clearcoat: 0.35, clearcoatRoughness: 0.3, diffuseRoughness: 0.1 }],
    satin: [0.4, { specular: 1, clearcoat: 0.7, clearcoatRoughness: 0.15, diffuseRoughness: 0.05 }],
    gloss: [0.35, { specular: 1, clearcoat: 1, clearcoatRoughness: 0.04, diffuseRoughness: 0 }],
  },
  paint: {
    supermatt: [0.92, { specular: 0.5, clearcoat: 0, diffuseRoughness: 0.4 }],
    matt: [0.85, { specular: 0.6, clearcoat: 0, diffuseRoughness: 0.3 }],
    satin: [0.45, { specular: 1, clearcoat: 1, clearcoatRoughness: 0.2, diffuseRoughness: 0.1 }],
    gloss: [0.3, { specular: 1, clearcoat: 1, clearcoatRoughness: 0.03, diffuseRoughness: 0 }],
  },
  metal: { // super-matt = bead-blasted, satin = brushed
    supermatt: [0.6, { metallic: 1 }],
    matt: [0.45, { metallic: 1 }],
    satin: [0.3, { metallic: 1, anisotropy: 0.6 }],
    gloss: [0.08, { metallic: 1 }],
  },
};
export const presetId = (kind, finish) => `swatch-${kind}-${finish}`;
for (const [k, fs] of Object.entries(LOOK)) for (const [f, [, p]] of Object.entries(fs)) if (!PRESETS[presetId(k, f)]) PRESETS[presetId(k, f)] = p;
export const lookOf = (kind, finish) => LOOK[kind]?.[finish] || LOOK.board.matt;

// ================================================================ colour (sRGB ⇄ linear)
const S2L = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; S2L[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
const L2S = new Uint8ClampedArray(8193);
for (let i = 0; i <= 8192; i++) { const v = i / 8192; L2S[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
export const toSRGB8 = (v) => L2S[Math.round(clamp(v, 0, 1) * 8192)];
export const srgb8ToLinear = (b) => S2L[b];
export const hexOf = (rgb) => '#' + rgb.map((v) => toSRGB8(v).toString(16).padStart(2, '0')).join('');
export const linOfHex = (hex) => { const n = parseInt(String(hex || '#cccccc').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((b) => S2L[b]); };

/** RGBA bytes (sRGB) → linear image { w, h, d: Float32Array(3wh) }. */
export function fromRGBA(rgba, w, h) {
  const d = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < w * h; i++, j += 4) { d[3 * i] = S2L[rgba[j]]; d[3 * i + 1] = S2L[rgba[j + 1]]; d[3 * i + 2] = S2L[rgba[j + 2]]; }
  return { w, h, d };
}
/** Linear image → RGBA bytes (sRGB, opaque). */
export function toRGBA(img) {
  const n = img.w * img.h, out = new Uint8ClampedArray(n * 4), d = img.d;
  for (let i = 0; i < n; i++) { out[4 * i] = toSRGB8(d[3 * i]); out[4 * i + 1] = toSRGB8(d[3 * i + 1]); out[4 * i + 2] = toSRGB8(d[3 * i + 2]); out[4 * i + 3] = 255; }
  return out;
}
const lumAt = (d, i) => 0.2126 * d[3 * i] + 0.7152 * d[3 * i + 1] + 0.0722 * d[3 * i + 2];
function luminance(img) { const n = img.w * img.h, L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lumAt(img.d, i); return L; }
/** Mean linear colour of the inner `inner` fraction of the image. */
export function meanColour(img, inner = 1) {
  const x0 = Math.floor((img.w * (1 - inner)) / 2), y0 = Math.floor((img.h * (1 - inner)) / 2), x1 = img.w - x0, y1 = img.h - y0, s = [0, 0, 0];
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = 3 * (y * img.w + x); s[0] += img.d[i]; s[1] += img.d[i + 1]; s[2] += img.d[i + 2]; n++; }
  return s.map((v) => v / Math.max(1, n));
}
/** Multiply each channel (white balance gains). */
export function applyGains(img, g) {
  if (!g || (g[0] === 1 && g[1] === 1 && g[2] === 1)) return img;
  const d = img.d;
  for (let i = 0; i < d.length; i += 3) { d[i] *= g[0]; d[i + 1] *= g[1]; d[i + 2] *= g[2]; }
  return img;
}
/** White balance gains that make the border colour neutral at its own luminance (exposure unchanged). */
export function wbGains(bg) {
  if (!bg) return [1, 1, 1];
  const lin = bg.map((b) => S2L[clamp(Math.round(b), 0, 255)]), L = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return lin.map((v) => clamp(L / Math.max(v, 1e-4), 0.6, 1.6));
}

// ================================================================ auto crop (white margins, logo / text bands)
/**
 * Suggest the material rectangle of a swatch picture: { x, y, w, h, bg: [r, g, b] | null, border }.
 * Margins are found from the colour of the outer frame (when ≥ 60 % of it is one flat colour): rows and columns
 * that contain more than a few background pixels belong to margins or to text / logo bands on them; the longest
 * run of clean rows × columns is the material. Flat bands of another colour at the edges (a coloured caption
 * strip) are trimmed too. The result is inset 1.5 % (anti-aliased edges, drop shadows).
 */
export function suggestCrop(rgba, w, h) {
  const k = Math.max(1, Math.max(w, h) / 400), sw = Math.max(1, Math.round(w / k)), sh = Math.max(1, Math.round(h / k));
  const P = (x, y) => 4 * (Math.min(h - 1, Math.floor(y * k)) * w + Math.min(w - 1, Math.floor(x * k)));
  const full = { x: 0, y: 0, w, h, bg: null, border: false };
  if (sw < 16 || sh < 16) return full;
  const fr = [[], [], []];
  const push = (x, y) => { const p = P(x, y); for (let c = 0; c < 3; c++) fr[c].push(rgba[p + c]); };
  for (let x = 0; x < sw; x++) { push(x, 0); push(x, 1); push(x, sh - 2); push(x, sh - 1); }
  for (let y = 2; y < sh - 2; y++) { push(0, y); push(1, y); push(sw - 2, y); push(sw - 1, y); }
  const med = fr.map((a) => [...a].sort((p, q) => p - q)[a.length >> 1]);
  const nf = fr[0].length;
  let close = 0;
  for (let i = 0; i < nf; i++) if (Math.max(Math.abs(fr[0][i] - med[0]), Math.abs(fr[1][i] - med[1]), Math.abs(fr[2][i] - med[2])) <= 12) close++;
  const tol = 14;
  const bgm = new Uint8Array(sw * sh);
  const hasBorder = close >= 0.6 * nf;
  if (hasBorder) for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const p = P(x, y); bgm[y * sw + x] = Math.max(Math.abs(rgba[p] - med[0]), Math.abs(rgba[p + 1] - med[1]), Math.abs(rgba[p + 2] - med[2])) <= tol ? 1 : 0; }
  const longest = (n, ok) => { let best = [0, 0], s = -1; for (let i = 0; i <= n; i++) { if (i < n && ok(i)) { if (s < 0) s = i; } else if (s >= 0) { if (i - s > best[1] - best[0]) best = [s, i]; s = -1; } } return best; };
  let x0 = 0, x1 = sw, y0 = 0, y1 = sh;
  if (hasBorder) {
    for (let it = 0; it < 3; it++) {
      const ry = longest(sh, (y) => { let c = 0; for (let x = x0; x < x1; x++) c += bgm[y * sw + x]; return c < 0.06 * (x1 - x0); });
      if (ry[1] - ry[0] < 8) break;
      [y0, y1] = ry;
      const rx = longest(sw, (x) => { let c = 0; for (let y = y0; y < y1; y++) c += bgm[y * sw + x]; return c < 0.06 * (y1 - y0); });
      if (rx[1] - rx[0] < 8) break;
      [x0, x1] = rx;
    }
  }
  // coloured flat bands at the edges (caption strips): flat rows / columns of a colour unlike the material
  const cen = [0, 0, 0];
  {
    const vs = [[], [], []];
    for (let y = Math.round(y0 + (y1 - y0) * 0.3); y < y0 + (y1 - y0) * 0.7; y += 2) for (let x = Math.round(x0 + (x1 - x0) * 0.3); x < x0 + (x1 - x0) * 0.7; x += 2) { const p = P(x, y); for (let c = 0; c < 3; c++) vs[c].push(rgba[p + c]); }
    for (let c = 0; c < 3; c++) { vs[c].sort((p, q) => p - q); cen[c] = vs[c][vs[c].length >> 1] ?? 128; }
  }
  const lineBand = (get, n) => {
    const vs = [[], [], []];
    for (let i = 0; i < n; i++) { const p = get(i); for (let c = 0; c < 3; c++) vs[c].push(rgba[p + c]); }
    const m = vs.map((a) => [...a].sort((p, q) => p - q)[a.length >> 1]);
    let flat = 0;
    for (let i = 0; i < n; i++) if (Math.max(Math.abs(vs[0][i] - m[0]), Math.abs(vs[1][i] - m[1]), Math.abs(vs[2][i] - m[2])) <= tol) flat++;
    return flat >= (hasBorder ? 0.75 : 0.95) * n && Math.max(Math.abs(m[0] - cen[0]), Math.abs(m[1] - cen[1]), Math.abs(m[2] - cen[2])) > 30;
  };
  const trim = (a, b, isBand, dir) => { // from edge a towards b; text lines inside a band are short gaps
    const n = Math.abs(b - a), lim = Math.floor(n * 0.3), gap = Math.max(2, Math.round(n * 0.06));
    let last = -1, miss = 0;
    for (let i = 0; i < lim; i++) { if (isBand(a + dir * i)) { last = i; miss = 0; } else if (++miss > gap) break; }
    return last >= 0 ? a + dir * (last + 1) : a;
  };
  const rowBand = (y) => lineBand((i) => P(x0 + i, y), x1 - x0), colBand = (x) => lineBand((i) => P(x, y0 + i), y1 - y0);
  y0 = trim(y0, y1, rowBand, 1); y1 = trim(y1 - 1, y0, rowBand, -1) + 1;
  x0 = trim(x0, x1, colBand, 1); x1 = trim(x1 - 1, x0, colBand, -1) + 1;
  if ((x1 - x0) * (y1 - y0) < 0.04 * sw * sh || x1 - x0 < 8 || y1 - y0 < 8) return { ...full, bg: hasBorder ? med : null };
  const trimmed = x0 > 0 || y0 > 0 || x1 < sw || y1 < sh;
  if (!trimmed) return { ...full, bg: hasBorder ? med : null };
  const ix = Math.round((x1 - x0) * 0.015), iy = Math.round((y1 - y0) * 0.015);
  const X0 = Math.round((x0 + ix) * k), Y0 = Math.round((y0 + iy) * k), X1 = Math.min(w, Math.round((x1 - ix) * k)), Y1 = Math.min(h, Math.round((y1 - iy) * k));
  return { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0, bg: hasBorder ? med : null, border: hasBorder };
}

// ================================================================ analysis
/** Grain / brushing direction from the structure tensor: { dir: 'v' | 'h' | 'none', coherence }. */
export function detectGrain(img) {
  const L = luminance(img), w = img.w, h = img.h;
  let xx = 0, yy = 0, xy = 0;
  const st = Math.max(1, Math.floor(Math.max(w, h) / 256));
  for (let y = st; y < h - st; y += st) for (let x = st; x < w - st; x += st) {
    const gx = L[y * w + x + st] - L[y * w + x - st], gy = L[(y + st) * w + x] - L[(y - st) * w + x];
    xx += gx * gx; yy += gy * gy; xy += gx * gy;
  }
  const tr = xx + yy;
  if (tr <= 1e-12) return { dir: 'none', coherence: 0 };
  const coh = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy) / tr;
  return { dir: coh < 0.3 ? 'none' : xx > yy ? 'v' : 'h', coherence: coh };
}
/** Relative luminance spread (coefficient of variation) — a flat crop is a paint / solid colour. */
export function flatness(img) {
  const L = luminance(img);
  let m = 0, s = 0;
  for (const v of L) m += v;
  m /= Math.max(1, L.length);
  for (const v of L) s += (v - m) ** 2;
  return Math.sqrt(s / Math.max(1, L.length)) / Math.max(m, 1e-4);
}

// ================================================================ lighting gradient removal (high-pass on the large scale)
function solve(A, b) { // Gaussian elimination with partial pivoting (small dense systems)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => (Math.abs(r[i]) < 1e-12 ? 0 : r[n] / r[i]));
}
// ================================================================ perspective (a sample photographed at an angle)
/** 3×3 homography (row-major, last entry 1) taking the 4 points `from` to the 4 points `to` ([[x, y] × 4]). */
export function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return [...solve(A, b), 1];
}
export const applyH = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
/** Size of the rectangle a quad (top-left, top-right, bottom-right, bottom-left) stands for: mean opposite edges. */
export function quadSize(q) {
  const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(d(q[0], q[1]) + d(q[3], q[2])) / 2, (d(q[0], q[3]) + d(q[1], q[2])) / 2];
}
/**
 * The quad of an RGBA image (W × H; corners TL, TR, BR, BL in pixels) straightened into an outW × outH rectangle:
 * every output pixel samples the source through the homography, 2 × 2 sub-samples, bilinear. turn = rotate the
 * result 90° clockwise (output outH × outW).
 */
export function warpQuad(rgba, W, H, quad, outW, outH, turn = false) {
  const q = turn ? [quad[3], quad[0], quad[1], quad[2]] : quad; // turned: the source's left edge becomes the top
  const ow = turn ? outH : outW, oh = turn ? outW : outH;
  const Hm = homography([[0, 0], [ow, 0], [ow, oh], [0, oh]], q);
  const out = new Uint8ClampedArray(ow * oh * 4), px = [0, 0, 0, 0];
  const tap = (sx, sy) => {
    const x = clamp(sx - 0.5, 0, W - 1), y = clamp(sy - 0.5, 0, H - 1), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = x - x0, fy = y - y0;
    for (let c = 0; c < 4; c++) {
      const a = rgba[4 * (y0 * W + x0) + c] * (1 - fx) + rgba[4 * (y0 * W + x1) + c] * fx;
      const b = rgba[4 * (y1 * W + x0) + c] * (1 - fx) + rgba[4 * (y1 * W + x1) + c] * fx;
      px[c] += a * (1 - fy) + b * fy;
    }
  };
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    px[0] = px[1] = px[2] = px[3] = 0;
    for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const [sx, sy] = applyH(Hm, x + dx, y + dy); tap(sx, sy); }
    const o = 4 * (y * ow + x);
    out[o] = px[0] / 4; out[o + 1] = px[1] / 4; out[o + 2] = px[2] / 4; out[o + 3] = px[3] / 4;
  }
  return { rgba: out, w: ow, h: oh };
}

/**
 * Even out the lighting of a photo (dark corners, a window on one side, a flash hot spot): the log-luminance
 * is fitted with a quadratic surface (lighting) plus a soft residual at a quarter of the image size; dividing it
 * out keeps texture and colour but removes the large-scale brightness changes that would show as a grid when the
 * swatch repeats. Mean brightness is kept. Returns { img, range } (range = fitted log-brightness span).
 */
export function flattenLighting(img, strength = 1) {
  const { w, h, d } = img, G = Math.max(4, Math.min(32, Math.floor(Math.min(w, h) / 6)));
  const gx = Math.min(G, w), gy = Math.min(G, h), cell = new Float64Array(gx * gy), cnt = new Float64Array(gx * gy);
  let lmean = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, L = lumAt(d, i), c = Math.floor((y * gy) / h) * gx + Math.floor((x * gx) / w);
    cell[c] += Math.log(L + 1e-4); cnt[c]++; lmean += L;
  }
  lmean /= w * h;
  for (let c = 0; c < cell.length; c++) cell[c] /= Math.max(1, cnt[c]);
  const basis = (u, v) => [1, u, v, u * u, u * v, v * v];
  const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = new Array(6).fill(0);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const u = ((i + 0.5) / gx) * 2 - 1, v = ((j + 0.5) / gy) * 2 - 1, f = basis(u, v), z = cell[j * gx + i];
    for (let r = 0; r < 6; r++) { b[r] += f[r] * z; for (let c = 0; c < 6; c++) A[r][c] += f[r] * f[c]; }
  }
  const q = solve(A, b);
  const fit = (u, v) => q[0] + q[1] * u + q[2] * v + q[3] * u * u + q[4] * u * v + q[5] * v * v;
  // residual of the cells, blurred (σ ≈ a quarter of the image), at half strength
  const res = new Float64Array(gx * gy);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) res[j * gx + i] = cell[j * gx + i] - fit(((i + 0.5) / gx) * 2 - 1, ((j + 0.5) / gy) * 2 - 1);
  const rb = new Float64Array(gx * gy), sg = Math.max(1, gx / 4);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    let s = 0, ws = 0;
    for (let jj = 0; jj < gy; jj++) for (let ii = 0; ii < gx; ii++) { const wt = Math.exp(-((ii - i) ** 2 + (jj - j) ** 2) / (2 * sg * sg)); s += wt * res[jj * gx + ii]; ws += wt; }
    rb[j * gx + i] = s / ws;
  }
  let fmin = Infinity, fmax = -Infinity, fsum = 0;
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const f = fit(((i + 0.5) / gx) * 2 - 1, ((j + 0.5) / gy) * 2 - 1) + 0.5 * rb[j * gx + i]; fmin = Math.min(fmin, f); fmax = Math.max(fmax, f); fsum += f; }
  const fbar = fsum / (gx * gy);
  const rAt = (x, y) => { // bilinear residual at pixel centre
    const fx = clamp(((x + 0.5) * gx) / w - 0.5, 0, gx - 1), fy = clamp(((y + 0.5) * gy) / h - 0.5, 0, gy - 1);
    const i0 = Math.floor(fx), j0 = Math.floor(fy), i1 = Math.min(gx - 1, i0 + 1), j1 = Math.min(gy - 1, j0 + 1), tx = fx - i0, ty = fy - j0;
    return (rb[j0 * gx + i0] * (1 - tx) + rb[j0 * gx + i1] * tx) * (1 - ty) + (rb[j1 * gx + i0] * (1 - tx) + rb[j1 * gx + i1] * tx) * ty;
  };
  const out = new Float32Array(d.length);
  let nmean = 0;
  for (let y = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const u = ((x + 0.5) / w) * 2 - 1, f = fit(u, v) + 0.5 * rAt(x, y), k = Math.exp(-strength * (f - fbar)), i = y * w + x;
      out[3 * i] = d[3 * i] * k; out[3 * i + 1] = d[3 * i + 1] * k; out[3 * i + 2] = d[3 * i + 2] * k;
      nmean += lumAt(out, i);
    }
  }
  const s = lmean / Math.max(nmean / (w * h), 1e-6);
  for (let i = 0; i < out.length; i++) out[i] = clamp(out[i] * s, 0, 1);
  return { img: { w, h, d: out }, range: fmax - fmin };
}

// ================================================================ seamless tiling (min-error boundary cuts)
function transpose(img) {
  const { w, h, d } = img, o = new Float32Array(d.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = 3 * (y * w + x), b = 3 * (x * h + y); o[b] = d[a]; o[b + 1] = d[a + 1]; o[b + 2] = d[a + 2]; }
  return { w: h, h: w, d: o };
}
/** Minimum-cost path through E (n steps × ov columns), one column step per step, within [lo, hi]; closed = ends where it starts. */
export function cutPath(E, n, ov, lo, hi, closed = false) {
  const M = new Float32Array(n * ov).fill(Infinity), B = new Int8Array(n * ov);
  let s0 = -1;
  if (closed) {
    let best = Infinity;
    for (let x = lo; x <= hi; x++) { let s = 0; for (let t = 0; t < Math.min(n, 8); t++) s += E[t * ov + x]; if (s < best) { best = s; s0 = x; } }
  }
  for (let x = lo; x <= hi; x++) M[x] = closed && x !== s0 ? Infinity : E[x];
  for (let t = 1; t < n; t++) for (let x = lo; x <= hi; x++) {
    let bv = M[(t - 1) * ov + x], bd = 0;
    if (x > lo && M[(t - 1) * ov + x - 1] < bv) { bv = M[(t - 1) * ov + x - 1]; bd = -1; }
    if (x < hi && M[(t - 1) * ov + x + 1] < bv) { bv = M[(t - 1) * ov + x + 1]; bd = 1; }
    M[t * ov + x] = E[t * ov + x] + bv; B[t * ov + x] = bd;
  }
  let end = lo, bv = Infinity;
  for (let x = lo; x <= hi; x++) { if (closed && Math.abs(x - s0) > 1) continue; if (M[(n - 1) * ov + x] < bv) { bv = M[(n - 1) * ov + x]; end = x; } }
  const path = new Int16Array(n);
  for (let t = n - 1, x = end; t >= 0; t--) { path[t] = x; x += B[t * ov + x]; }
  return path;
}
const feather = (x, c) => clamp((x - c + 1.5) / 3, 0, 1); // 0 left of the cut → 1 right of it, over 3 px
/** Wrap the image horizontally: the last `ov` columns are blended into the first ones along a min-error cut. */
function seamWrapX(img, ov, closed) {
  const { w, h, d } = img, W2 = w - ov, E = new Float32Array(h * ov);
  for (let y = 0; y < h; y++) for (let x = 0; x < ov; x++) {
    const a = 3 * (y * w + x), b = 3 * (y * w + W2 + x);
    E[y * ov + x] = (d[a] - d[b]) ** 2 + (d[a + 1] - d[b + 1]) ** 2 + (d[a + 2] - d[b + 2]) ** 2;
  }
  const path = cutPath(E, h, ov, 3, ov - 4, closed), o = new Float32Array(W2 * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < W2; x++) {
    const t = 3 * (y * W2 + x), a = 3 * (y * w + x);
    if (x >= ov) { o[t] = d[a]; o[t + 1] = d[a + 1]; o[t + 2] = d[a + 2]; continue; }
    const b = 3 * (y * w + W2 + x), k = feather(x, path[y]);
    for (let c = 0; c < 3; c++) o[t + c] = d[b + c] * (1 - k) + d[a + c] * k;
  }
  return { w: W2, h, d: o };
}
/**
 * Make an image tile seamlessly in both directions. The right / bottom overlap strips are merged into the left /
 * top ones along minimum-error cuts (like quilting), so the texture keeps its own veins and grain — no mirroring
 * and no ghosted cross fade. The result is smaller by the overlap (`frac` of each side).
 */
export function makeTileable(img, frac = 0.12) {
  let out = img;
  const ovx = Math.round(clamp(img.w * frac, 0, img.w / 4)), ovy = Math.round(clamp(img.h * frac, 0, img.h / 4));
  if (ovx >= 8) out = seamWrapX(out, ovx, false);
  if (ovy >= 8) out = transpose(seamWrapX(transpose(out), ovy, true));
  return out;
}
/** Wrap-around error between the left / right and top / bottom edges (0 = seamless), relative to the image's own neighbour error. */
export function seamScore(img) {
  const { w, h, d } = img;
  let e = 0, n = 0, inner = 0, m = 0;
  const df = (a, b) => (d[a] - d[b]) ** 2 + (d[a + 1] - d[b + 1]) ** 2 + (d[a + 2] - d[b + 2]) ** 2;
  for (let y = 0; y < h; y++) { e += df(3 * (y * w + w - 1), 3 * (y * w)); n++; inner += df(3 * (y * w + (w >> 1)), 3 * (y * w + (w >> 1) - 1)); m++; }
  for (let x = 0; x < w; x++) { e += df(3 * ((h - 1) * w + x), 3 * x); n++; inner += df(3 * ((h >> 1) * w + x), 3 * (((h >> 1) - 1) * w + x)); m++; }
  return e / n / Math.max(inner / m, 1e-9);
}

// ================================================================ less repetition
function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/**
 * A G × G larger seamless texture from a seamless tile: each cell shows the tile at its own offset (and, where the
 * pattern allows, turned 180° — grain and veins keep their direction), cells meet along min-error cuts, the
 * result still wraps. Repetition then has a G× longer period and no regular grid.
 */
export function varietyTexture(tile, G = 2, { rot180 = true, seed = 7 } = {}) {
  const { w: W, h: H, d: T } = tile, OW = G * W, OH = G * H, R = rng(seed);
  const ovx = Math.max(8, Math.min(Math.round(W * 0.2), W - 2)) & ~1, ovy = Math.max(8, Math.min(Math.round(H * 0.2), H - 2)) & ~1, hx = ovx / 2, hy = ovy / 2;
  const cells = [];
  const sampleTo = (cl, X, Y, out, o) => {
    let xx = mod(X + cl.ox, W), yy = mod(Y + cl.oy, H);
    if (cl.rot) { xx = W - 1 - xx; yy = H - 1 - yy; }
    const a = 3 * (yy * W + xx); out[o] = T[a]; out[o + 1] = T[a + 1]; out[o + 2] = T[a + 2];
  };
  const ta = new Float32Array(3), tb = new Float32Array(3);
  const err = (c1, c2, X, Y) => { sampleTo(c1, X, Y, ta, 0); sampleTo(c2, X, Y, tb, 0); return (ta[0] - tb[0]) ** 2 + (ta[1] - tb[1]) ** 2 + (ta[2] - tb[2]) ** 2; };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { // pick the cheapest of a few random placements against the placed neighbours
    let best = null, be = Infinity;
    for (let k = 0; k < (i || j ? 10 : 1); k++) {
      const cand = { ox: Math.floor(R() * W), oy: Math.floor(R() * H), rot: rot180 && R() < 0.5 };
      if (!i && !j) { cand.ox = 0; cand.oy = 0; cand.rot = false; }
      let e = 0;
      const nb = [];
      if (i) nb.push([cells[j * G + i - 1], 'v', i * W, j * H]);
      if (j) nb.push([cells[(j - 1) * G + i], 'h', i * W, j * H]);
      if (i === G - 1 && G > 1) nb.push([cells[j * G], 'v', OW, j * H]);
      if (j === G - 1 && G > 1) nb.push([cells[i], 'h', i * W, OH]);
      for (const [nc, dir, bx, by] of nb) {
        if (!nc) continue;
        if (dir === 'v') for (let y = by; y < by + H; y += 4) for (let x = bx - hx; x < bx + hx; x += 3) e += err(nc, cand, x, y);
        else for (let x = bx; x < bx + W; x += 4) for (let y = by - hy; y < by + hy; y += 3) e += err(nc, cand, x, y);
      }
      if (e < be) { be = e; best = cand; }
    }
    cells.push(best);
  }
  const cellOf = (i, j) => cells[mod(j, G) * G + mod(i, G)];
  // phase 1: strip j = cells of row j side by side, rows j·H − hy … (j+1)·H + hy, vertical cuts at the boundaries
  const SH = H + 2 * hy, vcut = [];
  const E = new Float32Array(Math.max(SH * ovx, OW * ovy));
  for (let j = 0; j < G; j++) {
    const ys = j * H - hy, row = [];
    for (let i = 0; i < G; i++) {
      const L = cellOf(i - 1, j), Rr = cellOf(i, j), bx = i * W - hx;
      for (let t = 0; t < SH; t++) for (let x = 0; x < ovx; x++) E[t * ovx + x] = err(L, Rr, bx + x, ys + t);
      row.push(cutPath(E, SH, ovx, 3, ovx - 4, false));
    }
    vcut.push(row);
  }
  const sv = new Float32Array(3), sv2 = new Float32Array(3);
  const stripVal = (j, X, Y, out) => { // X in [0, OW), Y absolute within the strip's rows
    const t = Y - (j * H - hy), xm = mod(X + hx, OW), i = Math.floor(xm / W), lx = xm - i * W; // lx < ovx → in boundary i's band
    if (lx < ovx) {
      const k = feather(lx, vcut[j][i][clamp(t, 0, SH - 1)]);
      if (k <= 0) return sampleTo(cellOf(i - 1, j), X, Y, out, 0);
      if (k >= 1) return sampleTo(cellOf(i, j), X, Y, out, 0);
      sampleTo(cellOf(i - 1, j), X, Y, sv2, 0); sampleTo(cellOf(i, j), X, Y, out, 0);
      for (let c = 0; c < 3; c++) out[c] = sv2[c] * (1 - k) + out[c] * k;
      return;
    }
    sampleTo(cellOf(i, j), X, Y, out, 0);
  };
  // phase 2: strips stacked, horizontal closed cuts at the row boundaries (wrap included)
  const hcut = [];
  for (let j = 0; j < G; j++) {
    const by = j * H - hy;
    for (let X = 0; X < OW; X++) for (let y = 0; y < ovy; y++) {
      stripVal(mod(j - 1, G), X, (j === 0 ? OH : 0) + by + y, sv); stripVal(j, X, by + y, sv2);
      E[X * ovy + y] = (sv[0] - sv2[0]) ** 2 + (sv[1] - sv2[1]) ** 2 + (sv[2] - sv2[2]) ** 2;
    }
    hcut.push(cutPath(E, OW, ovy, 3, ovy - 4, true));
  }
  const o = new Float32Array(OW * OH * 3), px = new Float32Array(3);
  for (let Y = 0; Y < OH; Y++) {
    const ym = mod(Y + hy, OH), j = Math.floor(ym / H), ly = ym - j * H; // ly < ovy → in boundary j's band
    for (let X = 0; X < OW; X++) {
      const p = 3 * (Y * OW + X);
      if (ly < ovy) {
        const k = feather(ly, hcut[j][X]);
        // band rows: the strip above (j − 1) above the cut, strip j below; rows near the wrap are addressed past the end
        if (k < 1) stripVal(mod(j - 1, G), X, j === 0 && Y < hy ? Y + OH : Y, sv);
        if (k > 0) stripVal(j, X, j === 0 && Y >= OH - hy ? Y - OH : Y, sv2);
        for (let c = 0; c < 3; c++) o[p + c] = k <= 0 ? sv[c] : k >= 1 ? sv2[c] : sv[c] * (1 - k) + sv2[c] * k;
      } else { stripVal(j, X, Y, px); o[p] = px[0]; o[p + 1] = px[1]; o[p + 2] = px[2]; }
    }
  }
  return { w: OW, h: OH, d: o };
}

// ================================================================ tiles with grout
/**
 * Lay a tile face out with grout: `cols × rows` cells of (face + grout) px, stacked or half-offset (running bond).
 * variety: each cell turned at random (90° steps for square tiles, 180° otherwise) with a ±3 % shade spread, like
 * real tiles. Returns { img, mask } (mask = 1 on the face, 0 in the joint, with a 1 mm bevel) for the relief.
 */
export function composeTiles(face, { grout = 2, groutRGB = [0.5, 0.5, 0.5], layout = 'stack', variety = false, seed = 11, bevel = 2 } = {}) {
  const fw = face.w, fh = face.h, gp = Math.max(0, Math.round(grout)), cw = fw + gp, ch = fh + gp, R = rng(seed);
  const cols = variety ? 4 : 1, rows = variety ? 4 : layout === 'half' ? 2 : 1, OW = cols * cw, OH = rows * ch;
  const sq = fw === fh, cellInfo = [];
  for (let k = 0; k < cols * rows; k++) cellInfo.push(variety ? { rot: sq ? Math.floor(R() * 4) : R() < 0.5 ? 2 : 0, j: 1 + (R() - 0.5) * 0.06 } : { rot: 0, j: 1 });
  const o = new Float32Array(OW * OH * 3), mask = new Float32Array(OW * OH), g0 = gp >> 1, Rn = rng(seed + 5);
  for (let Y = 0; Y < OH; Y++) {
    const r = Math.floor(Y / ch), shift = layout === 'half' && r % 2 ? Math.floor(cw / 2) : 0, ly = Y - r * ch, fy = ly - g0;
    for (let X = 0; X < OW; X++) {
      const xs = mod(X - shift, OW), c = Math.floor(xs / cw), lx = xs - c * cw, fx = lx - g0, p = 3 * (Y * OW + X);
      if (fx >= 0 && fx < fw && fy >= 0 && fy < fh) {
        const ci = cellInfo[r * cols + c];
        let sx = fx, sy = fy;
        if (ci.rot === 1) { sx = fy; sy = fw - 1 - fx; } else if (ci.rot === 2) { sx = fw - 1 - fx; sy = fh - 1 - fy; } else if (ci.rot === 3) { sx = fh - 1 - fy; sy = fx; }
        const a = 3 * (clamp(sy, 0, fh - 1) * fw + clamp(sx, 0, fw - 1));
        o[p] = face.d[a] * ci.j; o[p + 1] = face.d[a + 1] * ci.j; o[p + 2] = face.d[a + 2] * ci.j;
        const dd = Math.min(fx + 0.5, fw - fx - 0.5, fy + 0.5, fh - fy - 0.5);
        mask[Y * OW + X] = gp ? smooth(0, Math.max(1, bevel), dd) : 1;
      } else {
        const nz = 1 + (Rn() - 0.5) * 0.06;
        o[p] = groutRGB[0] * nz; o[p + 1] = groutRGB[1] * nz; o[p + 2] = groutRGB[2] * nz;
      }
    }
  }
  return { img: { w: OW, h: OH, d: o }, mask, cols, rows };
}

// ================================================================ derived maps
function boxBlurWrap(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[y * w + mod(k, w)];
    for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + mod(x + r + 1, w)] - src[y * w + mod(x - r, w)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[mod(k, h) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[mod(y + r + 1, h) * w + x] - tmp[mod(y - r, h) * w + x]; }
  }
  return out;
}
/** Gaussian-like blur with wrap-around (3 box passes). */
export function blurWrap(src, w, h, sigma) {
  const r = Math.floor(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2);
  if (r < 1) return Float32Array.from(src);
  const rr = Math.min(r, Math.floor((Math.min(w, h) - 1) / 2));
  return boxBlurWrap(boxBlurWrap(boxBlurWrap(src, w, h, rr), w, h, rr), w, h, rr);
}
/**
 * Normal map + roughness map from the texture's own luminance detail, sized to the kind (fine for wood pores and
 * brushing, broader for stone): dark detail is lower and rougher. `mask` (tiles) adds the joints as grooves with
 * rough grout. The normal map is encoded at full strength (normalScale = relief applies it); the roughness map is
 * a multiplier (G, glTF convention) and `roughness` is the material roughness that gives `target` on the plain
 * surface. Returns { normal, rough (RGBA bytes), roughness, meanG }.
 */
export function deriveMaps(img, { kind = 'board', pxPerMm = 3, relief = 0.35, target = 0.5, mask = null } = {}) {
  const K = KINDS[kind] || KINDS.board, { w, h } = img, n = w * h, L = luminance(img);
  const sl = clamp((K.sigma || 2) * pxPerMm, 1.5, Math.min(w, h) / 4);
  const M = blurWrap(L, w, h, sl), S = blurWrap(L, w, h, 0.8), hd = new Float32Array(n);
  for (let i = 0; i < n; i++) hd[i] = (S[i] - M[i]) / (M[i] + 1e-3);
  const gx = new Float32Array(n), gy = new Float32Array(n);
  let g2 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    gx[i] = (hd[y * w + mod(x + 1, w)] - hd[y * w + mod(x - 1, w)]) / 2;
    gy[i] = (hd[mod(y + 1, h) * w + x] - hd[mod(y - 1, h) * w + x]) / 2;
    g2 += gx[i] * gx[i] + gy[i] * gy[i];
  }
  const sc = (K.slope || 0.2) / Math.max(Math.sqrt(g2 / n), 1e-6), depth = 0.6 * pxPerMm; // joint depth 0.6 mm
  const normal = new Uint8ClampedArray(n * 4), rough = new Uint8ClampedArray(n * 4);
  const A = kind === 'tile' ? Math.max(0, 1 - target / 0.9) : Math.min((K.ramp || 0.3) * clamp(relief * 2, 0, 1), 1 - target);
  let gs = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let sx = gx[i] * sc, sy = gy[i] * sc;
    if (mask) { sx += ((mask[y * w + mod(x + 1, w)] - mask[y * w + mod(x - 1, w)]) / 2) * depth; sy += ((mask[mod(y + 1, h) * w + x] - mask[mod(y - 1, h) * w + x]) / 2) * depth; }
    // image y runs down, texture v up (flipY): n = (−∂h/∂u, −∂h/∂v, 1) = (−sx, +sy, 1)
    const nl = Math.hypot(sx, sy, 1);
    normal[4 * i] = Math.round((0.5 - (0.5 * sx) / nl) * 255); normal[4 * i + 1] = Math.round((0.5 + (0.5 * sy) / nl) * 255); normal[4 * i + 2] = Math.round((0.5 + 0.5 / nl) * 255); normal[4 * i + 3] = 255;
    let wgt = clamp((1 - S[i] / Math.max(M[i], 1e-4)) * (K.rgain || 2), 0, 1);
    if (mask) wgt = Math.max(wgt * mask[i] * 0.3, 1 - mask[i]);
    const G = 1 - A * (1 - wgt);
    gs += G;
    const gb = Math.round(G * 255);
    rough[4 * i] = gb; rough[4 * i + 1] = gb; rough[4 * i + 2] = gb; rough[4 * i + 3] = 255;
  }
  return { normal, rough, roughness: clamp(target / (1 - A), 0, 1), meanG: gs / n };
}

// ================================================================ the whole pipeline (pure)
/**
 * Build the seamless texture from a cropped, resampled picture.
 *   rgba, w, h   the crop, already resampled (and turned so the grain runs along the image height)
 *   o            { kind, pxPerMm, flatten, gains, variety, tile: { w, h, grout, groutColor, layout, facePx: [fw, fh] } }
 * Returns { img (linear), mmW, mmH, mask?, colour (linear mean) }.
 */
export function buildTexture(rgba, w, h, o) {
  let img = fromRGBA(rgba, w, h);
  applyGains(img, o.gains);
  if (o.kind === 'paint') return { img, colour: meanColour(img, 0.6), mmW: 0, mmH: 0 };
  if (o.flatten !== false) img = flattenLighting(img).img;
  if (o.kind === 'tile') {
    const t = o.tile, gp = Math.round((t.grout || 0) * o.pxPerMm);
    const r = composeTiles(img, { grout: gp, groutRGB: linOfHex(t.groutColor || '#bdb8ae'), layout: t.layout, variety: o.variety, bevel: Math.max(1, o.pxPerMm) });
    return { img: r.img, mask: r.mask, mmW: r.cols * (t.w + (t.grout || 0)), mmH: r.rows * (t.h + (t.grout || 0)), colour: meanColour(r.img) };
  }
  img = makeTileable(img, 0.12);
  if (o.variety) img = varietyTexture(img, 2, { rot180: true });
  return { img, mmW: img.w / o.pxPerMm, mmH: img.h / o.pxPerMm, colour: meanColour(img) };
}

// ================================================================ browser part
const TX = (s) => s; // texts are translated by the page (i18n.js translates text nodes through REGISTRY.sq)
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });
const isImageFile = (f) => !!f && (/^image\//.test(f.type || '') || /\.(jpe?g|png|webp|bmp|gif|avif)$/i.test(f.name || ''));
const editable = (t) => !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable);
const LSK = 'profin-swatch-last';
const lastUsed = () => { try { return JSON.parse(localStorage.getItem(LSK) || '{}') || {}; } catch { return {}; } };
const saveLast = (v) => { try { localStorage.setItem(LSK, JSON.stringify(v)); } catch { /* storage unavailable */ } };

/** Decode a File / Blob / data URL into a canvas (longest side ≤ 2048). */
export async function decodeImage(src) {
  let im;
  if (typeof src === 'string') im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not an image')); i.src = src; });
  else {
    try { im = await createImageBitmap(src); } catch {
      im = await new Promise((res, rej) => { const url = URL.createObjectURL(src); const i = new Image(); i.onload = () => { URL.revokeObjectURL(url); res(i); }; i.onerror = () => { URL.revokeObjectURL(url); rej(new Error('not an image')); }; i.src = url; });
    }
  }
  const w0 = im.width || im.naturalWidth, h0 = im.height || im.naturalHeight, k = Math.min(1, 2048 / Math.max(w0, h0, 1));
  const c = canvas(Math.round(w0 * k), Math.round(h0 * k)), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, c.width, c.height);
  im.close?.();
  return c;
}
/** RGBA of a region of a canvas, resampled to w × h; turn = rotate 90° clockwise (output h × w). */
function regionRGBA(src, r, w, h, turn = false) {
  const c = turn ? canvas(h, w) : canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (turn) { g.translate(h, 0); g.rotate(Math.PI / 2); }
  g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, w, h);
  return { rgba: c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}
function imgCanvas(img) { const c = canvas(img.w, img.h); c.getContext('2d').putImageData(new ImageData(toRGBA(img), img.w, img.h), 0, 0); return c; }
function bytesCanvas(bytes, w, h) { const c = canvas(w, h); c.getContext('2d').putImageData(new ImageData(bytes, w, h), 0, 0); return c; }

/** RGBA of the whole source canvas (read once). */
function sourceRGBA(src) {
  if (!src._rgba) src._rgba = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height).data;
  return src._rgba;
}
/** The crop resampled to w × h: the rectangle, or (perspective mode) the straightened quad. */
function regionOf(src, st, w, h, turn = false) {
  if (!st.quad) return regionRGBA(src, st.crop, w, h, turn);
  return warpQuad(sourceRGBA(src), src.width, src.height, st.quad, w, h, turn);
}
/** Run the pipeline for dialog state `st` on source canvas `src`; maxSide = preview / final resolution. */
export function processSwatch(src, st, maxSide = 1160) {
  const kind = st.kind;
  // the size the crop stands for; seen at an angle, a sample's height can't be read from the photo: given in mm
  const cr = st.quad ? (() => { const [w, h] = quadSize(st.quad); return { x: 0, y: 0, w, h: Number(st.mmH) > 0 && Number(st.mm) > 0 ? (w * st.mmH) / st.mm : h }; })() : st.crop;
  const gains = st.wb && st.bg ? wbGains(st.bg) : null;
  if (kind === 'paint') {
    const k = Math.min(1, 256 / Math.max(cr.w, cr.h)), R = regionOf(src, st, Math.max(1, Math.round(cr.w * k)), Math.max(1, Math.round(cr.h * k)));
    const r = buildTexture(R.rgba, R.w, R.h, { kind, gains });
    return { kind, colour: r.colour, hex: hexOf(r.colour) };
  }
  if (kind === 'tile') {
    const t = st.tile, budget = st.variety ? maxSide / 2.2 : maxSide * 0.9;
    const ppm = Math.min(cr.w / t.w, budget / (Math.max(t.w, t.h) + (t.grout || 0)));
    const fw = Math.max(4, Math.round(t.w * ppm)), fh = Math.max(4, Math.round(t.h * ppm));
    const R = regionOf(src, st, fw, fh);
    const r = buildTexture(R.rgba, R.w, R.h, { kind, pxPerMm: ppm, flatten: st.flatten, gains, variety: st.variety, tile: t });
    return { kind, ...r, pxPerMm: ppm, hex: hexOf(r.colour) };
  }
  const base = st.variety ? maxSide / 1.6 : maxSide, s = Math.min(1, base / Math.max(cr.w, cr.h));
  const w0 = Math.max(16, Math.round(cr.w * s)), h0 = Math.max(16, Math.round(cr.h * s));
  const turn = (kind === 'board' || kind === 'metal') && st.grain === 'h';
  const R = regionOf(src, st, w0, h0, turn), ppm = w0 / Math.max(1, st.mm);
  const r = buildTexture(R.rgba, R.w, R.h, { kind, pxPerMm: ppm, flatten: st.flatten, gains, variety: st.variety });
  return { kind, ...r, pxPerMm: ppm, hex: hexOf(r.colour) };
}

// ---------------------------------------------------------------- the swatch dialog
let APP = null, THREE = null, DLG = null;
const KIND_IDS = Object.keys(KINDS);
const GRAIN_LABEL = { v: 'Along the height', h: 'Across', none: 'None' };
const chips = (name, list, cur, label) => `<div class="chips sw-chips" data-sw-chips="${name}">${list.map((v) => `<button type="button" class="chip ${v === cur ? 'on' : ''}" data-v="${v}">${esc(label(v))}</button>`).join('')}</div>`;

/** Kind guess for a target surface / picture. */
function guessKind(target, img) {
  if (img && flatness(img) < 0.025 && detectGrain(img).coherence < 0.3) return 'paint';
  if (target?.group === 'Worktops') return 'stone';
  if (target?.group === 'Walls' || target?.group === 'Floors') return 'tile';
  if (target) return 'board';
  return lastUsed().kind || 'board';
}

/**
 * Open the swatch dialog for an image (File / Blob / data URL).
 * opts: { target: { id, prim, roomId, group } → applied to that surface on save, extra: fields merged into the material
 *        (e.g. { folder }), name }
 */
export async function openSwatch(app, input, opts = {}) {
  app ||= APP;
  let src;
  try { src = await decodeImage(input); } catch { app.toast?.(TX('That file is not a picture PROFIN can read.')); return null; }
  const st = initialState(src, opts, input);
  const body = app.modal(TX('Material from a swatch'), dialogHTML(st, opts), {});
  DLG = { st, src, body, opts };
  bindDialog(app, DLG);
  return DLG;
}

function initialState(src, opts, input) {
  const R = regionRGBA(src, { x: 0, y: 0, w: src.width, h: src.height }, src.width, src.height);
  const sug = suggestCrop(R.rgba, R.w, R.h);
  const crop = { x: sug.x, y: sug.y, w: sug.w, h: sug.h };
  const small = regionRGBA(src, crop, Math.max(8, Math.round(Math.min(256, crop.w))), Math.max(8, Math.round(Math.min(256, crop.w) * (crop.h / crop.w))));
  const simg = fromRGBA(small.rgba, small.w, small.h);
  const kind = guessKind(opts.target, simg), K = KINDS[kind], last = lastUsed();
  const grain = detectGrain(simg);
  const nm = opts.name ?? (typeof input?.name === 'string' && !/^image\.(png|jpe?g)$/i.test(input.name) ? input.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : '');
  const bgWhite = sug.bg && Math.min(...sug.bg) > 150;
  const bgTint = sug.bg && Math.max(...sug.bg) - Math.min(...sug.bg) > 4;
  const aspect = crop.h / crop.w;
  return {
    crop, suggested: { ...crop }, bg: bgWhite ? sug.bg : null, border: !!(sug.border && bgWhite),
    kind, finish: last.finish?.[kind] || K.finish, mm: K.mm, group: opts.target?.group || K.group, t: K.t, name: nm,
    grain: grain.dir, grainAuto: grain.dir, relief: 35, flatten: true, wb: !!(bgWhite && bgTint), variety: false,
    tile: { w: 300, h: Math.round((300 * clamp(aspect, 0.2, 5)) / 5) * 5 || 300, grout: 2, groutColor: '#bdb8ae', layout: 'stack' },
  };
}

function dialogHTML(st, opts) {
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  return `<div class="sw-dlg" tabindex="-1">
    <div class="sw-top">
      <div class="sw-col"><div class="sw-cap"><b>${esc(TX('Crop'))}</b> <span class="hint-inline">${esc(TX('drag a box over the material'))}</span></div>
        <div class="sw-cropbox" data-sw-drop><canvas data-sw-crop></canvas></div>
        <div class="btn-row"><button type="button" class="btn" data-sw-act="auto">${esc(TX('Auto crop'))}</button><button type="button" class="btn" data-sw-act="full">${esc(TX('Whole image'))}</button><button type="button" class="btn ${st.quad ? 'on' : ''}" data-sw-act="persp" title="${esc(TX('Photographed at an angle? Drag the four corners onto the sample’s corners'))}">${esc(TX('Perspective'))}</button></div></div>
      <div class="sw-col"><div class="sw-cap"><b>${esc(TX('Preview'))}</b> <span class="hint-inline" data-sw-info></span></div>
        <canvas class="sw-prev" data-sw-prev width="540" height="540"></canvas>
        <div class="hint sw-note" data-sw-note></div></div>
    </div>
    <div class="sw-fields">
      <label class="f sw-span"><span>${esc(TX('Name'))}</span><input data-sw="name" value="${esc(st.name)}" placeholder="${esc(TX('Product name, e.g. the decor name from the manufacturer'))}"/></label>
      <div class="f sw-span"><span>${esc(TX('Kind'))}</span>${chips('kind', KIND_IDS, st.kind, (k) => TX(KINDS[k].label))}</div>
      <div class="f sw-span"><span>${esc(TX('Finish'))}</span>${chips('finish', FINISH_IDS, st.finish, (f) => TX(FINISH_LABEL[f]))}</div>
      <label class="f" data-show="size"><span>${esc(TX('This image shows (mm across)'))}</span><input type="number" min="10" step="10" data-sw="mm" value="${st.mm}"/></label>
      <label class="f" data-show="persp"><span>${esc(TX('Sample height (mm)'))}</span><input type="number" min="10" step="10" data-sw="mmH" value="${st.mmH ?? ''}" placeholder="${esc(TX('from the photo'))}"/></label>
      <label class="f" data-show="tile"><span>${esc(TX('Tile width × height (mm)'))}</span><span class="sw-pair"><input type="number" min="10" step="5" data-sw="tile.w" value="${st.tile.w}"/>×<input type="number" min="10" step="5" data-sw="tile.h" value="${st.tile.h}"/></span></label>
      <label class="f" data-show="tile"><span>${esc(TX('Grout (mm) and colour'))}</span><span class="sw-pair"><input type="number" min="0" max="20" step="0.5" data-sw="tile.grout" value="${st.tile.grout}"/><input type="color" data-sw="tile.groutColor" value="${st.tile.groutColor}"/></span></label>
      <label class="f" data-show="tile"><span>${esc(TX('Layout'))}</span><select data-sw="tile.layout">${opt('stack', TX('Stacked'), st.tile.layout)}${opt('half', TX('Half offset'), st.tile.layout)}</select></label>
      <div class="f" data-show="grain"><span data-sw-grainlabel>${esc(TX('Grain in the picture'))}</span>${chips('grain', ['v', 'h', 'none'], st.grain, (g) => TX(GRAIN_LABEL[g]))}</div>
      <label class="f"><span>${esc(TX('Use as'))}</span><select data-sw="group">${CUSTOM_GROUPS.map((g) => opt(g, TX(g), st.group)).join('')}</select></label>
      <label class="f" data-show="thick"><span>${esc(TX('Thickness (mm)'))}</span><input type="number" min="1" data-sw="t" value="${st.t}"/></label>
      <label class="f" data-show="relief"><span>${esc(TX('Relief'))} <b data-sw-relief>${st.relief}</b></span><input type="range" min="0" max="100" step="5" data-sw="relief" value="${st.relief}"/></label>
      <div class="f sw-span sw-checks">
        <label data-show="flatten"><input type="checkbox" data-sw="flatten" ${st.flatten ? 'checked' : ''}/> ${esc(TX('Even out lighting'))}</label>
        <label data-show="wb"><input type="checkbox" data-sw="wb" ${st.wb ? 'checked' : ''}/> ${esc(TX('White balance from the white border'))}</label>
        <label data-show="variety"><input type="checkbox" data-sw="variety" ${st.variety ? 'checked' : ''}/> ${esc(TX('Less repetition'))}</label>
      </div>
    </div>
    <div class="wiz-foot"><button type="button" class="btn" data-close>${esc(TX('Cancel'))}</button><button type="button" class="btn primary" data-sw-act="save">${esc(opts.target ? TX('Add and apply') : TX('Add material'))}</button></div>
  </div>`;
}

function bindDialog(app, D) {
  const { body } = D, st = D.st, $ = (s) => body.querySelector(s);
  const cropCv = $('[data-sw-crop]'), prev = $('[data-sw-prev]');
  let view = null, timer = 0, drag = null;
  const layoutCrop = () => {
    const box = 330, k = Math.min(box / D.src.width, 300 / D.src.height);
    cropCv.width = Math.round(D.src.width * k); cropCv.height = Math.round(D.src.height * k);
    view = { k };
    drawCrop();
  };
  const drawCrop = () => {
    const g = cropCv.getContext('2d'), k = view.k, c = st.crop;
    g.clearRect(0, 0, cropCv.width, cropCv.height);
    g.drawImage(D.src, 0, 0, cropCv.width, cropCv.height);
    if (st.quad) { // perspective: the four corners, each draggable
      const q = st.quad.map(([qx, qy]) => [qx * k, qy * k]);
      g.fillStyle = 'rgba(10,14,18,.55)';
      g.beginPath(); g.rect(0, 0, cropCv.width, cropCv.height); g.moveTo(...q[0]); for (const p of [q[3], q[2], q[1]]) g.lineTo(...p); g.closePath(); g.fill('evenodd');
      g.strokeStyle = '#2bb3aa'; g.lineWidth = 2; g.beginPath(); g.moveTo(...q[0]); for (const p of [q[1], q[2], q[3]]) g.lineTo(...p); g.closePath(); g.stroke();
      g.fillStyle = '#fff';
      for (const [px, py] of q) { g.beginPath(); g.arc(px, py, 6, 0, Math.PI * 2); g.fill(); g.stroke(); }
      return;
    }
    g.fillStyle = 'rgba(10,14,18,.55)';
    const x = c.x * k, y = c.y * k, w = c.w * k, h = c.h * k;
    g.fillRect(0, 0, cropCv.width, y); g.fillRect(0, y + h, cropCv.width, cropCv.height - y - h); g.fillRect(0, y, x, h); g.fillRect(x + w, y, cropCv.width - x - w, h);
    g.strokeStyle = '#2bb3aa'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle = '#fff';
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { g.fillRect(px - 4, py - 4, 8, 8); g.strokeRect(px - 4, py - 4, 8, 8); }
  };
  const show = () => {
    const k = st.kind, txt = k !== 'paint';
    const vis = { size: txt && k !== 'tile', persp: txt && k !== 'tile' && !!st.quad, tile: k === 'tile', grain: k === 'board' || k === 'metal', thick: ['Fronts', 'Carcass', 'Worktops'].includes(st.group), relief: txt, flatten: txt, wb: !!st.bg, variety: txt };
    body.querySelectorAll('[data-show]').forEach((el) => { el.style.display = vis[el.dataset.show] ? '' : 'none'; });
    const gl = $('[data-sw-grainlabel]'); if (gl) gl.textContent = k === 'metal' ? TX('Brushing in the picture') : TX('Grain in the picture');
    body.querySelectorAll('[data-sw-chips]').forEach((box) => box.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === String(st[box.dataset.swChips]))));
  };
  const render = () => {
      try {
        const r = processSwatch(D.src, st, 300);
        D.last = r;
        const g = prev.getContext('2d'), S = prev.width;
        g.clearRect(0, 0, S, S);
        const info = $('[data-sw-info]'), note = $('[data-sw-note]');
        if (r.kind === 'paint') {
          g.fillStyle = r.hex; g.fillRect(0, 0, S, S);
          info.textContent = r.hex.toUpperCase();
          note.textContent = TX('A plain colour: no picture, no relief.');
          return;
        }
        const tc = imgCanvas(r.img), sc = S / (3 * r.img.w);
        g.save(); g.imageSmoothingQuality = 'high';
        g.scale(sc, sc);
        g.fillStyle = g.createPattern(tc, 'repeat'); g.fillRect(0, 0, S / sc, S / sc);
        g.restore();
        const mmw = Math.round(3 * r.mmW);
        info.innerHTML = `<span>${esc(TX('3 × 3 repeats'))}</span> · ${mmw} × ${mmw} mm`;
        note.innerHTML = `<span>${esc(TX('One repeat'))}</span>: ${Math.round(r.mmW)} × ${Math.round(r.mmH)} mm`;
      } catch (e) { console.error(e); }
  };
  const preview = () => { clearTimeout(timer); timer = setTimeout(render, 90); };
  const setCrop = (c) => {
    const W = D.src.width, H = D.src.height;
    c.w = clamp(Math.round(c.w), 8, W); c.h = clamp(Math.round(c.h), 8, H);
    c.x = clamp(Math.round(c.x), 0, W - c.w); c.y = clamp(Math.round(c.y), 0, H - c.h);
    st.crop = c; drawCrop();
  };
  // crop rectangle: drag inside = move, near a corner = resize, outside = draw a new one
  cropCv.addEventListener('pointerdown', (e) => {
    const r = cropCv.getBoundingClientRect(), k = view.k * (r.width / cropCv.width || 1);
    const px = (e.clientX - r.left) / k, py = (e.clientY - r.top) / k, c = st.crop, tolp = 10 / k;
    if (st.quad) { // perspective: drag the nearest corner (within reach), or the whole quad from inside
      const near = st.quad.map(([qx, qy], i) => [Math.hypot(qx - px, qy - py), i]).sort((a, b) => a[0] - b[0])[0];
      drag = { mode: near[0] < 2.2 * tolp ? `q${near[1]}` : 'qmove', sx: px, sy: py, q0: st.quad.map((p) => [...p]), k };
      cropCv.setPointerCapture?.(e.pointerId);
      return;
    }
    const corners = [[c.x, c.y, 'nw'], [c.x + c.w, c.y, 'ne'], [c.x, c.y + c.h, 'sw'], [c.x + c.w, c.y + c.h, 'se']];
    const hit = corners.find(([x, y]) => Math.abs(px - x) < tolp && Math.abs(py - y) < tolp);
    drag = { mode: hit ? hit[2] : px > c.x && px < c.x + c.w && py > c.y && py < c.y + c.h ? 'move' : 'new', sx: px, sy: py, c0: { ...c }, k };
    cropCv.setPointerCapture?.(e.pointerId);
  });
  cropCv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = cropCv.getBoundingClientRect(), px = (e.clientX - r.left) / drag.k, py = (e.clientY - r.top) / drag.k, dx = px - drag.sx, dy = py - drag.sy, c0 = drag.c0;
    if (drag.mode[0] === 'q') {
      const W = D.src.width, H = D.src.height, lim = ([x, y]) => [clamp(x, 0, W), clamp(y, 0, H)];
      st.quad = drag.mode === 'qmove' ? drag.q0.map(([x, y]) => lim([x + dx, y + dy])) : drag.q0.map((p, i) => (`q${i}` === drag.mode ? lim([p[0] + dx, p[1] + dy]) : p));
      return drawCrop();
    }
    if (drag.mode === 'move') setCrop({ ...c0, x: c0.x + dx, y: c0.y + dy });
    else if (drag.mode === 'new') setCrop({ x: Math.min(drag.sx, px), y: Math.min(drag.sy, py), w: Math.abs(dx), h: Math.abs(dy) });
    else {
      let { x, y, w, h } = c0;
      if (drag.mode.includes('w')) { x = c0.x + dx; w = c0.w - dx; } if (drag.mode.includes('e')) w = c0.w + dx;
      if (drag.mode.includes('n')) { y = c0.y + dy; h = c0.h - dy; } if (drag.mode.includes('s')) h = c0.h + dy;
      setCrop({ x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) });
    }
  });
  const up = () => { if (drag) { drag = null; preview(); } };
  cropCv.addEventListener('pointerup', up); cropCv.addEventListener('pointercancel', up);
  const setKind = (k) => {
    const K = KINDS[k];
    st.kind = k; st.finish = lastUsed().finish?.[k] || K.finish; st.mm = K.mm || st.mm; st.t = K.t;
    if (!D.opts.target) st.group = K.group;
    if (k !== 'board' && k !== 'metal') st.grain = st.grainAuto;
    const set = (sel, v) => { const el = $(sel); if (el) el.value = v; };
    set('[data-sw="mm"]', st.mm); set('[data-sw="group"]', st.group); set('[data-sw="t"]', st.t);
    show(); preview();
  };
  body.onclick = (e) => {
    const ch = e.target.closest('[data-sw-chips] [data-v]');
    if (ch) {
      const name = ch.closest('[data-sw-chips]').dataset.swChips, v = ch.dataset.v;
      if (name === 'kind') return setKind(v);
      st[name] = v; show(); preview(); return;
    }
    const act = e.target.closest('[data-sw-act]')?.dataset.swAct;
    if (act === 'auto') { st.quad = null; setCrop({ ...st.suggested }); preview(); }
    if (act === 'full') { st.quad = null; setCrop({ x: 0, y: 0, w: D.src.width, h: D.src.height }); preview(); }
    if (act === 'persp') {
      const c = st.crop;
      st.quad = st.quad ? null : [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]];
      e.target.closest('[data-sw-act]').classList.toggle('on', !!st.quad);
      drawCrop(); show(); preview();
    }
    if (act === 'save') save(app, D);
  };
  body.oninput = (e) => {
    const k = e.target.dataset?.sw;
    if (!k) return;
    const t = e.target, v = t.type === 'checkbox' ? t.checked : t.type === 'number' || t.type === 'range' ? Number(t.value) : t.value;
    if (k.startsWith('tile.')) st.tile[k.slice(5)] = v; else st[k] = v;
    if (k === 'relief') { const b = $('[data-sw-relief]'); if (b) b.textContent = v; }
    if (k === 'group') show();
    if (k !== 'name' && k !== 't' && k !== 'group') preview();
  };
  body.onchange = body.oninput;
  const root = $('.sw-dlg');
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'BUTTON') { e.preventDefault(); save(app, D); } });
  const drop = $('[data-sw-drop]');
  drop.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.stopPropagation(); } });
  drop.addEventListener('drop', (e) => { const f = [...(e.dataTransfer?.files || [])].find(isImageFile); if (!f) return; e.preventDefault(); e.stopPropagation(); D.setSource(f); });
  D.setSource = async (input) => { // a new picture into the open dialog (paste / drop while it is open)
    try { D.src = await decodeImage(input); } catch { return app.toast?.(TX('That file is not a picture PROFIN can read.')); }
    const s2 = initialState(D.src, D.opts, input);
    Object.assign(st, { crop: s2.crop, suggested: s2.suggested, bg: s2.bg, border: s2.border, wb: s2.wb, grainAuto: s2.grainAuto });
    if (st.kind === 'board' || st.kind === 'metal') st.grain = s2.grain;
    if (!st.name && s2.name) { st.name = s2.name; const n = $('[data-sw="name"]'); if (n) n.value = s2.name; }
    const wb = $('[data-sw="wb"]'); if (wb) wb.checked = st.wb;
    layoutCrop(); show(); render();
  };
  D.preview = preview; D.render = render;
  layoutCrop(); show(); render();
  setTimeout(() => $('[data-sw="name"]')?.focus(), 30);
}

/** Build the final texture, store the picture as an asset and add the material (applied to the target, if any). */
async function save(app, D) {
  if (D.saving) return;
  D.saving = true;
  const st = D.st, M = app.model, h = app.busy?.begin?.(TX('Making the material seamless…'));
  try {
    if (document.visibilityState === 'visible') await new Promise((r) => setTimeout(r, 20)); // let the activity bar paint
    const kind = st.kind, [target] = lookOf(kind, st.finish), code = `U-${Date.now().toString(36)}`;
    const name = (st.name || '').trim() || `${TX(KINDS[kind].label)} ${new Date().toLocaleDateString()}`;
    const rec = { code, name, group: st.group, roughness: target, t: Number(st.t) || KINDS[kind].t, physical: presetId(kind, st.finish), grain: false };
    if (kind === 'paint') {
      const r = processSwatch(D.src, st);
      Object.assign(rec, { color: r.hex, mm: 600, swatch: { v: 1, kind, finish: st.finish, wb: !!st.wb } });
    } else {
      const r = processSwatch(D.src, st, 1160);
      const full = imgCanvas(r.img), data = full.toDataURL('image/jpeg', 0.9);
      const pk = Math.min(1, 256 / Math.max(r.img.w, r.img.h)), pc = canvas(Math.round(r.img.w * pk), Math.round(r.img.h * pk)), pg = pc.getContext('2d');
      pg.imageSmoothingQuality = 'high'; pg.drawImage(full, 0, 0, pc.width, pc.height);
      const asset = { id: `SW${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, type: 'swatch', name, data, px: [r.img.w, r.img.h], created: Date.now() };
      await putAsset(M, asset);
      const grain = (kind === 'board' || kind === 'metal') && st.grain !== 'none';
      // the normal and roughness maps are made once and kept with the material (model.materials[].maps), so the
      // viewport and the renderer read the same maps the dialog showed
      const relief = st.relief / 100, maps = deriveMaps(r.img, { kind, pxPerMm: r.pxPerMm, relief, target, mask: r.mask || null });
      const mapAsset = async (bytes, type) => { const a = { id: `${asset.id}${type === 'swatch-normal' ? 'N' : 'R'}`, type, name, data: bytesCanvas(bytes, r.img.w, r.img.h).toDataURL('image/png'), px: [r.img.w, r.img.h], created: Date.now() }; await putAsset(M, a); return a.id; };
      if (relief > 0) rec.maps = { normal: await mapAsset(maps.normal, 'swatch-normal'), rough: await mapAsset(maps.rough, 'swatch-rough'), roughness: maps.roughness, relief };
      Object.assign(rec, {
        color: r.hex, mm: Math.round(r.mmW * 10) / 10, image: pc.toDataURL('image/jpeg', 0.82), asset: asset.id, grain,
        swatch: { v: 1, kind, finish: st.finish, aspect: r.mmH / r.mmW, relief: st.relief / 100, grainDir: st.grain, variety: !!st.variety, flatten: !!st.flatten, wb: !!st.wb, ...(st.quad ? { perspective: true } : {}), ...(kind === 'tile' ? { tile: { ...st.tile } } : {}) },
      });
      if (kind === 'board' && grain) rec.tex = 'wood'; // production class: veneer front / solid-wood worktop
      if (kind === 'stone') Object.assign(rec, { sheetL: 3200, sheetW: 1600 });
    }
    if (st.finish === 'gloss' && ['board', 'paint'].includes(kind)) rec.clearcoat = 1; // production class: high-gloss (acrylic) fronts
    Object.assign(rec, D.opts.extra || {});
    const last = lastUsed();
    saveLast({ kind, finish: { ...(last.finish || {}), [kind]: st.finish } });
    h?.end(true);
    app.closeModal(); DLG = null;
    app.addMaterial(rec);
    const tg = D.opts.target;
    if (tg) app.paint({ id: tg.id || null, prim: tg.prim || null, roomId: tg.roomId || null, key: code, alt: false });
    D.result = rec;
    return rec;
  } catch (e) {
    h?.end(false);
    console.error(e);
    app.toast?.(TX('The swatch could not be processed.'));
  } finally { D.saving = false; }
  return null;
}

// ---------------------------------------------------------------- asset store
async function putAsset(M, asset) {
  try { const mi = await import('./model-import.js'); if (mi.putAsset) return mi.putAsset(M, asset); } catch { /* module missing: keep it in the project only */ }
  M.assets ||= new Map(); M.assets.set(asset.id, asset);
  return asset;
}
/** Bring back swatch pictures the project's materials use but the store lacks (autosaved project, library copies). */
export async function restoreSwatchAssets(app) {
  const M = app.model;
  M.assets ||= new Map();
  const ids = [...new Set((M.materials || []).flatMap((m) => [m.asset, m.maps?.normal, m.maps?.rough]).filter(Boolean))];
  const miss = ids.filter((id) => !M.assets.has(id));
  let mi = null;
  try { mi = await import('./model-import.js'); } catch { return []; }
  const got = [];
  for (const id of miss) { const a = await mi.idbGet?.('assets', id); if (a) { M.assets.set(id, a); got.push(id); } }
  for (const id of ids) { const a = M.assets.get(id); if (a && Date.now() - (a.created || 0) > 7 * 864e5) { a.created = Date.now(); mi.idbPut?.('assets', id, a); } } // keep them fresh in the autosave store (pruned after 30 days unused)
  if (got.length) for (const m of M.materials) if (got.includes(m.asset)) refreshTextures(app, m);
  return got;
}

// ---------------------------------------------------------------- viewport: textures and materials
const TEX = new Map(); // material code → { sig, map, normal, rough, roughness, ready }
const recOf = (app, code) => (code && code.startsWith?.('U-') ? app.model.materials.find((m) => m.code === code && m.swatch) : null);
function sourceOf(app, rec) { const a = rec.asset && app.model.assets?.get(rec.asset); return a?.data || rec.image || null; }
function texSet(app, rec) {
  let s = TEX.get(rec.code);
  if (!s) {
    const ph = (r, g, b) => { const c = canvas(1, 1), x = c.getContext('2d'); x.fillStyle = `rgb(${r},${g},${b})`; x.fillRect(0, 0, 1, 1); return c; };
    const mk = (img, srgb) => { const t = new THREE.Texture(img); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    s = { sig: '', map: mk(ph(200, 200, 200), true), normal: mk(ph(128, 128, 255), false), rough: mk(ph(255, 255, 255), false), roughness: rec.roughness, ready: false };
    TEX.set(rec.code, s);
  }
  const mmW = rec.mm || 300, mmH = mmW * (rec.swatch?.aspect || 1);
  for (const t of [s.map, s.normal, s.rough]) t.repeat.set(1000 / mmW, 1000 / mmH);
  const src = sourceOf(app, rec), relief = rec.swatch?.relief ?? 0.35;
  const sig = `${src?.length}|${src?.slice(-32)}|${rec.swatch?.kind}|${relief}|${rec.roughness}|${rec.mm}`;
  if (sig !== s.sig && src) {
    s.sig = sig;
    const mine = sig;
    const st = rec.maps && Math.abs((rec.maps.relief ?? -1) - relief) < 1e-6 ? [app.model.assets?.get(rec.maps.normal)?.data, app.model.assets?.get(rec.maps.rough)?.data] : null;
    if (st?.[0] && st?.[1]) { // stored maps (made when the material was saved)
      Promise.all([decodeImage(src), decodeImage(st[0]), decodeImage(st[1])]).then(([c, n, ro]) => {
        if (s.sig !== mine) return;
        s.map.source = new THREE.Source(c); s.normal.source = new THREE.Source(n); s.rough.source = new THREE.Source(ro);
        for (const tx of [s.map, s.normal, s.rough]) tx.needsUpdate = true;
        s.roughness = rec.maps.roughness ?? rec.roughness; s.ready = true; s.stored = true;
        for (const m of app.viewer.matCache.values()) if (m?.userData?.swatchCode === rec.code && m.roughnessMap) m.roughness = s.roughness;
        app.viewer.needsRender = true;
      }).catch((e) => console.warn('swatch maps', e));
      return s;
    }
    decodeImage(src).then((c) => {
      if (s.sig !== mine) return;
      const g = c.getContext('2d', { willReadFrequently: true }), px = g.getImageData(0, 0, c.width, c.height).data;
      const img = fromRGBA(px, c.width, c.height);
      const kind = rec.swatch?.kind || 'board';
      const t = rec.swatch?.tile, ppm = c.width / mmW;
      let mask = null;
      if (kind === 'tile' && t?.grout > 0) mask = tileMask(c.width, c.height, t, ppm, rec.swatch.variety);
      const maps = deriveMaps(img, { kind, pxPerMm: ppm, relief, target: rec.roughness, mask });
      // a new Source (not just a new image): the GPU texture is re-allocated at the new size
      s.map.source = new THREE.Source(c); s.normal.source = new THREE.Source(bytesCanvas(maps.normal, c.width, c.height)); s.rough.source = new THREE.Source(bytesCanvas(maps.rough, c.width, c.height));
      for (const tx of [s.map, s.normal, s.rough]) tx.needsUpdate = true;
      s.roughness = maps.roughness; s.ready = true;
      const V = app.viewer;
      for (const m of V.matCache.values()) if (m?.userData?.swatchCode === rec.code && m.roughnessMap) m.roughness = s.roughness;
      V.needsRender = true;
    }).catch((e) => console.warn('swatch texture', e));
  }
  return s;
}
/** Joint mask of a stored tile texture (same layout as composeTiles). */
function tileMask(W, H, t, ppm, variety) {
  const cols = variety ? 4 : 1, rows = variety ? 4 : t.layout === 'half' ? 2 : 1, cw = W / cols, ch = H / rows, gp = (t.grout || 0) * ppm, g0 = gp / 2, mask = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) {
    const r = Math.floor(Y / ch), shift = t.layout === 'half' && r % 2 ? cw / 2 : 0, fy = Y + 0.5 - r * ch - g0, fh = ch - gp;
    for (let X = 0; X < W; X++) {
      const xs = mod(X + 0.5 - shift, W), c = Math.floor(xs / cw), fx = xs - c * cw - g0, fw = cw - gp;
      const dd = Math.min(fx, fw - fx, fy, fh - fy);
      mask[Y * W + X] = dd <= 0 ? 0 : smooth(0, Math.max(1, ppm), dd);
    }
  }
  return mask;
}
function refreshTextures(app, rec) { if (TEX.has(rec.code)) texSet(app, rec); app.viewer.needsRender = true; }

function installViewer(app) {
  const V = app.viewer;
  if (!V || V._swatchHook) return;
  V._swatchHook = true;
  const baseMat = V.material.bind(V), baseImg = V.imageTexture.bind(V);
  V.imageTexture = (a) => { const r = recOf(app, a?.code); return r && sourceOf(app, r) ? texSet(app, r).map : baseImg(a); };
  V.material = (key, darken = 1, texOverride) => {
    let m = baseMat(key, darken, texOverride);
    if (!m || m.userData.swatchDone) return m;
    const r = recOf(app, key);
    if (!r || V.style.mode === 'mono') return m;
    const [, P] = lookOf(r.swatch.kind, r.swatch.finish);
    if ((P.clearcoat > 0 || P.anisotropy > 0) && !m.isMeshPhysicalMaterial) { // the coat shows in the viewport too
      const p = new THREE.MeshPhysicalMaterial();
      for (const k of ['color', 'emissive']) if (m[k]) p[k].copy(m[k]);
      for (const k of ['map', 'normalMap', 'roughness', 'metalness', 'envMapIntensity', 'transparent', 'opacity', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'side', 'emissiveIntensity']) if (m[k] !== undefined) p[k] = m[k];
      if (m.normalScale) p.normalScale.copy(m.normalScale);
      Object.assign(p.userData, m.userData);
      for (const [ck, v] of V.matCache) if (v === m) { V.matCache.set(ck, p); break; }
      m.dispose(); m = p;
    }
    m.metalness = P.metallic || 0;
    if (m.isMeshPhysicalMaterial) {
      m.clearcoat = P.clearcoat || 0; m.clearcoatRoughness = P.clearcoatRoughness ?? 0.1;
      if (P.anisotropy) m.anisotropy = P.anisotropy;
    }
    const s = V.style.textures && sourceOf(app, r) ? texSet(app, r) : null, relief = r.swatch.relief ?? 0.35;
    if (s) {
      m.map = s.map;
      if (relief > 0) { m.normalMap = s.normal; m.normalScale = new THREE.Vector2(relief, relief); m.roughnessMap = s.rough; m.roughness = s.ready ? s.roughness : r.roughness; }
      else { m.normalMap = null; m.roughnessMap = null; m.roughness = r.roughness; }
    } else m.roughness = r.roughness;
    m.userData.swatchCode = r.code; m.userData.swatchDone = true;
    m.needsUpdate = true;
    return m;
  };
  if ((app.model.materials || []).some((m) => m.swatch)) V.setStyle({}); // rebuild what was drawn before this hook
}

// ---------------------------------------------------------------- getting the image in: paste, drop, file
/** Surface under a drop point that can take a swatch: { id, prim, roomId, group } or null. */
function dropTarget(app, e) {
  const V = app.viewer;
  try { V.setPointer(e); } catch { return null; }
  const pick = V.pickAny?.();
  if (!pick) return null;
  if (pick.roomId) {
    if (pick.roomId === 'FLOOR') return null; // floor drops stay with the floor-plan import
    return { roomId: pick.roomId, group: 'Walls' };
  }
  const inst = pick.id && app.model.instances.get(pick.id), def = inst && app.model.definitions.get(inst.defId);
  if (!def) return null;
  if (def.kind === 'worktop') return { id: pick.id, prim: pick.prim, group: 'Worktops' };
  if (def.kind === 'panel' || def.kind === 'model') return { id: pick.id, prim: pick.prim, group: 'Fronts' };
  if (def.kind !== 'cabinet' || !pick.prim) return null;
  const role = pick.prim.role;
  if (['Handle', 'Profile', 'Leg', 'Glass', 'LED', 'Lamp', 'Appliance'].includes(role)) return null;
  return { id: pick.id, prim: pick.prim, group: role === 'Worktop' || role === 'Splashback' ? 'Worktops' : ['Front', 'Frame', 'EndPanel', 'Filler'].includes(role) ? 'Fronts' : 'Carcass' };
}
function imageFromTransfer(dt) {
  if (!dt) return null;
  const f = [...(dt.files || [])].find(isImageFile);
  if (f) return f;
  for (const it of dt.items || []) if (it.kind === 'file' && /^image\//.test(it.type)) { const g = it.getAsFile(); if (g) return g; }
  return null;
}

function installInputs(app) {
  // Ctrl+V: let the browser deliver the clipboard (the in-app copy/paste of units still runs when it holds no picture)
  let pending = false, timer = 0;
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'v' || editable(e.target)) return;
    e.stopImmediatePropagation(); // main.js would preventDefault (no paste event then)
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => { if (pending) { pending = false; app.cmd('paste'); } }, 250);
  }, true);
  document.addEventListener('paste', (e) => {
    const f = imageFromTransfer(e.clipboardData), wasKey = pending;
    pending = false; clearTimeout(timer);
    if (!f) { if (wasKey && !editable(e.target)) app.cmd('paste'); return; }
    if (editable(e.target) && (e.clipboardData?.getData?.('text/plain') || '').trim()) return; // text into a field
    e.preventDefault();
    if (DLG && !document.querySelector('#modal')?.classList.contains('hidden') && document.body.contains(DLG.body.querySelector('.sw-dlg'))) DLG.setSource(f);
    else openSwatch(app, f, {});
  });
  // drop onto a part in the 3D view: apply directly (capture: before the model / plan import)
  const box = app.viewer.container;
  box.addEventListener('drop', (e) => {
    const fs = [...(e.dataTransfer?.files || [])];
    if (fs.length !== 1 || !isImageFile(fs[0])) return;
    const tg = dropTarget(app, e);
    if (!tg) return;
    e.preventDefault(); e.stopImmediatePropagation();
    try { box.dispatchEvent(new DragEvent('dragleave', { relatedTarget: null })); } catch { /* old browser */ }
    openSwatch(app, fs[0], { target: tg });
  }, true);
  // drop onto the Materials tab
  const pane = document.querySelector('[data-pane="materials"]');
  if (pane) {
    const on = (v) => pane.classList.toggle('sw-dropping', v);
    pane.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; on(true); } });
    pane.addEventListener('dragleave', (e) => { if (!pane.contains(e.relatedTarget)) on(false); });
    pane.addEventListener('drop', (e) => {
      on(false);
      const f = imageFromTransfer(e.dataTransfer);
      if (!f) return;
      e.preventDefault();
      openSwatch(app, f, {});
    });
  }
}

function pickFile(app, opts = {}) {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
  inp.onchange = () => { if (inp.files[0]) openSwatch(app, inp.files[0], opts); };
  inp.click();
}
async function pasteFromClipboard(app) {
  try {
    for (const it of await navigator.clipboard.read()) {
      const type = it.types.find((t) => t.startsWith('image/'));
      if (type) return openSwatch(app, await it.getType(type), {});
    }
    app.toast(TX('The clipboard holds no picture. Copy a swatch image first (right-click → Copy image).'));
  } catch { app.toast(TX('Press Ctrl+V in PROFIN to paste a copied swatch picture.')); }
}

register.command('swatch-material', (app) => pickFile(app), { menu: 'tools', label: 'Material from a swatch image…', group: 'Materials', desc: 'Paste, drop or pick a manufacturer swatch: real size, seamless, ready for the render' });
register.command('swatch-paste', (app) => pasteFromClipboard(app), { menu: 'tools', label: 'Paste a swatch picture', group: 'Materials', desc: 'Make a material from the picture on the clipboard (Ctrl+V works anywhere too)' });

if (HAS_DOM) (REGISTRY.onStart ||= []).push(async (app) => {
  APP = app;
  try { THREE = await import('three'); } catch (e) { console.warn('swatch: three.js unavailable', e); return; }
  installViewer(app);
  installInputs(app);
  restoreSwatchAssets(app);
  let store = app.model.assets;
  app.model.on((type) => { // a project was loaded / undo-redo: swatch pictures of its materials
    if (type !== 'reset') return;
    if (app.model.assets !== store) { store = app.model.assets; restoreSwatchAssets(app); }
    for (const m of app.model.materials || []) if (m.swatch && TEX.has(m.code)) texSet(app, m);
  });
  app.swatch = { open: (input, opts) => openSwatch(app, input, opts), processSwatch, textures: TEX };
});

if (HAS_DOM) {
  const st = document.createElement('style');
  st.textContent = `.sw-dlg { outline: none; } .sw-top { display: grid; grid-template-columns: 340px 280px; gap: 16px; margin-top: 10px; }
    .sw-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; } .sw-cap { font-size: 12px; }
    .sw-cropbox { width: 330px; height: 300px; display: flex; align-items: center; justify-content: center; background: var(--panel-2); border: 1px solid var(--line); border-radius: 8px; }
    .sw-cropbox canvas { cursor: crosshair; touch-action: none; max-width: 100%; max-height: 100%; }
    .sw-prev { width: 270px; height: 270px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-2); }
    .sw-note { margin: 0; } .sw-fields { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px 12px; margin-top: 12px; }
    .sw-span { grid-column: 1 / -1; } .sw-chips { margin: 2px 0; } .sw-pair { display: flex; gap: 4px; align-items: center; } .sw-pair input[type=color] { width: 40px; padding: 0; height: 30px; }
    .sw-checks { flex-direction: row; flex-wrap: wrap; gap: 14px; font-size: 12px; } .sw-checks label { display: flex; align-items: center; gap: 5px; }
    [data-pane="materials"].sw-dropping { outline: 2px dashed var(--accent); outline-offset: -4px; background: var(--accent-soft); }
    @media (max-width: 720px) { .sw-top { grid-template-columns: 1fr; } .sw-fields { grid-template-columns: 1fr 1fr; } }`;
  document.head.appendChild(st);
}

const SQ_C = {
  'Material from a swatch': 'Material nga një mostër', 'Material from a swatch image…': 'Material nga imazhi i një mostre…', 'Paste a swatch picture': 'Ngjit foton e një mostre',
  'Paste, drop or pick a manufacturer swatch: real size, seamless, ready for the render': 'Ngjit, lësho ose zgjidh mostrën e prodhuesit: madhësi reale, pa tegela, gati për render',
  'Make a material from the picture on the clipboard (Ctrl+V works anywhere too)': 'Krijo material nga fotoja në kujtesë (Ctrl+V punon kudo)',
  Crop: 'Prerja', 'drag a box over the material': 'tërhiq një kuti mbi materialin', 'Auto crop': 'Prerje automatike', 'Whole image': 'I gjithë imazhi', Preview: 'Parapamja',
  'Product name, e.g. the decor name from the manufacturer': 'Emri i produktit, p.sh. emri i dekorit nga prodhuesi', Kind: 'Lloji', Finish: 'Sipërfaqja',
  'Board / veneer': 'Pllakë / rimeso', 'Stone / quartz': 'Gur / kuarc', Tile: 'Pllakë qeramike', 'Paint / solid colour': 'Bojë / ngjyrë e plotë', 'Metal finish': 'Sipërfaqe metali',
  'Super-matt': 'Super-mat', Matt: 'Mat', Satin: 'Saten', Gloss: 'Me shkëlqim',
  'This image shows (mm across)': 'Ky imazh tregon (mm gjerësi)', 'Tile width × height (mm)': 'Pllaka gjerësi × lartësi (mm)', 'Grout (mm) and colour': 'Fuga (mm) dhe ngjyra', Layout: 'Shtrimi',
  Stacked: 'Drejt', 'Half offset': 'Me zhvendosje gjysmë', 'Grain in the picture': 'Fibrat në foto', 'Brushing in the picture': 'Krehja në foto', 'Along the height': 'Përgjatë lartësisë', Across: 'Tërthor', None: 'Asnjë',
  'Use as': 'Përdore si', Fronts: 'Frontet', Carcass: 'Korpusi', Worktops: 'Banakët', Walls: 'Muret', Floors: 'Dyshemetë', 'Thickness (mm)': 'Trashësia (mm)', Relief: 'Relievi',
  'Even out lighting': 'Barazo ndriçimin', 'White balance from the white border': 'Balancë e bardhë nga korniza e bardhë', 'Less repetition': 'Më pak përsëritje',
  Cancel: 'Anulo', 'Add material': 'Shto materialin', 'Add and apply': 'Shto dhe apliko', '3 × 3 repeats': '3 × 3 përsëritje', 'One repeat': 'Një përsëritje',
  'A plain colour: no picture, no relief.': 'Ngjyrë e thjeshtë: pa foto, pa reliev.', 'Making the material seamless…': 'Materiali po bëhet pa tegela…',
  'That file is not a picture PROFIN can read.': 'Ky skedar nuk është foto që PROFIN mund ta lexojë.', 'The swatch could not be processed.': 'Mostra nuk u përpunua dot.',
  'The clipboard holds no picture. Copy a swatch image first (right-click → Copy image).': 'Kujtesa nuk ka foto. Kopjo fillimisht imazhin e mostrës (kliko djathtas → Kopjo imazhin).',
  'Press Ctrl+V in PROFIN to paste a copied swatch picture.': 'Shtyp Ctrl+V në PROFIN për të ngjitur foton e kopjuar të mostrës.', Materials: 'Materialet',
};
register.sq(Object.fromEntries(Object.entries(SQ_C).filter(([k]) => !(k in REGISTRY.sq)))); // never change other modules' wording
