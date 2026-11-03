// Exploded view: every part of a unit moves away from the body by its role — sides out, back
// towards the wall, bottom down, top up, fronts forward, shelves/dividers fanned out, drawer boxes
// and hardware in front. Used animated in the 3D viewer (toggle) and by the exploded isometric sheets.
// Offsets are unit-local mm (X width, Y depth towards the wall, Z up); parts that belong together
// (a door leaf with its glass and handle, a drawer box, the segments of a curved board) move as one.

import { register, REGISTRY } from '../core/registry.js';

const md = (n, k) => ((n % k) + k) % k;
const CLASS = [
  [/^(Side(Left|Right)?|Runner)$/, 'side'], [/^Bottom$/, 'bottom'], [/^Top$/, 'top'], [/^Back$/, 'back'],
  [/^(Front|Glass|GlassFrame|Frame)$/, 'front'], [/^(Shelf|FixedShelf)$/, 'shelf'], [/^Divider$/, 'divider'],
  [/^(Rail|Stretcher)$/, 'rail'], [/^Drawer/, 'drawer'], [/^(Profile|Gola)/, 'gola'], [/^(Kick|Plinth)$/, 'kick'],
  [/^Leg$/, 'foot'], [/^(EndPanel|Filler)$/, 'end'], [/^(Hardware|HangingRail)$/, 'hw'], [/^Handle$/, 'handle'],
];
const classOf = (role) => (CLASS.find(([re]) => re.test(role || '')) || [0, 'other'])[1];
/** Offset rules [dx, dy, dz] per class; n = index of the part within its class, s = −1 left / +1 right half. */
export const EXPLODE_RULES = {
  side: (n, s) => [260 * s, 0, 0],
  bottom: () => [0, 0, -220],
  top: () => [0, 0, 260],
  back: () => [0, 260, 0],
  front: (n) => [0, -300, md(n, 5) * 35],
  shelf: (n) => [0, 40, (md(n, 5) - 2) * 90],
  divider: (n) => [(md(n, 5) - 2) * 90, 0, 50],
  rail: (n) => [0, -80, (md(n, 4) - 1) * 95],
  drawer: (n) => [(md(n, 3) - 1) * 70, -360, (md(n, 5) - 2) * 75],
  gola: () => [0, -180, 160],
  kick: () => [0, -80, -300],
  foot: (n) => [(md(n, 4) - 2) * 80, 0, -300],
  end: (n, s) => [330 * s, 0, 0],
  hw: (n) => [(md(n, 4) - 2) * 55, -420, 0],
  other: (n) => [(md(n, 3) - 1) * 70, (md(n, 5) - 2) * 50, (md(n, 7) - 3) * 35],
};

const cx = (p) => (p.pos ? p.pos[0] : p.c ? p.c[0] : p.min ? p.min[0] + (p.size?.[0] || 0) / 2 : 0);
/** Parts that move together share a key: mover (door leaf, drawer), or the base code of a curved (segmented) board. */
function groupKey(p) {
  if (p.mover && /^(Front|Glass|GlassFrame|Frame|Drawer|Hardware|Handle)/.test(p.role || '')) return `m:${p.mover}`;
  if (p.seg) return `s:${p.role}:${(String(p.code || '').match(/^[A-Z]+(-\d+)?/) || [''])[0]}`;
  return `c:${p.code}`;
}

/** One offset per prim (same order), scaled by `amount`. Handles follow the front of their leaf. */
export function explodeOffsets(prims, amount = 1) {
  let x0 = Infinity, x1 = -Infinity;
  for (const p of prims) { const x = cx(p); if (isFinite(x)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } }
  const mid = isFinite(x0) ? (x0 + x1) / 2 : 0;
  const counters = {}, seen = new Map(), frontOf = new Map();
  const raw = prims.map((p) => {
    let cls = classOf(p.role);
    if (cls === 'handle') return null; // second pass
    const key = `${cls}|${groupKey(p)}`;
    let n = seen.get(key);
    if (n === undefined) { n = counters[cls] = (counters[cls] ?? -1) + 1; seen.set(key, n); }
    const d = EXPLODE_RULES[cls](n, cx(p) < mid ? -1 : 1);
    if (cls === 'front' && p.mover && !frontOf.has(p.mover)) frontOf.set(p.mover, d);
    return d;
  });
  let h = 0;
  return raw.map((d, i) => {
    if (!d) { const p = prims[i], f = p.mover && frontOf.get(p.mover); d = f ? [f[0], f[1] - 60, f[2]] : EXPLODE_RULES.hw(h++); }
    return d.map((v) => v * amount);
  });
}

// ---------------------------------------------------------------- 3D toggle
const SETTINGS = { amount: 1 };
function toggle(app, amount) {
  const V = app.viewer;
  if (!V?.setExplode) return app.toast('The 3D viewer has no exploded view.');
  const ids = [...app.model.selection].filter((id) => app.model.instances.has(id));
  const E = V.explode, on = E?.to === 1;
  const same = on && (E.ids ? ids.length === E.ids.size && ids.every((id) => E.ids.has(id)) : !ids.length);
  if (amount != null) SETTINGS.amount = amount;
  else if (on && same) { V.setExplode(null); return app.toast('Exploded view closed.'); }
  V.setExplode((prims) => explodeOffsets(prims, SETTINGS.amount), ids.length ? ids : null);
  app.toast(ids.length ? `Exploded view: ${ids.length} selected unit${ids.length > 1 ? 's' : ''} — run again to close.` : 'Exploded view: all units — run again to close.');
}
register.command('exploded-view', (app) => toggle(app), { menu: 'tools', label: 'Exploded view (toggle)', group: 'View', desc: 'Pull the parts of the selected (or all) units apart by role' });
register.command('exploded-more', (app) => toggle(app, Math.min(3, SETTINGS.amount * 1.5)));
register.command('exploded-less', (app) => toggle(app, Math.max(0.3, SETTINGS.amount / 1.5)));

// View menu entry (the menu itself lives in index.html)
REGISTRY.onStart.push(() => {
  if (typeof document === 'undefined') return;
  const dd = document.querySelector('.menu .dropdown [data-cmd="view-iso"]')?.closest('.dropdown');
  if (!dd || dd.querySelector('[data-cmd="exploded-view"]')) return;
  dd.insertAdjacentHTML('beforeend', '<hr /><button data-cmd="exploded-view">Exploded view</button><button data-cmd="exploded-more">Explode further</button><button data-cmd="exploded-less">Explode less</button>');
});

register.sq({
  'Exploded view (toggle)': 'Pamje e shpërthyer (ndiz/fik)', 'Exploded view': 'Pamje e shpërthyer', 'Explode further': 'Shpërthe më shumë', 'Explode less': 'Shpërthe më pak',
  'Pull the parts of the selected (or all) units apart by role': 'Ndaji pjesët e elementeve të zgjedhur (ose të gjithave) sipas rolit',
  'Exploded view closed.': 'Pamja e shpërthyer u mbyll.', 'Exploded view: all units — run again to close.': 'Pamje e shpërthyer: të gjitha elementet — përsërite për ta mbyllur.',
  'The 3D viewer has no exploded view.': 'Pamja 3D nuk ka pamje të shpërthyer.',
});
