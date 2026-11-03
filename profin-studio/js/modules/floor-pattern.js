// Parametric floor patterns — pure maths, no DOM, no three.js (unit-testable in Node).
//
//   pieceAt(spec, X, Y)      which plank/tile covers a point of the pattern plane (mm)
//   shade(img, X, Y)         colour of that point (wood grain / stone, joints)
//   period(spec)             size of one seamless texture tile [Px, Py] in mm
//   uvMatrix(...)            texture matrix that pins the tile to the room for one floor box
//   layoutStats(...)         full / cut pieces, waste, boxes, cut list (enumerates real pieces)
//   polygon helpers          area, point-in-polygon, clipping, inset, rectangle decomposition
//
// Pattern frame: X runs along the planks of a straight floor (and along the spine of herringbone
// and chevron), Y across. The pattern is rotated by spec.rot (+ the pattern's own base angle)
// about the origin point, which is the room's bounding-box corner (or centre) plus spec.ox/oy.

const SQ2 = Math.SQRT2;
const mod = (a, b) => ((a % b) + b) % b;

export const PATTERNS = {
  straight: { label: 'Planks · random joints', kind: 'rows', stagger: 'random', cols: 3, rows: 7 },
  stagger50: { label: 'Planks · ½ offset', kind: 'rows', stagger: 1 / 2, cols: 3, rows: 4 },
  stagger33: { label: 'Planks · ⅓ offset', kind: 'rows', stagger: 1 / 3, cols: 3, rows: 6 },
  stack: { label: 'Planks · aligned', kind: 'rows', stagger: 0, cols: 3, rows: 4 },
  grid: { label: 'Tiles · grid', kind: 'rows', stagger: 0, cols: 4, rows: 4, tile: true },
  brick: { label: 'Tiles · brick bond', kind: 'rows', stagger: 1 / 2, cols: 4, rows: 4, tile: true },
  diagonal: { label: 'Tiles · diagonal 45°', kind: 'rows', stagger: 0, cols: 4, rows: 4, tile: true, base: 45 },
  herringbone: { label: 'Herringbone', kind: 'herring', strips: 1 },
  double: { label: 'Double herringbone', kind: 'herring', strips: 2 },
  chevron: { label: 'Chevron', kind: 'chevron' },
  versailles: { label: 'Versailles panels', kind: 'versailles', tile: true },
  stagger25: { label: 'Planks · ¼ offset', kind: 'rows', stagger: 1 / 4, cols: 3, rows: 4 },
  bookmatch: { label: 'Planks · book-matched', kind: 'rows', stagger: 0, cols: 2, rows: 4, book: true },
  ashlar: { label: 'Tiles · ⅓ offset (ashlar)', kind: 'rows', stagger: 1 / 3, cols: 3, rows: 3, tile: true },
  diag30: { label: 'Tiles · diagonal 30°', kind: 'rows', stagger: 0, cols: 4, rows: 4, tile: true, base: 30 },
  diag60: { label: 'Tiles · diagonal 60°', kind: 'rows', stagger: 0, cols: 4, rows: 4, tile: true, base: 60 },
  checker: { label: 'Tiles · checkerboard', kind: 'rows', stagger: 0, cols: 2, rows: 2, tile: true, checker: true },
  mosaic: { label: 'Mosaic grid', kind: 'rows', stagger: 0, cols: 8, rows: 8, tile: true },
  random: { label: 'Tiles · random', kind: 'rows', stagger: 'random', cols: 3, rows: 7, tile: true, vary: true },
  quarter: { label: 'Squares · quarter turn', kind: 'quarter', tile: true },
  hexagon: { label: 'Hexagons', kind: 'hex', tile: true },
  modular: { label: 'Modular (4 sizes)', kind: 'modular', tile: true },
  basket: { label: 'Basket weave', kind: 'basket' },
  windmill: { label: 'Windmill / pinwheel', kind: 'windmill', tile: true },
};
/** Pattern names of the previous floor tool → PROFIN pattern (+ fixed chevron angle). */
export const PATTERN_ALIASES = {
  stagger_50: 'stagger50', stagger_33: 'stagger33', stagger_25: 'stagger25', running_bond: 'brick', random_stagger: 'straight',
  diagonal_45: 'diagonal', diagonal_30: 'diag30', diagonal_60: 'diag60', diamond: 'diagonal', checkerboard: 'checker', quarter_turn: 'quarter', european_fan: 'quarter',
  double_herringbone: 'double', chevron_30: ['chevron', 30], chevron_45: ['chevron', 45], chevron_60: ['chevron', 60], mosaic_grid: 'mosaic', basket_weave: 'basket', pinwheel: 'windmill',
};

/** Typical waste allowance per pattern (%), used when the layout cannot be evaluated. */
export const TYPICAL_WASTE = { straight: 7, stagger50: 8, stagger33: 7, stack: 6, grid: 6, brick: 8, diagonal: 14, herringbone: 12, double: 12, chevron: 15, versailles: 10,
  stagger25: 7, bookmatch: 6, ashlar: 8, diag30: 13, diag60: 13, checker: 6, mosaic: 5, random: 8, quarter: 6, hexagon: 12, modular: 9, basket: 8, windmill: 9 };

