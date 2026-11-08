// Ceilings, bulkheads and cornices (roadmap item 36). Scene ▸ Ceiling:
//   • Bulkheads: room.bulkheads = [{ id, wall, depth, height (underside above the floor), s0, s1 (part of the wall;
//     empty = all of it), lights (recessed downlights), spacing, cornice }]. Drawn as boxes from the wall into the room,
//     from their underside up to the ceiling; they hide with their wall in the dollhouse view.
//   • Lowered ceiling zones: room.ceilingZones = [{ id, x0, y0, x1, y1, h }]: the ceiling drops to h over that area.
//   • Cornice: a moulding where a bulkhead's face meets the ceiling.
//   • Downlights: recessed in the bulkhead's underside along its middle; PROFIN Render's lights come from the same
//     positions (REGISTRY.ceilingLights in js/view/render.js), and the ceiling grid leaves the bulkheads out.
import { register, REGISTRY } from '../core/registry.js';
import { ROOM_HOOKS, rid, wallFrame } from '../core/room.js';
import { getLang } from '../ui/i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const r1 = (v) => Math.round(v * 10) / 10;
const ceilingOf = (room) => Math.max(room.height || 2600, ...(room.walls || []).map((w) => w.h || 0));
const letter = (room, w) => String.fromCharCode(65 + room.walls.indexOf(w));

/** A bulkhead's frame: its wall, the stretch along it, and the world point of (s, inset into the room, z). */
function frameOf(room, b) {
  const w = room.walls.find((x) => x.id === b.wall);
  if (!w) return null;
  const f = wallFrame(w), s0 = Math.max(0, b.s0 ?? 0), s1 = Math.min(f.L, b.s1 || f.L);
  const at = (s, inset, z = 0) => [r1(w.a[0] + f.u[0] * s - f.n[0] * inset), r1(w.a[1] + f.u[1] * s - f.n[1] * inset), z];
  return { w, f, s0, s1, at };
}
/** Downlight positions of every bulkhead with lights: [[x, y, z]] at its underside, along its middle. */
export function downlights(room) {
  const out = [];
  for (const b of room.bulkheads || []) {
    if (b.lights === false) continue;
    const F = frameOf(room, b);
    if (!F) continue;
    const len = F.s1 - F.s0, step = Math.max(300, b.spacing || 600), n = Math.max(1, Math.floor(len / step));
    for (let i = 0; i < n; i++) out.push(F.at(F.s0 + ((i + 0.5) * len) / n, b.depth / 2, b.height));
  }
  return out;
}
/** Is (x, y) under a bulkhead? */
export function underBulkhead(room, x, y) {
  for (const b of room.bulkheads || []) {
    const F = frameOf(room, b);
    if (!F) continue;
    const rx = x - F.w.a[0], ry = y - F.w.a[1], s = rx * F.f.u[0] + ry * F.f.u[1], inset = -(rx * F.f.n[0] + ry * F.f.n[1]);
    if (s >= F.s0 && s <= F.s1 && inset >= -1 && inset <= b.depth + 1) return true;
  }
  return false;
}

