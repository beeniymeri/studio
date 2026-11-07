// PROFIN Render — display "look": colour temperature, white balance, LightMix moods and look presets.
// Pure functions and tables (no DOM, no GPU), shared by the engine host, RenderStudio and the render panel.
//
// Colour science (all public, textbook formulas):
//   Planckian locus in CIE xy — cubic-spline fit of Kim et al. (2002), 1667–25000 K.
//   Chromatic adaptation — von Kries scaling in the CAT02 cone space (CIECAM02).
//   sRGB / XYZ — IEC 61966-2-1 primaries, D65 white.

const M_RGB2XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]];
const M_XYZ2RGB = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];
const CAT02 = [[0.7328, 0.4296, -0.1624], [-0.7036, 1.6975, 0.0061], [0.003, 0.0136, 0.9834]];

const mul = (A, B) => A.map((r) => B[0].map((_, j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const mulv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}
const CAT02_INV = inv3(CAT02);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** CIE xy chromaticity of a black body at T kelvin (Kim et al. 2002 fit). */
export function kelvinToXY(T) {
  T = Math.min(25000, Math.max(1667, T));
  const t = 1e3 / T, t2 = t * t, t3 = t2 * t;
  const x = T <= 4000 ? -0.2661239 * t3 - 0.2343589 * t2 + 0.8776956 * t + 0.17991 : -3.0258469 * t3 + 2.1070379 * t2 + 0.2226347 * t + 0.24039;
  const x2 = x * x, x3 = x2 * x;
  const y = T <= 2222 ? -1.1063814 * x3 - 1.3481102 * x2 + 2.18555832 * x - 0.20219683
    : T <= 4000 ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867
      : 3.081758 * x3 - 5.8733867 * x2 + 3.75112997 * x - 0.37001483;
  return [x, y];
}
const xyToXYZ = ([x, y]) => [x / y, 1, (1 - x - y) / y];
const RGB_6500 = mulv(M_XYZ2RGB, xyToXYZ(kelvinToXY(6500)));

/** Linear sRGB colour of a black body at T, normalised so 6500 K is white [1, 1, 1] and luminance is 1. */
export function kelvinRGB(T) {
  const c = mulv(M_XYZ2RGB, xyToXYZ(kelvinToXY(T))).map((v, i) => Math.max(0, v / RGB_6500[i]));
  const l = lum(c) || 1;
  return c.map((v) => v / l);
}

/**
 * White-balance matrix (3 rows, linear sRGB → linear sRGB): light of colour temperature T appears neutral.
 * T = 6500 → identity. Lower T (tungsten) makes the image cooler, higher T warmer — like a camera's WB setting.
 */
export function whiteBalanceMatrix(T) {
  if (!T || Math.abs(T - 6500) < 1) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const src = mulv(CAT02, mulv(M_RGB2XYZ, kelvinRGB(T)));
  const dst = mulv(CAT02, mulv(M_RGB2XYZ, [1, 1, 1]));
  const D = [[dst[0] / src[0], 0, 0], [0, dst[1] / src[1], 0], [0, 0, dst[2] / src[2]]];
  const M = mul(M_XYZ2RGB, mul(CAT02_INV, mul(D, mul(CAT02, M_RGB2XYZ))));
  // keep the brightness of a neutral grey under the source light
  const g = lum(mulv(M, kelvinRGB(T)));
  return M.map((r) => r.map((v) => v / g));
}

export function hexToRGB(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [1, 1, 1];
  const n = parseInt(m[1], 16);
  // sRGB-encoded picker colour → linear
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}

// ---------------------------------------------------------------- LightMix
/** Display names of the LightMix groups (docs/PROFIN_RENDER.md). */
export const GROUP_NAMES = ['Sky', 'Sun', 'Ceiling lights', 'LED strips', 'Pendants & lamps', 'Appliances & screens', 'Other', 'Other'];
export const GROUP_ICONS = ['☁', '☀', '◎', '▬', '💡', '▣', '✦', '✦'];

export const defaultMixEntry = () => ({ on: true, intensity: 1, kelvin: 6500, color: '#ffffff' });
export const defaultMix = () => Array.from({ length: 8 }, defaultMixEntry);

/** Slider position 0…1 ↔ intensity 0…5× (log-ish; the middle is 1×). */
export const sliderToIntensity = (t) => (16 ** Math.min(1, Math.max(0, t)) - 1) / 3;
export const intensityToSlider = (i) => Math.log(3 * Math.max(0, i) + 1) / Math.log(16);

/** UI mix entries { on, intensity, kelvin, color, tint? } → engine records { on, intensity, tint }. */
export function mixToEngine(mix) {
  return mix.map((m) => {
    const e = { ...defaultMixEntry(), ...m };
    const k = kelvinRGB(e.kelvin), c = hexToRGB(e.color), cl = lum(c) || 1;
    const t = Array.isArray(e.tint) ? e.tint : [1, 1, 1]; // engine-form tint, if given, multiplies in
    return { on: e.on !== false, intensity: e.intensity, tint: k.map((v, i) => (v * c[i] * t[i]) / cl) };
  });
}

const ARTIFICIAL = [2, 3, 4, 5, 6, 7];
/** One-click moods: (mix) → new mix. */
export const MIX_MOODS = {
  reset: { label: 'Reset', apply: () => defaultMix() },
  daylight: { label: 'Daylight only', apply: (m) => m.map((e, g) => ({ ...e, on: g <= 1, intensity: 1 })) },
  evening: {
    label: 'Evening',
    apply: (m) => m.map((e, g) => (g === 0 ? { ...e, on: true, intensity: 0.06, kelvin: 9000 } : g === 1 ? { ...e, on: false } : { ...e, on: true, intensity: 1.5 })),
  },
  all: { label: 'All lights', apply: (m) => m.map((e, g) => ({ ...e, on: true, intensity: ARTIFICIAL.includes(g) ? Math.max(1.5, e.intensity) : Math.max(1, e.intensity) })) },
};

// ---------------------------------------------------------------- camera & look
export const TONEMAP_LABELS = { agx: 'AgX (natural)', aces: 'Filmic (ACES)', neutral: 'Neutral' };

export const defaultLook = () => ({
  preset: 'natural', ev: 0, autoExposure: true, kelvin: 6500, autoWB: false,
  tonemap: 'agx', contrast: 1, saturation: 1, highlights: 0, glare: 0.25, vignette: 0.25,
  grain: 0, chroma: 0, // film grain and lens fringing (lateral chromatic aberration): off unless a photo look asks
});

/** Look presets: patches over the default look. */
export const LOOKS = {
  natural: { label: 'Natural', look: {} },
  bright: { label: 'Bright & airy', look: { ev: 0.5, tonemap: 'neutral', contrast: 0.92, saturation: 0.95, highlights: 0.5, glare: 0.2, vignette: 0.1 } },
  warm: { label: 'Warm & cosy', look: { ev: 0.15, kelvin: 7600, contrast: 1.05, saturation: 1.06, glare: 0.35, vignette: 0.3 } },
  crisp: { label: 'Crisp contrast', look: { tonemap: 'aces', contrast: 1.12, saturation: 1.08, highlights: 0.3, glare: 0.15, vignette: 0.35 } },
};
export const applyLookPreset = (key) => ({ ...defaultLook(), ...(LOOKS[key]?.look || {}), preset: key });

/** Look → ProfinRenderer settings patch. */
export function lookToSettings(look) {
  const L = { ...defaultLook(), ...look };
  return {
    ev: L.ev, autoExposure: L.autoExposure, tonemap: L.tonemap, contrast: L.contrast, saturation: L.saturation,
    highlights: L.highlights, glare: L.glare, vignette: L.vignette, whiteBalance: L.autoWB ? 'auto' : L.kelvin,
    grain: L.grain || 0, chroma: L.chroma || 0,
  };
}
