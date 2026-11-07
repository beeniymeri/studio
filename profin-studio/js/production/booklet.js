// Assembly instructions (roadmap item 17): an A4 booklet per unit — the parts in assembly order (bottom, sides,
// top and rails, back, shelves, drawers, fronts, plinth), one exploded step per group with the parts already in place
// drawn pale, hardware callouts with codes — and a one-page summary of the whole project for the workshop wall.
// Pure string builders over a CNC job (machining.js buildJob); `offsets(boxes)` gives each box its exploded offset.

import { assemblySteps, explodedSVG } from './assembly.js';
import { cabinetScene } from './cabinet3d.js';
import { printPage } from './printables.js';
import { materialName } from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SKIP = new Set(['Worktop']);
/** Which step a hardware line is fitted in (by its name and code); the rest goes to the last step. */
const HW_STEP = [
  [/leg|foot|level/i, 'bottom'], [/cam|dowel|connector|bolt|confirmat|minifix|screw/i, 'sides'], [/back|nail|staple/i, 'back'],
  [/shelf|pin|support/i, 'shelves'], [/runner|drawer|slide|tandem|legrabox|box/i, 'drawers'], [/hinge|plate|handle|knob|tab|push|damper|lift|stay|flap/i, 'fronts'],
  [/kick|clip|plinth|skirting/i, 'plinth'],
];
const hwStep = (h) => (HW_STEP.find(([re]) => re.test(`${h.name} ${h.code}`)) || [0, null])[1];

/** The instructions for one unit: { unit, parts, steps: [{ n, key, label, parts, hardware, svg }], hardware }. */
export function unitInstructions(u, { offsets = (b) => b, w = 340, h = 250 } = {}) {
  const parts = u.panels.filter((P) => !SKIP.has(P.role));
  const boxes = offsets(cabinetScene(u).boxes);
  const groups = assemblySteps(parts);
  // connectors from the machining (cams, dowels) and the unit's hardware lines, each to the step it is fitted in
  const ops = (type) => u.panels.reduce((a, P) => a + P.ops.filter((o) => o.type === type).reduce((s, o) => s + (o.count || 1), 0), 0);
  const hardware = [
    ...(u.piece ? [] : [['MINIFIX_CAM', 'CAM-15', 'Cam connector (housing + bolt)'], ['DOWEL', 'DW-8X35', 'Wooden dowel Ø8 × 35']].map(([t, code, name]) => ({ code, name, qty: ops(t), unit: 'pcs', step: 'sides' })).filter((x) => x.qty)),
    ...(u.data?.hardware || []).map((x) => ({ code: x.code, name: x.name, qty: x.qty, unit: x.unit || 'pcs', step: hwStep(x) })),
  ];
  const keys = new Set(groups.map((g) => g.key));
  for (const x of hardware) if (!keys.has(x.step)) x.step = 'fitting';
  const steps = groups.map((g) => ({ ...g, hardware: hardware.filter((x) => x.step === g.key) }));
  const rest = hardware.filter((x) => x.step === 'fitting');
  if (rest.length) steps.push({ key: 'fitting', label: 'Hardware and fitting', parts: [], hardware: rest, n: steps.length + 1 });
  const inSteps = new Set(parts.map((p) => p.code));
  const extra = boxes.filter((b) => !inSteps.has(b.code)).map((b) => b.code);
  steps.forEach((s, i) => {
    const earlier = steps.slice(0, i).flatMap((x) => x.parts.map((p) => p.code)), later = steps.slice(i + 1).flatMap((x) => x.parts.map((p) => p.code));
    s.svg = s.key === 'fitting'
      ? explodedSVG(boxes, { faded: boxes.map((b) => b.code), hidden: extra, explode: 0, offScale: 0, w, h, labels: false })
      : explodedSVG(boxes, { highlight: s.parts.map((p) => p.code), faded: earlier, hidden: [...later, ...extra], w, h });
  });
  return { unit: u, parts, steps, hardware };
}

const qty = (x) => `${x.unit === 'm' ? (+x.qty).toFixed(2) : x.qty}${x.unit && x.unit !== 'pcs' ? ` ${esc(x.unit)}` : ''}`;
const hwList = (list) => (list.length ? `<ul class="hw">${list.map((x) => `<li><b class="mono">${esc(x.code)}</b> ${esc(x.name)} <span>× ${qty(x)}</span></li>`).join('')}</ul>` : '');

