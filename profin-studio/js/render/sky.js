// PROFIN Render — physical sun and sky (our own implementation of published models).
//
// Clear sky: the analytic daylight model of Preetham, Shirley & Smits (SIGGRAPH 1999): the Perez et al. (1993)
//   all-weather luminance distribution with turbidity-dependent coefficients, plus their fits for zenith luminance
//   and zenith chromaticity (CIE xyY → linear sRGB).
// Overcast: the CIE standard overcast sky (Moon & Spencer 1942), L(θ) = Lz (1 + 2 cos θ) / 3.
// Sun: extraterrestrial illuminance attenuated by Rayleigh scattering (λ^−4.08) and aerosols (Ångström law with
//   Preetham's turbidity → β relation) along the Kasten & Young (1989) relative air mass.
// Twilight: below the horizon the sky keeps the sunset distribution, fades ~1 decade per 2.6° of depression and
//   turns blue; a faint night floor remains.
// Solar position: declination + hour angle (standard astronomical approximation, ±1°).
//
// Everything here is photometric: luminance in cd/m² (linear sRGB triples whose luminance Y is the value),
// illuminance in lux. compile-lights.js converts to render units (PHOTOMETRIC_SCALE).
// Directions are world space (Y up). Equirect maps follow the PROFIN convention: row 0 = straight up,
// u = atan2(d.z, d.x) / 2π + 0.5, v = acos(d.y) / π.

const DEG = Math.PI / 180;
export const SUN_ANGULAR_RADIUS = 0.00465; // rad (0.267°)
const SUN_E0 = 128000; // lx, extraterrestrial solar illuminance (normal incidence)

// ---------------------------------------------------------------- colour helpers
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const normLum = (c) => { const l = lum(c); return l > 0 ? c.map((v) => v / l) : [1, 1, 1]; };

/** CIE xyY → linear sRGB (D65 primaries). */
export function xyYToRGB(x, y, Y) {
  if (y <= 1e-6) return [0, 0, 0];
  const X = (x / y) * Y, Z = ((1 - x - y) / y) * Y;
  return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
}

/** Colour of a black body at `K` kelvin as linear sRGB with luminance 1 (Planckian locus fit of Kang et al. 2002). */
export function kelvinToRGB(K) {
  const T = Math.min(25000, Math.max(1667, K));
  const t = 1e3 / T, t2 = t * t, t3 = t2 * t;
  const x = T <= 4000 ? -0.2661239 * t3 - 0.2343589 * t2 + 0.8776956 * t + 0.17991 : -3.0258469 * t3 + 2.1070379 * t2 + 0.2226347 * t + 0.24039;
  const x2 = x * x, x3 = x2 * x;
  const y = T <= 2222 ? -1.1063814 * x3 - 1.3481102 * x2 + 2.18555832 * x - 0.20219683
    : T <= 4000 ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867
      : 3.081758 * x3 - 5.8733867 * x2 + 3.75112997 * x - 0.37001483;
  return normLum(xyYToRGB(x, y, 1).map((v) => Math.max(0, v)));
}

// ---------------------------------------------------------------- solar position
/**
 * Sun position for a day of the year, local solar time and latitude.
 * northAngle: direction of north in the plan, degrees clockwise from the plan's +Y (green) axis.
 * Returns { az, el } in degrees in the viewer's convention (az 0° = plan +X, 90° = plan +Y; el above horizon).
 */
export function sunPosition({ dayOfYear = 172, hour = 12, latitude = 42, northAngle = 0 } = {}) {
  const phi = latitude * DEG;
  const decl = 23.44 * DEG * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const H = (hour - 12) * 15 * DEG;
  const up = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const east = -Math.cos(decl) * Math.sin(H);
  const north = Math.sin(decl) * Math.cos(phi) - Math.cos(decl) * Math.sin(phi) * Math.cos(H);
  const A = Math.atan2(east, north) / DEG; // compass azimuth, clockwise from north
  let az = 90 - (A + northAngle);
  az = ((az % 360) + 360) % 360;
  return { az, el: Math.asin(Math.max(-1, Math.min(1, up))) / DEG };
}
/** Day of the year (1–365) of month (1–12) and day (1–31). */
export const dayOfYear = (month, day = 21) => Math.round([0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][(month - 1) % 12] + day);

// ---------------------------------------------------------------- Preetham clear sky
const perez = (cosT, gamma, cg, c) => (1 + c[0] * Math.exp(c[1] / cosT)) * (1 + c[2] * Math.exp(c[3] * gamma) + c[4] * cg * cg);

