// Room templates: L-shaped, U-shaped and free-segment rooms built on the existing walls model
// (Tools → Room from template…). All lengths are mm. Segment headings are absolute (0° = +X,
// 90° = +Y); the outline closes itself and is turned clockwise so wall thickness lies outside.

import { register } from '../core/registry.js';
import { rid } from '../core/room.js';
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null); // browser only (no Node warning)

const signedArea = (pts) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Room outline (inside faces, clockwise, x right / y away from the viewer → room towards −Y). */
export function outline(shape, o) {
  const t = o.measure === 'outside' ? o.t : 0;
  const W = o.w - 2 * t, D = o.d - 2 * t, nw = Math.min(o.nw, W - 300), nd = Math.min(o.nd, D - 300);
  let pts;
  if (shape === 'L') pts = [[0, 0], [W, 0], [W, -(D - nd)], [W - nw, -(D - nd)], [W - nw, -D], [0, -D]];
  else if (shape === 'U') { const a = (W - nw) / 2; pts = [[0, 0], [W, 0], [W, -D], [W - a, -D], [W - a, -D + nd], [a, -D + nd], [a, -D], [0, -D]]; }
  else if (shape === 'segments') {
    pts = [[0, 0]];
    for (const [len, ang] of o.segments) { const p = pts[pts.length - 1], r = (ang * Math.PI) / 180; pts.push([Math.round(p[0] + len * Math.cos(r)), Math.round(p[1] + len * Math.sin(r))]); }
    if (Math.hypot(...pts[pts.length - 1].map((v, i) => v - pts[0][i])) < 5) pts.pop(); // already closed
    if (signedArea(pts) > 0) pts.reverse(); // clockwise → thickness outside
  } else pts = [[0, 0], [W, 0], [W, -D], [0, -D]];
  if (t) pts = pts.map(([x, y]) => [x + t, y - t]);
  return pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
}
export function parseSegments(text) {
  return String(text || '').split(/[;\n]+/).map((s) => s.trim()).filter(Boolean).map((s) => s.split(/[,\s/]+/).map(Number)).filter(([l, a]) => l > 0 && isFinite(a)).map(([l, a]) => [l, a]);
}
/**
 * Walls for an outline. At an inside (reflex) corner the next wall starts 2 mm along, so the
 * previous wall is not extended into the room by the renderer's corner join (the gap lies inside
 * that wall's thickness).
 */
export function wallsFor(pts, h, t, mat) {
  const n = pts.length, walls = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], a = pts[i], b = pts[(i + 1) % n];
    const u0 = [a[0] - p[0], a[1] - p[1]], u1 = [b[0] - a[0], b[1] - a[1]];
    const reflex = u0[0] * u1[1] - u0[1] * u1[0] > 0; // left turn on a clockwise outline
    const L = Math.hypot(...u1) || 1, start = reflex ? [a[0] + (u1[0] / L) * 2, a[1] + (u1[1] / L) * 2] : a;
    walls.push({ id: rid('W'), a: [Math.round(start[0] * 10) / 10, Math.round(start[1] * 10) / 10], b: [...b], t, h, ...(mat ? { mat } : {}) });
  }
  return walls;
}

const KEY = 'profin-room-template';
const load = () => { try { return { shape: 'L', w: 4200, d: 3600, nw: 1500, nd: 1400, h: 2600, t: 100, measure: 'inside', seg: '4000,0; 2000,-90; 1500,180; 1500,-90; 2500,180', ...JSON.parse(LS().getItem(KEY) || '{}') }; } catch { return { shape: 'L', w: 4200, d: 3600, nw: 1500, nd: 1400, h: 2600, t: 100, measure: 'inside', seg: '' }; } };

function preview(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => -p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1, pad = Math.max(w, h) * 0.08;
  return `<svg viewBox="${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${h + 2 * pad}" style="width:100%;height:180px;background:var(--panel-2);border-radius:8px">
    <polygon points="${pts.map((p) => `${p[0]},${-p[1]}`).join(' ')}" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="${Math.max(w, h) / 120}"/>
    ${pts.map((p, i) => { const q = pts[(i + 1) % pts.length], L = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1])); return `<text x="${(p[0] + q[0]) / 2}" y="${-(p[1] + q[1]) / 2}" font-size="${Math.max(w, h) / 22}" text-anchor="middle" fill="var(--text)">${L}</text>`; }).join('')}</svg>`;
}