// ---------------------------------------------------------------- the room's prims
function prims(room) {
  const out = [], H = ceilingOf(room);
  for (const b of room.bulkheads || []) {
    const F = frameOf(room, b);
    if (!F || !(b.depth > 0) || !(b.height < H)) continue;
    const base = { t: 'box', tag: 'Room', pos: [F.w.a[0], F.w.a[1], 0], rotZ: F.f.angle, wallId: F.w.id, bulkhead: b.id };
    out.push({ ...base, code: `BH-${b.id}`, label: tx('Bulkhead'), role: 'Bulkhead', mat: b.mat || 'R-CEILING', min: [F.s0, -b.depth, b.height], size: [F.s1 - F.s0, b.depth, H - b.height] });
    if (b.cornice) out.push({ ...base, code: `BHC-${b.id}`, label: tx('Cornice'), role: 'Cornice', mat: b.mat || 'R-CEILING', min: [F.s0, -b.depth - 30, H - 40], size: [F.s1 - F.s0, 30, 40] });
    if (b.lights !== false) {
      const len = F.s1 - F.s0, step = Math.max(300, b.spacing || 600), n = Math.max(1, Math.floor(len / step));
      for (let i = 0; i < n; i++) {
        const s = F.s0 + ((i + 0.5) * len) / n;
        out.push({ ...base, t: 'cyl', code: `BHL-${b.id}-${i + 1}`, label: tx('Downlight'), role: 'Downlight', mat: 'L-WARM', c: [s, -b.depth / 2, b.height - 2], axis: 'z', r: 40, len: 4 });
      }
    }
  }
  for (const z of room.ceilingZones || []) {
    if (!(z.h < H) || z.x1 <= z.x0 || z.y1 <= z.y0) continue;
    out.push({ t: 'box', tag: 'Room', code: `CZ-${z.id}`, label: tx('Lowered ceiling'), role: 'Bulkhead', mat: z.mat || 'R-CEILING', min: [z.x0, z.y0, z.h], size: [z.x1 - z.x0, z.y1 - z.y0, H - z.h] });
  }
  return out;
}
ROOM_HOOKS.extras.push(prims);
(REGISTRY.ceilingLights ||= []).push({ spots: downlights, covers: (room, x, y) => underBulkhead(room, x, y) || (room.ceilingZones || []).some((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1) });

// ---------------------------------------------------------------- editing
/** A bulkhead along a wall (over the wall units when there is a wall-unit band). */
export function addBulkhead(app, wallId, o = {}) {
  const M = app.model, R = M.room, w = R.walls.find((x) => x.id === wallId) || R.walls[0];
  if (!w) return null;
  const H = ceilingOf(R), b = { id: rid('BH'), wall: w.id, depth: o.depth ?? 360, height: o.height ?? Math.min(H - 100, R.wallBand?.top ?? H - 350), lights: o.lights ?? true, spacing: o.spacing ?? 600, cornice: o.cornice ?? false };
  M.op('Add bulkhead', () => M.updateRoom((r) => { r.bulkheads = [...(r.bulkheads || []), b]; }));
  return b;
}
export function addZone(app, o = {}) {
  const M = app.model, R = M.room, H = ceilingOf(R);
  const xs = R.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = R.walls.flatMap((w) => [w.a[1], w.b[1]]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const z = { id: rid('CZ'), x0: o.x0 ?? Math.round(cx - 900), y0: o.y0 ?? Math.round(cy - 600), x1: o.x1 ?? Math.round(cx + 900), y1: o.y1 ?? Math.round(cy + 600), h: o.h ?? H - 200 };
  M.op('Lower the ceiling', () => M.updateRoom((r) => { r.ceilingZones = [...(r.ceilingZones || []), z]; }));
  return z;
}

function section(app) {
  const R = app.model.room, H = ceilingOf(R);
  const walls = R.walls.map((w) => [w.id, `${tx('Wall')} ${letter(R, w)} · ${Math.round(wallFrame(w).L)} mm`]);
  const n = (k, i, v, extra = '') => `<input type="number" data-bh="${k}" data-bi="${i}" value="${v ?? ''}" ${extra}/>`;
  const rows = (R.bulkheads || []).map((b, i) => `<div class="bh-row"><b>${tx('Bulkhead')} ${i + 1}</b>
      <div class="fields"><label class="f span"><span>${tx('Wall')}</span><select data-bh="wall" data-bi="${i}">${walls.map(([id, l]) => `<option value="${id}" ${id === b.wall ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="f"><span>${tx('Depth')}</span>${n('depth', i, b.depth, 'min="50" step="10"')}</label><label class="f"><span>${tx('Underside height')}</span>${n('height', i, b.height, `min="1500" max="${H - 50}" step="10"`)}</label>
      <label class="f"><span>${tx('From (mm)')}</span>${n('s0', i, b.s0, 'min="0" step="10" placeholder="0"')}</label><label class="f"><span>${tx('To (mm)')}</span>${n('s1', i, b.s1, 'min="0" step="10" placeholder="end"')}</label>
      <label class="f"><span>${tx('Downlight spacing')}</span>${n('spacing', i, b.spacing, 'min="300" step="50"')}</label></div>
      <label class="check"><input type="checkbox" data-bh="lights" data-bi="${i}" ${b.lights !== false ? 'checked' : ''}/> ${tx('Recessed downlights')}</label>
      <label class="check"><input type="checkbox" data-bh="cornice" data-bi="${i}" ${b.cornice ? 'checked' : ''}/> ${tx('Cornice')}</label>
      <button class="btn sm" data-bh-del="${i}">${tx('Remove')}</button></div>`).join('');
  const zones = (R.ceilingZones || []).map((z, i) => `<div class="bh-row"><b>${tx('Lowered ceiling')} ${i + 1}</b><div class="fields">
      ${['x0', 'y0', 'x1', 'y1'].map((k) => `<label class="f"><span>${k}</span><input type="number" data-cz="${k}" data-bi="${i}" value="${z[k]}" step="10"/></label>`).join('')}
      <label class="f"><span>${tx('Height')}</span><input type="number" data-cz="h" data-bi="${i}" value="${z.h}" step="10"/></label></div><button class="btn sm" data-cz-del="${i}">${tx('Remove')}</button></div>`).join('');
  return `<p class="hint">${tx('Ceiling height')}: ${H} mm</p>${rows}${zones}
    <div class="btn-row"><select data-bh-wall>${walls.map(([id, l]) => `<option value="${id}">${esc(l)}</option>`).join('')}</select><button class="btn sm" data-bh-add>${tx('+ Bulkhead')}</button><button class="btn sm" data-cz-add>${tx('+ Lowered ceiling')}</button></div>`;
}
register.inspector({ id: 'ceiling', title: 'Ceiling', kinds: ['scene'], applies: () => !!globalThis.app?.model?.room?.walls?.length, html: () => section(globalThis.app) });

(REGISTRY.onStart ||= []).push((app) => {
  const M = app.model, root = document.getElementById('inspector');
  const upd = (label, fn) => M.op(label, () => M.updateRoom(fn));
  root?.addEventListener('change', (e) => {
    const t = e.target, i = Number(t.dataset.bi);
    if (t.dataset.bh) {
      const k = t.dataset.bh, v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? null : Number(t.value)) : t.value;
      return upd('Bulkhead', (r) => { const b = r.bulkheads[i]; if (!b) return; if (v == null && (k === 's0' || k === 's1')) delete b[k]; else b[k] = v; });
    }
    if (t.dataset.cz) return upd('Lowered ceiling', (r) => { const z = r.ceilingZones[i]; if (z) z[t.dataset.cz] = Number(t.value); });
  });
  root?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('bhAdd' in b.dataset) return addBulkhead(app, root.querySelector('[data-bh-wall]')?.value);
    if ('czAdd' in b.dataset) return addZone(app);
    if (b.dataset.bhDel) return upd('Remove bulkhead', (r) => { r.bulkheads.splice(Number(b.dataset.bhDel), 1); });
    if (b.dataset.czDel) return upd('Remove lowered ceiling', (r) => { r.ceilingZones.splice(Number(b.dataset.czDel), 1); });
  });
});
register.command('bulkhead-over-wall-units', (app) => {
  const M = app.model, R = M.room;
  if (!R.walls.length) return app.toast(tx('Draw or create a room first.'));
  // the wall with the most wall units against it
  const count = new Map();
  for (const run of app.runsOf?.() || []) if (run.band === 'wall') count.set(run.wall.id, (count.get(run.wall.id) || 0) + run.items.length);
  const wall = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || R.walls[0].id;
  const b = addBulkhead(app, wall, { cornice: true });
  app.toast(tx('Bulkhead with downlights over the wall units of wall {w}.', { w: letter(R, R.walls.find((x) => x.id === b.wall)) }));
}, { menu: 'tools', label: 'Bulkhead over the wall units', group: 'Room', desc: 'A ceiling bulkhead over the wall units with recessed downlights (Scene ▸ Ceiling)' });

if (typeof document !== 'undefined') {
  const css = document.createElement('style');
  css.textContent = '.bh-row { border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; margin: 6px 0; display: grid; gap: 4px; } .bh-row .btn { justify-self: start; }';
  document.head.appendChild(css);
}
register.sq({
  Ceiling: 'Tavani', Bulkhead: 'Ulje tavani', Cornice: 'Korniza', Downlight: 'Ndriçues i futur', 'Lowered ceiling': 'Tavan i ulur', Wall: 'Muri', Depth: 'Thellësia', 'Underside height': 'Lartësia e poshtme',
  'From (mm)': 'Nga (mm)', 'To (mm)': 'Deri (mm)', 'Downlight spacing': 'Largësia e ndriçuesve', 'Recessed downlights': 'Ndriçues të futur', Remove: 'Hiq', Height: 'Lartësia',
  'Ceiling height': 'Lartësia e tavanit', '+ Bulkhead': '+ Ulje tavani', '+ Lowered ceiling': '+ Tavan i ulur', 'Bulkhead over the wall units': 'Ulje tavani mbi elementet e varura',
  'Bulkhead with downlights over the wall units of wall {w}.': 'Ulje tavani me ndriçues mbi elementet e varura të murit {w}.', 'Draw or create a room first.': 'Vizato ose krijo fillimisht një dhomë.',
  'A ceiling bulkhead over the wall units with recessed downlights (Scene ▸ Ceiling)': 'Ulje tavani mbi elementet e varura me ndriçues të futur (Skena ▸ Tavani)',
});
