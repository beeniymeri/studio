// Quick editor: one-click edits for the selected unit(s) — width presets, board thickness presets,
// door split, equal drawers, mirror, all-white / swap front ↔ carcass colour, reset part
// colours, and "apply to all similar" (copy look to every unit, copy size & construction to every
// unit of the same type). Works on one unit or a multi-selection; each click is one undo step.

import { register } from '../core/registry.js';

const WIDTHS = [300, 400, 450, 500, 600, 800, 900, 1000, 1200];
const THICK = [16, 18, 19, 22];

const cabDefs = (app) => [...new Set(app.model.selected().map((i) => i.defId))].map((id) => app.model.definitions.get(id)).filter((d) => d?.kind === 'cabinet');
/** Apply fn(spec, def) to every selected unit's definition in one undo step. */
function onSelected(app, label, fn, { quiet } = {}) {
  const defs = cabDefs(app);
  if (!defs.length) { app.toast('Select one or more units first.'); return 0; }
  app.model.op(label, () => defs.forEach((d) => app.model.updateDefinition(d.id, (def) => fn(def.spec, def))));
  const copies = defs.reduce((a, d) => a + app.model.usageOf(d.id), 0);
  if (!quiet) app.toast(`${label}${copies > 1 ? ` · ${copies} units` : ''}`);
  return defs.length;
}

const LOOK = ['mat.front', 'mat.body', 'mat.back', 'mat.kick', 'mat.glass', 'handle', 'handleless', 'legStyle', 'edges', 'frontStyle'];
const BUILD = ['h', 'd', 'plinth', 't', 'ft', 'bt', 'bottomMode', 'topMode', 'topPlace', 'backMode', 'railDepth', 'grooveInset', 'grooveDepth', 'kickboard', 'gaps', 'edges', 'hinge', 'runner', 'lift'];
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const setP = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ??= {}), o); t[last] = v; };
/** Copy the listed spec paths from a source spec onto other cabinet definitions. */
export function copySpec(src, targets, paths) {
  let n = 0;
  for (const d of targets) {
    if (d.spec === src) continue;
    let ch = false;
    for (const p of paths) { const v = getP(src, p); if (v === undefined) continue; const j = JSON.stringify(v); if (JSON.stringify(getP(d.spec, p)) !== j) { setP(d.spec, p, JSON.parse(j)); ch = true; } }
    if (ch) n++;
  }
  return n;
}
export function mirrorSpec(s) {
  s.hingeSide = s.hingeSide === 'right' ? 'left' : 'right';
  if (s.blindSide) s.blindSide = s.blindSide === 'right' ? 'left' : 'right';
  if (s.side) s.side = s.side === 'right' ? 'left' : 'right';
  if (s.endLeft !== s.endRight) [s.endLeft, s.endRight] = [s.endRight, s.endLeft];
}

for (const w of WIDTHS) register.command(`qe-w-${w}`, (app) => onSelected(app, `Width ${w} mm`, (s) => { s.w = w; }));
for (const t of THICK) register.command(`qe-t-${t}`, (app) => onSelected(app, `Board thickness ${t} mm`, (s) => { s.t = t; }));
for (const n of [1, 2, 3, 4]) register.command(`qe-doors-${n}`, (app) => onSelected(app, `${n} door${n > 1 ? 's' : ''} side by side`, (s) => { for (const z of s.zones || []) if (['door', 'glass', 'flap'].includes(z.kind)) z.n = n; }));
register.command('qe-eq-drawers', (app) => onSelected(app, 'Equal drawers', (s) => { for (const z of s.zones || []) if (z.kind === 'drawer') z.h = null; }));
register.command('qe-mirror', (app) => onSelected(app, 'Mirror (hinges & sides)', mirrorSpec));
register.command('qe-white', (app) => onSelected(app, 'All white', (s) => { s.mat.body = 'C-WHITE'; s.mat.front = 'F-WHITE'; s.mat.back = 'B-WHITE'; }));
register.command('qe-swap', (app) => onSelected(app, 'Swap front ↔ carcass colour', (s) => { [s.mat.front, s.mat.body] = [s.mat.body, s.mat.front]; }));
register.command('qe-reset-parts', (app) => onSelected(app, 'Part colours reset', (s) => { s.overrides = {}; }));
register.command('qe-floor', (app) => {
  const sel = app.model.selected().filter((i) => !i.locked);
  if (!sel.length) return app.toast('Select something first.');
  app.model.op('On the floor', () => sel.forEach((s) => app.model.updateInstance(s.id, (i) => { i.pos[2] = 0; })));
});
register.command('qe-look-all', (app) => {
  const src = cabDefs(app)[0];
  if (!src) return app.toast('Select the unit whose look you want to copy.');
  const all = [...app.model.definitions.values()].filter((d) => d.kind === 'cabinet');
  let n = 0;
  app.model.op('Copy look to all units', () => { n = copySpec(src.spec, all, LOOK); app.model.emit('reset'); });
  app.toast(n ? `Look copied to ${n} other unit type${n > 1 ? 's' : ''}.` : 'All units already look like this.');
});
register.command('qe-build-type', (app) => {
  const src = cabDefs(app)[0];
  if (!src) return app.toast('Select the unit to copy from.');
  const all = [...app.model.definitions.values()].filter((d) => d.kind === 'cabinet' && d.spec.type === src.spec.type);
  let n = 0;
  app.model.op('Copy size & construction', () => { n = copySpec(src.spec, all, BUILD); app.model.emit('reset'); });
  app.toast(n ? `Height, depth & construction copied to ${n} other unit${n > 1 ? 's' : ''} of this type.` : 'Nothing to change.');
});