export function normSpec(s = {}) {
  const al = PATTERN_ALIASES[s.pattern];
  if (al) s = Array.isArray(al) ? { ...s, pattern: al[0], angle: al[1] } : { ...s, pattern: al };
  const P = PATTERNS[s.pattern] ? s.pattern : 'straight';
  const tile = PATTERNS[P].tile;
  const L = Math.max(20, Number(s.L) || (tile ? 600 : 1200));
  const W = Math.max(10, Math.min(L, Number(s.W) || (tile ? 600 : 190)));
  return { ...s, pattern: P, L, W: P === 'versailles' ? Math.max(20, Math.min(W, L / 6)) : W, g: Math.max(0, Number(s.g ?? s.joint) || 0), angle: Math.max(20, Math.min(70, Number(s.angle) || 45)) };
}

// ---------------------------------------------------------------- hashing & noise
function hash2(i, j, s = 0) {
  let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise, non-periodic, in arbitrary units. */
function vnoise(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ---------------------------------------------------------------- pieces
/** Size of one seamless tile of the pattern, in mm (pattern frame). */
export function period(spec) {
  const s = normSpec(spec), P = PATTERNS[s.pattern];
  if (P.kind === 'rows') return [P.cols * (s.L + s.g), P.rows * (s.W + s.g)];
  if (P.kind === 'herring') { const We = P.strips * (s.W + s.g), Le = s.L + s.g; return [4 * We * SQ2, 2 * Le * SQ2]; }
  if (P.kind === 'chevron') { const { cw, h } = chevronCell(s); return [4 * h, 4 * cw]; }
  if (P.kind === 'hex') { const R = hexR(s); return [6 * R, 2 * Math.sqrt(3) * R]; }
  if (P.kind === 'modular' || P.kind === 'windmill') return blockSize(s, P.kind).map((v) => 2 * v);
  return [2 * (s.L + s.g), 2 * (s.L + s.g)];
}
/** Hexagon cell: circumradius including half a joint (flat top; L = width across the corners). */
const hexR = (s) => (Math.sqrt(3) * (s.L / 2) + s.g) / Math.sqrt(3);
const blockSize = (s, kind) => (kind === 'modular' ? [1.5 * s.L + 2 * s.g, 1.5 * s.W + 2 * s.g] : [s.L + s.W + 2 * s.g, s.L + s.W + 2 * s.g]);
const basketN = (s) => Math.max(2, Math.round((s.L + s.g) / (s.W + s.g)));
/** Nominal area of one piece (mm², without joints). */
export function pieceArea(spec) {
  const s = normSpec(spec), P = PATTERNS[s.pattern];
  if (P.kind === 'versailles' || P.kind === 'quarter') return s.L * s.L;
  if (P.kind === 'hex') return ((3 * Math.sqrt(3)) / 2) * (s.L / 2) ** 2;
  if (P.kind === 'modular') return (s.L * s.W * 2.25) / 4;
  if (P.kind === 'basket') return s.L * ((s.L + s.g) / basketN(s) - s.g);
  if (P.kind === 'windmill') return (4 * s.L * s.W + Math.max(0, s.L - s.W - s.g) ** 2) / 5;
  return s.L * s.W;
}
/** Cells [x0, y0, x1, y1, vertical] (joints included) of one modular / windmill block. */
function blockRects(s, kind) {
  const g = s.g;
  if (kind === 'modular') { const w = s.L, h = s.W; return [[0, 0, w + g, h + g, 0], [w + g, 0, 1.5 * w + 2 * g, h + g, 1], [0, h + g, w + g, 1.5 * h + 2 * g, 0], [w + g, h + g, 1.5 * w + 2 * g, 1.5 * h + 2 * g, 0]]; }
  const Lp = s.L + g, Wp = s.W + g, S = Lp + Wp;
  return [[0, 0, Lp, Wp, 0], [Lp, 0, S, Lp, 1], [Wp, Lp, S, S, 0], [0, Wp, Wp, S, 1], ...(Lp - Wp > g + 1 ? [[Wp, Wp, Lp, Lp, 0]] : [])];
}
export const baseAngle = (spec) => PATTERNS[normSpec(spec).pattern].base || 0;

function rowOffset(P, r) {
  if (P.stagger === 'random') return [0, 0.62, 0.27, 0.81, 0.43, 0.12, 0.7][mod(r, 7)];
  return mod(r * P.stagger, 1);
}
function chevronCell(s) {
  const a = (s.angle * Math.PI) / 180;
  return { a, cw: s.L * Math.cos(a) + s.g, h: (s.W + s.g) / Math.cos(a) };
}

/**
 * Piece covering pattern point (X, Y): { id, a (along the piece), b (across), d (mm from the
 * piece edge; negative inside a joint), len, wid }.
 */
export function pieceAt(spec, X, Y) {
  const s = spec._n ? spec : normSpec(spec), P = PATTERNS[s.pattern], g = s.g, h2 = g / 2;
  if (P.kind === 'rows') {
    const pX = s.L + g, pY = s.W + g;
    const r = Math.floor(Y / pY), yIn = Y - r * pY;
    const xs = X + rowOffset(P, r) * pX, c = Math.floor(xs / pX), xIn = xs - c * pX;
    const d = Math.min(xIn - h2, pX - h2 - xIn, yIn - h2, pY - h2 - yIn);
    if (P.book) { const odd = mod(c, 2); return { id: mod(r, P.rows) * 64 + mod(c - odd, P.cols), a: odd ? s.L - (xIn - h2) : xIn - h2, b: yIn - h2, d, len: s.L, wid: s.W }; }
    return { id: mod(r, P.rows) * 64 + mod(c, P.cols), a: xIn - h2, b: yIn - h2, d, len: s.L, wid: s.W, par: mod(r + c, 2) };
  }
  if (P.kind === 'quarter' || P.kind === 'basket') {
    const B = s.L + g, ci = Math.floor(X / B), cj = Math.floor(Y / B), u = X - ci * B, v = Y - cj * B, turn = mod(ci + cj, 2);
    if (P.kind === 'quarter') return { id: mod(ci, 2) * 2 + mod(cj, 2), a: turn ? v - h2 : u - h2, b: turn ? u - h2 : v - h2, d: Math.min(u - h2, B - h2 - u, v - h2, B - h2 - v), len: s.L, wid: s.L };
    const n = basketN(s), pw = B / n, along = turn ? v : u, across = turn ? u : v, k = Math.min(n - 1, Math.floor(across / pw)), aIn = across - k * pw;
    return { id: (mod(ci, 2) * 2 + mod(cj, 2)) * 8 + k, a: along - h2, b: aIn - h2, d: Math.min(along - h2, B - h2 - along, aIn - h2, pw - h2 - aIn), len: s.L, wid: pw - g };
  }
  if (P.kind === 'hex') {
    const R = hexR(s), cx = 1.5 * R, cy = Math.sqrt(3) * R, ri = (Math.sqrt(3) / 2) * R, i0 = Math.floor(X / cx);
    let best = null;
    for (let i = i0 - 1; i <= i0 + 2; i++) {
      const off = mod(i, 2) ? cy / 2 : 0, j0 = Math.floor((Y - off) / cy);
      for (let j = j0 - 1; j <= j0 + 2; j++) {
        const px = X - i * cx, py = Y - off - j * cy;
        const m = Math.max(Math.abs(py), Math.abs(px * 0.8660254 + py * 0.5), Math.abs(px * 0.8660254 - py * 0.5));
        if (!best || m < best.m) best = { m, i, j, px, py };
      }
    }
    return { id: mod(best.i, 4) * 8 + mod(best.j, 2), a: best.px + R, b: best.py + ri, d: ri - h2 - best.m, len: s.L, wid: s.L };
  }
  if (P.kind === 'modular' || P.kind === 'windmill') {
    const [Px, Py] = blockSize(s, P.kind), ci = Math.floor(X / Px), cj = Math.floor(Y / Py), u = X - ci * Px, v = Y - cj * Py;
    const rs = blockRects(s, P.kind), k = Math.max(0, rs.findIndex((q) => u >= q[0] && u < q[2] && v >= q[1] && v < q[3])), q = rs[k];
    const a0 = u - q[0] - h2, b0 = v - q[1] - h2, d = Math.min(u - q[0] - h2, q[2] - h2 - u, v - q[1] - h2, q[3] - h2 - v);
    return { id: (mod(ci, 2) * 2 + mod(cj, 2)) * 8 + k, a: q[4] ? b0 : a0, b: q[4] ? a0 : b0, d, len: s.L, wid: s.W };
  }
  if (P.kind === 'herring') {
    const n = P.strips, pw = s.W + g, We = n * pw, Le = s.L + g;
    const px = (X - Y) / SQ2, py = (X + Y) / SQ2; // pattern frame → plank frame (45°)
    const al = (px + py) / (2 * We), be = (px - py) / (2 * Le);
    const i0 = Math.floor(al), j0 = Math.floor(be), K = Math.ceil(1 + Le / (2 * We)) + 1;
    for (let di = -K; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const i = i0 + di, j = j0 + dj;
      const x0 = i * We + j * Le, y0 = i * We - j * Le;
      let along = null, across;
      if (px >= x0 && px < x0 + Le && py >= y0 && py < y0 + We) { along = px - x0; across = py - y0; }
      else if (px >= x0 && px < x0 + We && py >= y0 + We && py < y0 + We + Le) { along = py - y0 - We; across = px - x0; }
      if (along === null) continue;
      const vert = py >= y0 + We;
      const st = Math.min(n - 1, Math.floor(across / pw)), aIn = across - st * pw;
      const d = Math.min(along - h2, Le - h2 - along, aIn - h2, pw - h2 - aIn);
      return { id: (mod(i, 4) * 2 + mod(j, 2)) * 8 + (vert ? 4 : 0) + st, a: along - h2, b: aIn - h2, d, len: s.L, wid: s.W };
    }
    return { id: 0, a: 0, b: 0, d: -1, len: s.L, wid: s.W };
  }
  if (P.kind === 'chevron') {
    const { a, cw, h } = chevronCell(s);
    const Gx = Y, Gy = X; // columns run along the pattern X
    const k = Math.floor(Gx / cw), xc = (2 * Math.floor(k / 2) + 1) * cw;
    const eta = Gy - Math.tan(a) * Math.abs(Gx - xc), nn = Math.floor(eta / h), across = (eta - nn * h) * Math.cos(a);
    const xIn = Gx - k * cw, pw = s.W + g;
    const d = Math.min(xIn - h2, cw - h2 - xIn, across - h2, pw - h2 - across);
    return { id: mod(k, 4) * 8 + mod(nn, 4), a: (xIn - h2) / Math.cos(a), b: across - h2, d, len: s.L, wid: s.W };
  }
  // versailles: square panels of side L with a mitred border and an interlaced diagonal lattice
  const S = s.L, pc = S + g, b = s.W;
  const ci = Math.floor(X / pc), cj = Math.floor(Y / pc);
  const u = X - ci * pc - h2, v = Y - cj * pc - h2;
  const cid = (mod(ci, 2) * 2 + mod(cj, 2)) * 100;
  const dPanel = Math.min(u, v, S - u, S - v); // distance to the panel edge (joint outside)
  if (dPanel < 0) return { id: cid, a: 0, b: 0, d: dPanel, len: S, wid: b };
  if (dPanel < b) {
    const e = [u, v, S - u, S - v], k = e.indexOf(dPanel);
    const sorted = [...e].sort((p, q) => p - q), mitre = (sorted[1] - sorted[0]) / SQ2;
    const along = k % 2 ? u : v;
    return { id: cid + 1 + k, a: along, b: dPanel, d: Math.min(dPanel, b - dPanel, mitre), len: S, wid: b };
  }
  const S2 = S - 2 * b, uu = u - b, vv = v - b, sp = (S2 * SQ2) / 4;
  const p = (uu + vv) / SQ2, q = (uu - vv) / SQ2;
  const kp = Math.round(p / sp), kq = Math.round(q / sp), dp = Math.abs(p - kp * sp), dq = Math.abs(q - kq * sp);
  const edge = Math.min(uu, vv, S2 - uu, S2 - vv);
  const inP = dp < b / 2, inQ = dq < b / 2, pOwns = mod(kp + kq, 2) === 0; // interlacing: who runs through a crossing
  if (inP && (!inQ || pOwns)) {
    const dd = Math.min(b / 2 - dp, edge, !inQ && !pOwns ? dq - b / 2 : Infinity);
    return { id: cid + 10 + mod(kp, 8), a: q, b: dp, d: dd, len: S2, wid: b };
  }
  if (inQ) return { id: cid + 20 + mod(kq, 8), a: p, b: dq, d: Math.min(b / 2 - dq, edge, !inP && pOwns ? dp - b / 2 : Infinity), len: S2, wid: b };
  const dd = Math.min(dp - b / 2, dq - b / 2, edge);
  return { id: cid + 40 + mod(kp, 8) * 8 + mod(kq, 8), a: p, b: q, d: dd, len: sp, wid: sp };
}

// ---------------------------------------------------------------- colour
export const hexRGB = (hex) => { const h = String(hex || '#999').replace('#', ''); const v = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h.slice(0, 6), 16) || 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
/** Look of the pieces from a finish's texture type. */
export const lookOf = (tex) => (tex === 'wood' || tex === 'parquet' ? 'wood' : tex === 'marble' ? 'marble' : tex === 'granite' || tex === 'concrete' ? 'stone' : 'ceramic');

/**
 * Image description for a pattern: everything the canvas needs (no room alignment).
 * spec: pattern params; base: piece colour (#hex); look: wood|marble|stone|ceramic; joint: #hex or ''.
 */
export function imageSpec(spec, base, look) {
  const s = normSpec(spec);
  const jointHex = s.jointColor || '';
  return { pattern: s.pattern, L: s.L, W: s.W, g: s.g, angle: s.angle, base, look, joint: jointHex };
}

/** RGB (0..255) of pattern point (X, Y) for an image spec. */
export function shade(img, X, Y) {
  const s = img._n ? img : (img._n = true, Object.assign(img, normSpec(img), { _n: true }));
  const base = s._rgb || (s._rgb = hexRGB(s.base));
  const joint = s._jrgb || (s._jrgb = s.joint ? hexRGB(s.joint) : s.look === 'wood' ? base.map((c) => c * 0.42) : [Math.min(235, base[0] * 0.78 + 30), Math.min(235, base[1] * 0.78 + 30), Math.min(235, base[2] * 0.78 + 30)]);
  const pc = pieceAt(s, X, Y);
  const sid = pc.id * 7 + 3;
  const PK = PATTERNS[s.pattern];
  const tone = (0.88 + 0.24 * hash2(pc.id, 17, 5)) * (PK.checker && pc.par ? 0.7 : 1) * (PK.vary ? 0.85 + 0.3 * hash2(pc.id, 29, 7) : 1);
  let k;
  if (s.look === 'wood') {
    const a = pc.a, b = pc.b;
    const ring = (b / Math.max(12, pc.wid / 3.2) + 1.6 * vnoise(a / 260 + sid, b / 55, 1) + 0.25 * vnoise(a / 35, b / 9, 2)) % 1;
    const line = Math.pow(Math.abs(Math.sin(ring * Math.PI)), 6);
    const fig = vnoise(a / 700 + sid * 1.3, b / 300, 3) - 0.5;
    const fleck = vnoise(a / 6, b / 2.2, 4) > 0.86 ? 0.05 : 0;
    k = tone * (1.03 - 0.15 * line + 0.1 * fig - fleck);
  } else if (s.look === 'marble') {
    const t = vnoise(X / 420, Y / 420, 6) * 1.4 + vnoise(X / 120, Y / 120, 7) * 0.5;
    const vein = Math.abs(Math.sin((X / 900 + Y / 1300 + t * 1.9) * Math.PI));
    k = (0.97 + 0.06 * hash2(pc.id, 3, 9)) * (1 - 0.38 * Math.pow(1 - vein, 16) - 0.05 * t);
  } else if (s.look === 'stone') {
    k = (0.93 + 0.12 * hash2(pc.id, 5, 2)) * (0.9 + 0.16 * vnoise(X / 70, Y / 70, 8) + 0.06 * vnoise(X / 9, Y / 9, 9)) - (vnoise(X / 2.5, Y / 2.5, 10) > 0.9 ? 0.12 : 0);
  } else {
    k = (0.95 + 0.08 * hash2(pc.id, 11, 1)) * (0.97 + 0.05 * vnoise(X / 120, Y / 120, 12));
  }
  // joints (anti-aliased over ~0.7 mm) and a soft micro-bevel at the piece edges
  const d = pc.d;
  if (d < -0.35) return joint;
  const bevel = s.look === 'wood' ? 1 - 0.22 * Math.max(0, 1 - d / 1.4) : 1 - 0.12 * Math.max(0, 1 - d / 1.0);
  const col = [base[0] * k * bevel, base[1] * k * bevel, base[2] * k * bevel];
  if (d < 0.35) { const f = (d + 0.35) / 0.7; return col.map((c, i) => c * f + joint[i] * (1 - f)); }
  return col;
}

/** Canvas size for one period, ~1.2 mm per pixel, at most 2048 px a side. */
export function imageSize(spec) {
  const [Px, Py] = period(spec);
  const mm = Math.max(1.0, Math.max(Px, Py) / 2048, Math.sqrt((Px * Py) / (1800 * 1800)));
  return { width: Math.max(64, Math.round(Px / mm)), height: Math.max(64, Math.round(Py / mm)), Px, Py };
}

// ---------------------------------------------------------------- texture alignment
/**
 * 3×3 texture matrix (row-major, three.js Matrix3.set order) for the top face of a floor box,
 * matching the planar UVs the viewer writes for boxes (metres from the box corner, the longer
 * side along V, plus a size-derived seed offset on U).
 * origin: pattern origin in model mm; rotDeg: total rotation; [Px, Py]: tile size in mm.
 */
export function uvMatrix(boxMin, boxSize, origin, rotDeg, [Px, Py]) {
  const [sx, sy, sz] = boxSize;
  const seed = ((sx * 7.13 + sy * 3.71 + sz * 1.37) % 1000) / 1000;
  // uv → model:  W = J·uv + c
  let J, c;
  if (sx > sy) { J = [[0, 1000], [1000, 0]]; c = [boxMin[0], boxMin[1] - 1000 * seed]; }
  else { J = [[1000, 0], [0, 1000]]; c = [boxMin[0] - 1000 * seed, boxMin[1]]; }
  const th = (rotDeg * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th);
  const R = [[co, si], [-si, co]]; // R(−θ)
  const D = [1 / Px, 1 / Py];
  const RJ = [[R[0][0] * J[0][0] + R[0][1] * J[1][0], R[0][0] * J[0][1] + R[0][1] * J[1][1]], [R[1][0] * J[0][0] + R[1][1] * J[1][0], R[1][0] * J[0][1] + R[1][1] * J[1][1]]];
  const dc = [c[0] - origin[0], c[1] - origin[1]];
  const T = [R[0][0] * dc[0] + R[0][1] * dc[1], R[1][0] * dc[0] + R[1][1] * dc[1]];
  return [D[0] * RJ[0][0], D[0] * RJ[0][1], D[0] * T[0], D[1] * RJ[1][0], D[1] * RJ[1][1], D[1] * T[1], 0, 0, 1];
}

/** Model point → pattern frame. */
export const toPattern = (p, origin, rotDeg) => {
  const th = (rotDeg * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th), dx = p[0] - origin[0], dy = p[1] - origin[1];
  return [co * dx + si * dy, -si * dx + co * dy];
};

// ---------------------------------------------------------------- polygons
export function polyArea(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function pointInPoly(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Sutherland–Hodgman: clip any simple polygon by a CONVEX polygon. */
export function clipConvex(subject, clip) {
  let out = subject;
  const ccw = polyArea(clip) > 0 ? clip : [...clip].reverse();
  for (let i = 0; i < ccw.length && out.length; i++) {
    const a = ccw[i], b = ccw[(i + 1) % ccw.length];
    const inside = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9;
    const cut = (p, q) => {
      const den = (b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0]);
      if (Math.abs(den) < 1e-12) return q;
      const t = ((b[0] - a[0]) * (a[1] - p[1]) - (b[1] - a[1]) * (a[0] - p[0])) / den;
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    };
    const inp = out; out = [];
    for (let k = 0; k < inp.length; k++) {
      const p = inp[k], q = inp[(k + 1) % inp.length], pi = inside(p), qi = inside(q);
      if (pi) out.push(p);
      if (pi !== qi) out.push(cut(p, q));
    }
  }
  return out;
}
/** Inward offset of a simple polygon by e mm (mitred corners). */
export function insetPoly(pts, e) {
  if (!e) return pts;
  const s = polyArea(pts) > 0 ? 1 : -1, n = pts.length, lines = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / L) * s, ny = ((b[0] - a[0]) / L) * s; // inward normal
    lines.push([[a[0] + nx * e, a[1] + ny * e], [b[0] + nx * e, b[1] + ny * e]]);
  }
  return lines.map((l, i) => {
    const m = lines[(i + n - 1) % n];
    const [p1, p2] = m, [p3, p4] = l;
    const den = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
    if (Math.abs(den) < 1e-9) return p3;
    const t = ((p1[0] - p3[0]) * (p3[1] - p4[1]) - (p1[1] - p3[1]) * (p3[0] - p4[0])) / den;
    return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
  });
}
/**
 * Cover a polygon with axis-aligned rectangles [x0, y0, x1, y1]: exact for walls at right angles,
 * slanted edges are stepped every `step` mm on the outside (the steps end up under the walls).
 */
export function rectCover(pts, step = 40) {
  const xs = [...new Set(pts.map((p) => Math.round(p[0] * 10) / 10))].sort((a, b) => a - b);
  const cuts = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    if (b - a < 0.5) continue;
    const slanted = pts.some((p, k) => { const q = pts[(k + 1) % pts.length]; return Math.abs(p[0] - q[0]) > 0.5 && Math.abs(p[1] - q[1]) > 0.5 && Math.min(p[0], q[0]) < b - 0.1 && Math.max(p[0], q[0]) > a + 0.1; });
    const n = slanted ? Math.max(1, Math.ceil((b - a) / step)) : 1;
    for (let k = 0; k < n; k++) cuts.push([a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n]);
  }
  const yAt = (x) => {
    const ys = [];
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], q = pts[(k + 1) % pts.length];
      if ((p[0] <= x && q[0] > x) || (q[0] <= x && p[0] > x)) ys.push(p[1] + ((x - p[0]) * (q[1] - p[1])) / (q[0] - p[0]));
    }
    return ys.sort((u, v) => u - v);
  };
  const out = [];
  let prev = null;
  for (const [a, b] of cuts) {
    const y0 = yAt(a + 1e-3), y1 = yAt(b - 1e-3), ym = yAt((a + b) / 2);
    if (ym.length < 2 || ym.length % 2) continue;
    const iv = [];
    for (let k = 0; k < ym.length; k += 2) {
      const lo = Math.min(ym[k], y0[k] ?? ym[k], y1[k] ?? ym[k]), hi = Math.max(ym[k + 1], y0[k + 1] ?? ym[k + 1], y1[k + 1] ?? ym[k + 1]);
      iv.push([lo, hi]);
    }
    const key = iv.map((v) => v.map((x) => x.toFixed(1)).join(',')).join(';');
    if (prev && prev.key === key && Math.abs(prev.x1 - a) < 1e-6) { prev.x1 = b; for (const r of prev.rects) r[2] = b; continue; }
    const rects = iv.map(([lo, hi]) => { const r = [a, lo, b, hi]; out.push(r); return r; });
    prev = { key, x1: b, rects };
  }
  return out;
}

