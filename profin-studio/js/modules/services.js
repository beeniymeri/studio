// Electrical and plumbing layer (roadmap item 37). room.services = [{ id, wall, type, at, w, h, z, note }] — the same
// list the site survey fills (js/modules/survey.js draws them in 3D on the "Services" layer):
//   • Tools ▸ Room ▸ Add socket / switch / water / waste / gas / radiator: click a wall to place it (like openings);
//     Scene ▸ Services lists every point to adjust (wall, distance from the corner, height) or remove.
//   • Drawings: symbols with their heights on the floor plan and the elevations, and an "Installer" sheet listing
//     every point (wall, distance from the wall's start, height, size).
//   • Checks (REGISTRY.applianceRules): once the room has any service point, an appliance that needs water (sink,
//     dishwasher) or power (dishwasher, oven, hob, fridge, hood, microwave) without such a point within 1 m is flagged.
import { register, REGISTRY } from '../core/registry.js';
import { rid, wallFrame, projectOnWall } from '../core/room.js';
import { getLang } from '../ui/i18n.js';
import { PAGE, table, T } from './drawkit.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const f1 = (v) => (Math.round(v * 100) / 100).toString();
export const KINDS = {
  socket: { label: 'Socket', sym: 'S', w: 80, h: 80, z: 1100, color: '#c0392b', supply: 'power' },
  switch: { label: 'Switch', sym: 'SW', w: 80, h: 80, z: 1050, color: '#c0392b', supply: 'power' },
  water: { label: 'Water point', sym: 'W', w: 30, h: 30, z: 500, color: '#2471a3', supply: 'water' },
  waste: { label: 'Waste pipe', sym: 'D', w: 50, h: 50, z: 450, color: '#5d6d7e', supply: 'waste' },
  gas: { label: 'Gas point', sym: 'G', w: 30, h: 30, z: 600, color: '#d4ac0d', supply: 'gas' },
  radiator: { label: 'Radiator', sym: 'R', w: 1000, h: 600, z: 150, color: '#7f8c8d', supply: 'heat' },
};
const REACH = 1000;
const letter = (room, id) => { const i = room.walls.findIndex((w) => w.id === id); return i < 0 ? '?' : String.fromCharCode(65 + i); };

/** The world centre of a service point (on the room face of its wall). */
export function servicePoint(room, s) {
  const w = room.walls.find((x) => x.id === s.wall);
  if (!w) return null;
  const f = wallFrame(w), c = s.at + (s.w || 0) / 2;
  return [w.a[0] + f.u[0] * c, w.a[1] + f.u[1] * c, s.z + (s.h || 0) / 2];
}

// ---------------------------------------------------------------- placing one by clicking a wall
export function addService(app, type, wallId, at, z) {
  const K = KINDS[type], M = app.model;
  const s = { id: rid('S'), wall: wallId, type, at: Math.round(at), w: K.w, h: K.h, z: Math.round(z), note: '' };
  M.op(`Add ${K.label.toLowerCase()}`, () => M.updateRoom((r) => { r.services = [...(r.services || []), s]; }));
  if (M.tags.Services === false) M.tags.Services = true;
  return s;
}
function placeTool(app, type) {
  const V = app.viewer, box = V.container, K = KINDS[type];
  if (!app.model.room.walls.length) return app.toast(tx('Draw or create a room first.'));
  const tip = Object.assign(document.createElement('div'), { className: 'floating', textContent: tx('Click a wall where the {what} goes · Esc to stop', { what: tx(K.label).toLowerCase() }) });
  box.append(tip);
  let down = null;
  const stop = () => { tip.remove(); box.removeEventListener('pointerdown', onDown, true); box.removeEventListener('pointerup', onUp, true); window.removeEventListener('keydown', onKey, true); };
  function onDown(e) { down = { x: e.clientX, y: e.clientY }; }
  function onUp(e) {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    V.setPointer(e);
    const hit = V.hits([V.roomGroup]).find((h) => { for (let o = h.object; o; o = o.parent) if (o.userData.prim?.wallId) return true; return false; });
    if (!hit) return;
    e.stopPropagation();
    let wallId = null;
    for (let o = hit.object; o && !wallId; o = o.parent) wallId = o.userData.prim?.wallId;
    const w = app.model.room.walls.find((x) => x.id === wallId), { p } = V.toModel(hit);
    if (!w) return;
    const s = projectOnWall(w, [p.x, p.y]).s;
    const snap = (v) => Math.round(v / 10) * 10;
    addService(app, type, w.id, snap(s - K.w / 2), Math.max(0, snap(p.z - K.h / 2)));
    app.toast(tx('{what} on wall {w} at {h} mm. Click again for another, Esc to stop.', { what: tx(K.label), w: letter(app.model.room, w.id), h: snap(p.z) }));
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); stop(); } }
  box.addEventListener('pointerdown', onDown, true);
  box.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey, true);
}
for (const [k, K] of Object.entries(KINDS)) register.command(`service-${k}`, (app) => placeTool(app, k), { menu: 'tools', label: `Add ${K.label.toLowerCase()}`, group: 'Services', desc: `Click a wall to place a ${K.label.toLowerCase()} (drawn on the Services layer, the plan, the elevations and the installer sheet)` });

