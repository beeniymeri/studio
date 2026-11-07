// PROFIN CNC workspace (Tools → CNC workspace…): one dialog for the panel list with barcode scan, the 2D
// operation editor (drag, mouse connectors, add / change / delete ops — saved with the project), the
// machining simulator, the health audit and — in advanced mode — process profile, production materials,
// learning lab, saw templates, DXF reference import and the CAM catalogue.

import { buildJob, MACHINES, machineById, OP_TYPES, TOOLS, panelGroups, PROCESS_GROUPS, machineUnitData, PLAN_FLAGS, planOpts, backGroovePlace, validatePanel, CONNECTOR_RECIPES } from './machining.js';
import { ensureEdits, makeOp, editAdd, editOverride, editDelete, editMove, editReset, placeConnector, verifyConnectors, linkedOps, editPlan } from './edits.js';
import { allRecipes, recipeById, recipeOps, saveRecipe, deleteRecipe, userRecipes } from './recipes.js';
import { loadHead, saveHead, resetHead, HEAD_PRESETS, BANKS, ROLES as HEAD_ROLES } from './head.js';
import { setupSheetHTML } from './printables.js';
import { mountEditor } from './editor2d.js';
import { mountSimulator, jobTime, fmtTime } from './simulator.js';
import { postTabHTML, postActions, choosePost } from './postview.js';
import { auditJob, auditHTML, auditCSV } from './audit.js';
import { loadProcess, saveProcess, CAM_PROGRAMS, STRATEGIES, MATERIAL_CLASSES, feedsFor, COMP, LEADS, FEED_MODES, defaultProcess } from './process.js';
import { PROD_ROLES, productionSettings, materialKeys, setAlias, machineDB, parseMachineMaterials, saveMachineMaterials, DEFAULT_ALIAS_MACHINE } from './prodmat.js';
import * as LN from './learn.js';
import { parseDXF, layerAudit, referencePanel, comparePanels } from './dxfref.js';
import { panelSVG } from './reports.js';
import { cutRows, jobPackage, testPackage, panelGcode, safeName, VERIFY_NOTE } from './exports.js';
import { zipStore } from './barcode.js';
import { allBoards, materialName } from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const UIKEY = 'profin-cnc-ws';
const ui = () => { try { return { mode: 'simple', tab: 'editor', snap: 5, ...JSON.parse(localStorage.getItem(UIKEY) || '{}') }; } catch { return { mode: 'simple', tab: 'editor', snap: 5 }; } };
const saveUi = (u) => { try { localStorage.setItem(UIKEY, JSON.stringify({ mode: u.mode, tab: u.tab, snap: u.snap })); } catch { /* storage unavailable */ } };
const SKIP = new Set(['Glass', 'Worktop']);
const SIMPLE_TYPES = ['DRILL', 'SHELF_LINE', 'HINGE_CUP', 'HANDLE_DRILL', 'GROOVE', 'BACK_GROOVE', 'LED_SLOT', 'POCKET', 'CUTOUT', 'DOWEL', 'MINIFIX_CAM'];
const sel = (id, opts, v, attrs = '') => `<select id="${id}" ${attrs}>${opts.map((o) => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
const num = (id, v, step = 0.1, w = 70) => `<input id="${id}" type="number" step="${step}" value="${esc(v ?? '')}" style="width:${w}px"/>`;
const blob = (data, type) => new Blob([data], { type });
const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result)); r.onerror = rej; r.readAsArrayBuffer(f); });

/** Find a panel by a scanned code: copy barcode, base barcode, Part ID or "P<pos>-<code>". */
export function findScan(job, code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  for (const u of job.units) for (const P of u.panels) {
    const id = u.ids[P.code] || {};
    if ([id.barcode, id.base, id.partId, `P${u.pos}-${P.code}`].some((x) => x && String(x).toUpperCase() === c)) return { u, P, id };
  }
  // a copy barcode of a panel group whose other copies share the base
  const base = c.replace(/-C\d+$/, '');
  for (const u of job.units) for (const P of u.panels) if ((u.ids[P.code]?.base || '').toUpperCase() === base) return { u, P, id: u.ids[P.code] };
  return null;
}

export async function openWorkspace(app, { settings, saveSettings, optsOf }) {
  const { buildDef } = await import('../core/catalog.js');
  const S = { ...ui(), job: null, unit: null, code: null, op: null, editMode: 'select', ref: null, editor: null, sim: null, process: null, machine: null };
  const project = app.projectName?.() || 'Kitchen project';
  const rebuild = () => {
    const s = settings();
    S.machine = machineById(s.machine);
    S.process = loadProcess(S.machine.id);
    S.job = buildJob(app.model, buildDef, { project, machineId: s.machine, opts: optsOf(s) });
    const u = S.job.units.find((x) => x.defId === S.unit?.defId && x.pos === S.unit?.pos) || S.job.units.find((x) => x.defId === S.unit?.defId) || S.job.units[0] || null;
    S.unit = u;
    const P = u?.panels.find((p) => p.code === S.code) || u?.panels.find((p) => !SKIP.has(p.role) && p.ops.length) || u?.panels[0] || null;
    S.code = P?.code || null;
    if (S.op && !P?.ops.some((o) => o.id === S.op)) S.op = null;
  };
  rebuild();
  if (!S.job.units.length) return app.toast('Add some units first — there is nothing to machine yet.');
  const panel = () => S.unit?.panels.find((p) => p.code === S.code) || null;
  const opSel = () => panel()?.ops.find((o) => o.id === S.op) || null;

  /** Rebuild only the edited unit (fast; every copy of that unit gets the new panels) — the full job follows later. */
  const quick = (defId) => {
    const s = settings();
    const j = buildJob({ definitions: app.model.definitions, instances: new Map([['Q', { id: 'Q', defId }]]), room: app.model.room }, buildDef, { project, machineId: s.machine, opts: optsOf(s) });
    const nu = j.units[0];
    if (!nu) return rebuild();
    for (const u of S.job.units) if (u.defId === defId) Object.assign(u, { panels: nu.panels, edits: nu.edits, warnings: nu.warnings, stats: nu.stats, plan: nu.plan });
  };
  let fullT = 0;
  const scheduleFull = () => { clearTimeout(fullT); fullT = setTimeout(() => { if (!body.isConnected) return; const keep = S.tab; rebuild(); if (keep === S.tab && !S.dragging) render(); }, 700); };
  /**
   * Write edits into the definition (one undo step), refresh that unit at once (the full job follows), then read
   * back: every connector complete, no connector with a geometry error (design-first: machine limits are only
   * warnings), and every operation / feature the edit expects (`res.expect`) present. Otherwise undo.
   */
  const commit = (label, fn) => {
    const u = S.unit;
    if (!u) return false;
    const before = new Set(u.panels.flatMap((p) => p.ops.filter((o) => o.link && o.errors?.length).map((o) => o.id)));
    let res;
    try {
      app.model.op(`CNC: ${label}`, () => app.model.updateDefinition(u.defId, (d) => { res = fn(ensureEdits(d), u.panels); if (res && res.ok === false) throw new Error(res.error); }));
    } catch (e) { app.toast(e.message || String(e)); return false; }
    quick(u.defId);
    const list = S.unit.panels.filter((p) => !SKIP.has(p.role)), v = verifyConnectors(list);
    const geo = list.flatMap((p) => p.ops.filter((o) => o.link && o.errors?.length && !before.has(o.id)).map((o) => `${p.code} ${o.type}: ${o.errors[0]}`));
    const have = new Set(list.flatMap((p) => p.ops.flatMap((o) => [o.id, o.feature])));
    const lost = (res?.expect || []).filter((x) => !have.has(x));
    const why = !v.ok ? `connector ${v.bad[0].link} would be incomplete (${v.bad[0].missing.join(', ') || 'duplicate roles'})` : geo.length ? `connector geometry: ${geo[0]}` : lost.length ? `read-back did not find ${lost.length} saved operation(s) (${lost[0]})` : '';
    if (why) {
      app.model.undo(); app.model.redoStack = []; rebuild(); render();
      app.toast(`Not saved — ${why}.`);
      return false;
    }
    render();
    scheduleFull();
    return res || true;
  };

  // ---------------------------------------------------------------- layout
  const tabs = () => [['editor', 'Editor'], ['cab3d', 'Cabinet 3D'], ['sim', 'Simulator'], ['post', 'Post'], ['plan', 'Auto plan'], ['recipes', 'Recipes'], ['audit', 'Audit'], ...(S.mode === 'advanced' ? [['process', 'Process'], ['head', 'Head'], ['materials', 'Materials'], ['lab', 'Learning lab'], ['templates', 'Saw templates'], ['reference', 'DXF reference'], ['cam', 'CAM catalogue']] : [])];
  const partList = (filter = '') => {
    const f = filter.toLowerCase();
    const byDef = new Map();
    for (const u of S.job.units) (byDef.get(u.defId) || byDef.set(u.defId, []).get(u.defId)).push(u);
    return [...byDef.values()].map((us) => {
      const u = us[0], list = u.panels.filter((p) => !SKIP.has(p.role) && (!f || `${p.code} ${p.name} ${u.name} ${u.label}`.toLowerCase().includes(f)));
      if (!list.length) return '';
      const open = us.some((x) => x === S.unit) || !!f;
      return `<details ${open ? 'open' : ''} style="margin:2px 0"><summary style="cursor:pointer"><b>${us.map((x) => `P${x.pos}`).join(',')}</b> ${esc(u.name)}${u.edits ? ' ✎' : ''}</summary>${list.map((p) => `<button class="btn" data-ws-panel="${u.pos}|${esc(p.code)}" style="display:block;width:100%;text-align:left;margin:2px 0;padding:3px 6px;${u === S.unit && p.code === S.code ? 'outline:2px solid var(--accent,#2563eb)' : ''}">${esc(p.code)} <span class="hint">${p.L}×${p.W} · ${p.ops.length}${p.edited ? ' ✎' : ''}</span></button>`).join('')}</details>`;
    }).join('');
  };
  const machineSel = () => sel('ws-machine', MACHINES.map((m) => [m.id, `${m.maker} — ${m.family}`]), S.machine.id, 'style="max-width:260px"');
  const shell = () => `<div class="cnc-ws" style="display:grid;grid-template-columns:minmax(180px,240px) minmax(0,1fr) minmax(220px,300px);gap:10px;align-items:start">
    <aside><label class="hint">Scan label barcode</label><input id="ws-scan" placeholder="Scan or type a barcode…" autocomplete="off" style="width:100%"/>
      <input id="ws-find" placeholder="Filter panels…" style="width:100%;margin:6px 0"/><div id="ws-parts" style="max-height:62vh;overflow:auto">${partList()}</div></aside>
    <main><div class="rtabs" id="ws-tabs">${tabs().map(([k, l]) => `<button data-ws-tab="${k}" class="${k === S.tab ? 'on' : ''}">${l}</button>`).join('')}</div><div id="ws-main"></div></main>
    <aside id="ws-side"></aside></div>`;
  const body = app.modal('CNC workspace', shell(), {
    actions: `${machineSel()}<button class="btn" id="ws-mode">${S.mode === 'advanced' ? 'Simple mode' : 'Advanced mode'}</button><button class="btn" id="ws-pkg">Job package (ZIP)</button><button class="btn" id="ws-setup">Setup sheet</button><button class="btn" id="ws-test">Test piece</button>`,
  });

  // ---------------------------------------------------------------- side panel (identity + ops)
  const sideHTML = () => {
    const P = panel(), u = S.unit;
    if (!P) return '<p class="hint">No panel selected.</p>';
    const id = u.ids[P.code] || {}, op = opSel(), adv = S.mode === 'advanced';
    let h = `<h4 style="margin:4px 0">${esc(P.code)} · ${esc(P.name)}</h4><p class="hint">P${u.pos} ${esc(u.name)} · ${P.L} × ${P.W} × ${P.T} mm · ${esc(materialName(P.mat))}<br><span style="font-family:var(--mono)">${esc(id.barcode || '')}</span><br><span style="font-family:var(--mono)">${esc(id.partId || '')}</span></p>`;
    h += `<div style="max-height:30vh;overflow:auto;border:1px solid rgba(128,128,128,.25);border-radius:6px">${P.ops.map((o) => `<div data-ws-op="${esc(o.id)}" style="padding:2px 6px;cursor:pointer;${o.id === S.op ? 'background:rgba(240,109,120,.18)' : ''}${o.errors?.length ? ';color:#b91c1c' : ''}">${esc(OP_TYPES[o.type]?.label || o.type)} <span class="hint">${o.face} ${o.x},${o.y}${o.count > 1 ? ` ×${o.count}` : ''}${o.manual ? ' · manual' : o.edited ? ' · edited' : ''}${o.disabled ? ' · off' : ''}</span></div>`).join('') || '<p class="hint" style="padding:4px">No machining.</p>'}</div>`;
    if (op) {
      const f = (k, label, step) => (op[k] !== undefined ? `<label style="display:inline-block;margin:2px 6px 2px 0">${label} ${num(`wo-${k}`, op[k], step)}</label>` : '');
      h += `<h4 style="margin:8px 0 4px">${esc(OP_TYPES[op.type]?.label || op.type)}</h4><div>
        <label>Face ${sel('wo-face', ['TOP', 'BOTTOM', 'LEFT', 'RIGHT', 'FRONT', 'BACK'], op.face)}</label><br>
        ${f('x', 'X')}${f('y', 'Y')}${f('depth', 'Depth')}${f('dia', 'Ø')}${f('width', 'Width')}${f('w', 'W')}${f('h', 'H')}${f('length', 'Length')}${adv ? f('count', 'Count', 1) + f('pitch', 'Pitch') : ''}
        ${op.type === 'BACK_GROOVE' ? `<br><label>Reference edge ${sel('wo-ref', op.axis === 'Y' ? [['SHORT_EDGE_1', 'left end (x 0)'], ['SHORT_EDGE_2', 'right end (x L)']] : [['LONG_EDGE_1', 'front edge (y 0)'], ['LONG_EDGE_2', 'rear edge (y W)']], op.refEdge || (op.axis === 'Y' ? 'SHORT_EDGE_2' : 'LONG_EDGE_2'))}</label><br><label>Groove centre from it ${num('wo-roff', op.rearOffset ?? '', 0.5)}</label> <label>End clearance ${num('wo-endc', op.endClearance ?? '', 0.5)}</label>` : ''}
        ${adv ? `<br><label>Tool ${sel('wo-tool', [['AUTO', 'AUTO'], ...TOOLS.map((t) => [t.id, `${t.id} · ${t.name}`])], op.tool, 'style="max-width:220px"')}</label><br><label><input type="checkbox" id="wo-disabled" ${op.disabled ? 'checked' : ''}/> Skip on the machine</label>` : ''}
        ${op.link ? `<p class="hint">Linked ${esc(op.link)} — ${linkedOps(S.unit.panels, op).length} operations move and delete together.</p>` : ''}
        ${op.errors?.length ? `<p class="hint" style="color:#b91c1c">✗ ${esc(op.errors.join('; '))}</p>` : ''}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px"><button class="btn primary" data-ws="op-apply">Apply</button><button class="btn" data-ws="op-delete">Delete</button></div></div>`;
    }
    const types = adv ? Object.keys(OP_TYPES) : SIMPLE_TYPES;
    h += `<details ${op ? '' : 'open'} style="margin-top:8px"><summary><b>Add operation</b></summary>
      <label>Type ${sel('wa-type', types.map((t) => [t, OP_TYPES[t].label]), 'DRILL')}</label><br><label>Face ${sel('wa-face', ['TOP', 'BOTTOM', 'LEFT', 'RIGHT', 'FRONT', 'BACK'], 'TOP')}</label><br>
      <label>X ${num('wa-x', Math.round(P.L / 2))}</label> <label>Y ${num('wa-y', Math.round(P.W / 2))}</label><br>
      <label>Ø / width ${num('wa-size', '')}</label> <label>Depth ${num('wa-depth', '')}</label><br>
      <label>Length / W ${num('wa-len', '')}</label> <label>H ${num('wa-h', '')}</label><br>
      <label>Count ${num('wa-count', 1, 1, 50)}</label> <label>Pitch ${num('wa-pitch', 32, 1, 50)}</label> <label>Axis ${sel('wa-axis', ['X', 'Y'], 'X')}</label>
      <div style="margin-top:4px"><button class="btn primary" data-ws="op-add">Add</button></div><p class="hint">Empty fields use the operation's defaults; the tool is chosen automatically.</p></details>
      ${P.edited ? '<button class="btn" data-ws="panel-reset" style="margin-top:6px">Reset this panel\'s manual edits</button>' : ''}`;
    return h;
  };

  // ---------------------------------------------------------------- main tabs
  const tabHTML = {
    editor: () => {
      const P = panel();
      if (!P) return '<p class="hint">Pick a panel on the left.</p>';
      return `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0">
        <button class="btn${S.editMode === 'select' ? ' primary' : ''}" data-ws="mode-select">Select / move</button>
        <button class="btn${S.editMode === 'connector' ? ' primary' : ''}" data-ws="mode-connector">Place connector with the mouse</button>
        <label>Snap ${sel('ws-snap', [['0', 'free'], ['1', '1 mm'], ['5', '5 mm'], ['32', '32 mm']], String(S.snap))}</label>
        <span class="hint">${S.editMode === 'connector' ? 'Click near a joint edge (purple) — each click adds a connector to both panels.' : 'Drag an operation to move it; connectors move with their partner holes.'}</span></div>
        <div id="ws-editor"></div><p class="hint">Changes are saved with the project (Undo works). ${esc(VERIFY_NOTE)}</p>`;
    },
    sim: () => (panel() ? `<div id="ws-sim"></div><div style="margin-top:6px"><button class="btn" data-ws="job-time">Estimate machine time for the whole job</button> <span id="ws-jobtime" class="hint"></span></div>` : '<p class="hint">Pick a panel.</p>'),
    post: () => postTabHTML(S, panel()),
    audit: () => { const a = auditJob(S.job, { process: S.process }); S.audit = a; return `${auditHTML(a)}<div style="margin-top:6px"><button class="btn" data-ws="audit-csv">Audit CSV</button></div>`; },
    process: () => {
      const p = S.process, c = p.coordinate;
      const rows = PROCESS_GROUPS.map((g) => { const v = p.groups[g.id]; const k = (n) => `pg-${g.id}-${n}`; return `<tr><td><input type="checkbox" id="${k('enabled')}" ${v.enabled ? 'checked' : ''}/></td><td>${esc(g.label)}</td><td>${num(k('order'), v.order, 1, 54)}</td>
        <td>${sel(k('tool'), [['', 'AUTO'], ...TOOLS.map((t) => [t.id, t.id])], v.toolMode === 'MANUAL' ? v.tool : '', 'style="max-width:110px"')}</td><td>${sel(k('feedMode'), FEED_MODES, v.feedMode)}</td><td>${num(k('feed'), v.feed, 100, 64)}</td><td>${num(k('plunge'), v.plunge, 100, 64)}</td><td>${num(k('rpm'), v.rpm, 500, 64)}</td>
        <td>${num(k('allowance'), v.allowance, 0.1, 50)}</td><td>${num(k('zOffset'), v.zOffset, 0.1, 50)}</td><td>${num(k('stepPercent'), v.stepPercent, 5, 50)}</td><td>${sel(k('comp'), COMP, v.comp)}</td><td>${sel(k('entry'), LEADS, v.entry)}</td></tr>`; }).join('');
      return `<p class="hint">Process profile for <b>${esc(S.machine.maker)} — ${esc(S.machine.family)}</b> (${esc(p.status)}). Saved in this browser per machine. Switched-off groups stay in the design but are left out of G-code, queue and simulation.</p>
        <div style="overflow:auto"><table class="grid"><thead><tr><th>On</th><th>Process group</th><th>Order</th><th>Tool</th><th>Feeds from</th><th>Feed</th><th>Plunge</th><th>RPM</th><th>Allow.</th><th>Z off.</th><th>Step %</th><th>Comp.</th><th>Entry</th></tr></thead><tbody>${rows}</tbody></table></div>
        <h4>Machine coordinates</h4><label>Origin ${sel('pc-origin', ['LOWER_LEFT', 'LOWER_RIGHT', 'UPPER_LEFT', 'UPPER_RIGHT'], c.origin)}</label> <label>Rotation ${sel('pc-rotation', ['0', '90', '180', '270'], String(c.rotation || 0))}</label>
        <label><input type="checkbox" id="pc-mirrorX" ${c.mirrorX ? 'checked' : ''}/> Mirror X</label> <label><input type="checkbox" id="pc-mirrorY" ${c.mirrorY ? 'checked' : ''}/> Mirror Y</label> <label>Axes ${sel('pc-system', ['X+Y+', 'X+Y-', 'X-Y+', 'X-Y-'], c.system)}</label>
        <label><input type="checkbox" id="pc-apply" ${c.applyToExports ? 'checked' : ''}/> Apply to G-code (DXF stays panel-local)</label>
        <p><label>Material class for cutting data ${sel('pc-mat', [['AUTO', 'AUTO (from the board)'], ...Object.entries(MATERIAL_CLASSES).map(([k, m]) => [k, m.label])], p.materialClass)}</label> <label><input type="checkbox" id="pc-gbt" ${p.optimizer.groupByTool ? 'checked' : ''}/> Group by tool</label></p>
        <div style="display:flex;gap:6px"><button class="btn primary" data-ws="proc-save">Save profile</button><button class="btn" data-ws="proc-reset">Defaults</button><button class="btn" data-ws="proc-queue">Process queue CSV</button></div>`;
    },
    materials: () => {
      const ps = productionSettings(app.model), boards = allBoards().filter((b) => b.group !== 'Worktops' && b.group !== 'Glass');
      const keys = materialKeys(S.job), db = machineDB(ps.machine || DEFAULT_ALIAS_MACHINE);
      const dl = `<datalist id="pm-names">${db.materials.map((m) => `<option value="${esc(m.name)}">`).join('')}</datalist>`;
      return `<p class="hint">Production materials go into every saw / CNC export. <b>Real</b> mode swaps material and thickness per role from this project profile; machine aliases give the name your machine software knows (fallback without decor).</p>
        <label>Mode ${sel('pm-mode', [['design', 'Design materials'], ['real', 'Real production materials']], ps.mode)}</label> <label>Alias machine ${sel('pm-machine', MACHINES.map((m) => [m.id, `${m.maker} — ${m.family}`]), ps.machine || DEFAULT_ALIAS_MACHINE, 'style="max-width:240px"')}</label>
        <table class="grid"><thead><tr><th>Role</th><th>Board</th><th>Thickness</th></tr></thead><tbody>${PROD_ROLES.map(([k, l]) => `<tr><td>${esc(l)}</td><td>${sel(`pm-r-${k}-mat`, [['', '— keep design —'], ...boards.map((b) => [b.code, `${b.name} (${b.t})`])], ps.roles?.[k]?.mat || '')}</td><td>${num(`pm-r-${k}-T`, ps.roles?.[k]?.T || '', 0.1, 60)}</td></tr>`).join('')}</tbody></table>
        <h4>Machine material names</h4>${dl}<table class="grid"><thead><tr><th>Material | decor | T</th><th class="num">Pieces</th><th>Machine material</th><th>Any decor</th></tr></thead><tbody>${keys.map((k, i) => `<tr><td style="font-family:var(--mono)">${esc(k.key)}</td><td class="num">${k.pieces}</td><td><input id="pm-a-${i}" list="pm-names" value="${esc(k.machineMat)}" data-key="${esc(k.key)}" style="width:180px"/></td><td><input type="checkbox" id="pm-any-${i}"/></td></tr>`).join('')}</tbody></table>
        <p><label>Import the machine's material list (.hhm, .xml, .csv, .txt) <input type="file" id="pm-file" accept=".hhm,.xml,.csv,.txt,.dat"/></label> <span class="hint">${db.materials.length} names known</span></p>
        <button class="btn primary" data-ws="pm-save">Save materials</button>`;
    },
    lab: () => {
      const lab = LN.relearn(LN.loadLab(S.machine.id), S.machine), cov = lab.coverage;
      return `<p class="hint">Teach PROFIN your machine's output with real files from that machine. Natives are analysed, never generated; ISO / G-code samples also teach the dialect used for G-code export. ${esc(LN.VERIFY_LEARNED)}</p>
        <p>Status: ${LN.LADDER.map((s) => `<b style="opacity:${s === lab.status ? 1 : 0.35}">${s}</b>`).join(' → ')}</p>
        <p class="hint">Required roles: ${cov.required.map((r) => `${cov.covered.includes(r) ? '✓' : '✗'} ${r}`).join(' · ')}</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><label>Role ${sel('lb-role', [['AUTO', 'from the file name'], ...LN.SAMPLE_ROLES], 'AUTO')}</label><label>Known X ${num('lb-kx', '', 0.1, 60)}</label><label>Y ${num('lb-ky', '', 0.1, 60)}</label><label>depth ${num('lb-kz', '', 0.1, 60)}</label><label>Ø ${num('lb-kd', '', 0.1, 60)}</label>
          <label class="btn">Add sample files<input type="file" id="lb-files" multiple hidden/></label><label class="btn">Import reference folder<input type="file" id="lb-folder" webkitdirectory multiple hidden/></label></div>
        <table class="grid"><thead><tr><th>Sample</th><th>Role</th><th>Format</th><th class="num">Lines</th><th>Markers</th><th>Known-value lines</th><th>SHA-256</th><th></th></tr></thead><tbody>${lab.samples.map((s) => `<tr><td>${esc(s.name)}${s.stored ? '' : ' <span class="hint">(analysis only)</span>'}</td><td>${esc(s.role)}</td><td>${esc(s.analysis.format_guess)}</td><td class="num">${s.analysis.line_count}</td><td>${esc(s.analysis.markers.slice(0, 8).join(' '))}</td><td>${esc(Object.entries(s.analysis.known_value_hits).map(([k, v]) => `${k}:${v.slice(0, 4).join(',')}`).join(' '))}</td><td style="font-family:var(--mono)">${s.analysis.sha256.slice(0, 12)}…</td><td><button class="btn" data-ws-smp="${esc(s.id)}">✕</button></td></tr>`).join('') || '<tr><td colspan="8">No samples yet.</td></tr>'}</tbody></table>
        ${lab.learning?.groups?.length ? `<p class="hint">${lab.learning.groups.map((g) => `${esc(g.role)} ${esc(g.extension)}: ${g.samples} sample(s), ${g.static_lines.length} fixed / ${g.variable_lines.length} variable lines${g.unknown.length ? ` — ${esc(g.unknown[0])}` : ''}`).join('<br>')}</p>` : ''}
        ${lab.dialect ? `<p class="hint">Learned G-code dialect: ${lab.dialect.decimals} decimals, ${lab.dialect.padG ? 'G00/G01' : 'G0/G1'}, ${lab.dialect.lineNumbers ? `line numbers N${lab.dialect.lineNumbers.start}+${lab.dialect.lineNumbers.step}` : 'no line numbers'}, tool change "${esc(lab.dialect.toolChange)}".</p>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:6px"><button class="btn" data-ws="lab-cam">Mark CAM verified</button><button class="btn" data-ws="lab-tested">Mark machine tested</button><button class="btn" data-ws="lab-draft">Back to draft</button>${lab.dialect && panel() ? '<button class="btn primary" data-ws="lab-gcode">G-code of this panel in the learned dialect</button>' : ''}<button class="btn" data-ws="lab-clear">Clear lab</button></div>`;
    },
    templates: () => {
      const saws = MACHINES.filter((m) => m.type === 'SAW');
      S.sawId ||= saws.find((m) => m.id === 'holzher_cut85')?.id || saws[0].id;
      const pkg = LN.loadTemplates(S.sawId), ver = LN.verifyTemplates(pkg);
      return `<p class="hint">Upload real files from your saw software (HHA, NCR, Error.txt, CSV, XML). Originals are kept byte for byte with SHA-256; only formats PROFIN can regenerate (HHA, NCR, learned CSV / XML) are written — static or binary files are never copied. ${esc(LN.VERIFY_LEARNED)}</p>
        <label>Saw ${sel('tp-saw', saws.map((m) => [m.id, `${m.maker} — ${m.family}`]), S.sawId)}</label> <label class="btn">Add template files<input type="file" id="tp-files" multiple hidden/></label> <b>${esc(pkg.status)}</b>
        <table class="grid"><thead><tr><th>File</th><th>Format</th><th>Learned</th><th>SHA-256</th><th>Original</th><th></th></tr></thead><tbody>${pkg.files.map((f, i) => `<tr><td>${esc(f.name)}</td><td>${esc(f.format)}</td><td>${f.conv ? `${esc(f.conv.type.toUpperCase())}${f.conv.type === 'csv' ? ` (${Object.values(f.conv.mapping).filter(Boolean).length} columns mapped)` : f.conv.type === 'xml' ? ` <${esc(f.conv.recordTag)}> ×${f.conv.repeat}` : f.conv.type === 'ncr' ? ` scale ${f.conv.scale}` : ''}` : esc(f.error || 'kept as reference')}</td><td style="font-family:var(--mono)">${f.sha256.slice(0, 12)}…</td><td>${ver[i]?.ok ? '✓ unchanged' : '✗ changed'}</td><td><button class="btn" data-ws-tpl="${esc(f.name)}">✕</button></td></tr>`).join('') || '<tr><td colspan="6">No templates yet.</td></tr>'}</tbody></table>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn primary" data-ws="tp-gen">Generate saw package (ZIP)</button><button class="btn" data-ws="tp-tested">Mark machine tested</button></div>`;
    },
    reference: () => {
      const R = S.ref, P = panel();
      let h = `<p class="hint">Import a DXF of a panel from another CAD / CAM (or a PROFIN export) — layers are read as process, depth and Ø; the reference is compared with the selected panel. Unknown layers are listed, never guessed.</p><label class="btn">Open DXF<input type="file" id="rf-file" accept=".dxf" hidden/></label>`;
      if (!R) return h;
      const cmp = P ? comparePanels(R.panel, P) : null;
      h += `<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px"><div>${panelSVG(R.panel, { w: 320, h: 200 })}<div class="hint">${esc(R.name)} · ${R.panel.L} × ${R.panel.W} · ${R.panel.ops.length} operations</div></div>
        <div>${cmp ? `<p>Against <b>${esc(P.code)}</b>: size ${cmp.sizeMatch ? '✓ matches' : `✗ differs (${P.L} × ${P.W})`} · holes matched ${cmp.matched} · missing in PROFIN ${cmp.missing.length} · extra in PROFIN ${cmp.extra.length} · depth differences ${cmp.depthMismatch.length}</p>${cmp.missing.length ? '<button class="btn primary" data-ws="rf-apply">Add the missing holes to this panel</button>' : ''}` : ''}</div></div>
        <table class="grid"><thead><tr><th>Layer</th><th class="num">Entities</th><th>Recognised</th><th>Source</th><th>Process</th><th class="num">Depth</th><th class="num">Ø</th></tr></thead><tbody>${R.layers.map((l) => `<tr><td style="font-family:var(--mono)">${esc(l.layer)}</td><td class="num">${l.count}</td><td>${l.recognized ? '✓' : l.ignore ? '—' : '✗'}</td><td>${esc(l.source)}</td><td>${esc(l.process)}</td><td class="num">${l.depth ?? ''}</td><td class="num">${l.dia ?? ''}</td></tr>`).join('')}</tbody></table>`;
      return h;
    },
    cab3d: () => (S.unit ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0">${[['iso', 'ISO'], ['front', 'Front'], ['top', 'Top'], ['right', 'Right']].map(([k, l]) => `<button class="btn" data-ws-view="${k}">${l}</button>`).join('')}<button class="btn" data-ws-view="fit">Fit</button>
        <label>Explode <input type="range" id="ws-explode" min="0" max="100" value="${S.explode || 0}" style="width:120px;vertical-align:middle"/></label>
        <span class="hint">P${S.unit.pos} ${esc(S.unit.name)} · click a panel to open it · drag to turn, shift-drag to pan, wheel to zoom, double-click to fit · red = selected, blue = has machining</span></div><div id="ws-cab3d" style="min-height:380px"></div>` : '<p class="hint">Pick a panel.</p>'),
    plan: () => {
      const u = S.unit;
      if (!u) return '<p class="hint">Pick a panel.</p>';
      const base = { ...optsOf(settings()) }, cur = { ...base, ...planOpts(u.plan || {}) }, form = S.planDraft?.defId === u.defId ? S.planDraft.flags : cur;
      const box = (k, l) => `<label style="display:block"><input type="checkbox" id="pl-${k}" ${form[k] !== false ? 'checked' : ''}/> ${esc(l)}</label>`;
      const pv = S.planPreview?.defId === u.defId ? S.planPreview : null;
      return `<p class="hint">Auto plan for <b>P${u.pos} ${esc(u.name)}</b> (every copy of this unit): choose what the generator machines here. ${u.plan ? 'This unit has its own plan.' : 'The unit follows the project CNC settings.'} Manual edits stay on top; applying again replaces the plan, it never duplicates operations.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:4px 12px">
          <label>Shelf-pin rows ${sel('pl-shelfPins', [['shelves', 'Where there are adjustable shelves'], ['full', 'Full height'], ['off', 'None']], form.shelfPins)}</label>
          <label>Carcass connectors ${sel('pl-connector', [['both', 'Cam connector + dowel'], ['minifix', 'Cam connector only'], ['dowel', 'Dowels only'], ['off', 'None']], form.connector)}</label>
          <label>Front decor face ${sel('pl-frontFace', [['AUTO', 'AUTO (visible face)'], ['FRONT', 'Front face'], ['BACK', 'Back face']], form.frontFace || 'AUTO')}</label>
          ${PLAN_FLAGS.filter(([k]) => !['shelfPins', 'connector', 'frontFace'].includes(k)).map(([k, l]) => box(k, l)).join('')}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0"><button class="btn" data-ws="plan-preview">Preview</button><button class="btn primary" data-ws="plan-apply">Apply to this unit</button>${u.plan ? '<button class="btn" data-ws="plan-clear">Back to the project settings</button>' : ''}</div>
        ${pv ? `<table class="grid"><thead><tr><th>Panel</th><th class="num">Now</th><th class="num">With this plan</th><th>Changes</th></tr></thead><tbody>${pv.rows.map((r) => `<tr><td style="font-family:var(--mono)">${esc(r.code)}</td><td class="num">${r.now}</td><td class="num">${r.next}</td><td>${esc(r.diff)}</td></tr>`).join('')}</tbody></table><p class="hint">${pv.total.now} → ${pv.total.next} operations · ${pv.errors} with errors.</p>${pv.svg || ''}` : ''}`;
    },
    recipes: () => {
      const P = panel();
      if (!P) return '<p class="hint">Pick a panel on the left.</p>';
      const list = allRecipes(), r = recipeById(S.recipe) || list[0];
      S.recipe = r.id;
      const a = S.anchor?.code === P.code ? S.anchor : { code: P.code, x: Math.round(P.L / 2), y: Math.round(P.W / 2), face: 'TOP' };
      const pv = S.recipePreview?.code === P.code && S.recipePreview.id === r.id ? S.recipePreview : null;
      return `<p class="hint">Recipes are named groups of operations. Pick one, set the anchor (the centre or start of the group) and its values, preview, then apply — the operations are added to <b>${esc(P.code)}</b> as manual operations (Undo works).</p>
        <label>Recipe ${sel('rc-id', list.map((x) => [x.id, `${x.builtIn ? '' : '★ '}${x.label}`]), r.id, 'style="max-width:360px"')}</label>
        <div style="margin:6px 0"><label>Anchor X ${num('rc-x', a.x)}</label> <label>Y ${num('rc-y', a.y)}</label> <label>Face ${sel('rc-face', ['TOP', 'BOTTOM'], a.face)}</label></div>
        <div style="display:flex;flex-wrap:wrap;gap:4px 12px">${(r.params || []).map((q) => `<label>${esc(q.label)} ${num(`rc-p-${q.k}`, S.recipeVals?.[r.id]?.[q.k] ?? q.def, 0.5)}</label>`).join('') || '<span class="hint">Your own recipe: operations are placed relative to the anchor.</span>'}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0"><button class="btn" data-ws="rc-preview">Preview</button><button class="btn primary" data-ws="rc-apply">Apply to this panel</button>${r.builtIn ? '' : '<button class="btn" data-ws="rc-delete">Delete this recipe</button>'}</div>
        ${pv ? `<div>${panelSVG(pv.panel, { w: 420, h: 220 })}</div><p class="hint">${pv.ops.length} operation(s)${pv.errors.length ? ` · ✗ ${esc(pv.errors[0])}` : ' · all valid'}</p>` : ''}
        <h4>Save as a recipe</h4><p class="hint">Saves this panel's manual operations (${P.ops.filter((o) => o.manual).length}) as a recipe of your own, in this browser.</p>
        <input id="rc-name" placeholder="Recipe name" style="width:220px"/> <button class="btn" data-ws="rc-save">Save recipe</button>${userRecipes().length ? ` <span class="hint">${userRecipes().length} own recipe(s)</span>` : ''}`;
    },
    head: () => {
      const H = S.headDraft?.machine === S.machine.id ? S.headDraft.head : (S.headDraft = { machine: S.machine.id, head: loadHead(S.machine.id) }).head;
      const tools = (orient) => TOOLS.filter((t) => t.kind === 'DRILL' && t.orient === orient || (orient === 'V' && ['HINGE_BIT', 'COUNTERSINK', 'COUNTERBORE'].includes(t.kind))).map((t) => [t.id, `${t.id} · Ø${t.dia}`]);
      return `<p class="hint">Head set-up of <b>${esc(S.machine.maker)} — ${esc(S.machine.family)}</b> (${esc(H.status || 'STARTER_VERIFY_MACHINE')}): the fixed drill bank and the tool changer as they are on your machine. Saved in this browser per machine; the simulator, tool numbers and the audit use it. Check it against the machine's plate and manual.</p>
        <h4>Fixed drill bank</h4><table class="grid"><thead><tr><th>On</th><th>Spindle</th><th>Bank</th><th>Offset</th><th>Tool</th><th>Ø</th><th>Role</th><th></th></tr></thead><tbody>${H.fixed.map((sp, i) => `<tr><td><input type="checkbox" id="hd-f-${i}-on" ${sp.enabled !== false ? 'checked' : ''}/></td><td><input id="hd-f-${i}-id" value="${esc(sp.id)}" style="width:60px"/></td><td>${sel(`hd-f-${i}-bank`, BANKS, sp.bank)}</td><td>${num(`hd-f-${i}-offset`, sp.offset, 1, 60)}</td><td>${sel(`hd-f-${i}-tool`, tools(sp.bank.startsWith('H') ? 'H' : 'V'), sp.tool, 'style="max-width:150px"')}</td><td>${num(`hd-f-${i}-dia`, sp.dia, 0.1, 50)}</td><td>${sel(`hd-f-${i}-role`, HEAD_ROLES, sp.role)}</td><td><button class="btn" data-ws-hd="f-del-${i}">✕</button></td></tr>`).join('') || '<tr><td colspan="8">No fixed spindles — every hole is drilled with the tool changer.</td></tr>'}</tbody></table>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0"><button class="btn" data-ws-hd="add-V_X">+ Vertical X</button><button class="btn" data-ws-hd="add-V_Y">+ Vertical Y</button><button class="btn" data-ws-hd="add-H_X">+ Horizontal X</button><button class="btn" data-ws-hd="add-H_Y">+ Horizontal Y</button>
          <label>Preset ${sel('hd-preset', Object.entries(HEAD_PRESETS).map(([k, p]) => [k, p.label]), 'BANK10')}</label><button class="btn" data-ws-hd="preset">Use preset</button><button class="btn" data-ws-hd="clear-fixed">Clear the bank</button></div>
        <h4>Tool changer</h4><table class="grid"><thead><tr><th>On</th><th>Slot</th><th>Tool</th><th></th></tr></thead><tbody>${H.atc.map(([slot, tool, on], i) => `<tr><td><input type="checkbox" id="hd-a-${i}-on" ${on !== false ? 'checked' : ''}/></td><td><input id="hd-a-${i}-slot" value="${esc(slot)}" style="width:60px"/></td><td>${sel(`hd-a-${i}-tool`, TOOLS.map((t) => [t.id, `${t.id} · ${t.name}`]), tool, 'style="max-width:240px"')}</td><td><button class="btn" data-ws-hd="a-del-${i}">✕</button></td></tr>`).join('') || '<tr><td colspan="4">Empty — tool changes are manual.</td></tr>'}</tbody></table>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0"><button class="btn" data-ws-hd="add-slot">+ Slot</button><button class="btn" data-ws-hd="clear-atc">Clear the tool changer</button></div>
        <h4>Routing rules</h4><label><input type="checkbox" id="hd-r-fixed" ${H.rules.preferFixed !== false ? 'checked' : ''}/> Drill with the fixed bank when a spindle has the right Ø</label><br>
        <label>Hinge cups from ${sel('hd-r-hinge', [['ATC', 'the tool changer'], ['FIXED', 'the drill bank']], H.rules.hingeSource)}</label> <label>Bank pitch ${num('hd-r-pitch', H.rules.pitch, 1, 50)} mm</label>
        <div style="display:flex;gap:6px;margin-top:8px"><button class="btn primary" data-ws-hd="save">Save for this machine</button><button class="btn" data-ws-hd="reset">Back to the starter set-up</button></div>`;
    },
    cam: () => {
      const tools = ['DRILL_5', 'HINGE_35', 'ENDMILL_4', 'ENDMILL_8', 'COMPRESSION_6', 'COMPRESSION_10', 'BALL_8', 'VBIT_90'];
      return `<p class="hint">Reference data: CAM programs PROFIN hands over to (DXF is the safe bridge), tool strategies and starting cutting data per material class. Always check against the tool maker's data and a test cut.</p>
        <table class="grid"><thead><tr><th>CAM program</th><th>Vendor</th><th>Category</th><th>Imports</th><th>Native output</th><th>Status</th></tr></thead><tbody>${CAM_PROGRAMS.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.vendor)}</td><td>${esc(c.category)}</td><td>${esc(c.imports.join(', '))}</td><td>${esc(c.native.join(', '))}</td><td>${esc(c.status)}</td></tr>`).join('')}</tbody></table>
        <h4>Tool strategies</h4><p class="hint">${Object.entries(STRATEGIES).map(([k, v]) => `<b>${esc(k)}</b> ${esc(v)}`).join(' · ')}</p>
        <h4>Starting cutting data (rpm / feed mm/min)</h4><div style="overflow:auto"><table class="grid"><thead><tr><th>Material</th>${tools.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${Object.entries(MATERIAL_CLASSES).map(([k, m]) => `<tr><td>${esc(m.label)}</td>${tools.map((t) => { const f = feedsFor(t, k); return `<td class="num">${f.unsupported ? '—' : `${f.rpm} / ${f.feed}`}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
    },
  };

  // ---------------------------------------------------------------- render
  const destroyLive = () => { S.sim?.destroy?.(); S.sim = null; S.editor = null; S.cab?.destroy?.(); S.cab = null; S.cabToken = (S.cabToken || 0) + 1; };
  function render() {
    destroyLive();
    const $ = (id) => body.querySelector(`#${id}`);
    if (!$('ws-parts')) return;
    $('ws-parts').innerHTML = partList($('ws-find')?.value || '');
    $('ws-tabs').innerHTML = tabs().map(([k, l]) => `<button data-ws-tab="${k}" class="${k === S.tab ? 'on' : ''}">${l}</button>`).join('');
    if (!tabs().some(([k]) => k === S.tab)) S.tab = 'editor';
    $('ws-main').innerHTML = tabHTML[S.tab]();
    $('ws-side').innerHTML = sideHTML();
    const P = panel();
    if (S.tab === 'editor' && P && $('ws-editor')) {
      S.editor = mountEditor($('ws-editor'), P, {
        onSelect: (op) => { S.op = op?.id || null; $('ws-side').innerHTML = sideHTML(); },
        onMove: (op, x, y) => { S.op = op.id; commit('move operation', (cnc, panels) => editMove(cnc, panels, P.code, op, x, y)); },
        onPlace: (x, y, edge, snap) => { const r = commit('place connector', (cnc, panels) => { const q = placeConnector(cnc, panels, P.code, x, y, { edge, snap, recipe: settings().recipe }); return q.ok ? { ...q, expect: q.ops.map((m) => m.op.id) } : q; }); if (r?.ok) app.toast(`Connector placed on the ${r.edge.toLowerCase()} edge at ${r.s} mm (both panels).`); },
      });
      S.editor.set({ sel: S.op, mode: S.editMode, snap: +S.snap });
    }
    if (S.tab === 'sim' && P && $('ws-sim')) S.sim = mountSimulator($('ws-sim'), P, S.machine, { process: S.process });
    if (S.tab === 'cab3d' && S.unit && $('ws-cab3d')) {
      const tok = S.cabToken;
      import('./cabinet3d.js').then(({ mountCabinet3D }) => mountCabinet3D($('ws-cab3d'), S.unit, {
        selected: S.code,
        onPick: (code) => { S.code = code; S.op = null; S.cab?.setSelected(code); $('ws-side').innerHTML = sideHTML(); $('ws-parts').innerHTML = partList($('ws-find')?.value || ''); },
      })).then((v) => { if (tok !== S.cabToken) return v.destroy(); S.cab = v; if (S.explode) v.setExplode(S.explode / 100); }).catch((e) => { $('ws-cab3d').innerHTML = `<p class="hint">3D view not available: ${esc(e.message)}</p>`; });
    }
    const scan = $('ws-scan');
    if (scan) scan.onkeydown = (e) => { if (e.key !== 'Enter') return; e.preventDefault(); doScan(scan.value); scan.value = ''; };
    const find = $('ws-find');
    if (find) find.oninput = () => { $('ws-parts').innerHTML = partList(find.value); };
  }
  const doScan = (code) => {
    const r = findScan(S.job, code);
    if (!r) return app.toast(`No panel with the code "${code}".`);
    S.unit = r.u; S.code = r.P.code; S.op = null;
    render();
    app.toast(`P${r.u.pos} ${r.u.name} · ${r.P.code} — ${r.P.name} (${r.P.L} × ${r.P.W} × ${r.P.T})`);
    setTimeout(() => body.querySelector('#ws-scan')?.focus(), 30);
  };

  // ---------------------------------------------------------------- actions
  const v = (id) => body.querySelector(`#${id}`);
  const val = (id) => { const e = v(id); return e ? e.value : undefined; };
  const nval = (id) => { const s = val(id); return s === undefined || s === '' ? undefined : +s; };
  // ---- auto plan: form → flags, preview = the generator run with those flags against what the unit has now
  const readPlan = () => {
    if (!v('pl-shelfPins')) return;
    const flags = { shelfPins: val('pl-shelfPins'), connector: val('pl-connector'), frontFace: val('pl-frontFace') };
    for (const [k] of PLAN_FLAGS) if (v(`pl-${k}`)?.type === 'checkbox') flags[k] = v(`pl-${k}`).checked;
    S.planDraft = { defId: S.unit.defId, flags };
  };
  const planPreview = () => {
    const u = S.unit, flags = S.planDraft?.defId === u.defId ? S.planDraft.flags : { ...optsOf(settings()), ...planOpts(u.plan || {}) };
    const next = machineUnitData(u.data, u.kind === 'cabinet' ? u.spec : u.spec || {}, { ...optsOf(settings()), ...planOpts(flags) });
    const fam = (ops) => { const m = new Map(); for (const o of ops) m.set(OP_TYPES[o.type]?.label || o.type, (m.get(OP_TYPES[o.type]?.label || o.type) || 0) + 1); return m; };
    const rows = [], tot = { now: 0, next: 0 };
    for (const Pn of next.panels.filter((p) => !SKIP.has(p.role))) {
      const Pc = u.panels.find((p) => p.code === Pn.code), a = fam((Pc?.ops || []).filter((o) => !o.manual)), b = fam(Pn.ops);
      const diff = [...new Set([...a.keys(), ...b.keys()])].map((k) => [k, (b.get(k) || 0) - (a.get(k) || 0)]).filter(([, d]) => d).map(([k, d]) => `${d > 0 ? '+' : ''}${d} ${k}`).join(', ');
      const now = (Pc?.ops || []).filter((o) => !o.manual).length;
      tot.now += now; tot.next += Pn.ops.length;
      if (now || Pn.ops.length) rows.push({ code: Pn.code, now, next: Pn.ops.length, diff: diff || '—' });
    }
    const Psel = next.panels.find((p) => p.code === S.code);
    S.planPreview = { defId: u.defId, rows, total: tot, errors: next.panels.reduce((a, p) => a + p.ops.filter((o) => o.errors?.length).length, 0), ids: next.panels.flatMap((p) => p.ops.map((o) => o.id)), svg: Psel ? `<p class="hint">${esc(Psel.code)} with this plan:</p>${panelSVG(Psel, { w: 420, h: 220 })}` : '' };
    return S.planPreview;
  };
  // ---- recipes
  const readRecipe = () => {
    if (!v('rc-id')) return;
    S.recipe = val('rc-id');
    const r = recipeById(S.recipe), P = panel();
    S.anchor = { code: P.code, x: nval('rc-x') ?? P.L / 2, y: nval('rc-y') ?? P.W / 2, face: val('rc-face') || 'TOP' };
    S.recipeVals = { ...(S.recipeVals || {}), [r.id]: Object.fromEntries((r.params || []).map((q) => [q.k, nval(`rc-p-${q.k}`) ?? q.def])) };
  };
  const recipePreview = () => {
    const P = panel(), r = recipeById(S.recipe), ops = recipeOps(r, P, S.anchor || { x: P.L / 2, y: P.W / 2, face: 'TOP' }, S.recipeVals?.[r.id] || {});
    const probe = { ...P, ops: ops.map((o) => ({ ...o })) };
    validatePanel(probe);
    const errors = probe.ops.flatMap((o) => (o.errors || []).map((e) => `${OP_TYPES[o.type]?.label || o.type}: ${e}`));
    S.recipePreview = { code: P.code, id: r.id, ops, errors, panel: { ...P, ops: [...P.ops, ...probe.ops] } };
    return S.recipePreview;
  };
  // ---- head set-up form → draft
  const readHead = () => {
    const H = S.headDraft?.head;
    if (!H || !v('hd-r-pitch')) return H;
    H.fixed = H.fixed.map((sp, i) => (v(`hd-f-${i}-id`) ? { id: val(`hd-f-${i}-id`), bank: val(`hd-f-${i}-bank`), offset: nval(`hd-f-${i}-offset`) ?? 0, tool: val(`hd-f-${i}-tool`), dia: nval(`hd-f-${i}-dia`) ?? sp.dia, role: val(`hd-f-${i}-role`), enabled: v(`hd-f-${i}-on`).checked } : sp));
    H.atc = H.atc.map((a, i) => (v(`hd-a-${i}-slot`) ? [val(`hd-a-${i}-slot`), val(`hd-a-${i}-tool`), v(`hd-a-${i}-on`).checked] : a));
    H.rules = { ...H.rules, preferFixed: v('hd-r-fixed').checked, hingeSource: val('hd-r-hinge'), pitch: nval('hd-r-pitch') ?? 32 };
    return H;
  };
  const headAction = (k) => {
    const H = readHead();
    if (!H) return;
    const bankTool = (bank) => (bank.startsWith('H') ? ['H_DRILL_8', 8] : ['DRILL_5', 5]);
    if (k.startsWith('add-') && k !== 'add-slot') { const bank = k.slice(4), [tool, dia] = bankTool(bank), n = H.fixed.filter((x) => x.bank === bank).length; H.fixed.push({ id: `${bank.replace('_', '')}${n + 1}`, bank, offset: n * (H.rules.pitch || 32), tool, dia, role: bank.startsWith('H') ? 'MINIFIX_EDGE' : 'SYSTEM32', enabled: true }); }
    if (k === 'add-slot') H.atc.push([`T${String(H.atc.length + 1).padStart(2, '0')}`, 'ENDMILL_6', true]);
    if (k.startsWith('f-del-')) H.fixed.splice(+k.slice(6), 1);
    if (k.startsWith('a-del-')) H.atc.splice(+k.slice(6), 1);
    if (k === 'preset') H.fixed = HEAD_PRESETS[val('hd-preset')]?.fixed() || H.fixed;
    if (k === 'clear-fixed') H.fixed = [];
    if (k === 'clear-atc') H.atc = [];
    if (k === 'save') { if (!saveHead(S.machine.id, H)) return app.toast('Browser storage is full — the head set-up could not be kept.'); S.headDraft = null; rebuild(); app.toast('Head set-up saved for this machine.'); }
    if (k === 'reset') { if (!confirm('Go back to the starter head set-up of this machine profile?')) return; resetHead(S.machine.id); S.headDraft = null; rebuild(); }
    render();
  };
  const actions = {
    ...postActions(S, { app, render: () => render(), panel, el: (id) => body.querySelector(`#${id}`) }),
    'mode-select': () => { S.editMode = 'select'; render(); },
    'mode-connector': () => { S.editMode = 'connector'; S.op = null; render(); },
    'op-apply': () => {
      const op = opSel(), P = panel();
      if (!op) return;
      const f = { face: val('wo-face') };
      for (const k of ['x', 'y', 'depth', 'dia', 'width', 'w', 'h', 'length', 'count', 'pitch']) { const n = nval(`wo-${k}`); if (n !== undefined && op[k] !== undefined) f[k] = n; }
      if (v('wo-tool')) f.tool = val('wo-tool');
      if (v('wo-disabled')) f.disabled = v('wo-disabled').checked;
      if (op.type === 'BACK_GROOVE' && v('wo-ref')) {
        const prm = { refEdge: val('wo-ref'), rearOffset: nval('wo-roff') ?? op.rearOffset, endClearance: nval('wo-endc') ?? op.endClearance };
        if (prm.refEdge !== op.refEdge || prm.rearOffset !== op.rearOffset || prm.endClearance !== op.endClearance) Object.assign(f, backGroovePlace(P, { ...op, width: f.width ?? op.width }, prm), prm);
      }
      const moved = (f.x !== undefined && f.x !== op.x) || (f.y !== undefined && f.y !== op.y);
      commit('change operation', (cnc, panels) => {
        if (moved && op.link) { const r = editMove(cnc, panels, P.code, op, f.x ?? op.x, f.y ?? op.y); if (!r.ok) return r; delete f.x; delete f.y; }
        return editOverride(cnc, P.code, op, f);
      });
    },
    'op-delete': () => { const op = opSel(), P = panel(); if (!op) return; S.op = null; commit('delete operation', (cnc, panels) => editDelete(cnc, panels, P.code, op)); },
    'op-add': () => {
      const P = panel(), type = val('wa-type'), d = OP_TYPES[type];
      const size = nval('wa-size'), len = nval('wa-len'), hh = nval('wa-h');
      const o = { type, face: val('wa-face'), x: nval('wa-x') || 0, y: nval('wa-y') || 0, depth: nval('wa-depth'), count: nval('wa-count'), pitch: nval('wa-pitch'), axis: val('wa-axis') };
      if (d.kind === 'DRILL' && size) o.dia = size;
      if (d.kind === 'LINE') { if (size) o.width = size; if (len) o.length = len; }
      if (d.kind === 'RECT') { if (len) o.w = len; if (hh) o.h = hh; }
      if (o.depth === undefined) delete o.depth;
      const op = makeOp(P.code, o);
      S.op = op.id;
      if (commit('add operation', (cnc) => { editAdd(cnc, P.code, op); return { ok: true, expect: [op.id] }; })) app.toast(`${d.label} added to ${P.code}.`);
    },
    'panel-reset': () => { const P = panel(); if (confirm(`Remove every manual edit on ${P.code}?`)) commit('reset panel edits', (cnc) => editReset(cnc, P.code)); },
    'job-time': () => { const t = jobTime(panelGroups(S.job).filter((g) => !SKIP.has(g.panel.role) && g.panel.ops.length), S.machine, S.process); v('ws-jobtime').textContent = `≈ ${fmtTime(t.total)} machine time for ${t.panels.reduce((a, p) => a + p.copies, 0)} machined panels (estimate, without loading).`; },
    'audit-csv': () => app.download(`${safeName(project)}_CNC_audit.csv`, blob(auditCSV(S.audit || auditJob(S.job, { process: S.process })), 'text/csv')),
    'proc-save': () => {
      const p = S.process;
      for (const g of PROCESS_GROUPS) {
        const k = (n) => `pg-${g.id}-${n}`, G = p.groups[g.id];
        G.enabled = v(k('enabled')).checked; G.order = nval(k('order')) ?? G.order;
        const tl = val(k('tool')); G.toolMode = tl ? 'MANUAL' : 'AUTO'; G.tool = tl || '';
        G.feedMode = val(k('feedMode')); for (const n of ['feed', 'plunge', 'rpm', 'allowance', 'zOffset', 'stepPercent']) G[n] = nval(k(n)) ?? 0;
        if (!G.stepPercent) G.stepPercent = 100;
        G.comp = val(k('comp')); G.entry = val(k('entry'));
      }
      p.coordinate = { origin: val('pc-origin'), rotation: +val('pc-rotation'), mirrorX: v('pc-mirrorX').checked, mirrorY: v('pc-mirrorY').checked, system: val('pc-system'), applyToExports: v('pc-apply').checked };
      p.materialClass = val('pc-mat'); p.optimizer.groupByTool = v('pc-gbt').checked;
      saveProcess(p); S.process = loadProcess(S.machine.id); render(); app.toast('Process profile saved for this machine.');
    },
    'proc-reset': () => { S.process = defaultProcess(S.machine.id); render(); app.toast('Defaults loaded — Save to keep them.'); },
    'proc-queue': async () => { const { queueCSV } = await import('./exports.js'); app.download(`${safeName(project)}_PROCESS_QUEUE.csv`, blob(queueCSV(S.job, S.process), 'text/csv')); },
    'pm-save': () => {
      const ps = productionSettings(app.model), mid = val('pm-machine');
      const roles = Object.fromEntries(PROD_ROLES.map(([k]) => [k, { mat: val(`pm-r-${k}-mat`) || '', T: nval(`pm-r-${k}-T`) || 0 }]).filter(([, r]) => r.mat || r.T));
      app.model.op('Production materials', () => app.model.updateRoom((r) => { r.production = { ...ps, mode: val('pm-mode'), machine: mid, roles }; }));
      body.querySelectorAll('[id^="pm-a-"]').forEach((inp) => {
        const [mat, decor, T] = inp.dataset.key.split('|'), any = v(inp.id.replace('pm-a-', 'pm-any-'))?.checked;
        setAlias(mid, mat, decor, +T, inp.value, { anyDecor: any });
      });
      rebuild(); render(); app.toast('Production materials saved.');
    },
    'lab-cam': () => labPromote('CAM_VERIFIED'), 'lab-tested': () => labPromote('MACHINE_TESTED'), 'lab-draft': () => labPromote('DRAFT'),
    'lab-clear': () => { if (!confirm('Remove every sample of this machine from the learning lab?')) return; LN.saveLab(LN.emptyLab(S.machine.id)); render(); },
    'lab-gcode': () => { const lab = LN.relearn(LN.loadLab(S.machine.id), S.machine), P = panel(); app.download(`${safeName(P.code)}_learned.${S.machine.gcode?.ext || 'nc'}`, blob(LN.applyDialect(panelGcode(P, { machine: S.machine, process: S.process, title: P.code }), lab.dialect), 'text/plain')); },
    'tp-gen': () => {
      const pkg = LN.loadTemplates(S.sawId), rows = cutRows(S.job);
      const r = LN.generateFromTemplates(pkg, rows, { jobName: project });
      if (r.errors.length) app.toast(r.errors[0]);
      if (!r.files.length) return app.toast(r.errors.length ? 'Nothing generated.' : 'Add a template file from your saw first.');
      app.download(`${safeName(project)}_${S.sawId}_package.zip`, blob(zipStore(r.files), 'application/zip'));
    },
    'tp-tested': () => { const pkg = LN.loadTemplates(S.sawId); if (!pkg.files.some((f) => f.conv)) return app.toast('No learned template yet.'); pkg.status = 'MACHINE_TESTED'; LN.saveTemplates(pkg); render(); },
    'rf-apply': () => {
      const P = panel(), cmp = comparePanels(S.ref.panel, P);
      commit('add reference holes', (cnc) => { for (const h of cmp.missing) editAdd(cnc, P.code, makeOp(P.code, { type: OP_TYPES[h.type]?.kind === 'DRILL' ? h.type : 'DRILL', face: h.face, x: h.x, y: h.y, dia: h.dia, depth: h.depth || 12, note: 'from DXF reference' })); return { ok: true }; });
    },
    // ---- auto plan (per unit)
    'plan-preview': () => { readPlan(); planPreview(); render(); },
    'plan-apply': () => {
      readPlan();
      const u = S.unit, flags = S.planDraft.flags, pv = planPreview();
      const r = commit('auto plan', (cnc) => {
        editPlan(cnc, flags);
        const del = new Set(Object.values(cnc.panels || {}).flatMap((p) => p.del || []));
        // read-back: every generated op / front feature of the preview must be in the unit afterwards
        return { ok: true, expect: pv.ids.filter((id) => !del.has(id)) };
      });
      if (r) { S.planPreview = null; S.planDraft = null; app.toast(`Auto plan saved for P${u.pos} ${u.name} — ${pv.total.next} operations.`); }
    },
    'plan-clear': () => { if (commit('auto plan: project settings', (cnc) => editPlan(cnc, null))) { S.planPreview = null; S.planDraft = null; app.toast('This unit follows the project CNC settings again.'); } },
    // ---- recipes
    'rc-preview': () => { readRecipe(); recipePreview(); render(); },
    'rc-apply': () => {
      readRecipe();
      const pv = recipePreview(), P = panel();
      if (!pv.ops.length) return app.toast('This recipe gives no operation on this panel.');
      if (pv.errors.length) { render(); return app.toast(`Not applied — ${pv.errors[0]}`); }
      if (commit(`recipe ${recipeById(S.recipe)?.label || ''}`, (cnc) => { for (const op of pv.ops) editAdd(cnc, P.code, op); return { ok: true, expect: pv.ops.map((o) => o.id) }; })) { S.recipePreview = null; app.toast(`${pv.ops.length} operation(s) added to ${P.code}.`); }
    },
    'rc-delete': () => { const r = recipeById(S.recipe); if (r && !r.builtIn && confirm(`Delete the recipe "${r.label}"?`)) { deleteRecipe(r.id); S.recipe = null; render(); } },
    'rc-save': () => {
      const P = panel(), r = saveRecipe(val('rc-name') || `${P.code} recipe`, P.ops.filter((o) => o.manual));
      if (!r.ok) return app.toast(r.error);
      S.recipe = r.recipe.id; render(); app.toast(`Recipe "${r.recipe.label}" saved (${r.recipe.ops.length} operations).`);
    },
    pkg: () => {
      const a = auditJob(S.job, { process: S.process });
      if (a.status === 'ERROR') {
        if (settings().blockOnErrors !== false) { S.tab = 'audit'; render(); return app.toast(`Export blocked — the audit has ${a.errors} error(s). Fix them first (the block can be switched off in CNC settings).`); }
        if (!confirm(`The audit has ${a.errors} error(s). Export the package anyway?`)) { S.tab = 'audit'; return render(); }
      }
      const pk = jobPackage(S.job, { process: S.process, extra: [{ name: 'CNC_AUDIT.csv', text: auditCSV(a) }, { name: 'SETUP_SHEET.html', text: setupSheetHTML(S.job, { process: S.process }) }] });
      app.download(pk.name, blob(pk.bytes, 'application/zip'));
      app.toast(`${pk.files.length} files in ${pk.name}. ${VERIFY_NOTE}`);
    },
    setup: () => { const html = setupSheetHTML(S.job, { process: S.process }), w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(html); w.document.close(); } else app.download(`${safeName(project)}_SETUP_SHEET.html`, blob(html, 'text/html')); },
    test: () => app.download(`PROFIN_TEST_PIECE_${S.machine.id}.zip`, blob(zipStore(testPackage(S.machine, S.process).map((f) => ({ name: `PROFIN_TEST_PIECE/${f.name}`, text: f.text }))), 'application/zip')),
  };
  const labPromote = (st) => { const lab = LN.relearn(LN.loadLab(S.machine.id), S.machine), r = LN.promote(lab, st); if (!r.ok) return app.toast(r.error); LN.saveLab(lab); render(); };

  body.onclick = (e) => {
    const t = e.target;
    const tab = t.closest('[data-ws-tab]')?.dataset.wsTab;
    if (tab) { S.tab = tab; saveUi(S); return render(); }
    const pnl = t.closest('[data-ws-panel]')?.dataset.wsPanel;
    if (pnl) { const [pos, code] = pnl.split('|'); S.unit = S.job.units.find((u) => u.pos === +pos); S.code = code; S.op = null; return render(); }
    const op = t.closest('[data-ws-op]')?.dataset.wsOp;
    if (op) { S.op = op; if (S.editor) S.editor.set({ sel: op }); v('ws-side').innerHTML = sideHTML(); return; }
    const smp = t.closest('[data-ws-smp]')?.dataset.wsSmp;
    if (smp) { const lab = LN.loadLab(S.machine.id); lab.samples = lab.samples.filter((s) => s.id !== smp); LN.saveLab(LN.relearn(lab, S.machine)); return render(); }
    const tpl = t.closest('[data-ws-tpl]')?.dataset.wsTpl;
    if (tpl) { const pkg = LN.loadTemplates(S.sawId); pkg.files = pkg.files.filter((f) => f.name !== tpl); if (pkg.status !== 'MACHINE_TESTED') pkg.status = pkg.files.some((f) => f.conv) ? 'TEMPLATE_MATCHED' : 'UNVERIFIED'; LN.saveTemplates(pkg); return render(); }
    const vw = t.closest('[data-ws-view]')?.dataset.wsView;
    if (vw) { if (vw === 'fit') S.cab?.fit(); else S.cab?.view(vw); return; }
    const hd = t.closest('[data-ws-hd]')?.dataset.wsHd;
    if (hd) return headAction(hd);
    const a = t.closest('[data-ws]')?.dataset.ws;
    if (a && actions[a]) actions[a]();
  };
  body.oninput = (e) => { if (e.target.id === 'ws-explode') { S.explode = +e.target.value; S.cab?.setExplode(S.explode / 100); } };
  body.onchange = async (e) => {
    const t = e.target;
    if (t.id === 'ws-post') { choosePost(S.machine.id, t.value); S.postEdit = null; render(); }
    if (t.id === 'ws-snap') { S.snap = +t.value; saveUi(S); S.editor?.set({ snap: S.snap }); }
    if (t.id === 'tp-saw') { S.sawId = t.value; render(); }
    if (t.id === 'rc-id') { S.recipe = t.value; S.recipePreview = null; render(); }
    if (t.id === 'lb-files' || t.id === 'lb-folder') {
      const lab = LN.loadLab(S.machine.id), files = [...t.files];
      try {
        if (t.id === 'lb-folder') {
          const list = [];
          for (const f of files.slice(0, LN.LIMITS.files + 50)) if (LN.ALLOWED_EXT.some((x) => f.name.toLowerCase().endsWith(x))) list.push({ name: f.webkitRelativePath || f.name, bytes: await readFile(f) });
          const r = LN.importReferenceFolder(lab, list);
          app.toast(`${r.imported} reference files imported${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.`);
        } else {
          const role = val('lb-role'), known = { x: val('lb-kx'), y: val('lb-ky'), depth: val('lb-kz'), dia: val('lb-kd') };
          for (const f of files) LN.addSample(lab, f.name, await readFile(f), { role: role === 'AUTO' ? undefined : role, known });
        }
        const s = LN.saveLab(LN.relearn(lab, S.machine));
        if (s.trimmed) app.toast('Browser storage is full — older originals kept as analysis only.');
      } catch (err) { app.toast(err.message); }
      render();
    }
    if (t.id === 'tp-files') {
      const pkg = LN.loadTemplates(S.sawId);
      for (const f of t.files) { const r = LN.addTemplate(pkg, f.name, await readFile(f)); if (r.error) app.toast(`${f.name}: ${r.error}`); }
      if (!LN.saveTemplates(pkg)) app.toast('Browser storage is full — the template could not be kept.');
      render();
    }
    if (t.id === 'rf-file' && t.files[0]) {
      const f = t.files[0], text = LN.decodeText(await readFile(f)).text, ents = parseDXF(text);
      const P = panel(), R = referencePanel(ents, { T: P?.T || 18, name: f.name.replace(/\.dxf$/i, '') });
      S.ref = { ...R, name: f.name, layers: layerAudit(ents) };
      render();
    }
    if (t.id === 'pm-file' && t.files[0]) {
      const f = t.files[0], list = parseMachineMaterials(f.name, LN.decodeText(await readFile(f)).text);
      saveMachineMaterials(val('pm-machine'), list);
      app.toast(`${list.length} material name(s) read from ${f.name}.`);
      render();
    }
  };
  // header actions
  const head = document.getElementById('modal-actions');
  head.querySelector('#ws-machine').onchange = (e) => { const s = settings(); saveSettings({ ...s, machine: e.target.value }); rebuild(); render(); };
  head.querySelector('#ws-mode').onclick = (e) => { S.mode = S.mode === 'advanced' ? 'simple' : 'advanced'; saveUi(S); e.target.textContent = S.mode === 'advanced' ? 'Simple mode' : 'Advanced mode'; render(); };
  head.querySelector('#ws-pkg').onclick = () => actions.pkg();
  head.querySelector('#ws-test').onclick = () => actions.test();
  head.querySelector('#ws-setup').onclick = () => actions.setup();
  render();
  setTimeout(() => body.querySelector('#ws-scan')?.focus(), 50);
  return S;
}