const segX = (a, b, c, d) => {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9;
};
/** True when no two non-adjacent edges cross (a valid outline). */
export function isSimple(pts) {
  const n = pts.length;
  if (n < 3 || Math.abs(polyArea(pts)) < 1) return false;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segX(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return false;
  }
  return true;
}
/** Ear-clipping triangulation of a simple polygon → [[a, b, c], …] (counter-clockwise). */
export function earClip(pts) {
  const P = polyArea(pts) > 0 ? pts.slice() : pts.slice().reverse(), out = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cr(a, b, p) > 1e-9 && cr(b, c, p) > 1e-9 && cr(c, a, p) > 1e-9;
  let guard = 0;
  while (P.length > 3 && guard++ < 1000) {
    let cut = false;
    for (let i = 0; i < P.length; i++) {
      const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length];
      if (cr(a, b, c) <= 1e-9 || P.some((p) => p !== a && p !== b && p !== c && inTri(p, a, b, c))) continue;
      out.push([a, b, c]); P.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (P.length === 3) out.push(P);
  return out;
}
const isConvex = (pts) => { const s = Math.sign(polyArea(pts)); return pts.every((p, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return ((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) * s >= -1e-6; }); };
/** Polygon P minus a convex polygon C → disjoint pieces (P ∩ outside edge i ∩ inside edges < i). */
export function subtractConvex(P, C) {
  const ccw = polyArea(C) > 0 ? C : [...C].reverse(), out = [];
  const xs = [...P, ...ccw].map((p) => p[0]), ys = [...P, ...ccw].map((p) => p[1]), B = 4 * (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) + 10);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  let keep = [[cx - B, cy - B], [cx + B, cy - B], [cx + B, cy + B], [cx - B, cy + B]];
  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i], b = ccw[(i + 1) % ccw.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = uy, ny = -ux; // outward normal
    const A0 = [a[0] - ux * B, a[1] - uy * B], B0 = [b[0] + ux * B, b[1] + uy * B];
    const half = (s) => [A0, B0, [B0[0] + nx * B * s, B0[1] + ny * B * s], [A0[0] + nx * B * s, A0[1] + ny * B * s]];
    const outside = clipConvex(clipConvex(P, keep), half(1));
    if (outside.length >= 3 && Math.abs(polyArea(outside)) > 0.5) out.push(outside);
    keep = clipConvex(keep, half(-1));
    if (keep.length < 3) break;
  }
  return out;
}
/** Polygon minus holes (any simple shape; concave holes are triangulated first) → pieces. */
export function polyMinus(P, holes = []) {
  let pieces = [P];
  for (const h of holes) for (const c of isConvex(h) ? [h] : earClip(h)) pieces = pieces.flatMap((q) => (clipConvex(q, c).length >= 3 ? subtractConvex(q, c) : [q]));
  return pieces;
}

