// Boards → curved board: select free boards that stand along an arc (e.g. slats or segments drawn
// with the Board tool) and turn them into one parametric curved board ('arcBoard' unit: radius,
// thickness, height, start / end angle). Detection: vertical boards of the same thickness and
// height, standing at the same level, whose centres lie on one circle (least-squares fit, within
// max(3 mm, 1.5 % R)) and whose faces are tangent to it (±12°). The cut list lists the curved
// board with its radius and developed length.

import { register } from '../core/registry.js';
import { defaultSpec } from '../core/cabinet.js';

const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- curved board unit
function buildArc(S, kit) {
  const R = Math.max(20, S.radius), t = Math.max(3, S.t), H = Math.max(10, S.h), z0 = S.plinth || 0;
  const a0 = S.a0, a1 = S.a1 > a0 ? S.a1 : a0 + 1, span = a1 - a0, n = clamp(Math.round(S.seg || Math.ceil(span / 4)), 3, 120);
  const ra = R - t / 2, rb = R + t / 2, d = span / n, half = (d * DEG) / 2, len = 2 * rb * Math.tan(half) + 0.4, mat = S.mat?.body || 'C-WHITE', prims = [];
  for (let k = 0; k < n; k++) {
    const am = (a0 + (k + 0.5) * d) * DEG;
    prims.push({ t: 'box', code: `ARC-${k + 1}`, label: 'Curved board', role: 'Panel', tag: 'Cabinets', pos: [R * Math.cos(am), R * Math.sin(am), z0], rotZ: am / DEG + 90, min: [-len / 2, -(rb - ra) / 2, 0], size: [len, rb - ra, H], mat, seg: true });
  }
  const dev = (R * span * DEG);
  const parts = [{ code: 'ARC-BOARD', name: `Curved board R${Math.round(R)} · ${Math.round(span)}° · developed`, role: 'Panel', L: r1(Math.max(dev, H)), W: r1(Math.min(dev, H)), T: r1(t), qty: 1, mat, edges: { L1: S.edges?.body || '1 mm', L2: S.edges?.body || '1 mm', W1: '-', W2: '-' }, codes: ['ARC-BOARD'] }];
  return { prims, movers: [], parts, hardware: [], bbox: kit.bounds(prims), notes: [`Radius ${Math.round(R)} mm (centre line), ${Math.round(span)}°, developed ${Math.round(dev)} mm.`] };
}
register.cabinetType('arcBoard', { label: 'Curved board', floor: false, build: buildArc });
register.inspector({
  id: 'arc-board', title: 'Curved board', applies: (s) => s.type === 'arcBoard',
  html: (s, h) => `<div class="fields">${h.num(h.S('radius'), 'Radius (centre line)', s.radius, 'min="20" step="5"')}${h.num(h.S('t'), 'Thickness', s.t, 'min="3" step="1"')}
    ${h.num(h.S('h'), 'Height', s.h, 'min="10" step="10"')}${h.num(h.S('a0'), 'Start angle °', s.a0, 'step="1"')}${h.num(h.S('a1'), 'End angle °', s.a1, 'step="1"')}${h.num(h.S('seg'), 'Segments', s.seg, 'min="3" max="120"')}
    ${h.sel(h.S('mat.body'), 'Material', s.mat?.body, h.mats('Carcass', 'Fronts'))}</div><p class="hint">Angles are measured around the centre of the curve (0° = +X).</p>`,
});

// ---------------------------------------------------------------- detection (pure)
/** Plan footprint of a vertical board instance: { c:[x,y], dir:[x,y] (long axis), L, t, h, z }. */
export function boardInfo(inst, spec) {
  const { w = 600, d = 18, h = 720 } = spec, c = Math.cos(inst.rot * DEG), s = Math.sin(inst.rot * DEG);
  const loc = [w / 2, d / 2], cen = [inst.pos[0] + loc[0] * c - loc[1] * s, inst.pos[1] + loc[0] * s + loc[1] * c];
  const vertical = h > Math.min(w, d);
  const dir = w >= d ? [c, s] : [-s, c];
  return { c: cen, dir, L: Math.max(w, d), t: Math.min(w, d), h, z: inst.pos[2], vertical };
}
/** Least-squares circle through points (Kåsa). → { cx, cy, r } or null. */
export function fitCircle(pts) {
  if (pts.length < 3) return null;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  for (const [X, Y] of pts) { const x = X - mx, y = Y - my, z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; }
  const n = pts.length;
  // [sxx sxy sx; sxy syy sy; sx sy n] · [a b c] = −[sxz syz sz]
  const M = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], v = [-sxz, -syz, -sz];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M);
  if (Math.abs(D) < 1e-9 * Math.max(1, sxx * syy)) return null;
  const col = (k) => M.map((row, i) => row.map((x, j) => (j === k ? v[i] : x)));
  const a = det(col(0)) / D, b = det(col(1)) / D, c = det(col(2)) / D;
  const cx = -a / 2, cy = -b / 2, r2 = cx * cx + cy * cy - c;
  return r2 > 0 ? { cx: cx + mx, cy: cy + my, r: Math.sqrt(r2) } : null;
}
/**
 * Do these boards form an arc? boards: boardInfo[]. → { ok, reason?, spec?, pos? }.
 */
