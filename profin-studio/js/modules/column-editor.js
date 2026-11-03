// Column editor for tall units with appliances or an integrated fridge. The total height is locked: the
// top front is the AUTO row and takes up every change. Fridge housings keep the bottom and middle fronts
// fixed (top ≥ 80 mm); oven / microwave columns set the lower section, the niche heights and the fronts
// between them (top ≥ 100 mm). Edits that would push the top front below its minimum are refused.

import { register } from '../core/registry.js';
import { frontLayout } from '../core/cabinet.js';

const toast = (m) => globalThis.app?.toast?.(m);
const r05 = (v) => Math.round(v * 2) / 2;
const isColumn = (s) => s.type === 'tall' && (s.zones || []).length > 1 && (s.zones || []).some((z) => z.kind === 'appliance' || z.inner === 'fridge');
const fridge = (s) => (s.zones || []).some((z) => z.inner === 'fridge') && !(s.zones || []).some((z) => z.kind === 'appliance');
export const topMin = (s) => (fridge(s) ? 80 : 100);
const APPS = [['oven', 'Oven'], ['micro', 'Microwave'], ['steam', 'Steam oven'], ['coffee', 'Coffee machine'], ['warmer', 'Warming drawer']];

/** Every row gets its current height except the top one, which becomes the single AUTO row. */
export function lockColumn(s) {
  const L = frontLayout(s), n = s.zones.length;
  s.zones.forEach((z, i) => { z.h = i === n - 1 ? null : r05(L.rows[i].h); });
}
/** Apply fn on a locked column; undo it when the top front would drop below its minimum. */
function edit(s, fn) {
  const before = JSON.stringify(s.zones);
  lockColumn(s);
  fn(s);
  const L = frontLayout(s), top = L.rows.at(-1), min = topMin(s);
  if (!top || top.kind === 'appliance' || top.h < min - 0.01 || L.overflow > 0.5) {
    s.zones = JSON.parse(before);
    toast(`The top front would be ${top ? Math.round(top.h) : 0} mm — it must stay at least ${min} mm. Reduce another height first.`);
  }
}
/** Height from the bottom of the fronts to the lowest appliance (the lower section) and the row under it. */
function lowerSection(s) {
  const L = frontLayout(s), a = L.rows.findIndex((r) => r.kind === 'appliance');
  if (a <= 0) return null;
  return { h: r05(L.rows[a].z0 - (s.plinth || 0)), row: a - 1 };
}

const ACT = {
  colH: (s, i, v) => edit(s, () => { if (Number(v) >= 10) s.zones[+i].h = r05(Number(v)); }),
  colApp: (s, i, v) => { s.zones[+i].app = v; },
  colLower: (s, a, v) => edit(s, () => {
    const ls = lowerSection(s);
    if (!ls || !(Number(v) > 0)) return;
    const z = s.zones[ls.row];
    z.h = Math.max(50, r05(z.h + Number(v) - ls.h));
  }),
  colNiche: (s, a) => edit(s, () => { const [app, h] = a.split(':'); const z = s.zones.find((x) => x.kind === 'appliance' && (x.app || 'oven') === app); if (z) z.h = Number(h); }),
  colLock: (s) => edit(s, () => {}),
};

register.inspector({
  id: 'column', title: 'Column (tall unit)', applies: isColumn, actions: ACT,
  html(s, { opt }) {
    const L = frontLayout(s), n = L.rows.length, min = topMin(s), top = L.rows.at(-1), auto = s.zones.at(-1)?.h == null;
    let h = `<p class="hint">Total height ${s.h} mm stays locked. The top front is AUTO and takes up every change (at least ${min} mm).</p>`;
    for (let i = n - 1; i >= 0; i--) {
      const r = L.rows[i], z = s.zones[i];
      const name = i === n - 1 ? 'Top front' : r.kind === 'appliance' ? 'Niche' : fridge(s) ? (i === 0 ? 'Bottom front' : 'Middle front') : r.kind === 'drawer' ? 'Drawer' : r.kind === 'flap' ? 'Lift-up' : 'Door';
      h += `<div class="col-row"><span>${name}</span>${r.kind === 'appliance' ? `<select data-mact="colApp" data-marg="${i}">${APPS.map(([k, l]) => opt(k, l, z.app || 'oven')).join('')}</select>` : '<span></span>'}
        ${i === n - 1 ? `<span class="num ${r.h < min ? 'warn' : ''}">${Math.round(r.h * 10) / 10} AUTO</span>` : `<input type="number" data-mact="colH" data-marg="${i}" value="${z.h ?? ''}" placeholder="${Math.round(r.h * 10) / 10}" min="10" step="0.5"/>`}</div>`;
    }
    const ls = lowerSection(s);
    if (ls) h += `<div class="fields one"><label class="f"><span>Lower section (carcass bottom → niche)</span><input type="number" data-mact="colLower" value="${ls.h}" min="50" step="0.5"/></label></div>`;
    if (!fridge(s)) h += `<div class="btn-row">${[['oven:595', 'Oven 595'], ['oven:600', 'Oven 600'], ['micro:380', 'Microwave 380'], ['micro:455', 'Compact 455']].map(([k, l]) => `<button class="btn" data-mact="colNiche" data-marg="${k}">${l}</button>`).join('')}</div>`;
    if (!auto || L.rows.filter((r) => r.auto).length > 1) h += `<div class="btn-row"><button class="btn" data-mact="colLock">Lock heights, top = AUTO</button></div>`;
    if (top && top.h < min) h += `<p class="hint warn">⚠ The top front is below ${min} mm.</p>`;
    return h;
  },
});

if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.col-row { display: grid; grid-template-columns: 1fr 1fr 80px; gap: 4px; align-items: center; margin: 2px 0; font-size: 11.5px; } .col-row input, .col-row select { min-width: 0; width: 100%; } .col-row .warn { color: var(--danger, #c0392b); }`;
  document.head.appendChild(st);
}

register.sq({
  'Column (tall unit)': 'Kolona (element i lartë)', 'Top front': 'Fronti i sipërm', Niche: 'Kamare', 'Bottom front': 'Fronti i poshtëm', 'Middle front': 'Fronti i mesit', Drawer: 'Sirtar', Door: 'Derë', 'Lift-up': 'Ngritëse',
  Oven: 'Furrë', Microwave: 'Mikrovalë', 'Steam oven': 'Furrë me avull', 'Coffee machine': 'Makinë kafeje', 'Warming drawer': 'Sirtar ngrohës',
  'Lower section (carcass bottom → niche)': 'Pjesa e poshtme (nga fundi i trupit → kamare)', 'Oven 595': 'Furrë 595', 'Oven 600': 'Furrë 600', 'Microwave 380': 'Mikrovalë 380', 'Compact 455': 'Kompakte 455',
  'Lock heights, top = AUTO': 'Kyç lartësitë, sipër = AUTO',
});