// ---------------------------------------------------------------- layout statistics
/** Real pieces (pattern-frame polygons) overlapping a pattern-frame bounding box. */
export function* piecesIn(spec, mn, mx) {
  const s = normSpec(spec), P = PATTERNS[s.pattern], g = s.g;
  if (P.kind === 'rows') {
    const pX = s.L + g, pY = s.W + g;
    for (let r = Math.floor(mn[1] / pY) - 1; r <= Math.ceil(mx[1] / pY); r++) {
      const off = rowOffset(P, r) * pX;
      for (let c = Math.floor((mn[0] + off) / pX) - 1; c <= Math.ceil((mx[0] + off) / pX); c++) {
        const x0 = c * pX - off, y0 = r * pY;
        yield { poly: [[x0, y0], [x0 + pX, y0], [x0 + pX, y0 + pY], [x0, y0 + pY]], frame: [[1, 0], [0, 1]], origin: [x0, y0] };
      }
    }
    return;
  }
  if (P.kind === 'herring') {
    const n = P.strips, pw = s.W + g, We = n * pw, Le = s.L + g;
    const toQ = (x, y) => [(x + y) / SQ2, (y - x) / SQ2]; // plank frame → pattern frame
    const toF = (X, Y) => [(X - Y) / SQ2, (X + Y) / SQ2];
    const cs = [toF(mn[0], mn[1]), toF(mx[0], mn[1]), toF(mx[0], mx[1]), toF(mn[0], mx[1])];
    const al = cs.map(([x, y]) => (x + y) / (2 * We)), be = cs.map(([x, y]) => (x - y) / (2 * Le));
    const K = Math.ceil(1 + Le / (2 * We)) + 2;
    for (let i = Math.floor(Math.min(...al)) - K; i <= Math.ceil(Math.max(...al)) + 1; i++) for (let j = Math.floor(Math.min(...be)) - 2; j <= Math.ceil(Math.max(...be)) + 1; j++) {
      const x0 = i * We + j * Le, y0 = i * We - j * Le;
      for (let st = 0; st < n; st++) {
        const hy = y0 + st * pw;
        yield { poly: [[x0, hy], [x0 + Le, hy], [x0 + Le, hy + pw], [x0, hy + pw]].map(([x, y]) => toQ(x, y)), frame: [[1 / SQ2, -1 / SQ2], [1 / SQ2, 1 / SQ2]], origin: toQ(x0, hy) };
        const vx = x0 + st * pw;
        yield { poly: [[vx, y0 + We], [vx + pw, y0 + We], [vx + pw, y0 + We + Le], [vx, y0 + We + Le]].map(([x, y]) => toQ(x, y)), frame: [[1 / SQ2, 1 / SQ2], [-1 / SQ2, 1 / SQ2]], origin: toQ(vx, y0 + We) };
      }
    }
    return;
  }
  if (P.kind === 'chevron') {
    const { a, cw, h } = chevronCell(s), ta = Math.tan(a);
    // G frame: Gx = Y, Gy = X
    for (let k = Math.floor(mn[1] / cw) - 1; k <= Math.ceil(mx[1] / cw); k++) {
      const xc = (2 * Math.floor(k / 2) + 1) * cw, x0 = k * cw, x1 = x0 + cw;
      const ylo = (x) => ta * Math.abs(x - xc);
      const lo = Math.min(ylo(x0), ylo(x1));
      for (let nn = Math.floor((mn[0] - lo - cw * ta) / h) - 1; nn <= Math.ceil((mx[0] - lo) / h) + 1; nn++) {
        const G = [[x0, ylo(x0) + nn * h], [x1, ylo(x1) + nn * h], [x1, ylo(x1) + (nn + 1) * h], [x0, ylo(x0) + (nn + 1) * h]];
        const dir = Math.sign(ylo(x1) - ylo(x0)) || 1;
        yield { poly: G.map(([gx, gy]) => [gy, gx]), frame: [[dir * Math.sin(a), Math.cos(a)], [Math.cos(a), -dir * Math.sin(a)]], origin: [G[0][1], G[0][0]] };
      }
    }
    return;
  }
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], V = [[0, 1], [1, 0]], H = [[1, 0], [0, 1]];
  if (P.kind === 'quarter' || P.kind === 'basket') {
    const B = s.L + g, n = P.kind === 'basket' ? basketN(s) : 1, pw = B / n;
    for (let i = Math.floor(mn[0] / B) - 1; i <= Math.ceil(mx[0] / B); i++) for (let j = Math.floor(mn[1] / B) - 1; j <= Math.ceil(mx[1] / B); j++) {
      const x0 = i * B, y0 = j * B, turn = mod(i + j, 2);
      for (let k = 0; k < n; k++) yield turn ? { poly: rect(x0 + k * pw, y0, x0 + (k + 1) * pw, y0 + B), frame: V, origin: [x0 + k * pw, y0] } : { poly: rect(x0, y0 + k * pw, x0 + B, y0 + (k + 1) * pw), frame: H, origin: [x0, y0 + k * pw] };
    }
    return;
  }
  if (P.kind === 'hex') {
    const R = hexR(s), cx = 1.5 * R, cy = Math.sqrt(3) * R, ri = (Math.sqrt(3) / 2) * R;
    for (let i = Math.floor(mn[0] / cx) - 1; i <= Math.ceil(mx[0] / cx) + 1; i++) {
      const off = mod(i, 2) ? cy / 2 : 0;
      for (let j = Math.floor((mn[1] - off) / cy) - 1; j <= Math.ceil((mx[1] - off) / cy) + 1; j++) {
        const c = [i * cx, off + j * cy];
        yield { poly: [0, 1, 2, 3, 4, 5].map((k) => [c[0] + R * Math.cos((k * Math.PI) / 3), c[1] + R * Math.sin((k * Math.PI) / 3)]), frame: H, origin: [c[0] - R, c[1] - ri] };
      }
    }
    return;
  }
  if (P.kind === 'modular' || P.kind === 'windmill') {
    const [Bx, By] = blockSize(s, P.kind), rs = blockRects(s, P.kind);
    for (let i = Math.floor(mn[0] / Bx) - 1; i <= Math.ceil(mx[0] / Bx); i++) for (let j = Math.floor(mn[1] / By) - 1; j <= Math.ceil(mx[1] / By); j++) {
      for (const q of rs) { const x0 = i * Bx + q[0], y0 = j * By + q[1]; yield { poly: rect(x0, y0, i * Bx + q[2], j * By + q[3]), frame: q[4] ? V : H, origin: [x0, y0], area: (q[2] - q[0] - g) * (q[3] - q[1] - g) }; }
    }
    return;
  }
  const pc = s.L + g;
  for (let i = Math.floor(mn[0] / pc) - 1; i <= Math.ceil(mx[0] / pc); i++) for (let j = Math.floor(mn[1] / pc) - 1; j <= Math.ceil(mx[1] / pc); j++) {
    const x0 = i * pc, y0 = j * pc;
    yield { poly: [[x0, y0], [x0 + pc, y0], [x0 + pc, y0 + pc], [x0, y0 + pc]], frame: [[1, 0], [0, 1]], origin: [x0, y0] };
  }
}