const btn = (cmd, label, title = '') => `<button class="btn" data-act="${cmd}" ${title ? `title="${title}"` : ''}>${label}</button>`;
const body = (spec) => `<div class="qe-row"><span>Width</span>${WIDTHS.map((w) => `<button class="btn ${spec?.w === w ? 'on' : ''}" data-act="qe-w-${w}">${w}</button>`).join('')}</div>
  <div class="qe-row"><span>Boards</span>${THICK.map((t) => `<button class="btn ${spec?.t === t ? 'on' : ''}" data-act="qe-t-${t}" title="Carcass thickness — the outer size stays">${t}</button>`).join('')}</div>
  <div class="qe-row"><span>Doors</span>${[1, 2, 3, 4].map((n) => btn(`qe-doors-${n}`, `${n}×`, 'Doors side by side in every door row')).join('')}${btn('qe-eq-drawers', '☰ Equal drawers')}</div>
  <div class="btn-row">${btn('qe-mirror', '⇋ Mirror', 'Swap hinge side, blind/corner side and end panels')}${btn('qe-floor', '⤓ On the floor')}${btn('qe-white', '⬜ All white')}${btn('qe-swap', '⇅ Front ↔ carcass', 'Swap the front and carcass colours')}${btn('qe-reset-parts', '↺ Part colours', 'Remove the per-part colour overrides')}</div>
  <div class="btn-row">${btn('qe-look-all', 'Copy look to all units', 'Fronts, carcass, handles, legs and edging on every unit')}${btn('qe-build-type', 'Copy size & build to same type', 'Height, depth, plinth, boards, construction and hardware on every unit of this type')}</div>`;

register.inspector({ id: 'qe', title: 'Quick edit', applies: () => true, html: (spec) => body(spec) });
register.inspector({ id: 'qe-multi', title: 'Quick edit (all selected units)', kinds: ['multi'], applies: (s, d, sel) => sel.some((i) => globalThis.app?.model.definitions.get(i.defId)?.kind === 'cabinet'), html: () => body(null) });

if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.qe-row { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; margin: 3px 0; }
    .qe-row > span { width: 48px; font-size: 11px; color: var(--muted); } .qe-row .btn { padding: 3px 6px; font-size: 11px; min-width: 0; }
    .qe-row .btn.on { border-color: var(--accent); color: var(--accent); }`;
  document.head.appendChild(st);
}

register.sq({
  'Quick edit': 'Ndryshim i shpejtë', 'Quick edit (all selected units)': 'Ndryshim i shpejtë (të gjithë elementet e zgjedhur)', Width: 'Gjerësia', Boards: 'Pllakat', Doors: 'Dyert',
  '☰ Equal drawers': '☰ Sirtarë të barabartë', '⇋ Mirror': '⇋ Pasqyro', '⤓ On the floor': '⤓ Në dysheme', '⬜ All white': '⬜ Krejt e bardhë', '⇅ Front ↔ carcass': '⇅ Fronti ↔ trupi',
  '↺ Part colours': '↺ Ngjyrat e pjesëve', 'Copy look to all units': 'Kopjo pamjen te të gjithë elementet', 'Copy size & build to same type': 'Kopjo përmasat & ndërtimin te i njëjti lloj',
  'Carcass thickness — the outer size stays': 'Trashësia e trupit — përmasat e jashtme mbeten', 'Doors side by side in every door row': 'Dyer krah për krah në çdo rresht dyersh',
  'Swap hinge side, blind/corner side and end panels': 'Ndërro anën e menteshave, anën e verbër/këndore dhe panelet fundore', 'Swap the front and carcass colours': 'Ndërro ngjyrat e frontit dhe trupit',
  'Remove the per-part colour overrides': 'Hiq ngjyrat e veçanta të pjesëve', 'Fronts, carcass, handles, legs and edging on every unit': 'Frontet, trupi, dorezat, këmbët dhe kantet në çdo element',
  'Height, depth, plinth, boards, construction and hardware on every unit of this type': 'Lartësia, thellësia, bazamenti, pllakat, ndërtimi dhe pajisjet në çdo element të këtij lloji',
  'Select one or more units first.': 'Zgjidh së pari një ose më shumë elemente.', 'Equal drawers': 'Sirtarë të barabartë', 'All white': 'Krejt e bardhë', 'On the floor': 'Në dysheme',
});