register.command('room-template', (app) => {
  const o = load();
  const draw = () => {
    const segs = parseSegments(o.seg);
    const pts = o.shape === 'segments' && segs.length < 2 ? [] : outline(o.shape, { ...o, segments: segs });
    const f = (k, label, step = 50) => `<label class="f"><span>${label}</span><input type="number" data-rt="${k}" value="${o[k]}" step="${step}"/></label>`;
    const body = app.modal('Room from template', `<div class="seg" style="margin-top:12px">${[['rect', '▭ Rectangle'], ['L', '⌐ L-shaped'], ['U', '⊓ U-shaped'], ['segments', '✎ Wall by wall']].map(([k, l]) => `<button class="btn ${o.shape === k ? 'on' : ''}" data-shape="${k}">${l}</button>`).join('')}</div>
      <div class="wiz-fields" style="margin-top:10px">
        ${o.shape === 'segments' ? `<label class="f span"><span>Walls: length, heading° (0 = right, 90 = away, −90 = towards you, 180 = left) — separated by ;</span><textarea data-rt="seg" rows="2">${o.seg}</textarea></label>` : `${f('w', 'Width (mm)')}${f('d', 'Depth (mm)')}`}
        ${o.shape === 'L' || o.shape === 'U' ? `${f('nw', o.shape === 'L' ? 'Cut-out width (front right)' : 'Cut-out width (front middle)')}${f('nd', 'Cut-out depth')}` : ''}
        ${f('h', 'Height (mm)')}${f('t', 'Wall thickness', 10)}
        ${o.shape !== 'segments' ? `<label class="f"><span>Sizes are</span><select data-rt="measure"><option value="inside" ${o.measure === 'inside' ? 'selected' : ''}>Inside (room faces)</option><option value="outside" ${o.measure === 'outside' ? 'selected' : ''}>Outside (incl. walls)</option></select></label>` : ''}
      </div>${pts.length > 2 ? preview(pts) : '<p class="hint">Enter at least two walls.</p>'}
      ${app.model.room.walls.length ? `<p class="hint">Replaces the current ${app.model.room.walls.length} walls${app.model.room.openings.length ? ` and their ${app.model.room.openings.length} windows/doors` : ''}. Units stay where they are.</p>` : ''}
      <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-rt-go ${pts.length > 2 ? '' : 'disabled'}>Create room</button></div>`, { narrow: true });
    body.onchange = (e) => { const k = e.target.dataset.rt; if (!k) return; o[k] = ['seg', 'measure'].includes(k) ? e.target.value : Math.max(0, Number(e.target.value) || 0); draw(); };
    body.onclick = (e) => {
      const s = e.target.closest('[data-shape]');
      if (s) { o.shape = s.dataset.shape; return draw(); }
      if (!e.target.closest('[data-rt-go]')) return;
      try { LS().setItem(KEY, JSON.stringify(o)); } catch { /* storage unavailable */ }
      const H = o.h || 2600, T = o.t || 100;
      app.closeModal();
      app.model.op('Room from template', () => app.model.updateRoom((r) => { r.walls = wallsFor(pts, H, T); r.openings = []; r.height = H; }));
      app.viewer.setView('iso');
      app.toast(`Room with ${pts.length} walls created — add windows and doors from the Add tab.`);
    };
  };
  draw();
}, { menu: 'tools', label: 'Room from template…' });

register.sq({
  'Room from template…': 'Dhomë nga shablloni…', 'Room from template': 'Dhomë nga shablloni', '▭ Rectangle': '▭ Drejtkëndëshe', '⌐ L-shaped': '⌐ Në formë L', '⊓ U-shaped': '⊓ Në formë U', '✎ Wall by wall': '✎ Mur pas muri',
  'Walls: length, heading° (0 = right, 90 = away, −90 = towards you, 180 = left) — separated by ;': 'Muret: gjatësia, drejtimi° (0 = djathtas, 90 = larg, −90 = drejt teje, 180 = majtas) — ndarë me ;',
  'Width (mm)': 'Gjerësia (mm)', 'Depth (mm)': 'Thellësia (mm)', 'Cut-out width (front right)': 'Gjerësia e prerjes (përpara djathtas)', 'Cut-out width (front middle)': 'Gjerësia e prerjes (përpara në mes)',
  'Cut-out depth': 'Thellësia e prerjes', 'Height (mm)': 'Lartësia (mm)', 'Wall thickness': 'Trashësia e murit', 'Sizes are': 'Përmasat janë', 'Inside (room faces)': 'Brenda (faqet e dhomës)',
  'Outside (incl. walls)': 'Jashtë (me muret)', 'Enter at least two walls.': 'Shkruaj të paktën dy mure.', 'Create room': 'Krijo dhomën',
});