// ---------------------------------------------------------------- Scene ▸ Services
function section(app) {
  const R = app.model.room, list = R.services || [];
  const walls = R.walls.map((w, i) => [w.id, String.fromCharCode(65 + i)]);
  const rows = list.map((s, i) => `<tr><td><select data-sv="type" data-si="${i}">${Object.entries(KINDS).map(([k, K]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${esc(tx(K.label))}</option>`).join('')}</select></td>
      <td><select data-sv="wall" data-si="${i}">${walls.map(([id, l]) => `<option value="${id}" ${id === s.wall ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input type="number" data-sv="at" data-si="${i}" value="${s.at}" step="10" style="width:64px"/></td><td><input type="number" data-sv="z" data-si="${i}" value="${s.z}" step="10" style="width:64px"/></td>
      <td><button class="icon-btn" data-sv-del="${i}" title="${esc(tx('Remove'))}">✕</button></td></tr>`).join('');
  return `${list.length ? `<table class="grid sv-table"><thead><tr><th>${tx('Kind')}</th><th>${tx('Wall')}</th><th>${tx('From start')}</th><th>${tx('Height')}</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="hint">${tx('No sockets or pipes yet.')}</p>`}
    <div class="btn-row">${Object.entries(KINDS).map(([k, K]) => `<button class="btn sm" data-act="service-${k}">+ ${esc(tx(K.label))}</button>`).join('')}</div>`;
}
register.inspector({ id: 'services', title: 'Services', kinds: ['scene'], applies: () => !!globalThis.app?.model?.room?.walls?.length, html: () => section(globalThis.app) });

