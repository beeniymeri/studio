// Assembly order and exploded step drawings — pure (no three.js), shared by the shop-floor station page
// (roadmap item 16) and the assembly booklet (item 17). Parts are grouped by role in the order a cabinet is
// put together: bottom, sides, top and rails, back, shelves, drawers, fronts, then plinth and the rest.

export const STEPS = [
  { key: 'bottom', label: 'Bottom', test: /bottom|base panel|floor/i },
  { key: 'sides', label: 'Sides', test: /side|gable|divider|partition|end ?panel/i },
  { key: 'top', label: 'Top and rails', test: /^top|top$|rail|stretcher|cross|tie/i },
  { key: 'back', label: 'Back', test: /back/i },
  { key: 'shelves', label: 'Shelves', test: /shelf/i },
  { key: 'drawers', label: 'Drawer boxes', test: /drawer(?!.*front)|box/i },
  { key: 'fronts', label: 'Fronts', test: /front|door|flap/i },
  { key: 'plinth', label: 'Plinth and trims', test: /kick|plinth|skirting|trim|filler|cornice/i },
];
const OTHER = { key: 'other', label: 'Other parts' };

/** The step a part belongs to (by role, then by name). */
export function stepOf(part) {
  const role = String(part.role || ''), name = String(part.name || '');
  return STEPS.find((s) => s.test.test(role)) || STEPS.find((s) => s.test.test(name)) || OTHER;
}
const order = (k) => { const i = STEPS.findIndex((s) => s.key === k); return i < 0 ? STEPS.length : i; };

/** Parts of a unit grouped into assembly steps, in order: [{ key, label, n, parts }]. */
export function assemblySteps(parts) {
  const by = new Map();
  for (const p of parts) { const s = stepOf(p); if (!by.has(s.key)) by.set(s.key, { key: s.key, label: s.label, parts: [] }); by.get(s.key).parts.push(p); }
  return [...by.values()].sort((a, b) => order(a.key) - order(b.key)).map((s, i) => ({ ...s, n: i + 1 }));
}

/**
 * Exploded isometric drawing of a unit (SVG string). boxes: [{ code, center:[x,y,z], size:[x,y,z] }] in mm, Z up.
 * `highlight`: codes drawn strong; `faded`: codes drawn pale (already placed); the rest outlined only.
 * Boxes with an `off` ([dx, dy, dz] mm, from exploded.js's rules by role) move by it times `offScale`; the others
 * move away from the unit centre by `explode` times their offset from it. explode 0 + offScale 0 = assembled.
 */
export function explodedSVG(boxes, { highlight = [], faded = [], hidden = [], explode = 0.35, offScale = 1, w = 420, h = 320, labels = true } = {}) {
  const list = boxes.filter((b) => !hidden.includes(b.code));
  if (!list.length) return `<svg viewBox="0 0 ${w} ${h}" width="100%"></svg>`;
  const mn = [0, 1, 2].map((i) => Math.min(...list.map((b) => b.center[i] - b.size[i] / 2))), mx = [0, 1, 2].map((i) => Math.max(...list.map((b) => b.center[i] + b.size[i] / 2)));
  const c = mn.map((v, i) => (v + mx[i]) / 2);
  const ca = Math.cos(Math.PI / 6), sa = Math.sin(Math.PI / 6);
  const iso = ([x, y, z]) => [(x - y) * ca, -(z + (x + y) * sa)];
  const moved = list.map((b) => {
    const off = b.off ? b.off.map((v) => v * offScale) : b.center.map((v, i) => (v - c[i]) * explode);
    return { ...b, at: b.center.map((v, i) => v + off[i]) };
  });
  const corners = (b) => { const out = []; for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) out.push([b.at[0] + dx * b.size[0] / 2, b.at[1] + dy * b.size[1] / 2, b.at[2] + dz * b.size[2] / 2]); return out; };
  const pts = moved.flatMap((b) => corners(b).map(iso));
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const pad = 14, s = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
  const P = (p) => { const [u, v] = iso(p); return [(pad + (u - x0) * s + (w - 2 * pad - (x1 - x0) * s) / 2).toFixed(1), (pad + (v - y0) * s + (h - 2 * pad - (y1 - y0) * s) / 2).toFixed(1)]; };
  // painter's order: far boxes first (view from the front-right, above)
  moved.sort((a, b) => (a.at[0] + a.at[1] - a.at[2] * 0.01) - (b.at[0] + b.at[1] - b.at[2] * 0.01)).reverse();
  const faces = (b) => {
    const [cx, cy, cz] = b.at, [sx, sy, sz] = b.size.map((v) => v / 2);
    return [
      [[cx - sx, cy - sy, cz + sz], [cx + sx, cy - sy, cz + sz], [cx + sx, cy + sy, cz + sz], [cx - sx, cy + sy, cz + sz]], // top
      [[cx - sx, cy - sy, cz - sz], [cx + sx, cy - sy, cz - sz], [cx + sx, cy - sy, cz + sz], [cx - sx, cy - sy, cz + sz]], // front (−y)
      [[cx - sx, cy - sy, cz - sz], [cx - sx, cy + sy, cz - sz], [cx - sx, cy + sy, cz + sz], [cx - sx, cy - sy, cz + sz]], // left (−x)
    ];
  };
  const shade = ['#ffffff', '#e9edf2', '#d5dbe3'], hot = ['#ffe08a', '#ffd04d', '#f2b71f'];
  const svg = [];
  for (const b of moved) {
    const on = highlight.includes(b.code), pale = faded.includes(b.code);
    const fill = on ? hot : shade, op = pale ? 0.35 : 1, stroke = on ? '#8a5a00' : '#4a5563';
    faces(b).forEach((f, i) => svg.push(`<polygon points="${f.map((p) => P(p).join(',')).join(' ')}" fill="${fill[i]}" stroke="${stroke}" stroke-width="${on ? 1.6 : 0.8}" opacity="${op}"/>`));
    if (labels && on) { const [x, y] = P(b.at); svg.push(`<text x="${x}" y="${y}" font-size="12" font-weight="700" text-anchor="middle" fill="#5a3b00" stroke="#fff" stroke-width="3" paint-order="stroke">${String(b.code).replace(/[<&>]/g, '')}</text>`); }
  }
  return `<svg class="exploded-svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px">${svg.join('')}</svg>`;
}