/**
 * Quantities for a floor: room polygon (model mm), pattern spec, origin/rotation.
 * Mirrors the original costing: auto waste = (touched pieces' nominal area − net) / net, waste = max(auto, manual).
 */
export function layoutStats(roomPoly, spec, { origin, rot, expansion = 0, manualWaste = 0, perBox = 0, price = 0, priceUnit = 'm2', labour = 0, minEdge = 0, limit = 20000, holes = [] } = {}) {
  const s = normSpec(spec);
  const poly = insetPoly(roomPoly, expansion);
  const HQ = holes.filter((h) => h?.length > 2).map((h) => insetPoly(h, -expansion).map((p) => toPattern(p, origin, rot)));
  const net = Math.max(0, Math.abs(polyArea(poly)) - HQ.reduce((a, h) => a + Math.abs(polyArea(h)), 0)) / 1e6;
  const Q = poly.map((p) => toPattern(p, origin, rot));
  const mn = [Math.min(...Q.map((p) => p[0])), Math.min(...Q.map((p) => p[1]))], mx = [Math.max(...Q.map((p) => p[0])), Math.max(...Q.map((p) => p[1]))];
  const unit = pieceArea(s) / 1e6;
  let full = 0, cut = 0, touched = 0, minCut = Infinity, n = 0, proxy = false, nominalMM = 0;
  const cutList = new Map();
  for (const pc of piecesIn(s, mn, mx)) {
    if (++n > limit) { proxy = true; break; }
    const xs = pc.poly.map((p) => p[0]), ys = pc.poly.map((p) => p[1]);
    if (Math.max(...xs) < mn[0] || Math.min(...xs) > mx[0] || Math.max(...ys) < mn[1] || Math.min(...ys) > mx[1]) continue;
    const inter = clipConvex(Q, pc.poly);
    if (inter.length < 3) continue;
    const a = Math.abs(polyArea(inter)) - HQ.reduce((t, h) => { const c = clipConvex(h, pc.poly); return t + (c.length > 2 ? Math.abs(polyArea(c)) : 0); }, 0), ca = Math.abs(polyArea(pc.poly));
    if (a < 1) continue;
    touched++;
    nominalMM += pc.area ?? unit * 1e6;
    if (a / ca >= 0.9995) { full++; continue; }
    cut++;
    // size of the cut piece in the piece's own frame
    const [fu, fv] = pc.frame;
    const us = inter.map((p) => (p[0] - pc.origin[0]) * fu[0] + (p[1] - pc.origin[1]) * fu[1]), vs = inter.map((p) => (p[0] - pc.origin[0]) * fv[0] + (p[1] - pc.origin[1]) * fv[1]);
    const du = Math.round(Math.max(...us) - Math.min(...us)), dv = Math.round(Math.max(...vs) - Math.min(...vs));
    minCut = Math.min(minCut, du, dv);
    const key = `${Math.max(du, dv)} × ${Math.min(du, dv)}`;
    cutList.set(key, (cutList.get(key) || 0) + 1);
  }
  const nominal = nominalMM / 1e6;
  const autoWaste = proxy || !net ? 0 : Math.max(((nominal - net) / net) * 100, 0);
  const waste = Math.max(proxy ? TYPICAL_WASTE[s.pattern] : autoWaste, manualWaste || 0);
  const required = net * (1 + waste / 100);
  const boxes = perBox > 0 ? Math.ceil(required / perBox - 1e-9) : 0;
  const purchased = boxes > 0 ? boxes * perBox : required;
  const material = priceUnit === 'box' ? boxes * price : priceUnit === 'piece' ? Math.ceil(purchased / unit) * price : purchased * price;
  const lab = net * labour;
  return {
    net, nominal, full, cut, touched, autoWaste, waste, required, boxes, purchased, unit, proxy,
    pieces: Math.ceil(required / unit), material, labour: lab, total: material + lab,
    minCut: minCut === Infinity ? null : minCut, minEdgeWarn: minEdge > 0 && minCut < minEdge,
    cutList: [...cutList.entries()].sort((a, b) => b[1] - a[1]),
  };
}

/** Five start offsets, ranked by waste then by the largest smallest cut (top three). */
export function optimizeStart(roomPoly, spec, opts) {
  const s = normSpec(spec);
  const W = s.L + s.g, H = PATTERNS[s.pattern].kind === 'versailles' ? W : s.W + s.g;
  const base = [opts.ox || 0, opts.oy || 0];
  const cands = [[0, 0], [W / 2, H / 2], [W / 4, H / 4], [W / 2, 0], [0, H / 2]].map(([dx, dy]) => [Math.round(base[0] + dx), Math.round(base[1] + dy)]);
  return cands.map(([ox, oy]) => {
    const st = layoutStats(roomPoly, s, { ...opts, origin: opts.originFor(ox, oy), limit: 6000 });
    return { ox, oy, waste: st.autoWaste, minCut: st.minCut ?? 0, cut: st.cut };
  }).sort((a, b) => a.waste - b.waste || b.minCut - a.minCut).slice(0, 3);
}