/** The A4 booklet: one section per unit (parts table, then the steps two to a row), each unit on new pages. */
export function bookletHTML(job, { offsets } = {}) {
  const units = job.units.filter((u) => u.kind === 'cabinet' && u.panels.length);
  const pages = units.map((u) => {
    const I = unitInstructions(u, { offsets });
    const stepNo = new Map(I.steps.flatMap((s) => s.parts.map((p) => [p.code, s.n])));
    return `<section class="page unit">
      <h2>P${u.pos} · ${esc(u.label || u.name)}${u.size ? ` <span class="hint">${u.size.join(' × ')} mm</span>` : ''}</h2>
      <table><thead><tr><th>Step</th><th>Code</th><th>Part</th><th class="n">L × W × T</th><th>Material</th><th>Barcode</th></tr></thead><tbody>
      ${I.parts.slice().sort((a, b) => (stepNo.get(a.code) || 99) - (stepNo.get(b.code) || 99)).map((p) => `<tr><td class="n">${stepNo.get(p.code) || ''}</td><td class="mono">${esc(p.code)}</td><td>${esc(p.name)}</td><td class="n">${p.L} × ${p.W} × ${p.T}</td><td>${esc(materialName(p.mat))}</td><td class="mono">${esc(u.ids?.[p.code]?.barcode || '')}</td></tr>`).join('')}</tbody></table>
      <div class="steps">${I.steps.map((s) => `<div class="step" data-step="${s.key}"><h3><span class="no">${s.n}</span> ${esc(s.label)}</h3>${s.svg}
        ${s.parts.length ? `<p class="parts">${s.parts.map((p) => `<b class="mono">${esc(p.code)}</b> ${esc(p.name)}`).join(' · ')}</p>` : ''}${hwList(s.hardware)}</div>`).join('')}</div>
    </section>`;
  });
  const css = `<style>.unit h2{margin-top:0}.steps{display:grid;grid-template-columns:1fr 1fr;gap:8px}.step{border:1px solid #c9c9c9;border-radius:8px;padding:6px;break-inside:avoid;page-break-inside:avoid}
    .step h3{margin:0 0 4px;font-size:12px;display:flex;align-items:center;gap:6px}.no{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#1d1d1f;color:#fff;font-size:11px}
    .parts{margin:4px 0}.hw{margin:4px 0 0;padding-left:16px}.hw span{color:#555}.step svg{display:block;margin:0 auto}</style>`;
  return printPage('Assembly instructions', job.project, css + (pages.join('') || '<p>No cabinets in this project.</p>'), { note: 'Exploded steps: the parts of the step in yellow, the parts already in place pale. Check the hardware against the delivery note before you start.' });
}

/** One page for the workshop wall: every unit assembled, with its parts, steps and hardware; hardware totals. */
export function summaryHTML(job, { offsets } = {}) {
  const units = job.units.filter((u) => u.kind === 'cabinet' && u.panels.length);
  const all = new Map();
  const cards = units.map((u) => {
    const I = unitInstructions(u, { offsets, w: 170, h: 130 });
    for (const x of I.hardware) { const k = `${x.code}|${x.unit}`; const a = all.get(k) || { ...x, qty: 0 }; a.qty += +x.qty || 0; all.set(k, a); }
    const boxes = offsets ? offsets(cabinetScene(u).boxes) : cabinetScene(u).boxes;
    return `<div class="card"><div class="t"><b>P${u.pos}</b> ${esc(u.label || u.name)}</div>${explodedSVG(boxes, { explode: 0, offScale: 0, w: 170, h: 120, labels: false })}
      <div class="m">${u.size ? `${u.size.join(' × ')} mm · ` : ''}${I.parts.length} parts · ${I.steps.length} steps</div></div>`;
  });
  const hw = [...all.values()].sort((a, b) => a.code.localeCompare(b.code));
  const css = `<style>.wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}.card{border:1px solid #c9c9c9;border-radius:6px;padding:4px;break-inside:avoid}
    .card .t{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.card .m{color:#555;font-size:9.5px}.card svg{display:block;margin:0 auto;height:96px}
    .cols{columns:3;column-gap:14px;font-size:10px}.cols div{break-inside:avoid}</style>`;
  const body = `<div class="wall">${cards.join('')}</div>
    <h2>Hardware for the whole project</h2><div class="cols">${hw.map((x) => `<div><b class="mono">${esc(x.code)}</b> ${esc(x.name)} × ${qty(x)}</div>`).join('')}</div>`;
  return printPage('Assembly overview', job.project, css + body, { landscape: true, note: `${units.length} units. Order of work per unit: bottom, sides, top and rails, back, shelves, drawers, fronts, plinth — the booklet has each step.` });
}