function preethamCoefficients(T) {
  return {
    Y: [0.1787 * T - 1.463, -0.3554 * T + 0.4275, -0.0227 * T + 5.3251, 0.1206 * T - 2.5771, -0.067 * T + 0.3703],
    x: [-0.0193 * T - 0.2592, -0.0665 * T + 0.0008, -0.0004 * T + 0.2125, -0.0641 * T - 0.8989, -0.0033 * T + 0.0452],
    y: [-0.0167 * T - 0.2608, -0.095 * T + 0.0092, -0.0079 * T + 0.2102, -0.0441 * T - 1.6537, -0.0109 * T + 0.0529],
  };
}
function zenith(T, ts) {
  const chi = (4 / 9 - T / 120) * (Math.PI - 2 * ts);
  const Yz = Math.max(0.02, (4.0453 * T - 4.971) * Math.tan(chi) - 0.2155 * T + 2.4192) * 1000; // cd/m²
  const t2 = ts * ts, t3 = t2 * ts, T2 = T * T;
  const xz = T2 * (0.00166 * t3 - 0.00375 * t2 + 0.00209 * ts) + T * (-0.02903 * t3 + 0.06377 * t2 - 0.03202 * ts + 0.00394) + (0.11693 * t3 - 0.21196 * t2 + 0.06052 * ts + 0.25886);
  const yz = T2 * (0.00275 * t3 - 0.0061 * t2 + 0.00317 * ts) + T * (-0.04214 * t3 + 0.0897 * t2 - 0.04153 * ts + 0.00516) + (0.15346 * t3 - 0.26756 * t2 + 0.0667 * ts + 0.26688);
  return { Yz, xz, yz };
}

/** Sun colour (luminance 1) and normal-incidence illuminance (lx) for an elevation (deg) and turbidity. */
export function sunLight(elDeg, T) {
  if (elDeg <= -SUN_ANGULAR_RADIUS / DEG) return { color: [1, 1, 1], illuminance: 0 };
  const z = Math.min(90, 90 - elDeg);
  const m = 1 / (Math.cos(z * DEG) + 0.50572 * Math.pow(96.07995 - z, -1.6364)); // Kasten–Young air mass
  const beta = Math.max(0, 0.04608 * T - 0.04586);
  const lambda = [0.61, 0.55, 0.465]; // µm, representative wavelengths of the sRGB primaries
  const white = kelvinToRGB(5800);
  const c = lambda.map((l, k) => white[k] * Math.exp(-m * (0.008735 * Math.pow(l, -4.08) + beta * Math.pow(l, -1.3))));
  const Y = lum(c);
  const horizonFade = Math.min(1, Math.max(0, (elDeg + 0.27) / 0.6)); // the disc sinks below the horizon
  return { color: normLum(c), illuminance: SUN_E0 * Y * horizonFade };
}

/**
 * Sky and sun state.
 *   sunDir    world unit vector towards the sun (Y up); its elevation may be negative (twilight / night)
 *   turbidity 1.7 (very clear) … 10 (hazy)
 *   overcast  0 (clear) … 1 (fully overcast, no sun)
 *   groundAlbedo  reflectance of the ground below the horizon
 * Returns { sun: { dir, color, illuminance, angularRadius }, radiance(dx, dy, dz) → [r, g, b] cd/m², elevation }.
 */