export function detectArc(boards) {
  if (boards.length < 3) return { ok: false, reason: 'Select at least three boards.' };
  if (boards.some((b) => !b.vertical)) return { ok: false, reason: 'Only standing boards can form a curved board.' };
  const t = boards[0].t, h = boards[0].h, z = boards[0].z;
  if (boards.some((b) => Math.abs(b.t - t) > 0.6)) return { ok: false, reason: 'The boards have different thicknesses.' };
  if (boards.some((b) => Math.abs(b.h - h) > 2 || Math.abs(b.z - z) > 2)) return { ok: false, reason: 'The boards have different heights or levels.' };
  const C = fitCircle(boards.map((b) => b.c));
  if (!C || C.r > 20000) return { ok: false, reason: 'The boards stand on a straight line, not on an arc.' };
  const tol = Math.max(3, C.r * 0.015), off = Math.max(...boards.map((b) => Math.abs(Math.hypot(b.c[0] - C.cx, b.c[1] - C.cy) - C.r)));
  if (off > tol) return { ok: false, reason: `The centres are not on one circle (off by ${Math.round(off)} mm).` };
  for (const b of boards) {
    const rx = (b.c[0] - C.cx) / C.r, ry = (b.c[1] - C.cy) / C.r;
    if (Math.abs(b.dir[0] * rx + b.dir[1] * ry) > Math.sin(12 * DEG)) return { ok: false, reason: 'Some boards are not tangent to the curve.' };
  }
  // angular span: the smallest arc that covers every board (+ half a board at each end)
  const ang = boards.map((b) => Math.atan2(b.c[1] - C.cy, b.c[0] - C.cx) / DEG).map((a) => ((a % 360) + 360) % 360).sort((a, b) => a - b);
  let gap = 0, gi = 0;
  for (let i = 0; i < ang.length; i++) { const g = (i + 1 < ang.length ? ang[i + 1] : ang[0] + 360) - ang[i]; if (g > gap) { gap = g; gi = i; } }
  let a0 = ang[(gi + 1) % ang.length], a1 = ang[gi];
  if (a1 < a0) a1 += 360;
  const ext = ((Math.max(...boards.map((b) => b.L)) / 2) / C.r) / DEG;
  a0 = r1(a0 - ext); a1 = r1(a1 + ext);
  if (a1 - a0 > 359) { a0 = 0; a1 = 360; }
  return { ok: true, centre: [r1(C.cx), r1(C.cy)], radius: r1(C.r), t, h, z, a0, a1, off: r1(off) };
}

// ---------------------------------------------------------------- command
function convert(app) {
  const M = app.model, sel = M.selected().map((i) => ({ i, d: M.definitions.get(i.defId) }));
  const boards = sel.filter(({ d }) => d?.kind === 'panel');
  if (boards.length < 3) return app.toast('Select three or more free boards that stand along a curve.');
  const R = detectArc(boards.map(({ i, d }) => boardInfo(i, d.spec)));
  if (!R.ok) return app.toast(`Not a curve: ${R.reason}`);
  const mat = boards[0].d.spec.mat || 'C-WHITE';
  const span = R.a1 - R.a0, seg = clamp(Math.ceil(span / 4), 6, 120);
  const spec = defaultSpec('arcBoard', { radius: R.radius, t: R.t, h: R.h, a0: R.a0, a1: R.a1, seg, plinth: 0, zones: [], shelves: 0, kickboard: false, w: Math.round(2 * R.radius), d: Math.round(2 * R.radius), mat: { ...defaultSpec('base').mat, body: mat }, edges: { body: boards[0].d.spec.edge || '1 mm', front: '1 mm' } });
  const id = M.op('Boards → curved board', () => {
    for (const { i } of boards) M.removeInstance(i.id);
    const def = M.addDefinition({ kind: 'cabinet', code: `ARC-R${Math.round(R.radius)}`, name: M.uniqueName(`Curved board R${Math.round(R.radius)}`), label: `Curved board R${Math.round(R.radius)}`, spec });
    return M.addInstance(def.id, [R.centre[0], R.centre[1], R.z], 0).id;
  });
  M.select([id]);
  app.toast(`${boards.length} boards → curved board R${Math.round(R.radius)} · ${Math.round(span)}° (fit within ${R.off} mm).`);
}
register.command('arc-detect', convert, { menu: 'tools', label: 'Boards → curved board', group: 'Design', desc: 'Selected boards standing along an arc become one parametric curved board' });
register.inspector({
  id: 'arc-detect', title: 'Curved board', kinds: ['multi'], applies: (s, d, sel) => sel?.length >= 3,
  html: () => '<div class="btn-row"><button class="btn" data-act="arc-detect" title="Selected boards standing along an arc become one parametric curved board">◠ Boards → curved board</button></div>',
});

register.sq({
  'Curved board': 'Panel i lakuar', 'Radius (centre line)': 'Rrezja (vija e mesit)', Thickness: 'Trashësia', Height: 'Lartësia', 'Start angle °': 'Këndi fillestar °', 'End angle °': 'Këndi përfundimtar °', Segments: 'Segmente', Material: 'Materiali',
  'Angles are measured around the centre of the curve (0° = +X).': 'Këndet maten rreth qendrës së lakimit (0° = +X).', 'Boards → curved board': 'Panele → panel i lakuar', '◠ Boards → curved board': '◠ Panele → panel i lakuar',
  'Selected boards standing along an arc become one parametric curved board': 'Panelet e zgjedhura që qëndrojnë përgjatë një harku bëhen një panel i lakuar parametrik',
  'Select three or more free boards that stand along a curve.': 'Zgjidh tre ose më shumë panele të lira që qëndrojnë përgjatë një lakimi.',
});