// ---------------------------------------------------------------- drawings
const symbol = (x, y, K, label, size = 1.6) => `<g class="svc"><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(size)}" fill="#fff" stroke="${K.color}" stroke-width="0.35"/><text x="${f1(x)}" y="${f1(y + size * 0.42)}" font-size="${f1(size * (K.sym.length > 1 ? 0.85 : 1.2))}" text-anchor="middle" fill="${K.color}" font-weight="700">${K.sym}</text>${label ? `<text x="${f1(x + size + 0.8)}" y="${f1(y + 0.8)}" font-size="1.9" fill="${K.color}">${esc(label)}</text>` : ''}</g>`;
function planSymbols(model, { P }) {
  if (model.tags?.Services === false) return '';
  let g = '';
  for (const s of model.room.services || []) {
    const K = KINDS[s.type], w = model.room.walls.find((x) => x.id === s.wall);
    if (!K || !w) continue;
    const f = wallFrame(w), c = s.at + (s.w || 0) / 2, pt = P([w.a[0] + f.u[0] * c - f.n[0] * 120, w.a[1] + f.u[1] * c - f.n[1] * 120]);
    g += symbol(pt[0], pt[1], K, `${Math.round(s.z)}`);
  }
  return g;
}
function elevationSymbols(model, { w, P }) {
  if (model.tags?.Services === false || !w?.id) return '';
  let g = '';
  for (const s of model.room.services || []) {
    if (s.wall !== w.id || !KINDS[s.type]) continue;
    const K = KINDS[s.type], p = P(s.at + (s.w || 0) / 2, s.z + (s.h || 0) / 2);
    g += symbol(p[0], p[1], K, `+${Math.round(s.z)}`);
  }
  return g;
}
/** The installer sheet: every point with its wall, distance from the wall's start and height. */
function installerSheet(model) {
  const list = model.room.services || [];
  if (!list.length) return [];
  const rows = list.map((s, i) => {
    const K = KINDS[s.type] || { label: s.type };
    return [String(i + 1), tx(K.label), letter(model.room, s.wall), `${Math.round(s.at + (s.w || 0) / 2)}`, `${Math.round(s.z)}`, `${Math.round(s.w)} × ${Math.round(s.h)}`, s.note || ''];
  });
  const cols = [{ label: '#', w: 10, align: 'r' }, { label: tx('Kind'), w: 38 }, { label: tx('Wall'), w: 16, align: 'c' }, { label: tx('Centre from wall start (mm)'), w: 52, align: 'r' }, { label: tx('Height (mm)'), w: 30, align: 'r' }, { label: tx('Size (mm)'), w: 30, align: 'r' }, { label: tx('Note'), w: 80 }];
  const x = PAGE.m + 4, y = PAGE.m + 12, tb = table(x, y, cols, rows);
  const inner = T(x, PAGE.m + 7, tx('Sockets, switches, water, waste, gas and radiators: heights to the bottom of the box / pipe, measured from the finished floor.'), 2.4)
    + tb.svg + T(x, Math.min(PAGE.h - PAGE.m - PAGE.title - 4, y + tb.h + 6), tx('Wall letters as on the floor plan; the elevations show each point with its height.'), 2.1, 'start', 'class="mute"');
  return [{ title: tx('Installer: services'), label: tx('Installer'), inner, scale: 'Schedule' }];
}

// ---------------------------------------------------------------- checks: water and power within reach
const NEEDS = (d) => {
  const fam = d.kind === 'accessory' ? d.spec?.family || '' : '';
  const code = String(d.code || ''), type = d.spec?.type || '';
  const isSink = (d.kind === 'cabinet' && type === 'sink') || /^sink/.test(fam), isDW = /^DW/.test(code) || /dishwasher/i.test(d.label || '') || fam === 'dishwasher';
  const out = [];
  if (isSink || isDW) out.push('water');
  if (isDW || ['oven', 'hob', 'fridge', 'hood', 'micro'].includes(fam) || /^TOM|^TF/.test(code)) out.push('power');
  return { out, what: isDW ? 'Dishwasher' : isSink ? 'Sink' : fam ? fam[0].toUpperCase() + fam.slice(1) : d.label || code };
};
const boxDist = (b, p) => Math.hypot(...[0, 1, 2].map((k) => Math.max(b.min[k] - p[k], 0, p[k] - b.max[k])));
(REGISTRY.applianceRules ||= {}).serviceReach = (model) => {
  const pts = (model.room.services || []).map((s) => ({ s, p: servicePoint(model.room, s), supply: KINDS[s.type]?.supply })).filter((x) => x.p);
  if (!pts.length) return []; // services not planned yet: nothing to check
  const out = [], V = globalThis.app?.viewer;
  const seen = new Set();
  for (const inst of model.instances.values()) {
    const d = model.definitions.get(inst.defId);
    if (!d || inst.hidden || d.staging) continue;
    const need = NEEDS(d);
    if (!need.out.length) continue;
    const b = V?.selectionBounds?.([inst.id]);
    if (!b || !Number.isFinite(b.min[0])) continue;
    for (const supply of need.out) {
      const key = `${supply}|${need.what}|${Math.round(b.min[0] / 100)}|${Math.round(b.min[1] / 100)}`; // a sink unit and its sink count once
      if (seen.has(key)) continue;
      seen.add(key);
      const near = pts.filter((x) => x.supply === supply).map((x) => boxDist(b, x.p));
      const best = near.length ? Math.min(...near) : Infinity;
      if (best > REACH) out.push({ rule: 'serviceReach', severity: 'warn', ids: [inst.id], text: supply === 'water' ? `${need.what}: no water point within 1 m${Number.isFinite(best) ? ` (nearest ${Math.round(best)} mm)` : ''}. Add one (Tools ▸ Services) or move the appliance.` : `${need.what}: no socket within 1 m${Number.isFinite(best) ? ` (nearest ${Math.round(best)} mm)` : ''}. Add one (Tools ▸ Services) or move the appliance.` });
    }
  }
  return out;
};