export function skyModel({ sunDir = [0.4, 0.7, 0.5], turbidity = 3, overcast = 0, groundAlbedo = 0.2 } = {}) {
  const T = Math.min(10, Math.max(1.7, turbidity));
  const k = Math.min(1, Math.max(0, overcast));
  const n = Math.hypot(...sunDir) || 1;
  const s = sunDir.map((v) => v / n);
  const el = Math.asin(Math.max(-1, Math.min(1, s[1]))) / DEG;
  // the clear-sky formulas are used with the sun at ≥ 1.5° (they break down lower); twilight scales them
  const elC = Math.max(1.5, el);
  const ts = (90 - elC) * DEG;
  const sh = Math.hypot(s[0], s[2]) || 1;
  const sc = [(s[0] / sh) * Math.cos(elC * DEG), Math.sin(elC * DEG), (s[2] / sh) * Math.cos(elC * DEG)];
  const C = preethamCoefficients(T);
  const Z = zenith(T, ts);
  const fY0 = perez(1, ts, Math.cos(ts), C.Y), fx0 = perez(1, ts, Math.cos(ts), C.x), fy0 = perez(1, ts, Math.cos(ts), C.y);
  // twilight: ~1 decade per 2.6° of solar depression, bluer as the sun sinks
  // (the clear-sky fits overestimate the sky at a low sun; a smooth correction brings sunset skies to ~1 klx)
  const low = Math.min(1, 0.15 + (0.85 * Math.sin(Math.max(0, el) * DEG)) / Math.sin(15 * DEG));
  const twi = el >= 1.5 ? low : el >= 0 ? low * (1 - (1.5 - el) * 0.12) : 0.15 * 0.82 * Math.pow(10, el / 2.6);
  const blue = Math.min(1, Math.max(0, (1.5 - el) / 6));
  const tint = normLum([1 - 0.45 * blue, 1 - 0.2 * blue, 1 + 0.5 * blue]);
  const sun = sunLight(el, T);
  // overcast sky: about a third of the clear-day global illuminance, CIE distribution, neutral-cool white
  const clearGlobal = (elv) => sunLight(elv, T).illuminance * Math.max(0, Math.sin(elv * DEG)) + 15000 * Math.pow(Math.max(0, Math.sin(elv * DEG)), 0.6);
  const Eov = el > 0 ? 0.3 * clearGlobal(el) + 300 * Math.min(1, el / 3) : 300 * twi;
  const Lz = (9 * Eov) / (7 * Math.PI);
  const ovColor = normLum([0.97, 1.0, 1.06]);
  const night = [0.0006, 0.0009, 0.002]; // cd/m², moonless sky floor (dark blue)

  const clearSky = (dx, dy, dz) => {
    const cosT = Math.max(0.02, dy);
    const cg = Math.max(-1, Math.min(1, dx * sc[0] + dy * sc[1] + dz * sc[2]));
    const g = Math.acos(cg);
    const Y = (Z.Yz * perez(cosT, g, cg, C.Y)) / fY0;
    const x = (Z.xz * perez(cosT, g, cg, C.x)) / fx0;
    const y = (Z.yz * perez(cosT, g, cg, C.y)) / fy0;
    return xyYToRGB(x, y, Math.max(0, Y)).map((v, i) => Math.max(0, v) * twi * tint[i]);
  };
  const skyAbove = (dx, dy, dz) => {
    const c = k < 1 ? clearSky(dx, dy, dz) : [0, 0, 0];
    const ov = (Lz * (1 + 2 * Math.max(0, dy))) / 3;
    return c.map((v, i) => (1 - k) * v + k * ov * ovColor[i] * (el > 1.5 ? 1 : tint[i]) + night[i]);
  };

  // horizontal illuminance of the sky (numerical, coarse) → ground radiance (Lambertian, albedo)
  let Esky = 0;
  const NT = 24, NP = 48;
  for (let i = 0; i < NT; i++) {
    const th = ((i + 0.5) / NT) * (Math.PI / 2), st = Math.sin(th), ct = Math.cos(th);
    for (let j = 0; j < NP; j++) {
      const ph = ((j + 0.5) / NP) * 2 * Math.PI;
      Esky += lum(skyAbove(st * Math.cos(ph), ct, st * Math.sin(ph))) * ct * st;
    }
  }
  Esky *= (Math.PI / 2 / NT) * ((2 * Math.PI) / NP);
  const sunScale = Math.pow(1 - k, 1.5);
  const Esun = sun.illuminance * sunScale;
  const Eh = Esky + Esun * Math.max(0, s[1]);
  const groundTint = normLum([0.95, 0.9, 0.8]);
  const ground = groundTint.map((v) => (v * groundAlbedo * Eh) / Math.PI);

  const radiance = (dx, dy, dz) => {
    if (dy >= 0) return skyAbove(dx, dy, dz);
    const h = skyAbove(dx, 0, dz);
    const t = Math.min(1, -dy / 0.03); // ~2° soft horizon
    return h.map((v, i) => v * (1 - t) + ground[i] * t);
  };
  return {
    sun: { dir: s, color: sun.color, illuminance: Esun, angularRadius: SUN_ANGULAR_RADIUS },
    radiance, elevation: el, skyIlluminance: Esky, globalIlluminance: Eh,
  };
}

/** Equirect map of a skyModel: { width, height, data: Float32Array RGB (cd/m²), average } (sinθ-weighted mean luminance). */
export function renderSkyMap(model, width = 512, height = 256) {
  const data = new Float32Array(width * height * 3);
  let sum = 0, wsum = 0;
  for (let y = 0; y < height; y++) {
    const th = ((y + 0.5) / height) * Math.PI, st = Math.sin(th), ct = Math.cos(th);
    for (let x = 0; x < width; x++) {
      const ph = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      const c = model.radiance(st * Math.cos(ph), ct, st * Math.sin(ph));
      const i = (y * width + x) * 3;
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2];
      sum += lum(c) * st; wsum += st;
    }
  }
  return { width, height, data, average: wsum ? sum / wsum : 0 };
}
