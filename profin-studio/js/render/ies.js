// PROFIN Render — IES photometric profiles (IESNA LM-63 text format) and PROFIN's built-in profiles.
//
//   parseIES(text)            → { lumens, vertical[], horizontal[], candela[h][v], type }   (candela incl. multiplier)
//   resampleIES(ies)          → Float32Array(IES_NH × IES_NV), relative intensity normalised so that ∫ I dω = 1
//                                (row h = horizontal angle φ = h / NH · 360°, column v = vertical angle θ = v / (NV − 1) · 180°;
//                                θ = 0 is the luminaire axis (nadir for a downlight), φ = 0 along the light's U axis)
//   BUILTIN_IES               { key: { label, text } } — our own profiles, written by generateIES() below
//   iesTable(key | text)      → cached resampled table (or null)
//
// Only type C photometry (the usual one for downlights and pendants) is interpreted; type A/B files are read as
// type C (close enough for symmetric beams). Symmetry by the range of horizontal angles: one angle (axial),
// 0–90 (quadrants), 0–180 (bilateral), 0–360 (full).

export const IES_NV = 32;
export const IES_NH = 16;
export const IES_VEC4 = (IES_NV * IES_NH) / 4;

const DEG = Math.PI / 180;

export function parseIES(text) {
  const lines = String(text).split(/\r?\n/);
  let i = 0;
  while (i < lines.length && !/^\s*TILT\s*=/i.test(lines[i])) i++;
  if (i >= lines.length) throw new Error('IES: no TILT line');
  const tilt = lines[i].split('=')[1].trim().toUpperCase();
  const nums = lines.slice(i + 1).join(' ').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  let k = 0;
  const next = () => { if (k >= nums.length) throw new Error('IES: file ends early'); return nums[k++]; };
  if (tilt === 'INCLUDE') { next(); const n = next(); k += 2 * n; } // lamp-to-luminaire geometry, angles, factors
  const lamps = next(), lumensPerLamp = next(), multiplier = next();
  const nv = next(), nh = next(), type = next();
  next(); next(); next(); next(); // units, width, length, height
  next(); next(); next(); // ballast factor, future use, input watts
  const vertical = Array.from({ length: nv }, next);
  const horizontal = Array.from({ length: nh }, next);
  const candela = Array.from({ length: nh }, () => Array.from({ length: nv }, () => next() * multiplier));
  if (!(nv > 0 && nh > 0) || vertical.some((v) => !Number.isFinite(v))) throw new Error('IES: bad angle table');
  return { lumens: lumensPerLamp > 0 ? lumensPerLamp * lamps : -1, vertical, horizontal, candela, type };
}

/** Intensity of a parsed profile at vertical angle θ and horizontal angle φ (degrees), linear interpolation. */
function sampleParsed(ies, th, ph) {
  const { vertical: V, horizontal: Hz, candela } = ies;
  const hmax = Hz[Hz.length - 1];
  let p = ((ph % 360) + 360) % 360;
  if (Hz.length === 1) p = Hz[0];
  else if (hmax <= 90) { p = p % 180; if (p > 90) p = 180 - p; } // quadrant symmetry
  else if (hmax <= 180) { if (p > 180) p = 360 - p; } // bilateral symmetry
  const lerp1 = (arr, x) => {
    if (x <= arr[0]) return [0, 0, 0];
    const n = arr.length - 1;
    if (x >= arr[n]) return [n, n, 0];
    let j = 0;
    while (j < n - 1 && arr[j + 1] < x) j++;
    return [j, j + 1, (x - arr[j]) / (arr[j + 1] - arr[j] || 1)];
  };
  const [h0, h1, fh] = lerp1(Hz, p);
  if (th > V[V.length - 1] || th < V[0]) return 0; // outside the measured range: no light
  const [v0, v1, fv] = lerp1(V, th);
  const at = (h) => candela[h][v0] * (1 - fv) + candela[h][v1] * fv;
  return Math.max(0, at(h0) * (1 - fh) + at(h1) * fh);
}

export function resampleIES(ies) {
  const t = new Float32Array(IES_NH * IES_NV);
  for (let h = 0; h < IES_NH; h++) for (let v = 0; v < IES_NV; v++) t[h * IES_NV + v] = sampleParsed(ies, (v / (IES_NV - 1)) * 180, (h / IES_NH) * 360);
  // normalise: ∫ I dω = 1 (numerical, fine grid with the same bilinear lookup the shader uses)
  let sum = 0;
  const NT = 180, NP = 64;
  for (let a = 0; a < NT; a++) {
    const th = ((a + 0.5) / NT) * Math.PI, w = Math.sin(th) * (Math.PI / NT) * ((2 * Math.PI) / NP);
    for (let b = 0; b < NP; b++) sum += lookup(t, th, ((b + 0.5) / NP) * 2 * Math.PI) * w;
  }
  if (sum > 0) for (let j = 0; j < t.length; j++) t[j] /= sum;
  return t;
}