(REGISTRY.drawingSheets ||= []).push(installerSheet);
(REGISTRY.onStart ||= []).push((app) => {
  // chain onto the 3D-view dimensions' hooks (js/modules/annotations.js)
  const A = (REGISTRY.sheetAnnotations ||= {}), plan = A.plan, elev = A.elevation;
  A.plan = (m, h) => (plan?.(m, h) || '') + planSymbols(m, h);
  A.elevation = (m, h) => (elev?.(m, h) || '') + elevationSymbols(m, h);
  const root = document.getElementById('inspector'), M = app.model;
  root?.addEventListener('change', (e) => {
    const t = e.target;
    if (!t.dataset.sv) return;
    const i = Number(t.dataset.si), k = t.dataset.sv, v = t.type === 'number' ? Number(t.value) : t.value;
    M.op('Edit service point', () => M.updateRoom((r) => { const s = r.services[i]; if (!s) return; s[k] = v; if (k === 'type') { s.w = KINDS[v].w; s.h = KINDS[v].h; } }));
  });
  root?.addEventListener('click', (e) => { const b = e.target.closest('[data-sv-del]'); if (b) M.op('Remove service point', () => M.updateRoom((r) => { r.services.splice(Number(b.dataset.svDel), 1); })); });
});

register.sq({
  Socket: 'Prizë', Switch: 'Çelës', 'Water point': 'Pikë uji', 'Waste pipe': 'Tub shkarkimi', 'Gas point': 'Pikë gazi', Radiator: 'Radiator', Services: 'Instalimet', Kind: 'Lloji', Wall: 'Muri',
  'From start': 'Nga fillimi', Height: 'Lartësia', Remove: 'Hiq', Note: 'Shënim', 'No sockets or pipes yet.': 'Ende pa priza ose tuba.', 'Draw or create a room first.': 'Vizato ose krijo fillimisht një dhomë.',
  'Click a wall where the {what} goes · Esc to stop': 'Kliko murin ku shkon {what} · Esc për të ndaluar', '{what} on wall {w} at {h} mm. Click again for another, Esc to stop.': '{what} në murin {w} në {h} mm. Kliko përsëri për një tjetër, Esc për të ndaluar.',
  'Centre from wall start (mm)': 'Qendra nga fillimi i murit (mm)', 'Height (mm)': 'Lartësia (mm)', 'Size (mm)': 'Madhësia (mm)', 'Installer: services': 'Instaluesi: instalimet', Installer: 'Instaluesi',
  'Sockets, switches, water, waste, gas and radiators: heights to the bottom of the box / pipe, measured from the finished floor.': 'Priza, çelësa, ujë, shkarkim, gaz dhe radiatorë: lartësitë deri në fund të kutisë / tubit, nga dyshemeja e përfunduar.',
  'Wall letters as on the floor plan; the elevations show each point with its height.': 'Shkronjat e mureve si në planimetri; pamjet ballore tregojnë çdo pikë me lartësinë e saj.',
  ...Object.fromEntries(Object.values(KINDS).map((K) => [`+ ${K.label}`, `+ ${({ Socket: 'Prizë', Switch: 'Çelës', 'Water point': 'Pikë uji', 'Waste pipe': 'Tub shkarkimi', 'Gas point': 'Pikë gazi', Radiator: 'Radiator' })[K.label]}`])),
});
if (typeof document !== 'undefined') {
  const css = document.createElement('style');
  css.textContent = '.sv-table select, .sv-table input { font-size: 11px; padding: 1px 2px; } .sv-table td { padding: 1px 2px; }';
  document.head.appendChild(css);
}