/** Same bilinear lookup as ies_eval() in lights.wgsl (θ, φ in radians). */
export function lookup(t, th, ph) {
  const x = Math.min(Math.max(th / Math.PI, 0), 1) * (IES_NV - 1);
  const v0 = Math.min(Math.floor(x), IES_NV - 2), fv = x - v0;
  const y = ((((ph / (2 * Math.PI)) % 1) + 1) % 1) * IES_NH;
  const h0 = Math.floor(y) % IES_NH, h1 = (h0 + 1) % IES_NH, fh = y - Math.floor(y);
  const row = (h) => t[h * IES_NV + v0] * (1 - fv) + t[h * IES_NV + v0 + 1] * fv;
  return row(h0) * (1 - fh) + row(h1) * fh;
}

// ---------------------------------------------------------------- built-in profiles (our own shapes)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Writes an LM-63-2002 file from an intensity function f(θ°, φ°) → cd. */
export function generateIES(name, lumens, f, { horizontal = [0], vertical = 91 } = {}) {
  const V = Array.from({ length: vertical }, (_, i) => +((i * 180) / (vertical - 1)).toFixed(2));
  const rows = horizontal.map((h) => V.map((v) => f(v, h).toFixed(2)).join(' '));
  return ['IESNA:LM-63-2002', `[TEST] PROFIN built-in`, `[MANUFAC] PROFIN`, `[LUMINAIRE] ${name}`, 'TILT=NONE',
    `1 ${lumens} 1 ${V.length} ${horizontal.length} 1 2 0.07 0.07 0`, '1.0 1.0 10',
    V.join(' '), horizontal.join(' '), ...rows].join('\n');
}
// beam shapes: cos^m with the half-maximum at the beam half-angle, cut off by the recess
const beam = (half, cutoff) => { const m = Math.log(0.5) / Math.log(Math.cos(half * DEG)); return (th) => (th >= 90 ? 0 : Math.pow(Math.cos(th * DEG), m) * (1 - smooth(cutoff - 8, cutoff, th))); };
const narrow = beam(13, 38), medium = beam(22, 50), wide = beam(34, 68);
export const BUILTIN_IES = {
  narrow: { label: 'Narrow spot (25°)', text: generateIES('Downlight narrow 25', 500, (th) => 1200 * narrow(th)) },
  medium: { label: 'Downlight (45°)', text: generateIES('Downlight medium 45', 550, (th) => 600 * medium(th)) },
  wide: { label: 'Wide flood (70°)', text: generateIES('Downlight wide 70', 600, (th) => 320 * wide(th)) },
  // asymmetric: throws most light towards φ = 0 at 20–50° off the axis (the wall), little backwards
  wallwash: {
    label: 'Wall-washer', text: generateIES('Wall washer', 600, (th, ph) => {
      if (th >= 88) return 0;
      const towards = 0.5 + 0.5 * Math.cos(ph * DEG); // 1 towards the wall, 0 away
      const lobe = Math.exp(-(((th - 35) / 18) ** 2));
      return 120 * Math.pow(Math.cos(th * DEG), 2) + 420 * lobe * towards * towards;
    }, { horizontal: [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180] }),
  },
  // pendant with a diffuser: mostly downwards, a soft side glow and ~10 % up-light
  pendant: { label: 'Pendant diffuse', text: generateIES('Pendant diffuse', 800, (th) => 30 + 90 * Math.max(0, Math.cos(th * DEG)) ** 1.5 + 12 * Math.max(0, -Math.cos(th * DEG))) },
};

const cache = new Map();
/** Resampled table for a built-in key or an IES text (cached); null when unknown or invalid. */
export function iesTable(keyOrText) {
  if (!keyOrText) return null;
  if (cache.has(keyOrText)) return cache.get(keyOrText);
  let t = null;
  try { t = resampleIES(parseIES(BUILTIN_IES[keyOrText]?.text || keyOrText)); } catch (e) { console.warn('PROFIN Render: IES profile ignored:', e.message); }
  cache.set(keyOrText, t);
  return t;
}
